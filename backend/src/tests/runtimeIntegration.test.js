'use strict';
const assert=require('node:assert/strict'),crypto=require('node:crypto'),{once}=require('node:events');
if(process.env.MOVIE_SHOP_RUNTIME_TEST_CONFIRMED!=='TEST'||!process.env.MONGODB_URI)throw new Error('Run Test-Lessons67-69.ps1 with isolated .env.test');
process.env.NODE_ENV='test';require('node:dns').setServers(['8.8.8.8','8.8.4.4']);
const mongoose=require('mongoose'),connect=require('../config/database'),User=require('../models/User'),Session=require('../models/Session'),{generateAccessToken}=require('../utils/tokenUtils');
async function main(){
 const [customer,admin,cs,as]=Array.from({length:4},()=>new mongoose.Types.ObjectId());
 let server,connected=false;
 try{
  await connect();connected=true;await Promise.all([User.init(),Session.init()]);
  for(const [id,role] of [[customer,'customer'],[admin,'admin']])await User.create({_id:id,firstName:'Runtime',lastName:'Fixture',email:String(id)+'@example.test',password:crypto.randomBytes(24).toString('hex'),role});
  for(const [id,user] of [[cs,customer],[as,admin]])await Session.create({_id:id,user,refreshTokenHash:crypto.randomBytes(32).toString('hex'),expiresAt:new Date(Date.now()+3600000)});
  const app=require('../app');server=app.listen(0,'127.0.0.1');await once(server,'listening');
  const base='http://127.0.0.1:'+server.address().port+'/api/v1';
  let r=await fetch(base+'/ready');assert.equal(r.status,200);assert.equal((await r.json()).data.ready,true);console.log('PASS: Database readiness online');
  const token=(id,role,sid)=>'Bearer '+generateAccessToken({_id:id,role},String(sid));
  r=await fetch(base+'/monitoring',{headers:{Authorization:token(customer,'customer',cs)}});assert.equal(r.status,403);
  r=await fetch(base+'/monitoring');assert.equal(r.status,401);console.log('PASS: Monitoring requires administrator authorization');
  r=await fetch(base+'/monitoring',{headers:{Authorization:token(admin,'admin',as)}});assert.equal(r.status,200);assert.equal(r.headers.get('cache-control'),'no-store');const data=(await r.json()).data;assert.equal(data.ready,true);assert.ok(data.requests>=3);assert.ok(!JSON.stringify(data).includes(String(customer)));assert.ok(!JSON.stringify(data).includes(String(admin)));console.log('PASS: Metrics omit account identifiers and confidential configuration');
  app.locals.readiness.drain();r=await fetch(base+'/ready');assert.equal(r.status,503);r=await fetch(base+'/health');assert.equal(r.status,200);console.log('PASS: Draining rejects readiness, preserves liveness');
  console.log('ALL 4 RUNTIME INTEGRATION CHECKS PASSED');
 }finally{
  if(server){server.closeAllConnections();await new Promise(resolve=>server.close(resolve));}
  if(connected){await Session.deleteMany({_id:{$in:[cs,as]}});await User.deleteMany({_id:{$in:[customer,admin]}});}await mongoose.disconnect();
 }
}
main().catch(err=>{console.error('Runtime integration failed:',err.message);process.exitCode=1;});
