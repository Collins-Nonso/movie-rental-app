import test from 'node:test';
import assert from 'node:assert/strict';
import {GENRES,genreList,trailerSource,videoFormat,publicPoster,imageFile} from '../../src/utils/media.js';
import {emptyMovie,moviePayload} from '../../src/utils/admin.js';
import {profilePatch} from '../../src/utils/account.js';
test('genres normalize multi-selection while retaining existing custom genres',()=>{
  assert.ok(GENRES.includes('Science Fiction'));assert.deepEqual(genreList(['Drama','Action','Drama',' Custom ']),['Drama','Action','Custom']);
  const body=moviePayload({...emptyMovie,title:'Film',description:'Test',genres:['Drama','Action'],trailerUrl:'https://youtu.be/abcdefghijk'});
  assert.deepEqual(body.genres,['Drama','Action']);assert.equal(body.trailerUrl,'https://youtu.be/abcdefghijk');
});
test('trailer source permits safe supported embeds and video URLs only',()=>{
  assert.equal(trailerSource('https://youtu.be/abcdefghijk').src,'https://www.youtube-nocookie.com/embed/abcdefghijk');
  assert.equal(trailerSource('https://vimeo.com/12345').src,'https://player.vimeo.com/video/12345');
  assert.equal(trailerSource('https://media.example.test/trailer.webm').kind,'video');
  for(const bad of ['https://youtube.com.evil.test/watch?v=abcdefghijk','javascript:alert(1)','https://x.test/page.html','http://x.test/clip.mp4'])assert.equal(trailerSource(bad),null);
});
test('video extension and local poster revisions validated',()=>{
  for(const ext of ['MP4','AVI','3GP','MKV','MOV','WEBM'])assert.equal(videoFormat('file.'+ext),ext.toLowerCase());
  assert.equal(videoFormat('file.exe'),null);
  const id='a'.repeat(24),rev='12345678-1234-1234-1234-123456789abc';
  assert.equal(publicPoster({_id:id,posterRevision:rev}),'/api/v1/images/posters/'+id+'/'+rev);
  assert.equal(publicPoster({_id:'../bad',posterRevision:rev}),null);
});
test('image type and size validated before upload',()=>{
  assert.deepEqual(imageFile({type:'image/png',size:100},100),{type:'image/png',size:100});
  for(const file of [{type:'image/svg+xml',size:1},{type:'image/jpeg',size:0},{type:'image/webp',size:101}])assert.throws(()=>imageFile(file,100));
});
test('name and phone validation matches API and email remains a separate flow',()=>{
  const original={firstName:'Casey',lastName:'Morgan',phone:'+2348000000000'};
  assert.throws(()=>profilePatch({...original,firstName:'A'},original));
  assert.throws(()=>profilePatch({...original,phone:'123456789'},original));
  assert.deepEqual(profilePatch({...original,firstName:'New',email:'new@example.test'},original),{firstName:'New'});
});
