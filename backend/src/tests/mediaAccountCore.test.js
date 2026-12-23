const {test}=require('node:test');
const assert=require('node:assert/strict');
const {Readable}=require('node:stream');
const {imageType,receiveImage}=require('../services/media/images');
const {trailerSource}=require('../services/media/trailer');
const {createCode,codeHash,sendVerification}=require('../services/emailChange');
const {inputOptions,receiveVideo}=require('../services/media/conversion');
const fs=require('node:fs/promises'),path=require('node:path'),os=require('node:os');
const {spawnSync}=require('node:child_process');
const PNG=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jpL8AAAAASUVORK5CYII=','base64');
function request(bytes,mime,extras={}){
  const request=Readable.from([bytes]);request.headers={'content-type':mime,...extras};request.complete=true;return request;
}
test('JPEG, PNG and WebP signature checks reject SVG and malformed payloads',()=>{
  assert.equal(imageType(PNG),'image/png');assert.equal(imageType(Buffer.from('<svg><script>alert(1)</script></svg>')),null);
  assert.equal(imageType(Buffer.concat([PNG,Buffer.from('bad')])),null);
  assert.equal(imageType(Buffer.alloc(30)),null);
});
test('image upload checks declared format and byte limit',async()=>{
  const result=await receiveImage(request(PNG,'image/png'),1024);assert.equal(result.type,'image/png');assert.deepEqual(result.bytes,PNG);
  await assert.rejects(receiveImage(request(PNG,'image/jpeg'),1024),e=>e.status===400);
  await assert.rejects(receiveImage(request(PNG,'image/svg+xml'),1024),e=>e.status===415);
  await assert.rejects(receiveImage(request(PNG,'image/png'),10),e=>e.status===413);
});
test('trailer links canonicalize only supported embed hosts and direct HTTPS video',()=>{
  assert.deepEqual(trailerSource('https://youtu.be/abcdefghijk'),{kind:'embed',src:'https://www.youtube-nocookie.com/embed/abcdefghijk'});
  assert.equal(trailerSource('https://vimeo.com/123456')?.src,'https://player.vimeo.com/video/123456');
  assert.equal(trailerSource('https://example.test/video.mp4')?.kind,'video');
  for(const bad of ['javascript:alert(1)','http://example.test/video.mp4','https://youtube.com.evil.test/watch?v=abcdefghijk','https://user:password@youtube.com/watch?v=abcdefghijk','https://example.test/frame.html'])assert.equal(trailerSource(bad),null);
});
test('conversion selection is explicit and rejects arbitrary demuxers or quality',()=>{
  assert.deepEqual(inputOptions({headers:{'content-type':'video/mp4'}}),{format:'mp4',quality:'original',convert:false});
  assert.equal(inputOptions({headers:{'content-type':'video/x-msvideo','x-video-format':'avi'}}).convert,true);
  assert.equal(inputOptions({headers:{'content-type':'video/mp4','x-video-quality':'1080'}}).convert,true);
  for(const headers of [{'content-type':'video/mp4','x-video-format':'avi'},{'content-type':'application/octet-stream','x-video-format':'concat'},{'content-type':'video/mp4','x-video-quality':'../../'}])assert.throws(()=>inputOptions({headers}),e=>e.status===415);
});
test('verification codes are random, URL-safe and hashed',()=>{
  const code=createCode();assert.match(code,/^[A-Za-z0-9_-]{32}$/);assert.notEqual(code,createCode());assert.match(codeHash(code),/^[a-f0-9]{64}$/);assert.notEqual(codeHash(code),code);
});
test('email transport sends only to requested address and fails closed without configuration',async()=>{
  const originalKey=process.env.RESEND_API_KEY,originalFrom=process.env.MOVIE_SHOP_EMAIL_FROM;
  try{
    delete process.env.RESEND_API_KEY;delete process.env.MOVIE_SHOP_EMAIL_FROM;
    await assert.rejects(sendVerification('test@example.test','code',async()=>assert.fail('Unexpected email')),e=>e.status===503);
    process.env.RESEND_API_KEY='fake-test-key';process.env.MOVIE_SHOP_EMAIL_FROM='test@example.test';
    let sent;
    await sendVerification('new@example.test','dummy-code',async(url,opts)=>{sent={url,opts};return {ok:true};});
    assert.equal(sent.url,'https://api.resend.com/emails');const data=JSON.parse(sent.opts.body);
    assert.deepEqual(data.to,['new@example.test']);assert.match(data.text,/dummy-code/);assert.equal(sent.opts.redirect,'error');
    await assert.rejects(sendVerification('new@example.test','code',async()=>({ok:false})),e=>e.status===503);
  }finally{
    if(originalKey===undefined)delete process.env.RESEND_API_KEY;else process.env.RESEND_API_KEY=originalKey;
    if(originalFrom===undefined)delete process.env.MOVIE_SHOP_EMAIL_FROM;else process.env.MOVIE_SHOP_EMAIL_FROM=originalFrom;
  }
});
const ffmpeg=process.env.MOVIE_SHOP_FFMPEG_PATH||'ffmpeg';
const ffAvailable=spawnSync(ffmpeg,['-version'],{stdio:'ignore',windowsHide:true}).status===0;
test('real AVI and 3GP conversion creates browser-compatible private MP4', {skip:!ffAvailable&&'FFmpeg is not installed'},async()=>{
  const root=await fs.mkdtemp(path.join(os.tmpdir(),'movie-shop-conversion-'));
  try{
    for(const [format,codec,mime] of [['avi','mpeg4','video/x-msvideo'],['3gp','h263','video/3gpp']]){
      const source=path.join(root,'fixture.'+format);
      const result=spawnSync(ffmpeg,['-hide_banner','-loglevel','error','-f','lavfi','-i','color=c=blue:s=176x144:r=15','-t','1','-c:v',codec,'-y',source],{stdio:'ignore',windowsHide:true});
      assert.equal(result.status,0,'fixture generation '+format);
      const info=await receiveVideo(request(await fs.readFile(source),mime,{'x-video-format':format,'x-video-quality':'720'}),root,1024*1024);
      assert.ok(info.durationSeconds>0);assert.ok(info.sizeBytes>0);assert.ok((await fs.stat(path.join(root,info.revision+'.mp4'))).isFile());
    }
    assert.ok((await fs.readdir(root)).every(file=>!file.endsWith('.source')&&!file.endsWith('.converted.mp4')));
  }finally{await fs.rm(root,{recursive:true,force:true});}
});
