'use strict';
const id=v=>typeof v==='string'&&/^[a-fA-F0-9]{24}$/.test(v);
const exact=(b,keys)=>b&&typeof b==='object'&&!Array.isArray(b)&&Object.keys(b).length===keys.length&&keys.every(k=>Object.hasOwn(b,k));
const bounded=(v,min,max)=>typeof v==='string'&&v.trim().length>=min&&v.length<=max;
const revision=v=>Number.isSafeInteger(v)&&v>=0;
const reason=v=>bounded(v,5,250);
const categories=['account','rentals','streaming','wallet','other'];
const defaults=Object.freeze({supportEmail:'',supportHours:'',supportEnabled:true,reviewsEnabled:true,revision:0});
function settingsInput(b){
  return exact(b,['supportEmail','supportHours','supportEnabled','reviewsEnabled','revision','reason'])&&
    bounded(b.supportEmail,0,254)&&(!b.supportEmail.trim()||/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(b.supportEmail.trim()))&&
    bounded(b.supportHours,0,160)&&typeof b.supportEnabled==='boolean'&&typeof b.reviewsEnabled==='boolean'&&revision(b.revision)&&reason(b.reason);
}
function announcementInput(b){
  return exact(b,['requestId','title','message','audience','customerId','durationDays'])&&id(b.requestId)&&
    bounded(b.title,3,100)&&bounded(b.message,3,1000)&&['all','customer'].includes(b.audience)&&
    (b.audience==='all'?b.customerId===null:id(b.customerId))&&Number.isInteger(b.durationDays)&&b.durationDays>=1&&b.durationDays<=30;
}
function moderationInput(b){return exact(b,['hidden','revision','reason'])&&typeof b.hidden==='boolean'&&revision(b.revision)&&reason(b.reason);}
function ticketInput(b){return exact(b,['requestId','subject','category','message'])&&id(b.requestId)&&bounded(b.subject,3,120)&&categories.includes(b.category)&&bounded(b.message,3,2000);}
function replyInput(b){return exact(b,['revision','message'])&&revision(b.revision)&&bounded(b.message,3,2000);}
function statusInput(b){return exact(b,['revision','status','reason'])&&revision(b.revision)&&['open','resolved'].includes(b.status)&&reason(b.reason);}
function pageNumber(raw){const n=Number(raw??1);return Number.isSafeInteger(n)&&n>=1&&n<=1000?n:null;}
function reviewPair(v){return typeof v==='string'&&/^[a-f0-9]{24}:[a-f0-9]{24}$/.test(v);}
function visibleAnnouncement(n,customer,now=new Date()){return !n.archivedAt&&new Date(n.createdAt)<=now&&new Date(n.expiresAt)>now&&(n.audience==='all'||(n.audience==='customer'&&String(n.customer)===String(customer)));}
function announcementEvent(n){return {key:'announcement:'+String(n._id),at:n.createdAt,title:n.title,detail:n.message,path:null};}
module.exports={id,exact,bounded,reason,revision,categories,defaults,settingsInput,announcementInput,moderationInput,ticketInput,replyInput,statusInput,pageNumber,reviewPair,visibleAnnouncement,announcementEvent};
