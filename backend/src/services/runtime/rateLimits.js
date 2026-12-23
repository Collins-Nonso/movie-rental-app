'use strict';
const {rateLimit}=require('express-rate-limit');
const {category}=require('./monitoring');
const isRead=req=>['GET','HEAD','OPTIONS'].includes(req.method);
function skipGeneral(req){
  const group=category(req.path);
  return req.method==='OPTIONS'||['health','ready','webhooks'].includes(group)||
    (['GET','HEAD'].includes(req.method)&&(/^\/api\/v1\/streaming\/rentals\/[a-f0-9]{24}\/video\/?$/i.test(req.path)||group==='images'));
}
function generalLimiter({test=false,max=600}={}){
  return rateLimit({windowMs:60000,limit:max,standardHeaders:'draft-7',legacyHeaders:false,
    skip:req=>test||skipGeneral(req),message:{success:false,message:'Too many requests. Try again shortly.'}});
}
function accountWriteLimiter({test=process.env.NODE_ENV==='test',max=60}={}){
  return rateLimit({windowMs:60000,limit:max,standardHeaders:'draft-7',legacyHeaders:false,
    keyGenerator:req=>String(req.user._id),skip:req=>test||isRead(req),
    message:{success:false,message:'Too many account changes. Try again shortly.'}});
}
module.exports={generalLimiter,accountWriteLimiter,skipGeneral};
