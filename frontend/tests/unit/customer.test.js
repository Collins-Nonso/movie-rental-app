import test from 'node:test';
import assert from 'node:assert/strict';
import { customerList,publicMovie,catalogueMatches,safePoster,linkedId,remainingSeconds,timeLeft,canCheckout,sameQuote,validQuote,attemptKey,readAttempt,saveAttempt,attemptMatches,checkoutPayload,confirmedCheckout } from '../../src/utils/customer.js';
const movie={_id:'movie-one',title:'Beyond the Horizon',description:'Space adventure',genres:['Adventure'],language:'English',isPublished:true,isAvailable:true,rentalPriceKobo:250000,rentalDurationHours:48};
const wallet={balanceKobo:250000,currency:'NGN',status:'active'};
const uuid='d8d3cb07-1638-4a3d-a074-2b262f8b7743';
function storage(){const map=new Map();return{getItem:k=>map.get(k)??null,setItem:(k,v)=>map.set(k,v),removeItem:k=>map.delete(k)};}
test('catalogue excludes drafts unavailable and deleted movies',()=>{
  assert.equal(publicMovie(movie),true);
  for(const flags of [{isPublished:false},{isAvailable:false},{isDeleted:true}])assert.equal(publicMovie({...movie,...flags}),false);
});
test('catalogue search is case insensitive and combines genre',()=>{
  assert.equal(catalogueMatches(movie,'  HORIZON ','Adventure'),true);
  assert.equal(catalogueMatches(movie,'space','Drama'),false);
  assert.equal(catalogueMatches(movie,'english',''),true);
});
test('list adapter accepts array and named paginated envelopes without inventing totals',()=>{
  assert.deepEqual(customerList({success:true,data:[movie]},'movies').items,[movie]);
  const data=customerList({success:true,data:{rentals:[movie],pagination:{total:21,totalPages:3}}},'rentals',2,10);
  assert.equal(data.hasNext,true);assert.equal(data.total,21);assert.equal(data.page,2);
  assert.equal(customerList({success:true,data:[]},'invoices').total,undefined);
  assert.throws(()=>customerList({success:false,data:[]},'movies'));
});
test('poster URLs allow HTTP(S) only',()=>{
  assert.equal(safePoster('https://example.test/poster.jpg'),'https://example.test/poster.jpg');
  for(const value of ['data:image/svg+xml,x','javascript:alert(1)','file:///tmp/test',null])assert.equal(safePoster(value),null);
});
test('checkout uses exact nonnegative integer kobo and active NGN wallet',()=>{
  assert.equal(canCheckout(movie,wallet),true);
  assert.equal(canCheckout({...movie,rentalPriceKobo:0},{...wallet,balanceKobo:0}),true);
  for(const w of [{balanceKobo:249999},{status:'suspended'},{currency:'USD'},{balanceKobo:250000.5}])assert.equal(canCheckout(movie,{...wallet,...w}),false);
  assert.equal(validQuote({...movie,rentalPriceKobo:-1}),false);
  assert.equal(validQuote({...movie,rentalDurationHours:0}),false);
});
test('quote comparison refuses changed price duration or movie ID',()=>{
  assert.equal(sameQuote(movie,{...movie}),true);
  for(const changes of [{rentalPriceKobo:1},{rentalDurationHours:72},{_id:'other'},{isAvailable:false}])assert.equal(sameQuote(movie,{...movie,...changes}),false);
});
test('checkout reference is stable, isolated per user and movie, and only minimal fields are submitted',()=>{
  const store=storage();
  const a=saveAttempt(store,'user-a',movie,()=>uuid);
  const b=saveAttempt(store,'user-a',movie,()=>{throw Error('must not generate again');});
  assert.deepEqual(a,b);
  assert.equal(readAttempt(store,'user-b',movie._id),null);
  assert.equal(readAttempt(store,'user-a','other'),null);
  assert.deepEqual(checkoutPayload(a),{movieId:movie._id,checkoutReference:uuid});
  assert.equal(attemptMatches(a,movie),true);
  assert.equal(attemptMatches(a,{...movie,rentalPriceKobo:1}),false);
});
test('corrupt checkpoint and unavailable storage fail closed',()=>{
  const store=storage();store.setItem(attemptKey('u',movie._id),'{}');
  assert.throws(()=>readAttempt(store,'u',movie._id));
  assert.throws(()=>saveAttempt({getItem:()=>null,setItem:()=>{throw Error('quota');}},'u',movie,()=>uuid));
});
test('checkout confirmation requires rental and paid invoice IDs',()=>{
  const response={rental:{_id:'r-1'},invoice:{id:'i-1',status:'paid'},replayed:true};
  assert.deepEqual(confirmedCheckout(response),{rentalId:'r-1',invoiceId:'i-1',replayed:true});
  assert.throws(()=>confirmedCheckout({...response,invoice:{id:'i-1',status:'pending'}}));
  assert.throws(()=>confirmedCheckout({rental:{_id:'r-1'}}));
});
test('countdown never shows negative or promises playback access',()=>{
  const now=Date.parse('2026-12-21T10:00:00Z');
  assert.equal(remainingSeconds({status:'active',endDate:'2026-12-21T11:20:00Z'},now),4800);
  assert.equal(timeLeft(4800),'1h 20m remaining');
  assert.equal(remainingSeconds({status:'active',endDate:'2026-12-20T10:00:00Z'},now),0);
  assert.equal(remainingSeconds({status:'expired',endDate:'2026-12-22T10:00:00Z'},now),0);
  assert.equal(remainingSeconds({status:'active',endDate:'invalid'},now),null);
});
test('linked records support populated IDs, raw IDs and missing relations',()=>{
  assert.equal(linkedId({_id:'abc'}),'abc');assert.equal(linkedId('abc'),'abc');assert.equal(linkedId(null),null);
});
