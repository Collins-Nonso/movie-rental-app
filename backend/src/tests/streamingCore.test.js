const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs/promises');
const os=require('node:os');
const path=require('node:path');
const {Readable}=require('node:stream');
const crypto=require('node:crypto');
const {parseRange,signTicket,readTicket,rentalActive,validateProgress,mediaPath,inspectMp4,receiveMp4}=require('../services/media/core');
const {mp4Fixture}=require('./streamingFixture');
const status=n=>e=>e.status===n;
test('full, bounded, open-ended, suffix and clamped ranges',()=>{
  assert.deepEqual(parseRange(undefined,100),{start:0,end:99,partial:false});
  assert.deepEqual(parseRange('bytes=0-9',100),{start:0,end:9,partial:true});
  assert.deepEqual(parseRange('bytes=90-',100),{start:90,end:99,partial:true});
  assert.deepEqual(parseRange('bytes=-10',100),{start:90,end:99,partial:true});
  assert.deepEqual(parseRange('bytes=90-999',100),{start:90,end:99,partial:true});
});
test('invalid, multipart, unsatisfiable and unsafe ranges',()=>{
  for(const range of ['bytes=','bytes=-0','bytes=100-','bytes=9-2','bytes=1-2,5-8','other=0-2','bytes=9007199254740992-'])assert.throws(()=>parseRange(range,100),status(416));
});
test('signed tickets bind user, session, rental and media revision',()=>{
  const key=crypto.randomBytes(64),now=Date.now(),id='a'.repeat(24);
  const payload={user:id,session:'b'.repeat(24),rental:'c'.repeat(24),revision:crypto.randomUUID(),exp:now+60000};
  const token=signTicket(payload,key);
  assert.deepEqual(readTicket(token,key,now),payload);
  assert.throws(()=>readTicket(token+'x',key,now),status(401));
  assert.throws(()=>readTicket(token,crypto.randomBytes(64),now),status(401));
  assert.throws(()=>readTicket(token,key,payload.exp),status(401));
  assert.throws(()=>readTicket(signTicket({...payload,exp:now+999999},key),key,now),status(401));
});
test('rental must be active within both date bounds',()=>{
  const now=Date.now(),valid={status:'active',startDate:new Date(now-10),endDate:new Date(now+10)};
  assert.equal(rentalActive(valid,now),true);
  for(const delta of [{status:'cancelled'},{endDate:new Date(now)},{startDate:new Date(now+1)},{startDate:null}])assert.equal(rentalActive({...valid,...delta},now),false);
});
test('progress validates and clamps only small rounding differences',()=>{
  assert.deepEqual(validateProgress(40,120),{positionSeconds:40,completed:false});
  assert.deepEqual(validateProgress(120.5,120),{positionSeconds:120,completed:true});
  for(const bad of [-1,NaN,Infinity,'10',122,null])assert.throws(()=>validateProgress(bad,120),status(400));
});
test('storage rejects traversal and arbitrary names',()=>{
  assert.throws(()=>mediaPath('../secret'),status(404));
  const root=os.tmpdir(),revision=crypto.randomUUID();
  assert.equal(mediaPath(revision,root),path.join(root,revision+'.mp4'));
});
function request(bytes,headers={},complete=true){
  const req=Readable.from([bytes]);req.headers={'content-type':'video/mp4',...headers};req.complete=complete;return req;
}
test('upload streams valid MP4 to private generated path, validates size and duration',async()=>{
  const root=await fs.mkdtemp(path.join(os.tmpdir(),'movie-shop-core-'));
  try{
    const bytes=mp4Fixture(),result=await receiveMp4(request(bytes,{'content-length':String(bytes.length)}),root);
    assert.equal(result.durationSeconds,120);assert.equal(result.sizeBytes,bytes.length);
    assert.deepEqual(await fs.readFile(mediaPath(result.revision,root)),bytes);
    assert.deepEqual(await inspectMp4(mediaPath(result.revision,root)),{sizeBytes:bytes.length,durationSeconds:120});
    assert.equal((await fs.readdir(root)).length,1);
  }finally{await fs.rm(root,{recursive:true,force:true});}
});
test('invalid format, oversize, chunked overflow and interruption leave no temporary files',async()=>{
  const root=await fs.mkdtemp(path.join(os.tmpdir(),'movie-shop-core-'));
  try{
    await assert.rejects(receiveMp4(request(Buffer.from('not mp4')),root),status(400));
    await assert.rejects(receiveMp4(request(mp4Fixture(),{'content-type':'application/octet-stream'}),root),status(415));
    await assert.rejects(receiveMp4(request(mp4Fixture(),{'content-length':'999'}),root,50),status(413));
    await assert.rejects(receiveMp4(request(mp4Fixture()),root,50),status(413));
    await assert.rejects(receiveMp4(request(mp4Fixture(),{},false),root),status(400));
    assert.deepEqual(await fs.readdir(root),[]);
  }finally{await fs.rm(root,{recursive:true,force:true});}
});
