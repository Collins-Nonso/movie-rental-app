const express=require('express');
const Joi=require('joi');
const User=require('../models/User');
const {authenticate}=require('../middleware/authMiddleware');
const {authorize}=require('../middleware/roleMiddleware');
const validate=require('../middleware/validate');
const {MediaError}=require('../services/media/core');
const {CODE_TTL,COOLDOWN,createCode,codeHash,configured,sendVerification}=require('../services/emailChange');
const router=express.Router();
const member=[authenticate,authorize('admin','customer')];
const email=Joi.string().trim().lowercase().email({tlds:{allow:false}}).max(254).required();
const beginSchema=Joi.object({email,password:Joi.string().max(128).required()}).required();
const verifySchema=Joi.object({code:Joi.string().pattern(/^[A-Za-z0-9_-]{32}$/).required()}).required();
router.use((req,res,next)=>{res.set('Cache-Control','no-store');next();});
router.get('/status',...member,(req,res)=>res.json({success:true,data:{enabled:configured()}}));
router.post('/request',...member,validate(beginSchema),async(req,res)=>{
  if(!configured())throw new MediaError(503,'Email verification is not configured');
  const now=new Date(),id=req.user._id;
  // Rate-limit password checks AND outbound email requests atomically by account.
  const account=await User.findOneAndUpdate({_id:id,isActive:true,$or:[{emailChangeAttemptAt:{$exists:false}},{emailChangeAttemptAt:{$lte:new Date(+now-COOLDOWN)}}]},{$set:{emailChangeAttemptAt:now}},{returnDocument:'after'}).select('+password');
  if(!account)throw new MediaError(429,'Wait one minute before trying again');
  if(Buffer.byteLength(req.body.password,'utf8')>72||!await account.comparePassword(req.body.password))throw new MediaError(403,'Current password is incorrect');
  const email=req.body.email;
  if(email===account.email)throw new MediaError(400,'Enter a different email address');
  if(await User.exists({email}))throw new MediaError(409,'This email address cannot be used');
  const code=createCode(), tokenHash=codeHash(code);
  const pending={email,tokenHash,sessionId:String(req.session._id),expiresAt:new Date(+now+CODE_TTL),requestedAt:now};
  const stored=await User.updateOne({_id:id,isActive:true,email:account.email,password:account.password,emailChangeAttemptAt:now},{$set:{pendingEmailChange:pending}});
  if(stored.matchedCount!==1)throw new MediaError(409,'Account changed. Refresh and try again');
  try{await sendVerification(email,code);}
  catch(error){await User.updateOne({_id:id,'pendingEmailChange.tokenHash':tokenHash},{$unset:{pendingEmailChange:1}}).catch(()=>{});throw error;}
  res.json({success:true,data:{expiresAt:pending.expiresAt},message:'Verification code sent to your new email address'});
});
router.post('/verify',...member,validate(verifySchema),async(req,res)=>{
  const key={_id:req.user._id,isActive:true,'pendingEmailChange.tokenHash':codeHash(req.body.code),'pendingEmailChange.sessionId':String(req.session._id),'pendingEmailChange.expiresAt':{$gt:new Date()}};
  const pending=await User.findOne(key).select('+pendingEmailChange email');
  if(!pending?.pendingEmailChange)throw new MediaError(400,'Invalid or expired verification code');
  let updated;
  try{
    updated=await User.findOneAndUpdate({...key,email:pending.email},{$set:{email:pending.pendingEmailChange.email},$unset:{pendingEmailChange:1}},{returnDocument:'after',runValidators:true}).select('email');
  }catch(error){if(error.code===11000)throw new MediaError(409,'This email address cannot be used');throw error;}
  if(!updated)throw new MediaError(409,'Verification could not be confirmed. Refresh your account');
  res.json({success:true,data:{email:updated.email},message:'Email address verified and updated'});
});
router.use((error,req,res,next)=>{
  if(res.headersSent){res.destroy();return;}
  if(!(error instanceof MediaError))console.error('Email change failed:',error.name);
  res.status(error instanceof MediaError?error.status:500).json({success:false,message:error instanceof MediaError?error.message:'Email verification temporarily unavailable'});
});
module.exports=router;
