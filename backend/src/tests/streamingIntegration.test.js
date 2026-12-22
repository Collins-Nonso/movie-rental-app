// Run only against the isolated database configured in backend/.env.test.
const assert=require('node:assert/strict');
const crypto=require('node:crypto');
const os=require('node:os');
const path=require('node:path');
const fs=require('node:fs/promises');
const {once}=require('node:events');
const {mp4Fixture}=require('./streamingFixture');
const mongoose=require('mongoose');
const connectDB=require('../config/database');
const User=require('../models/User');
const Session=require('../models/Session');
const Movie=require('../models/Movie');
const Rental=require('../models/Rental');
const MovieMedia=require('../models/MovieMedia');
const Progress=require('../models/PlaybackProgress');
const {generateAccessToken}=require('../utils/tokenUtils');
const {mediaPath}=require('../services/media/core');
const {setServers}=require('node:dns');
setServers(['8.8.8.8','8.8.4.4']);

async function main(){
  if(process.env.MOVIE_SHOP_STREAMING_TEST_CONFIRMED!=='TEST'||!process.env.MONGODB_URI)
    throw new Error('Use Test-Streaming.ps1 with an isolated test database.');
  process.env.NODE_ENV='test';
  const root=await fs.mkdtemp(path.join(os.tmpdir(),'movie-shop-integration-'));
  process.env.MOVIE_SHOP_MEDIA_TEST_ROOT=root;
  const ids=Array.from({length:9},()=>new mongoose.Types.ObjectId());
  const [admin,customer,other,adminSession,customerSession,otherSession,movie,rental,otherRental]=ids;
  let server,connected=false,count=0;
  function pass(name){console.log('PASS: '+name);count++;}
  try{
    await connectDB();connected=true;
    await Promise.all([User.init(),Session.init(),Movie.init(),Rental.init(),MovieMedia.init(),Progress.init()]);
    await Progress.createIndexes();
    for(const [id,role] of [[admin,'admin'],[customer,'customer'],[other,'customer']]){
      await User.create({_id:id,firstName:'Streaming',lastName:'Fixture',email:String(id)+'@example.test',password:crypto.randomBytes(24).toString('hex'),role});
    }
    const end=new Date(Date.now()+3600000),start=new Date(Date.now()-60000);
    for(const [id,user] of [[adminSession,admin],[customerSession,customer],[otherSession,other]])
      await Session.create({_id:id,user,refreshTokenHash:crypto.randomBytes(32).toString('hex'),expiresAt:end});
    await Movie.create({_id:movie,title:'Streaming integration fixture',description:'Private fixture',genres:['Drama'],releaseYear:2025,durationMinutes:2,rentalPriceKobo:0,rentalDurationHours:1,isPublished:true});
    for(const [id,user] of [[rental,customer],[otherRental,other]])
      await Rental.create({_id:id,user,movie,movieTitle:'Streaming integration fixture',rentalPriceKobo:0,rentalDurationHours:1,status:'active',startDate:start,endDate:end});
    const auth=(id,role,sid)=>({Authorization:'Bearer '+generateAccessToken({_id:id,role},String(sid))});
    const a=auth(admin,'admin',adminSession),c=auth(customer,'customer',customerSession),o=auth(other,'customer',otherSession);
    const app=require('../app');
    server=app.listen(0,'127.0.0.1');await once(server,'listening');
    const base='http://127.0.0.1:'+server.address().port+'/api/v1/streaming';
    const media='/admin/movies/'+movie+'/media',access='/rentals/'+rental+'/access',video='/rentals/'+rental+'/video',progress='/rentals/'+rental+'/progress';
    const http=(url,opts)=>fetch(base+url,opts);
    async function check(url,status,opts){const res=await http(url,opts);assert.equal(res.status,status,url);return res;}
    const upload=(bytes,headers=a,version='none')=>({method:'PUT',headers:{...headers,'Content-Type':'video/mp4','X-Media-Revision':version},body:bytes});
    await check(media,401);await check(media,403,{headers:c});pass('Admin media requires admin authentication');
    let res=await check(media,200,{headers:a});assert.equal((await res.json()).data.ready,false);
    await check(media,400,upload(Buffer.from('invalid upload')));pass('Invalid MP4 is rejected');
    res=await check(media,200,upload(mp4Fixture()));let current=(await res.json()).data;
    assert.equal(current.ready,true);assert.equal(current.durationSeconds,120);
    assert.equal((await fs.stat(mediaPath(current.mediaRevision))).size,mp4Fixture().length);
    assert.equal(JSON.stringify(current).includes(root),false);pass('Private upload persists and returns safe metadata');
    await check(media,409,upload(mp4Fixture()));pass('Stale media replacement rejected');
    await check(access,401);await check(access,404,{headers:o});await check(access,403,{headers:a});
    await check(video,401);pass('Rental ownership and role checked');
    res=await check(access,200,{headers:c});
    const cookie=res.headers.get('set-cookie');assert.match(cookie,/HttpOnly/i);assert.match(cookie,/SameSite=Strict/i);assert.match(cookie,/Path=\/api\/v1\/streaming\/rentals\//);
    const tokenCookie=cookie.split(';')[0],headers={Cookie:tokenCookie};
    assert.equal((await res.json()).data.positionSeconds,0);pass('Scoped playback cookie issued');
    res=await check(video,206,{headers:{...headers,Range:'bytes=0-15'}});
    assert.equal(res.headers.get('content-range'),'bytes 0-15/'+mp4Fixture().length);
    assert.deepEqual(Buffer.from(await res.arrayBuffer()),mp4Fixture().subarray(0,16));
    res=await check(video,200,{method:'HEAD',headers});assert.equal(Number(res.headers.get('content-length')),mp4Fixture().length);
    res=await check(video,416,{headers:{...headers,Range:'bytes=99999-'}});assert.equal(res.headers.get('content-range'),'bytes */'+mp4Fixture().length);
    res=await check(video,200,{headers});assert.deepEqual(Buffer.from(await res.arrayBuffer()),mp4Fixture());pass('Byte ranges, full download, HEAD and invalid ranges');
    await check('/rentals/'+otherRental+'/video',403,{headers});await check(video,401,{headers:{Cookie:tokenCookie+'x'}});pass('Tampered or cross-rental playback rejected');
    const save=(value,rev=current.mediaRevision)=>({method:'PUT',headers:{...c,'Content-Type':'application/json'},body:JSON.stringify({mediaRevision:rev,positionSeconds:value})});
    await check(progress,400,save(-1));await check(progress,200,save(42));
    res=await check(access,200,{headers:c});assert.equal((await res.json()).data.positionSeconds,42);
    res=await check('/history',200,{headers:c});assert.equal((await res.json()).data.items[0].positionSeconds,42);
    res=await check('/history',200,{headers:o});assert.equal((await res.json()).data.items.length,0);pass('Saved resume and owner-only watch history');
    res=await check(media,200,upload(mp4Fixture(),a,current.mediaRevision));const replacement=(await res.json()).data;
    assert.notEqual(replacement.mediaRevision,current.mediaRevision);
    await check(video,409,{headers});await check(progress,409,save(43));
    res=await check(access,200,{headers:c});assert.equal((await res.json()).data.positionSeconds,0);
    const fresh={Cookie:res.headers.get('set-cookie').split(';')[0]};pass('Replacement invalidates old tickets and resets current progress');
    await Rental.updateOne({_id:rental},{$set:{endDate:new Date(Date.now()-1000)}});
    await check(video,403,{headers:fresh});await check(access,403,{headers:c});await check(progress,403,save(2,replacement.mediaRevision));pass('Expired rental refuses playback and progress');
    await Rental.updateOne({_id:rental},{$set:{endDate:end}});
    await Session.updateOne({_id:customerSession},{$set:{revokedAt:new Date(),revokedReason:'logout'}});
    await check(video,401,{headers:fresh});pass('Revoked session denies video');
    console.log('ALL '+count+' STREAMING INTEGRATION CHECKS PASSED');
  }finally{
    if(server){server.closeAllConnections();await new Promise(resolve=>server.close(resolve));}
    if(connected){
      await Progress.deleteMany({rental:{$in:[rental,otherRental]}});
      await MovieMedia.deleteOne({_id:movie});
      await Rental.deleteMany({_id:{$in:[rental,otherRental]}});
      await Movie.deleteOne({_id:movie});
      await Session.deleteMany({_id:{$in:[adminSession,customerSession,otherSession]}});
      await User.deleteMany({_id:{$in:[admin,customer,other]}});
    }
    await mongoose.disconnect();
    await fs.rm(root,{recursive:true,force:true});
  }
}
main().catch(error=>{console.error('Streaming integration failed:',error.message);process.exitCode=1;});
