'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),{once}=require('node:events'),crypto=require('node:crypto');
process.env.NODE_ENV='test';
process.env.JWT_ACCESS_SECRET=crypto.randomBytes(64).toString('hex');
process.env.PAYMENT_ENV='sandbox';process.env.OPAY_ENABLED='false';process.env.OPAY_PAYOUT_ENABLED='false';
const express=require('express');
const app=require('../app');
const {generalLimiter,accountWriteLimiter,skipGeneral}=require('../services/runtime/rateLimits');
async function local(application,fn){
 const server=application.listen(0,'127.0.0.1');await once(server,'listening');
 try{await fn('http://127.0.0.1:'+server.address().port);}
 finally{server.closeAllConnections();await new Promise(resolve=>server.close(resolve));}
}
test('API liveness, offline readiness, no-store and request IDs',async()=>local(app,async(base)=>{
 let r=await fetch(base+'/api/v1/health');assert.equal(r.status,200);assert.equal(r.headers.get('cache-control'),'no-store');assert.ok(r.headers.get('x-request-id'));assert.equal((await r.json()).success,true);
 r=await fetch(base+'/api/v1/ready');assert.equal(r.status,503);assert.equal((await r.json()).data.ready,false);
}));
test('CORS allowlist permits development origin and denies unknown origin',async()=>local(app,async(base)=>{
 const allowed='http://localhost:5173';
 let r=await fetch(base+'/api/v1/health',{headers:{Origin:allowed}});assert.equal(r.status,200);assert.equal(r.headers.get('access-control-allow-origin'),allowed);
 r=await fetch(base+'/api/v1/health',{headers:{Origin:'https://evil.example'}});assert.equal(r.status,403);assert.equal(r.headers.get('access-control-allow-origin'),null);
 r=await fetch(base+'/api/v1/health',{method:'OPTIONS',headers:{Origin:allowed,'Access-Control-Request-Method':'GET','Access-Control-Request-Headers':'authorization'}});assert.equal(r.status,204);
}));
test('bad JSON, oversized bodies and unknown paths never echo input',async()=>local(app,async(base)=>{
 let r=await fetch(base+'/api/v1/auth/login',{method:'POST',headers:{'Content-Type':'application/json'},body:'{"password":"sensitive"'});assert.equal(r.status,400);assert.equal((await r.json()).message,'Invalid JSON body');
 r=await fetch(base+'/api/v1/auth/login',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({q:'x'.repeat(15000)})});assert.equal(r.status,413);
 r=await fetch(base+'/api/v1/private-secret?token=secret');assert.equal(r.status,404);assert.equal((await r.json()).message,'Route not found');
 r=await fetch(base+'/api/v1/monitoring');assert.equal(r.status,401);
}));
test('general limit rejects excess calls; probes, webhooks and media range reads exempt',async()=>{
 const a=express();a.use(generalLimiter({max:2}));a.use((req,res)=>res.json({ok:true}));
 await local(a,async(base)=>{
  for(let i=0;i<2;i++)assert.equal((await fetch(base+'/api/v1/movies')).status,200);
  assert.equal((await fetch(base+'/api/v1/movies')).status,429);
  for(const path of ['/api/v1/health','/api/v1/ready','/api/v1/webhooks/opay','/api/v1/streaming/rentals/123456789012345678901234/video','/api/v1/images/posters/abc/def'])assert.equal((await fetch(base+path)).status,200,path);
  assert.equal(skipGeneral({method:'PUT',path:'/api/v1/images/me/avatar'}),false);
 });
});
test('account mutation limits are scoped to authenticated account; reads not counted',async()=>{
 const a=express();a.use((req,res,next)=>{req.user={_id:req.get('X-Test-User')};next();});a.use(accountWriteLimiter({test:false,max:1}));a.use((req,res)=>res.json({ok:true}));
 await local(a,async(base)=>{
  const send=(id,method)=>fetch(base+'/ops',{method,headers:{'X-Test-User':id}});
  assert.equal((await send('customer1','POST')).status,200);assert.equal((await send('customer1','POST')).status,429);
  assert.equal((await send('customer2','POST')).status,200);assert.equal((await send('customer1','GET')).status,200);
 });
});
