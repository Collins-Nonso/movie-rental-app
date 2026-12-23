'use strict';
const assert=require('node:assert/strict'),crypto=require('node:crypto');
const {once}=require('node:events');
if(process.env.MOVIE_SHOP_ENGAGEMENT_TEST_CONFIRMED!=='TEST'||!process.env.MONGODB_URI)throw new Error('Use Test-Lessons61-63.ps1 with isolated .env.test');
process.env.NODE_ENV='test';
const mongoose=require('mongoose'),connect=require('../config/database');
require('node:dns').setServers(['8.8.8.8','8.8.4.4']);
const User=require('../models/User'),Session=require('../models/Session'),Movie=require('../models/Movie'),Rental=require('../models/Rental'),Wallet=require('../models/Wallet'),Transaction=require('../models/Transaction');
const Preference=require('../models/MoviePreference'),Review=require('../models/MovieReview'),Receipt=require('../models/NotificationReceipt');
const {generateAccessToken}=require('../utils/tokenUtils');
async function main(){
  let server,connected=false,count=0;
  const pass=name=>{console.log('PASS: '+name);count++;};
  const [customer,other,admin,cs,os,as,movie,draft,rental,wallet,tx]=Array.from({length:11},()=>new mongoose.Types.ObjectId());
  process.env.MOVIE_SHOP_SETTINGS_TEST_KEY='test-'+String(customer);
  const users=[customer,other,admin],movies=[movie,draft],sessions=[cs,os,as];
  try{
    await connect();connected=true;
    await Promise.all([User,Session,Movie,Rental,Wallet,Transaction,Preference,Review,Receipt].map(model=>model.init()));
    for(const [id,role] of [[customer,'customer'],[other,'customer'],[admin,'admin']])await User.create({_id:id,firstName:'Engagement',lastName:'Fixture',email:String(id)+'@example.test',password:crypto.randomBytes(24).toString('hex'),role});
    for(const [id,user] of [[cs,customer],[os,other],[as,admin]])await Session.create({_id:id,user,refreshTokenHash:crypto.randomBytes(32).toString('hex'),expiresAt:new Date(Date.now()+3600000)});
    const film={title:'Engagement fixture',description:'Test fixture',genres:['Drama'],releaseYear:2025,durationMinutes:1,rentalPriceKobo:0,rentalDurationHours:1};
    await Movie.create([{...film,_id:movie,isPublished:true},{...film,_id:draft,isPublished:false}]);
    await Rental.create({_id:rental,user:customer,movie,movieTitle:film.title,status:'active',rentalPriceKobo:0,rentalDurationHours:1,startDate:new Date(Date.now()-60000),endDate:new Date(Date.now()+3540000),checkoutReference:'TEST-'+rental});
    await Wallet.create({_id:wallet,user:customer,balanceKobo:0});
    await Transaction.create({_id:tx,user:customer,wallet,reference:'TEST-'+tx,type:'deposit',amountKobo:1,status:'successful',provider:'internal'});
    server=require('../app').listen(0,'127.0.0.1');await once(server,'listening');
    const base='http://127.0.0.1:'+server.address().port+'/api/v1/engagement';
    const token=(id,role,sid)=>'Bearer '+generateAccessToken({_id:id,role},String(sid));
    const c=token(customer,'customer',cs),o=token(other,'customer',os),a=token(admin,'admin',as);
    async function call(path,status,auth,method='GET',body){
      const response=await fetch(base+path,{method,headers:{...(auth?{Authorization:auth}:{}),...(body?{'Content-Type':'application/json'}:{})},...(body?{body:JSON.stringify(body)}:{})});
      assert.equal(response.status,status,method+' '+path);
      return (await response.json()).data;
    }
    const path='/movies/'+movie, pref=path+'/preference', review=path+'/review';
    await call(path,401);await call(path,403,a);await call('/movies/bad',400,c);await call('/movies/'+draft,404,c);pass('Authentication, customer role, valid ID and published movie required');
    await Promise.all([call(pref,200,c,'PUT',{kind:'favourite',enabled:true}),call(pref,200,c,'PUT',{kind:'watchlist',enabled:true})]);
    const state=await call(path,200,c);assert.deepEqual(state.preferences,{favourite:true,watchlist:true});
    assert.equal(await Preference.countDocuments({user:customer,movie}),1);pass('Concurrent independent saved flags are atomic');
    const list=await call('/preferences?kind=favourite&page=1',200,c);assert.equal(list.items.length,1);assert.equal(String(list.items[0]._id),String(movie));
    assert.equal((await call('/preferences?kind=favourite',200,o)).items.length,0);pass('Lists are private and paginated');
    await call(pref,400,c,'PUT',{kind:'favourite',enabled:true,user:String(other)});
    await call('/movies/'+draft+'/preference',404,c,'PUT',{kind:'favourite',enabled:true});
    await call(pref,200,c,'PUT',{kind:'favourite',enabled:false});
    assert.deepEqual((await call(path,200,c)).preferences,{favourite:false,watchlist:true});pass('Invalid fields and draft saves rejected; one flag removed');
    await Movie.updateOne({_id:movie},{$set:{isPublished:false}});assert.equal((await call('/preferences?kind=watchlist',200,c)).items.length,0);
    await Movie.updateOne({_id:movie},{$set:{isPublished:true}});pass('Unpublished titles hidden without erasing preferences');
    assert.equal((await call(path,200,c)).canReview,true);assert.equal((await call(path,200,o)).canReview,false);
    await call(review,403,o,'PUT',{rating:5,comment:'No rental'});await call(review,400,c,'PUT',{rating:6,comment:''});pass('Verified rental and valid rating required');
    await call(review,200,c,'PUT',{rating:4,comment:'First'});
    await call(review,200,c,'PUT',{rating:5,comment:'Updated'});
    const reviewed=await call(path,200,o);assert.equal(reviewed.count,1);assert.equal(reviewed.average,5);assert.equal(reviewed.ownReview,null);assert.equal(reviewed.reviews[0].comment,'Updated');assert.equal(reviewed.reviews[0].user,undefined);assert.equal(reviewed.reviews[0]._id,undefined);pass('One editable review per renter; public summary omits identity');
    await call(review,200,o,'DELETE');assert.equal(await Review.countDocuments({movie}),1);
    await call(review,200,c,'DELETE');assert.equal(await Review.countDocuments({movie}),0);pass('Deletion scoped to owner');
    const feed=await call('/notifications',200,c),fixtureEvents=feed.items.filter(x=>x.key.endsWith(':'+rental)||x.key.endsWith(':'+tx));assert.equal(fixtureEvents.filter(x=>!x.read).length,3);
    const keys=fixtureEvents.map(x=>x.key);assert.ok(!(await call('/notifications',200,o)).items.some(x=>keys.includes(x.key)));await call('/notifications/read',404,o,'PUT',{keys:[keys[0]]});pass('Notification visibility and receipt ownership');
    await Promise.all([call('/notifications/read',200,c,'PUT',{keys}),call('/notifications/read',200,c,'PUT',{keys})]);
    assert.ok((await call('/notifications',200,c)).items.filter(x=>keys.includes(x.key)).every(x=>x.read));assert.equal(await Receipt.countDocuments({user:customer}),3);assert.equal((await Wallet.findById(wallet)).balanceKobo,0);pass('Read operations idempotent and wallet untouched');
    console.log('ALL '+count+' ENGAGEMENT INTEGRATION CHECKS PASSED');
  }finally{
    if(server){server.closeAllConnections();await new Promise(resolve=>server.close(resolve));}
    if(connected){
      await Promise.all([Preference.deleteMany({user:{$in:users}}),Review.deleteMany({user:{$in:users}}),Receipt.deleteMany({user:{$in:users}}),Rental.deleteOne({_id:rental}),Transaction.deleteOne({_id:tx}),Wallet.deleteOne({_id:wallet})]);
      await Promise.all([Movie.deleteMany({_id:{$in:movies}}),Session.deleteMany({_id:{$in:sessions}}),User.deleteMany({_id:{$in:users}})]);
    }
    await mongoose.disconnect();
  }
}
main().catch(err=>{console.error('Engagement integration failed:',err.message);process.exitCode=1;});
