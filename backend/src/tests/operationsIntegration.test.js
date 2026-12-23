'use strict';
const assert=require('node:assert/strict'),crypto=require('node:crypto'),{once}=require('node:events');
if(process.env.MOVIE_SHOP_OPERATIONS_TEST_CONFIRMED!=='TEST'||!process.env.MONGODB_URI)throw new Error('Use Test-Lessons64-66.ps1 with isolated .env.test');
process.env.NODE_ENV='test';require('node:dns').setServers(['8.8.8.8','8.8.4.4']);
const mongoose=require('mongoose'),connect=require('../config/database');
const [customer,other,admin,cs,os,as,movie,rental,notice,ticketId,expiredNotice]=Array.from({length:11},()=>new mongoose.Types.ObjectId());
process.env.MOVIE_SHOP_SETTINGS_TEST_KEY='test-'+String(customer);
const User=require('../models/User'),Session=require('../models/Session'),Movie=require('../models/Movie'),Rental=require('../models/Rental'),Review=require('../models/MovieReview'),Receipt=require('../models/NotificationReceipt');
const Setting=require('../models/AppSetting'),Announcement=require('../models/AppAnnouncement'),Ticket=require('../models/SupportTicket');
const {generateAccessToken}=require('../utils/tokenUtils');
async function main(){
 let server,connected=false,count=0;
 const pass=name=>{console.log('PASS: '+name);count++;};
 const users=[customer,other,admin],sessions=[cs,os,as],settingKey=process.env.MOVIE_SHOP_SETTINGS_TEST_KEY;
 try{
  await connect();connected=true;
  await Promise.all([User,Session,Movie,Rental,Review,Receipt,Setting,Announcement,Ticket].map(model=>model.init()));
  for(const [id,role] of [[customer,'customer'],[other,'customer'],[admin,'admin']])await User.create({_id:id,firstName:'Operations',lastName:'Fixture',email:String(id)+'@example.test',password:crypto.randomBytes(24).toString('hex'),role});
  for(const [id,user] of [[cs,customer],[os,other],[as,admin]])await Session.create({_id:id,user,refreshTokenHash:crypto.randomBytes(32).toString('hex'),expiresAt:new Date(Date.now()+3600000)});
  await Movie.create({_id:movie,title:'Operations fixture',description:'Test',genres:['Drama'],releaseYear:2025,durationMinutes:1,rentalPriceKobo:0,rentalDurationHours:1,isPublished:true});
  await Rental.create({_id:rental,user:customer,movie,status:'active',rentalPriceKobo:0,rentalDurationHours:1,startDate:new Date(Date.now()-60000),endDate:new Date(Date.now()+3540000),checkoutReference:'TEST-'+rental});
  server=require('../app').listen(0,'127.0.0.1');await once(server,'listening');
  const base='http://127.0.0.1:'+server.address().port+'/api/v1';
  const token=(id,role,sid)=>'Bearer '+generateAccessToken({_id:id,role},String(sid));
  const c=token(customer,'customer',cs),o=token(other,'customer',os),a=token(admin,'admin',as);
  async function call(path,status,auth,method='GET',body){
    const res=await fetch(base+path,{method,headers:{...(auth?{Authorization:auth}:{}),...(body?{'Content-Type':'application/json'}:{})},...(body?{body:JSON.stringify(body)}:{})});
    assert.equal(res.status,status,method+' '+path);return (await res.json()).data;
  }
  const op='/operations',e='/engagement',moviePath=e+'/movies/'+movie,settingsPath=op+'/admin/settings';
  const defaults=await call(op+'/settings',200,c);
  assert.equal(defaults.reviewsEnabled,true);assert.equal(defaults.supportEnabled,true);
  await call(op+'/settings',401);await call(settingsPath,403,c,'PUT',{...defaults,reason:'Testing settings'});
  await call(op+'/admin/announcements',403,c);await call(op+'/admin/reviews',403,c);await call(op+'/admin/tickets',403,c);await call(op+'/tickets',403,a);
  pass('Protected routes and defaults');
  let updated=await call(settingsPath,200,a,'PUT',{...defaults,supportEnabled:false,reviewsEnabled:false,reason:'Pause for testing'});
  assert.equal(updated.revision,1);
  await call(settingsPath,409,a,'PUT',{...defaults,reason:'Stale settings'});
  await call(settingsPath,400,a,'PUT',{...updated,reason:'Bad fields',paymentEnabled:true});
  await call(moviePath+'/review',403,c,'PUT',{rating:4,comment:'Test'});
  const input={requestId:String(ticketId),subject:'Playback problem',category:'streaming',message:'Movie cannot play'};
  await call(op+'/tickets',403,c,'POST',input);
  updated=await call(settingsPath,200,a,'PUT',{...updated,supportEnabled:true,reviewsEnabled:true,reason:'Resume for testing'});assert.equal(updated.revision,2);pass('Settings version conflict and server-enforced gates');
  const announcement={requestId:String(notice),title:'Test announcement',message:'Fixture customer message',audience:'customer',customerId:String(customer),durationDays:1};
  await call(op+'/admin/announcements',201,a,'POST',announcement);
  await call(op+'/admin/announcements',201,a,'POST',announcement);
  assert.equal(await Announcement.countDocuments({_id:notice}),1);
  await call(op+'/admin/announcements',409,a,'POST',{...announcement,title:'Different title'});
  pass('Announcement creation is idempotent and cannot change existing content');
  await Announcement.create({_id:expiredNotice,title:'Expired test',message:'Expired',audience:'customer',customer,createdBy:admin,durationDays:1,expiresAt:new Date(Date.now()-1000)});
  let notices=await call(e+'/notifications',200,c);const key='announcement:'+notice,expiredKey='announcement:'+expiredNotice;
  assert.ok(notices.items.some(x=>x.key===key&&x.path===null));assert.ok(!notices.items.some(x=>x.key===expiredKey));assert.ok(!(await call(e+'/notifications',200,o)).items.some(x=>x.key===key));await call(e+'/notifications/read',404,o,'PUT',{keys:[key]});await call(e+'/notifications/read',200,c,'PUT',{keys:[key]});assert.ok((await call(e+'/notifications',200,c)).items.find(x=>x.key===key).read);pass('Targeting, expiry and private announcement receipts');
  await call(op+'/admin/announcements/'+notice+'/archive',200,a,'PUT',{reason:'Fixture archive'});
  assert.ok(!(await call(e+'/notifications',200,c)).items.some(x=>x.key===key));pass('Archived announcements removed from feed');
  await call(moviePath+'/review',200,c,'PUT',{rating:4,comment:'Review fixture'});
  let row=await Review.findOne({user:customer,movie}).lean(),path=op+'/admin/reviews/'+encodeURIComponent(row._id)+'/moderation';
  await call(path,200,a,'PUT',{hidden:true,revision:row.moderationRevision,reason:'Fixture moderation'});
  assert.equal((await call(moviePath,200,o)).count,0);assert.equal((await call(moviePath,200,c)).ownReview.hidden,true);
  await call(path,409,a,'PUT',{hidden:false,revision:row.moderationRevision,reason:'Stale restore'});pass('Hidden reviews excluded from aggregates, stale moderation rejected');
  await call(moviePath+'/review',200,c,'PUT',{rating:5,comment:'Edited'});
  assert.equal((await call(moviePath,200,o)).count,0);
  await call(moviePath+'/review',200,c,'DELETE');assert.equal((await call(moviePath,200,c)).ownReview,null);
  await call(moviePath+'/review',200,c,'PUT',{rating:5,comment:'Reposted'});assert.equal((await call(moviePath,200,o)).count,0);
  row=await Review.findOne({user:customer,movie}).lean();await call(path,200,a,'PUT',{hidden:false,revision:row.moderationRevision,reason:'Restore fixture'});
  assert.equal((await call(moviePath,200,o)).average,5);pass('Editing or reposting cannot evade moderation; restore works');
  let t=await call(op+'/tickets',201,c,'POST',input);
  await call(op+'/tickets',201,c,'POST',input);
  assert.equal(await Ticket.countDocuments({_id:ticketId}),1);
  await call(op+'/tickets',409,c,'POST',{...input,subject:'Changed subject'});
  const custPath=op+'/tickets/'+ticketId,adminPath=op+'/admin/tickets/'+ticketId;
  await call(custPath,404,o);await call(custPath+'/replies',404,o,'POST',{revision:0,message:'Other account'});assert.ok(!t.messages[0].author);
  pass('Ticket creation idempotency, ownership and private author data');
  t=await call(adminPath+'/replies',200,a,'POST',{revision:t.revision,message:'Support response'});
  assert.equal(t.messages.at(-1).role,'admin');
  await call(custPath+'/replies',409,c,'POST',{revision:0,message:'Stale reply'});
  t=await call(custPath+'/replies',200,c,'POST',{revision:t.revision,message:'Thank you'});assert.equal(t.messages.length,3);pass('Two-way replies with optimistic concurrency');
  t=await call(adminPath+'/status',200,a,'PUT',{revision:t.revision,status:'resolved',reason:'Issue resolved'});
  await call(custPath+'/replies',409,c,'POST',{revision:t.revision,message:'Closed reply'});
  t=await call(adminPath+'/status',200,a,'PUT',{revision:t.revision,status:'open',reason:'Reopen fixture'});
  assert.equal(t.status,'open');pass('Resolved tickets locked and admin can reopen');
  console.log('ALL '+count+' OPERATIONS INTEGRATION CHECKS PASSED');
 }finally{
  if(server){server.closeAllConnections();await new Promise(resolve=>server.close(resolve));}
  if(connected){await Promise.all([Setting.deleteOne({_id:settingKey}),Announcement.deleteMany({_id:{$in:[notice,expiredNotice]}}),Ticket.deleteOne({_id:ticketId}),Review.deleteMany({user:{$in:users}}),Receipt.deleteMany({user:{$in:users}}),Rental.deleteOne({_id:rental}),Movie.deleteOne({_id:movie}),Session.deleteMany({_id:{$in:sessions}}),User.deleteMany({_id:{$in:users}})]);}
  await mongoose.disconnect();
 }
}
main().catch(err=>{console.error('Operations integration failed:',err.message);process.exitCode=1;});
