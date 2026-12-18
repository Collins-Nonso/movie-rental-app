import test from 'node:test';
import assert from 'node:assert/strict';
import { nairaToKobo, koboToInput, moviePayload, movieForm, emptyMovie, listEnvelope, recordId, movieMatches } from '../../src/utils/admin.js';

test('naira input converts to exact integer kobo',()=>{
  assert.equal(nairaToKobo('2500.45'),250045);
  assert.equal(nairaToKobo('0.01'),1);
  assert.equal(nairaToKobo('15.5'),1550);
  assert.equal(nairaToKobo('0'),0);
});
test('invalid currency input is rejected',()=>{
  for(const s of ['-1','1.001','1e4','1,000','NaN','','99999999999999999999']) assert.throws(()=>nairaToKobo(s));
});
test('kobo round trips without floating-point rounding',()=>{
  for(const k of [0,1,99,101,250045,Number.MAX_SAFE_INTEGER]) assert.equal(nairaToKobo(koboToInput(k)),k);
});
test('movie payload is explicitly allowlisted and normalized',()=>{
  const body=moviePayload({...emptyMovie,title:' New film ',description:' Test story ',genres:'Drama, Action, Drama',price:'1500.25',releaseYear:'2026',isPublished:true,role:'admin',_id:'not-allowed'});
  assert.deepEqual(body.genres,['Drama','Action']);
  assert.equal(body.rentalPriceKobo,150025);
  assert.equal(body.title,'New film');
  assert.equal(body.isPublished,true);
  assert.equal(body.isAvailable,true);
  assert.equal(body.role,undefined);
  assert.equal(body._id,undefined);
  assert.equal(body.posterUrl,undefined);
});
test('movie payload rejects invalid fields',()=>{
  const base={...emptyMovie,title:'Film',description:'Test',genres:'Drama'};
  for(const extra of [{genres:''},{releaseYear:'1800'},{durationMinutes:'0'},{rentalDurationHours:'1.5'},{posterUrl:'javascript:alert(1)'},{price:'-10'}])assert.throws(()=>moviePayload({...base,...extra}));
});
test('edit form retains price and flags and can clear an existing poster',()=>{
  const record={...moviePayload({...emptyMovie,title:'Film',description:'Test',genres:'Drama',price:'0.01',isPublished:true,isAvailable:false}),posterUrl:'https://example.test/poster.jpg'};
  const form=movieForm(record);
  assert.equal(form.price,'0.01');
  assert.equal(moviePayload({...form,posterUrl:''},record).posterUrl,null);
  assert.equal(form.isPublished,true);
  assert.equal(form.isAvailable,false);
});
test('list adapter supports the movie and customer array envelopes',()=>{
  const data=[{id:'test'}];
  assert.deepEqual(listEnvelope({success:true,data,count:1}).items,data);
  assert.equal(listEnvelope({success:true,data,pagination:{total:31,totalPages:4}},2,10).hasNext,true);
});
test('list adapter supports nested business pagination and does not invent totals',()=>{
  const data={items:[{_id:'test'}],pagination:{total:21,totalPages:3}};
  assert.equal(listEnvelope({success:true,data},3,10).hasNext,false);
  assert.equal(listEnvelope({success:true,data},3,10).total,21);
  assert.equal(listEnvelope({success:true,data:{items:[]}},1,10).total,undefined);
  assert.throws(()=>listEnvelope({success:true,data:{bad:[]}}));
});
test('IDs normalize customer id and MongoDB _id',()=>{
  assert.equal(recordId({id:'user'}),'user');
  assert.equal(recordId({_id:'wallet'}),'wallet');
  assert.throws(()=>recordId({}));
});
test('movie filters match text and publication state',()=>{
  const movie={title:'Beyond Horizon',genres:['Drama'],isPublished:true,isAvailable:false};
  assert.equal(movieMatches(movie,'drama','published'),true);
  assert.equal(movieMatches(movie,'horizon','unavailable'),true);
  assert.equal(movieMatches(movie,'horizon','draft'),false);
  assert.equal(movieMatches(movie,'other',''),false);
});
