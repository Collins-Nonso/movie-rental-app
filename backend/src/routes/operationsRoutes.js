'use strict';
const express=require('express');
const {authenticate}=require('../middleware/authMiddleware'),{authorize}=require('../middleware/roleMiddleware');
const Settings=require('../models/AppSetting'),Announcement=require('../models/AppAnnouncement'),Ticket=require('../models/SupportTicket'),Review=require('../models/MovieReview'),User=require('../models/User');
const {key,readSettings}=require('../services/operations/settings');
const c=require('../services/operations/core');
const router=express.Router();
const {accountWriteLimiter}=require('../services/runtime/rateLimits');
const admin=authorize('admin'),customer=authorize('customer');
router.use(authenticate,accountWriteLimiter(),(req,res,next)=>{res.set('Cache-Control','no-store');next();});
const ok=(res,data,status=200)=>res.status(status).json({success:true,data});
const fail=(res,status,message)=>res.status(status).json({success:false,message});
const wrap=fn=>async(req,res)=>{try{await fn(req,res);}catch(err){console.error('Operations request failed:',err.name);fail(res,500,'Unable to complete request');}};
const conflict=res=>fail(res,409,'Record changed or action unavailable. Refresh before retrying.');
router.param('id',(req,res,next,id)=>c.id(id)?next():fail(res,400,'Invalid record ID'));
router.param('reviewId',(req,res,next,id)=>c.reviewPair(id)?next():fail(res,400,'Invalid review ID'));
async function paged(Model,filter,page,fields,populate){
  let query=Model.find(filter).select(fields).sort({updatedAt:-1,_id:1}).skip((page-1)*20).limit(21);
  if(populate)query=query.populate(populate);
  const rows=await query.lean();
  return {items:rows.slice(0,20),page,hasNext:rows.length>20};
}
router.get('/settings',authorize('customer','admin'),wrap(async(req,res)=>ok(res,await readSettings())));
router.put('/admin/settings',admin,wrap(async(req,res)=>{
  const b=req.body;if(!c.settingsInput(b))return fail(res,400,'Invalid settings or missing reason');
  const fields={supportEmail:b.supportEmail.trim(),supportHours:b.supportHours.trim(),supportEnabled:b.supportEnabled,reviewsEnabled:b.reviewsEnabled,updatedBy:req.user._id,reason:b.reason.trim()};
  let saved;
  try{saved=await Settings.findOneAndUpdate({_id:key,revision:b.revision},{$set:fields,$inc:{revision:1}},{new:true,upsert:b.revision===0,runValidators:true,setDefaultsOnInsert:false}).lean();}
  catch(err){if(err.code===11000)return conflict(res);throw err;}
  if(!saved)return conflict(res);
  ok(res,await readSettings());
}));
router.get('/admin/announcements',admin,wrap(async(req,res)=>{
  const page=c.pageNumber(req.query.page);if(!page)return fail(res,400,'Invalid page');
  ok(res,await paged(Announcement,{},page,'title message audience customer expiresAt archivedAt archiveReason createdAt updatedAt'));
}));
router.post('/admin/announcements',admin,wrap(async(req,res)=>{
  const b=req.body;if(!c.announcementInput(b))return fail(res,400,'Invalid announcement');
  if(b.audience==='customer'&&!await User.exists({_id:b.customerId,role:'customer',isActive:true}))return fail(res,404,'Active customer not found');
  const fields={_id:b.requestId,title:b.title.trim(),message:b.message.trim(),audience:b.audience,customer:b.customerId,createdBy:req.user._id,durationDays:b.durationDays,expiresAt:new Date(Date.now()+b.durationDays*86400000)};
  let record;
  try{record=await Announcement.create(fields);}
  catch(err){
    if(err.code!==11000)throw err;
    record=await Announcement.findOne({_id:b.requestId,createdBy:req.user._id}).lean();
    if(!record||record.title!==fields.title||record.message!==fields.message||record.audience!==fields.audience||String(record.customer)!==String(fields.customer)||record.durationDays!==fields.durationDays)return conflict(res);
  }
  ok(res,{id:record._id},201);
}));
router.put('/admin/announcements/:id/archive',admin,wrap(async(req,res)=>{
  if(!c.exact(req.body,['reason'])||!c.reason(req.body.reason))return fail(res,400,'Archive reason required');
  const record=await Announcement.findOneAndUpdate({_id:req.params.id,archivedAt:null},{$set:{archivedAt:new Date(),archivedBy:req.user._id,archiveReason:req.body.reason.trim()}},{new:true}).lean();
  if(!record)return conflict(res);ok(res,{archived:true});
}));
router.get('/admin/reviews',admin,wrap(async(req,res)=>{
  const page=c.pageNumber(req.query.page),state=req.query.state||'all';
  if(!page||!['all','visible','hidden'].includes(state))return fail(res,400,'Invalid review filter');
  const filter=state==='hidden'?{hidden:true}:state==='visible'?{hidden:{$ne:true}}:{};
  ok(res,await paged(Review,{...filter,removedByOwner:{$ne:true}},page,'movie rating comment hidden moderationRevision moderationReason updatedAt',{path:'movie',select:'title'}));
}));
router.put('/admin/reviews/:reviewId/moderation',admin,wrap(async(req,res)=>{
  const b=req.body;if(!c.moderationInput(b))return fail(res,400,'Invalid moderation request');
  const revisionFilter=b.revision===0?{$or:[{moderationRevision:0},{moderationRevision:{$exists:false}}]}:{moderationRevision:b.revision};
  const record=await Review.findOneAndUpdate({_id:req.params.reviewId,removedByOwner:{$ne:true},...revisionFilter},{$set:{hidden:b.hidden,moderationReason:b.reason.trim(),moderatedBy:req.user._id,moderatedAt:new Date()},$inc:{moderationRevision:1}},{new:true,runValidators:true}).lean();
  if(!record)return conflict(res);ok(res,{hidden:record.hidden,revision:record.moderationRevision});
}));
function ticketResponse(t,adminView=false){
  const result={_id:t._id,subject:t.subject,category:t.category,status:t.status,revision:t.revision,createdAt:t.createdAt,updatedAt:t.updatedAt,
    messages:(t.messages||[]).map(m=>({role:m.role,text:m.text,at:m.at}))};
  if(adminView){result.user=t.user;result.statusReason=t.statusReason||'';}
  return result;
}
router.get('/tickets',customer,wrap(async(req,res)=>{
  const page=c.pageNumber(req.query.page);if(!page)return fail(res,400,'Invalid page');
  ok(res,await paged(Ticket,{user:req.user._id},page,'subject category status revision createdAt updatedAt'));
}));
router.get('/admin/tickets',admin,wrap(async(req,res)=>{
  const page=c.pageNumber(req.query.page),status=req.query.status||'all';
  if(!page||!['all','open','resolved'].includes(status))return fail(res,400,'Invalid ticket filter');
  ok(res,await paged(Ticket,status==='all'?{}:{status},page,'subject category status revision user createdAt updatedAt'));
}));
router.post('/tickets',customer,wrap(async(req,res)=>{
  const b=req.body;if(!c.ticketInput(b))return fail(res,400,'Invalid ticket subject, category or message');
  if(!(await readSettings()).supportEnabled)return fail(res,403,'New support tickets are currently paused');
  const user=req.user._id;
  // A repeat with the same ID returns the original ticket, not a duplicate.
  let t=await Ticket.findById(b.requestId).lean();
  if(!t){
    if(await Ticket.countDocuments({user,status:'open'})>=10)return fail(res,429,'Resolve an existing ticket before opening another');
    try{t=await Ticket.create({_id:b.requestId,user,subject:b.subject.trim(),category:b.category,messages:[{role:'customer',author:user,text:b.message.trim(),at:new Date()}]});}
    catch(err){if(err.code!==11000)throw err;t=await Ticket.findById(b.requestId).lean();}
  }
  if(!t||String(t.user)!==String(user)||t.subject!==b.subject.trim()||t.category!==b.category||t.messages[0]?.text!==b.message.trim())return conflict(res);
  ok(res,ticketResponse(t),201);
}));
for(const [prefix,role,authorizeRole] of [['/tickets','customer',customer],['/admin/tickets','admin',admin]]){
  router.get(prefix+'/:id',authorizeRole,wrap(async(req,res)=>{
    const filter={_id:req.params.id,...(role==='customer'?{user:req.user._id}:{})};
    const record=await Ticket.findOne(filter).lean();if(!record)return fail(res,404,'Ticket not found');
    ok(res,ticketResponse(record,role==='admin'));
  }));
  router.post(prefix+'/:id/replies',authorizeRole,wrap(async(req,res)=>{
    const b=req.body;if(!c.replyInput(b))return fail(res,400,'Invalid reply');
    const owner=role==='customer'?{user:req.user._id}:{};
    if(!await Ticket.exists({_id:req.params.id,...owner}))return fail(res,404,'Ticket not found');
    const record=await Ticket.findOneAndUpdate({_id:req.params.id,...owner,status:'open',revision:b.revision,'messages.49':{$exists:false}},{$push:{messages:{role,author:req.user._id,text:b.message.trim(),at:new Date()}},$inc:{revision:1}},{new:true,runValidators:true}).lean();
    if(!record)return conflict(res);
    ok(res,ticketResponse(record,role==='admin'));
  }));
}
router.put('/admin/tickets/:id/status',admin,wrap(async(req,res)=>{
  const b=req.body;if(!c.statusInput(b))return fail(res,400,'Invalid ticket status or reason');
  const record=await Ticket.findOneAndUpdate({_id:req.params.id,revision:b.revision,status:{$ne:b.status}},{$set:{status:b.status,statusReason:b.reason.trim(),statusBy:req.user._id},$inc:{revision:1}},{new:true,runValidators:true}).lean();
  if(!record)return conflict(res);ok(res,ticketResponse(record,true));
}));
module.exports=router;
