'use strict';
const express=require('express'), mongoose=require('mongoose');
const {authenticate}=require('../middleware/authMiddleware');
const {authorize}=require('../middleware/roleMiddleware');
const Movie=require('../models/Movie'),Rental=require('../models/Rental'),Transaction=require('../models/Transaction');
const Preference=require('../models/MoviePreference'),Review=require('../models/MovieReview'),Receipt=require('../models/NotificationReceipt');
const {objectId,preferenceInput,reviewInput,readInput,buildFeed,visibleMovie,movieFields}=require('../services/engagement/core');
const Announcement=require('../models/AppAnnouncement');
const {readSettings}=require('../services/operations/settings');
const {announcementEvent}=require('../services/operations/core');
const router=express.Router();
const {accountWriteLimiter}=require('../services/runtime/rateLimits');
router.use(authenticate,authorize('customer'),accountWriteLimiter());
router.use((req,res,next)=>{res.set('Cache-Control','no-store');next();});
const fail=(res,status,message)=>res.status(status).json({success:false,message});
const ok=(res,data)=>res.json({success:true,data});
const wrap=fn=>async(req,res)=>{
  try{await fn(req,res);}
  catch(err){console.error('Engagement request failed:',err.name);return fail(res,500,'Unable to complete engagement request');}
};
router.param('id',(req,res,next,id)=>objectId(id)?next():fail(res,400,'Invalid movie ID'));
const pair=(u,m)=>String(u)+':'+String(m).toLowerCase();
const rentalEligibility=(user,movie)=>({user,movie,status:{$in:['active','expired']},startDate:{$ne:null,$lte:new Date()},endDate:{$ne:null},$expr:{$gt:['$endDate','$startDate']}});
const available=id=>Movie.exists({_id:id,...visibleMovie});
const flags=p=>({favourite:!!p?.favourite,watchlist:!!p?.watchlist});
async function atomicSet(Model,id,fields,insert,defaults=true){
  const update={$set:fields,$setOnInsert:insert};
  const options={new:true,upsert:true,runValidators:true,setDefaultsOnInsert:defaults};
  try{return await Model.findOneAndUpdate({_id:id},update,options).lean();}
  catch(error){if(error.code!==11000)throw error;return Model.findOneAndUpdate({_id:id},update,{...options,upsert:false}).lean();}
}
router.get('/preferences',wrap(async(req,res)=>{
  const kind=req.query.kind;
  if(!['favourite','watchlist'].includes(kind))return fail(res,400,'Invalid list type');
  const page=Number(req.query.page||1);
  if(!Number.isSafeInteger(page)||page<1||page>1000)return fail(res,400,'Invalid page');
  const pipeline=[
    {$match:{user:req.user._id,[kind]:true}},
    {$sort:{updatedAt:-1,_id:1}},
    {$lookup:{from:Movie.collection.name,localField:'movie',foreignField:'_id',pipeline:[{$match:visibleMovie},{$project:Object.fromEntries(movieFields.split(' ').map(field=>[field,1]))}],as:'record'}},
    {$unwind:'$record'},
    {$skip:(page-1)*24},{$limit:25},{$replaceWith:'$record'}
  ];
  const items=await Preference.aggregate(pipeline);
  ok(res,{items:items.slice(0,24),page,hasNext:items.length>24});
}));
router.get('/movies/:id',wrap(async(req,res)=>{
  if(!await available(req.params.id))return fail(res,404,'Movie not found');
  const movie=new mongoose.Types.ObjectId(req.params.id);
  const [preference,own,eligible,aggregate,reviews,settings]=await Promise.all([
    Preference.findById(pair(req.user._id,movie)).lean(),
    Review.findOne({_id:pair(req.user._id,movie),removedByOwner:{$ne:true}}).select('rating comment hidden -_id').lean(),
    Rental.exists(rentalEligibility(req.user._id,movie)),
    Review.aggregate([{$match:{movie,hidden:{$ne:true},removedByOwner:{$ne:true}}},{$group:{_id:null,average:{$avg:'$rating'},count:{$sum:1}}}]),
    Review.find({movie,hidden:{$ne:true},removedByOwner:{$ne:true}}).select('rating comment updatedAt -_id').sort({updatedAt:-1,_id:1}).limit(20).lean(),
    readSettings()
  ]);
  ok(res,{preferences:flags(preference),ownReview:own||null,canReview:!!eligible&&settings.reviewsEnabled,reviewsEnabled:settings.reviewsEnabled,average:aggregate[0]?.average??null,count:aggregate[0]?.count??0,reviews});
}));
router.put('/movies/:id/preference',wrap(async(req,res)=>{
  if(!preferenceInput(req.body))return fail(res,400,'Provide favourite or watchlist and a boolean enabled value');
  const {kind,enabled}=req.body;
  if(enabled&&!await available(req.params.id))return fail(res,404,'Movie not found');
  const user=req.user._id,movie=new mongoose.Types.ObjectId(req.params.id),id=pair(user,movie);
  if(!enabled){const state=await Preference.findByIdAndUpdate(id,{$set:{[kind]:false}},{new:true}).lean();return ok(res,flags(state));}
  const state=await atomicSet(Preference,id,{[kind]:true},{user,movie},false);
  ok(res,flags(state));
}));
router.put('/movies/:id/review',wrap(async(req,res)=>{
  if(!(await readSettings()).reviewsEnabled)return fail(res,403,'Review submissions are currently paused');
  if(!reviewInput(req.body))return fail(res,400,'Rating must be 1–5 and comment at most 500 characters');
  if(!await available(req.params.id))return fail(res,404,'Movie not found');
  const user=req.user._id,movie=new mongoose.Types.ObjectId(req.params.id);
  if(!await Rental.exists(rentalEligibility(user,movie)))return fail(res,403,'Only verified renters can review this movie');
  const filter={_id:pair(user,movie)},update={$set:{rating:req.body.rating,comment:req.body.comment.trim(),removedByOwner:false},$setOnInsert:{user,movie},$inc:{moderationRevision:1}};
  try{await Review.findOneAndUpdate(filter,update,{upsert:true,runValidators:true,setDefaultsOnInsert:false});}
  catch(err){if(err.code!==11000)throw err;await Review.updateOne(filter,update,{runValidators:true});}
  ok(res,{saved:true});
}));
router.delete('/movies/:id/review',wrap(async(req,res)=>{
  const filter={_id:pair(req.user._id,req.params.id),user:req.user._id};
  // Preserve hidden moderation state without retaining deleted review text.
  await Review.updateOne(filter,{$set:{removedByOwner:true,comment:''},$inc:{moderationRevision:1}});
  await Review.deleteOne({...filter,removedByOwner:true,hidden:{$ne:true}});
  ok(res,{removed:true});
}));
async function feed(user){
  const now=new Date();
  const [rentals,transactions,announcements]=await Promise.all([
    Rental.find({user}).select('movieTitle status startDate endDate updatedAt').sort({createdAt:-1}).limit(50).lean(),
    Transaction.find({user,type:{$in:['deposit','withdrawal','refund']},status:{$in:['successful','failed','reversed','cancelled','closed']}}).select('type status updatedAt').sort({updatedAt:-1}).limit(50).lean(),
    Announcement.find({archivedAt:null,createdAt:{$lte:now},expiresAt:{$gt:now},$or:[{audience:'all'},{audience:'customer',customer:user}]}).select('title message createdAt').sort({createdAt:-1}).limit(30).lean()
  ]);
  const events=[...buildFeed(rentals,transactions,now),...announcements.map(announcementEvent)].sort((a,b)=>new Date(b.at)-new Date(a.at)||a.key.localeCompare(b.key)).slice(0,30);
  const read=new Set((await Receipt.find({user,key:{$in:events.map(x=>x.key)}}).select('key -_id').lean()).map(r=>r.key));
  return {items:events.map(x=>({...x,read:read.has(x.key)})),unreadCount:events.filter(x=>!read.has(x.key)).length};
}
router.get('/notifications',wrap(async(req,res)=>ok(res,await feed(req.user._id))));
router.put('/notifications/read',wrap(async(req,res)=>{
  if(!readInput(req.body))return fail(res,400,'Select up to 30 notifications');
  const user=req.user._id,current=await feed(user),allowed=new Set(current.items.map(x=>x.key));
  const keys=[...new Set(req.body.keys)];
  if(keys.some(key=>!allowed.has(key)))return fail(res,404,'Notification no longer available');
  await Promise.all(keys.map(key=>Receipt.updateOne({_id:String(user)+':'+key},{$setOnInsert:{user,key,readAt:new Date()}},{upsert:true}).catch(err=>{if(err.code!==11000)throw err;})));
  ok(res,await feed(user));
}));
module.exports=router;
