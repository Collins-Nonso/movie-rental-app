'use strict';
const fs=require('node:fs');
const DEV_ORIGINS=['http://localhost:5173','http://127.0.0.1:5173','http://localhost:5174','http://127.0.0.1:5174','http://localhost:4173','http://127.0.0.1:4173','http://localhost:5000','http://127.0.0.1:5000'];
const loopback=new Set(['localhost','127.0.0.1','[::1]']);
function origin(value){
  if(typeof value!=='string'||!value.trim())throw new Error('Invalid application origin');
  let url;try{url=new URL(value.trim());}catch{throw new Error('Invalid application origin');}
  if(!['http:','https:'].includes(url.protocol)||url.username||url.password||url.pathname!=='/'||url.search||url.hash)throw new Error('Application origin must contain only scheme, host and optional port');
  return url.origin;
}
function loadSecretFiles(env=process.env,read=fs.readFileSync){
  for(const name of ['MONGODB_URI','JWT_ACCESS_SECRET']){
    const file=env[name+'_FILE'];
    if(!file)continue;
    if(env[name])throw new Error('Conflicting secret configuration: '+name);
    let value;try{value=read(file,'utf8').trim();}catch{throw new Error('Unable to read configured secret: '+name);}
    if(!value||value.includes('\n')||value.includes('\r'))throw new Error('Invalid secret file: '+name);
    env[name]=value;
  }
}
function runtimeConfig(env=process.env){
  if(env.NODE_ENV&&!['development','test','production'].includes(env.NODE_ENV))throw new Error('Invalid NODE_ENV');
  const production=env.NODE_ENV==='production',test=env.NODE_ENV==='test';
  const mode=env.MOVIE_SHOP_DEPLOYMENT_MODE||(production?'':'development');
  if(!production&&['local-staging','cloud-demo','production'].includes(mode))throw new Error('Deployment mode requires NODE_ENV=production');
  if(production&&!['local-staging','cloud-demo','production'].includes(mode))throw new Error('Production deployment mode must be explicitly configured');
  const configured=env.MOVIE_SHOP_APP_ORIGIN?origin(env.MOVIE_SHOP_APP_ORIGIN):null;
  if(production){
    if(!configured)throw new Error('MOVIE_SHOP_APP_ORIGIN required');
    const parsed=new URL(configured);
    if(['production','cloud-demo'].includes(mode)&&(parsed.protocol!=='https:'||loopback.has(parsed.hostname)))throw new Error('Public production requires a non-loopback HTTPS origin');
    if(mode==='local-staging'&&!loopback.has(parsed.hostname))throw new Error('Local staging requires a loopback origin');
    if(!env.MONGODB_URI||!/^mongodb\+srv:\/\//.test(env.MONGODB_URI))throw new Error('An Atlas mongodb+srv connection secret is required');
    const options=new URLSearchParams(env.MONGODB_URI.split('?').slice(1).join('?'));
    for(const [name,value] of options){
      const k=name.toLowerCase(),v=value.toLowerCase();
      if((['tls','ssl'].includes(k)&&v!=='true')||(['tlsinsecure','tlsallowinvalidcertificates','tlsallowinvalidhostnames'].includes(k)&&v!=='false')||k==='dbname')throw new Error('Database URI contains an unsafe or overriding connection option');
    }
    if(mode==='local-staging'&&!/^mongodb(?:\+srv)?:\/\/[^/]+\/movie_shop_staging(?:_[a-z0-9_]+)?(?:\?|$)/.test(env.MONGODB_URI))throw new Error('Staging URI must explicitly select movie_shop_staging or movie_shop_staging_<suffix>');
    if(!/^[a-f0-9]{128}$/i.test(env.JWT_ACCESS_SECRET||'')||/^([a-f0-9]{2})\1{63}$/i.test(env.JWT_ACCESS_SECRET))throw new Error('Generate a fresh 128-character hexadecimal access secret');
    // Payment launch is a separate approval/test milestone. Never connect a live
    // or sandbox merchant from this deployment profile.
    if(env.OPAY_ENABLED==='true'||env.OPAY_PAYOUT_ENABLED==='true'||env.PAYMENT_ENV==='production'||['OPAY_MERCHANT_ID','OPAY_SECRET_KEY','OPAY_PUBLIC_KEY','OPAY_PAYOUT_MERCHANT_ID','OPAY_PAYOUT_PRIVATE_KEY_PATH'].some(k=>Boolean(env[k]?.trim())))throw new Error('Payment credentials and live payment mode are not allowed in this deployment readiness release');
    if(mode==='cloud-demo'&&!/^mongodb\+srv:\/\/[^/]+\/movie_shop_cloud_demo(?:_[a-z0-9_]+)?(?:\?|$)/.test(env.MONGODB_URI))throw new Error('Cloud demo URI must select an isolated movie_shop_cloud_demo database');
    if(['local-staging','cloud-demo'].includes(mode)&&env.RESEND_API_KEY)throw new Error('External email delivery is disabled for preview deployments');
  }
  const trust=env.MOVIE_SHOP_TRUST_PROXY_HOPS||'0';
  if(!['0','1'].includes(trust))throw new Error('Trust proxy hops must be 0 or 1');
  if(mode==='cloud-demo'&&trust!=='1')throw new Error('Cloud demo requires the single trusted edge proxy');
  const origins=new Set(production?[configured]:[...DEV_ORIGINS,...(configured?[configured]:[])]);
  if(!production&&env.MOVIE_SHOP_DEV_ORIGINS)for(const v of env.MOVIE_SHOP_DEV_ORIGINS.split(','))origins.add(origin(v));
  const port=Number(env.PORT||5000);
  if(!Number.isSafeInteger(port)||port<1||port>65535)throw new Error('Invalid PORT');
  return {production,test,mode,origins,trustProxy:Number(trust),port};
}
module.exports={runtimeConfig,loadSecretFiles,origin,DEV_ORIGINS};
