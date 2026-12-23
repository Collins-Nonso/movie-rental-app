'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const c=require('../services/operations/core');
const {readInput}=require('../services/engagement/core');
const id='123456789012345678901234';
test('system defaults preserve existing behaviour; settings require explicit booleans and revision',()=>{
  assert.equal(c.defaults.reviewsEnabled,true);assert.equal(c.defaults.supportEnabled,true);
  const data={...c.defaults,reason:'Initial settings'};assert.ok(c.settingsInput(data));assert.ok(!c.settingsInput({...data,supportEmail:'invalid'}));assert.ok(!c.settingsInput({...data,reviewsEnabled:'false'}));assert.ok(!c.settingsInput({...data,revision:-1}));assert.ok(!c.settingsInput({...data,paymentEnabled:true}));
});
test('announcements require strict audience, target, duration and bounded text',()=>{
  const a={requestId:id,title:'New film',message:'New release available',audience:'all',customerId:null,durationDays:7};assert.ok(c.announcementInput(a));assert.ok(c.announcementInput({...a,audience:'customer',customerId:id}));assert.ok(!c.announcementInput({...a,customerId:id}));assert.ok(!c.announcementInput({...a,audience:'customer'}));assert.ok(!c.announcementInput({...a,durationDays:31}));assert.ok(!c.announcementInput({...a,message:'a'.repeat(1001)}));
});
test('announcement visibility is scoped and expiration/archival enforced',()=>{
  const now=new Date('2026-12-23'),n={audience:'customer',customer:id,createdAt:new Date(+now-1),expiresAt:new Date(+now+1),archivedAt:null};assert.ok(c.visibleAnnouncement(n,id,now));assert.ok(!c.visibleAnnouncement(n,'other',now));assert.ok(!c.visibleAnnouncement({...n,archivedAt:now},id,now));assert.ok(!c.visibleAnnouncement({...n,expiresAt:now},id,now));assert.ok(c.visibleAnnouncement({...n,audience:'all'},'other',now));
});
test('announcement notification keys integrate with read receipts without arbitrary URLs',()=>{
 const event=c.announcementEvent({_id:id,title:'Notice',message:'Text',createdAt:new Date(),url:'https://example.test'});assert.equal(event.path,null);assert.ok(readInput({keys:[event.key]}));assert.equal(event.detail,'Text');
});
test('review moderation requires reason, boolean, composite ID and revision',()=>{
 assert.ok(c.reviewPair(id+':'+id));assert.ok(!c.reviewPair(id));assert.ok(c.moderationInput({hidden:true,revision:2,reason:'Off-topic review'}));assert.ok(!c.moderationInput({hidden:'true',revision:2,reason:'Off topic'}));assert.ok(!c.moderationInput({hidden:false,revision:0,reason:'x'}));
});
test('support ticket validates exact fields, categories and input bounds',()=>{
 const b={requestId:id,subject:'Streaming issue',category:'streaming',message:'Cannot play the movie'};assert.ok(c.ticketInput(b));assert.ok(!c.ticketInput({...b,user:id}));assert.ok(!c.ticketInput({...b,category:'admin'}));assert.ok(!c.ticketInput({...b,message:'  '}));
});
test('support reply and status validation reject stale-shape and privilege fields',()=>{
 assert.ok(c.replyInput({revision:0,message:'Please assist'}));assert.ok(!c.replyInput({revision:0,message:'Please assist',role:'admin'}));assert.ok(!c.replyInput({revision:'0',message:'Please assist'}));assert.ok(c.statusInput({revision:1,status:'resolved',reason:'Issue fixed'}));assert.ok(!c.statusInput({revision:1,status:'deleted',reason:'Issue fixed'}));
});
test('pagination is bounded',()=>{assert.equal(c.pageNumber(),1);assert.equal(c.pageNumber('3'),3);for(const v of ['no',0,-1,1.2,1001])assert.equal(c.pageNumber(v),null);});
