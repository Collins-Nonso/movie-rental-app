'use strict';
const assert=require('node:assert/strict'),crypto=require('node:crypto');
const {once}=require('node:events');
const mongoose=require('mongoose');
const connect=require('../config/database');
const User=require('../models/User'),Session=require('../models/Session'),Movie=require('../models/Movie');
const {generateAccessToken}=require('../utils/tokenUtils');
const {setServers}=require('node:dns');setServers(['8.8.8.8','8.8.4.4']);
const png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jpL8AAAAASUVORK5CYII=','base64');
async function main(){
  if(process.env.MOVIE_SHOP_MEDIA_ACCOUNT_TEST_CONFIRMED!=='TEST'||!process.env.MONGODB_URI)throw new Error('Use Test-MediaAccount.ps1 against the isolated .env.test database');
  process.env.NODE_ENV='test';
  const [admin,customer,other,as,cs,os,cs2,movie]=Array.from({length:8},()=>new mongoose.Types.ObjectId());
  const password=crypto.randomBytes(24).toString('hex');
  const currentEmail=String(customer)+'@example.test',newEmail=String(customer)+'-new@example.test';
  let server,connected=false,delivery,count=0;
  const pass=name=>{console.log('PASS: '+name);count++;};
  try{
    // Inject test-only delivery stub before routes are imported. No external emails are sent.
    const emailService=require('../services/emailChange');
    emailService.configured=()=>true;
    emailService.sendVerification=async(email,code)=>{delivery={email,code};};
    await connect();connected=true;
    await Promise.all([User.init(),Session.init(),Movie.init()]);
    for(const [id,role] of [[admin,'admin'],[customer,'customer'],[other,'customer']])
      await User.create({_id:id,firstName:'Media',lastName:'Fixture',email:String(id)+'@example.test',password,role});
    for(const [id,user] of [[as,admin],[cs,customer],[os,other],[cs2,customer]])
      await Session.create({_id:id,user,refreshTokenHash:crypto.randomBytes(32).toString('hex'),expiresAt:new Date(Date.now()+3600000)});
    await Movie.create({_id:movie,title:'Image fixture',description:'Test',genres:['Drama','Action'],releaseYear:2025,durationMinutes:1,rentalPriceKobo:0,rentalDurationHours:1,isPublished:false});
    const app=require('../app');server=app.listen(0,'127.0.0.1');await once(server,'listening');
    const base='http://127.0.0.1:'+server.address().port+'/api/v1';
    const auth=(id,role,sid)=>({Authorization:'Bearer '+generateAccessToken({_id:id,role},String(sid))});
    const a=auth(admin,'admin',as),c=auth(customer,'customer',cs),o=auth(other,'customer',os),c2=auth(customer,'customer',cs2);
    async function check(url,status,opts){const res=await fetch(base+url,opts);assert.equal(res.status,status,url);return res;}
    const json=(method,headers,body)=>({method,headers:{...headers,'Content-Type':'application/json'},body:JSON.stringify(body)});
    const upload=headers=>({method:'PUT',headers:{...headers,'Content-Type':'image/png'},body:png});
    const poster='/images/admin/movies/'+movie+'/poster';
    await check(poster,401,upload({}));await check(poster,403,upload(c));pass('Poster writes require administrator authorization');
    let response=await check(poster,200,upload(a));
    const revision=(await response.json()).data.revision;
    const publicUrl='/images/posters/'+movie+'/'+revision;
    await check(publicUrl,404);response=await check(poster,200,{headers:a});assert.deepEqual(Buffer.from(await response.arrayBuffer()),png);
    await Movie.updateOne({_id:movie},{$set:{isPublished:true}});
    response=await check(publicUrl,200);assert.equal(response.headers.get('content-type'),'image/png');assert.deepEqual(Buffer.from(await response.arrayBuffer()),png);pass('Draft poster private; published poster served with safe MIME');
    response=await check('/movies/'+movie,200);const record=(await response.json()).data;assert.equal(record.posterRevision,revision);assert.equal(record.posterImage,undefined);assert.equal(record.posterMime,undefined);pass('Catalogue omits image bytes');
    response=await check(poster,200,upload(a));const replacement=(await response.json()).data.revision;assert.notEqual(replacement,revision);await check(publicUrl,404);
    await check(poster,200,{method:'DELETE',headers:a});await check('/images/posters/'+movie+'/'+replacement,404);pass('Poster replacement invalidates old revision and removal works');
    const avatar='/images/me/avatar';
    response=await check(avatar,200,upload(c));assert.ok((await response.json()).data.revision);
    response=await check(avatar,200,{headers:c});assert.deepEqual(Buffer.from(await response.arrayBuffer()),png);
    await check(avatar,404,{headers:o});await check(avatar,401);response=await check('/auth/me',200,{headers:c});assert.ok((await response.json()).data.avatarRevision);
    await check(avatar,200,upload(a));await check(avatar,200,{method:'DELETE',headers:a});await check(avatar,404,{headers:a});
    await check(avatar,200,{method:'DELETE',headers:c});await check(avatar,404,{headers:c});pass('Own-avatar upload/read/removal for customer and admin');
    await check('/users/me',200,json('PATCH',c,{firstName:'Updated',lastName:'Customer'}));
    await check('/users/me',200,json('PATCH',a,{firstName:'Updated'}));
    await check('/users/me',400,json('PATCH',c,{email:newEmail}));await check('/users/me',400,json('PATCH',c,{role:'admin'}));pass('Names editable for both roles, protected email/role cannot be patched');
    await check('/movies/'+movie,400,json('PATCH',a,{trailerUrl:'javascript:alert(1)'}));
    await check('/movies/'+movie,200,json('PATCH',a,{trailerUrl:'https://youtu.be/abcdefghijk',genres:['Drama','Action']}));pass('Trailer allowlist and multiple genres saved');
    const req='/account/email/request',verify='/account/email/verify';
    await check(req,403,json('POST',c,{email:newEmail,password:'wrong-password'}));assert.equal(delivery,undefined);
    await check(req,429,json('POST',c,{email:newEmail,password}));
    await User.updateOne({_id:customer},{$unset:{emailChangeAttemptAt:1}});
    response=await check(req,200,json('POST',c,{email:newEmail,password}));const body=await response.json();
    assert.equal(delivery.email,newEmail);assert.ok(!JSON.stringify(body).includes(delivery.code));
    assert.equal((await User.findById(customer).select('email')).email,currentEmail);pass('Password re-auth, cooldown and email not changed until verified');
    await check(verify,400,json('POST',c2,{code:delivery.code}));
    await check(verify,400,json('POST',o,{code:delivery.code}));
    await check(verify,400,json('POST',c,{code:'a'.repeat(32)}));
    await check(verify,200,json('POST',c,{code:delivery.code}));
    assert.equal((await User.findById(customer).select('email')).email,newEmail);
    await check(verify,400,json('POST',c,{code:delivery.code}));pass('Verification bound to original session, hashed code, single use');
    console.log('ALL '+count+' MEDIA AND ACCOUNT INTEGRATION CHECKS PASSED');
  }finally{
    if(server){server.closeAllConnections();await new Promise(resolve=>server.close(resolve));}
    if(connected){await Movie.deleteOne({_id:movie});await Session.deleteMany({_id:{$in:[as,cs,os,cs2]}});await User.deleteMany({_id:{$in:[admin,customer,other]}});}
    await mongoose.disconnect();
  }
}
main().catch(error=>{console.error('Media/account integration failed:',error.message);process.exitCode=1;});
