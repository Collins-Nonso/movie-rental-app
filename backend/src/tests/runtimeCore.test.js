'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),crypto=require('node:crypto'),{EventEmitter}=require('node:events');
const {runtimeConfig,loadSecretFiles,origin}=require('../services/runtime/config');
const {createMonitor,createReadiness,category,publicError}=require('../services/runtime/monitoring');
const staging={NODE_ENV:'production',MOVIE_SHOP_DEPLOYMENT_MODE:'local-staging',MOVIE_SHOP_APP_ORIGIN:'http://localhost:8080',MONGODB_URI:'mongodb+srv://example.test/movie_shop_staging',JWT_ACCESS_SECRET:crypto.randomBytes(64).toString('hex')};
test('known development origins and untrusted proxy defaults',()=>{
 const cfg=runtimeConfig({});assert.ok(cfg.origins.has('http://localhost:5173'));assert.equal(cfg.trustProxy,0);assert.ok(!cfg.origins.has('https://evil.example'));assert.throws(()=>runtimeConfig({MOVIE_SHOP_TRUST_PROXY_HOPS:'true'}));assert.throws(()=>runtimeConfig({PORT:'0'}));assert.throws(()=>runtimeConfig({NODE_ENV:'prod'}));assert.throws(()=>runtimeConfig({MOVIE_SHOP_DEPLOYMENT_MODE:'production'}));
});
test('origins are exact, contain no credentials, path or query',()=>{
 assert.equal(origin('https://shop.example.test/'),'https://shop.example.test');
 for(const v of ['*','null','ftp://example.test','https://a:b@example.test','https://example.test/path','https://example.test/?q=1'])assert.throws(()=>origin(v));
});
test('production staging fails closed and only trusts explicit origin',()=>{
 const cfg=runtimeConfig({...staging,MOVIE_SHOP_TRUST_PROXY_HOPS:'1'});assert.deepEqual([...cfg.origins],['http://localhost:8080']);assert.equal(cfg.trustProxy,1);
 assert.throws(()=>runtimeConfig({NODE_ENV:'production'}));assert.throws(()=>runtimeConfig({...staging,MOVIE_SHOP_APP_ORIGIN:'http://evil.example'}));assert.throws(()=>runtimeConfig({...staging,MONGODB_URI:'mongodb+srv://example.test/movie_shop_live'}));assert.throws(()=>runtimeConfig({...staging,JWT_ACCESS_SECRET:'a'.repeat(128)}));
});
test('public production requires HTTPS and rejects payment activation and credentials',()=>{
 const env={...staging,MOVIE_SHOP_DEPLOYMENT_MODE:'production',MOVIE_SHOP_APP_ORIGIN:'https://shop.example.test'};assert.equal(runtimeConfig(env).mode,'production');assert.throws(()=>runtimeConfig({...env,MOVIE_SHOP_APP_ORIGIN:'http://shop.example.test'}));assert.throws(()=>runtimeConfig({...env,OPAY_ENABLED:'true'}));assert.throws(()=>runtimeConfig({...env,MONGODB_URI:env.MONGODB_URI+'?tls=false'}));assert.throws(()=>runtimeConfig({...env,MONGODB_URI:env.MONGODB_URI+'?tlsAllowInvalidCertificates=true'}));assert.throws(()=>runtimeConfig({...env,OPAY_PAYOUT_ENABLED:'true'}));assert.throws(()=>runtimeConfig({...env,PAYMENT_ENV:'production'}));assert.throws(()=>runtimeConfig({...env,OPAY_PAYOUT_MERCHANT_ID:'example'}));assert.throws(()=>runtimeConfig({...staging,RESEND_API_KEY:'example'}));
});
test('file secrets are loaded once, conflicts fail without disclosing contents',()=>{
 const env={MONGODB_URI_FILE:'/secret/uri',JWT_ACCESS_SECRET_FILE:'/secret/jwt'};
 loadSecretFiles(env,(p)=>p.endsWith('uri')?' mongodb://example/staging\n':' abc\n');assert.equal(env.MONGODB_URI,'mongodb://example/staging');assert.equal(env.JWT_ACCESS_SECRET,'abc');assert.throws(()=>loadSecretFiles(env),/Conflicting secret/);assert.throws(()=>loadSecretFiles({MONGODB_URI_FILE:'/secret'},()=>{throw Error('secret value');}),e=>!e.message.includes('secret value'));
});
test('monitor counts finished and aborted requests without raw URLs or credentials',()=>{
 let time=0,entries=[];const monitor=createMonitor({write:e=>entries.push(e),clock:()=>time,now:()=>1000});
 const req={path:'/api/v1/payments/sensitive-reference',method:'GET',headers:{authorization:'Bearer secret'},query:{secret:'private'}};
 const res=new EventEmitter();res.setHeader=()=>{};res.statusCode=503;res.writableFinished=true;
 monitor.middleware(req,res,()=>{});assert.equal(monitor.snapshot().inFlight,1);time=15;res.emit('finish');res.emit('close');
 assert.equal(monitor.snapshot().requests,1);assert.equal(monitor.snapshot().statusClasses['5xx'],1);assert.equal(monitor.snapshot().averageDurationMs,15);assert.equal(entries[0].group,'payments');assert.ok(!JSON.stringify(entries).includes('sensitive-reference'));assert.ok(!JSON.stringify(entries).includes('Bearer'));
 const dropped=new EventEmitter();dropped.setHeader=()=>{};dropped.writableFinished=false;monitor.middleware({path:'/unknown/private',method:'GET'},dropped,()=>{});dropped.emit('close');assert.equal(monitor.snapshot().aborted,1);assert.equal(category('/unknown/private'),'other');
});
test('readiness refuses offline and draining state and deduplicates concurrent ping',async()=>{
 let state=0,pings=0;const r=createReadiness({state:()=>state,ping:async()=>{pings++;},timeoutMs:30});
 assert.equal(await r.ready(),false);state=1;assert.deepEqual(await Promise.all([r.ready(),r.ready()]),[true,true]);assert.equal(pings,1);r.drain();assert.equal(await r.ready(),false);
});
test('readiness timeouts fail closed without starting another hung probe',async()=>{
 let count=0,resolve;const r=createReadiness({state:()=>1,ping:()=>{count++;return new Promise(r=>resolve=r);},timeoutMs:10});assert.equal(await r.ready(),false);assert.equal(await r.ready(),false);assert.equal(count,1);resolve();await new Promise(r=>setImmediate(r));
});
test('central error mapping hides internal payload and parser input',()=>{
 assert.deepEqual(publicError(new Error('mongodb://user:secret@host')),{status:500,message:'Internal Server Error'});
 assert.deepEqual(publicError({status:400,type:'entity.parse.failed',message:'raw password'}),{status:400,message:'Invalid JSON body'});
 assert.deepEqual(publicError({status:413,message:'raw'}),{status:413,message:'Request body too large'});
 assert.deepEqual(publicError({statusCode:409,message:'Record changed'}),{status:409,message:'Record changed'});
});

test('cloud demo requires HTTPS, isolated database, trusted edge, disabled payments and email',()=>{
 const env={...staging,MOVIE_SHOP_DEPLOYMENT_MODE:'cloud-demo',MOVIE_SHOP_APP_ORIGIN:'https://demo.duckdns.org',MOVIE_SHOP_TRUST_PROXY_HOPS:'1',MONGODB_URI:'mongodb+srv://example.test/movie_shop_cloud_demo'};
 assert.equal(runtimeConfig(env).mode,'cloud-demo');assert.deepEqual([...runtimeConfig(env).origins],['https://demo.duckdns.org']);
 for(const override of [{NODE_ENV:'development'},{MOVIE_SHOP_APP_ORIGIN:'http://demo.duckdns.org'},{MOVIE_SHOP_APP_ORIGIN:'https://localhost'},{MOVIE_SHOP_TRUST_PROXY_HOPS:'0'},{MONGODB_URI:'mongodb+srv://example.test/movie_shop_staging'},{MONGODB_URI:env.MONGODB_URI+'?tls=false'},{OPAY_ENABLED:'true'},{OPAY_PAYOUT_ENABLED:'true'},{RESEND_API_KEY:'example'}])assert.throws(()=>runtimeConfig({...env,...override}));
});
