'use strict';
const ID = /^[a-fA-F0-9]{24}$/;
const kinds = ['favourite', 'watchlist'];
const eventTypes = ['announcement','rental-confirmed','rental-expiring','rental-expired','rental-cancelled','wallet-successful','wallet-failed','wallet-reversed','wallet-cancelled','wallet-closed'];
const EVENT = new RegExp('^(?:'+eventTypes.join('|')+'):[a-f0-9]{24}$');
const visibleMovie = {isPublished:true,isAvailable:true,isDeleted:{$ne:true}};
const movieFields = 'title description genres releaseYear durationMinutes language posterUrl posterRevision trailerUrl rentalPriceKobo rentalDurationHours isPublished isAvailable isDeleted';
const eventKey = (type,id) => type+':'+String(id);
function objectId(value) { return typeof value==='string' && ID.test(value); }
function exact(body, fields) { return body && typeof body==='object' && !Array.isArray(body) && Object.keys(body).length===fields.length && fields.every(x=>Object.hasOwn(body,x)); }
function preferenceInput(body) { return exact(body,['kind','enabled']) && kinds.includes(body.kind) && typeof body.enabled==='boolean'; }
function reviewInput(body) { return exact(body,['rating','comment']) && Number.isInteger(body.rating) && body.rating>=1 && body.rating<=5 && typeof body.comment==='string' && body.comment.length<=500; }
function readInput(body) { return exact(body,['keys']) && Array.isArray(body.keys) && body.keys.length>=1 && body.keys.length<=30 && body.keys.every(key=>typeof key==='string'&&EVENT.test(key)); }
function eligibleRental(rental, now=new Date()) {
  return ['active','expired'].includes(rental.status) && rental.startDate && rental.endDate &&
    new Date(rental.endDate)>new Date(rental.startDate) && new Date(rental.startDate)<=now;
}
function buildFeed(rentals, transactions, now=new Date()){
  const events=[];
  function add(type, record, date, title, detail, path){
    if (!date || !Number.isFinite(new Date(date).getTime()) || new Date(date)>now) return;
    events.push({key:eventKey(type,record._id),at:new Date(date),title,detail,path});
  }
  for(const rental of rentals){
    const title=rental.movieTitle||'Your movie';
    const path='/customer/rentals/'+String(rental._id);
    if(eligibleRental(rental,now)){
      add('rental-confirmed',rental,rental.startDate,'Rental confirmed',title,path);
      const end=new Date(rental.endDate);
      if(end<=now) add('rental-expired',rental,end,'Rental expired',title,path);
      else if(end-now<=6*3600000) add('rental-expiring',rental,new Date(Math.max(end-6*3600000,new Date(rental.startDate).getTime())),'Rental expiring soon',title,path);
    } else if(rental.status==='cancelled') add('rental-cancelled',rental,rental.updatedAt,'Rental cancelled',title,path);
  }
  for(const tx of transactions){
    if(!['deposit','withdrawal','refund'].includes(tx.type)||!['successful','failed','reversed','cancelled','closed'].includes(tx.status)) continue;
    const label={deposit:'Deposit',withdrawal:'Withdrawal',refund:'Refund'}[tx.type];
    add('wallet-'+tx.status,tx,tx.updatedAt,label+' '+tx.status,'Wallet activity updated','/customer/wallet');
  }
  return events.sort((a,b)=>b.at-a.at||a.key.localeCompare(b.key)).slice(0,30);
}
module.exports={objectId,preferenceInput,reviewInput,readInput,eligibleRental,buildFeed,visibleMovie,movieFields};
