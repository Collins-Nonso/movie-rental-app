import { listEnvelope, recordId } from './admin.js';

export function customerList(envelope, resource, page=1, limit=10) {
  const data=envelope?.data;
  // Existing endpoints use array or items envelopes. Also accept explicitly named lists.
  const normalized=Array.isArray(data?.[resource]) ? {...envelope,data:{...data,items:data[resource]}} : envelope;
  return listEnvelope(normalized,page,limit);
}

export function publicMovie(movie) {
  return movie && typeof movie.title==='string' && movie.isPublished!==false &&
    movie.isAvailable!==false && movie.isDeleted!==true;
}
export function catalogueMatches(movie, search='', genre='') {
  const words=search.trim().toLowerCase();
  const genres=Array.isArray(movie.genres)?movie.genres:[];
  return publicMovie(movie) && (!genre || genres.includes(genre)) &&
    (!words || [movie.title,movie.description,movie.language,...genres].some(s=>typeof s==='string'&&s.toLowerCase().includes(words)));
}
export function safePoster(url) {
  try {
    const value=new URL(url);
    return ['https:','http:'].includes(value.protocol)?value.href:null;
  } catch {return null;}
}
export function linkedId(value) {
  if(typeof value==='string'&&value) return value;
  try{return recordId(value);}catch{return null;}
}
export function rentalTitle(rental) {
  return rental?.movie?.title || rental?.movieTitle || 'Movie rental';
}
export function remainingSeconds(rental,now=Date.now()) {
  if(rental?.status!=='active') return 0;
  const end=Date.parse(rental?.endDate);
  return Number.isFinite(end)?Math.max(0,Math.ceil((end-now)/1000)):null;
}
export function timeLeft(seconds) {
  if(seconds===null) return 'End time unavailable';
  if(seconds<=0) return 'Access period ended';
  const hours=Math.floor(seconds/3600), minutes=Math.floor(seconds%3600/60);
  return hours ? `${hours}h ${minutes}m remaining` : minutes ? `${minutes}m remaining` : 'Less than 1m remaining';
}
export function validQuote(movie) {
  return publicMovie(movie)&&Number.isSafeInteger(movie.rentalPriceKobo)&&movie.rentalPriceKobo>=0&&
    Number.isSafeInteger(movie.rentalDurationHours)&&movie.rentalDurationHours>0;
}
export function canCheckout(movie,wallet) {
  return validQuote(movie)&&wallet?.status==='active'&&wallet.currency==='NGN'&&
    Number.isSafeInteger(wallet.balanceKobo)&&wallet.balanceKobo>=movie.rentalPriceKobo;
}
export function sameQuote(a,b) {
  return validQuote(a)&&validQuote(b)&&recordId(a)===recordId(b)&&
    a.rentalPriceKobo===b.rentalPriceKobo&&a.rentalDurationHours===b.rentalDurationHours;
}
export function attemptKey(userId,movieId) {
  return `movie-rental:checkout:${encodeURIComponent(userId)}:${encodeURIComponent(movieId)}`;
}
export function readAttempt(storage,userId,movieId) {
  const raw=storage.getItem(attemptKey(userId,movieId));
  if(!raw)return null;
  const value=JSON.parse(raw);
  if(value.movieId!==movieId||!/^([a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12})$/i.test(value.checkoutReference)||
    !Number.isSafeInteger(value.price)||value.price<0||!Number.isSafeInteger(value.hours)||value.hours<=0)
    throw new Error('Saved checkout reference is invalid. Check your rental history before continuing.');
  return value;
}
export function saveAttempt(storage,userId,movie,uuid) {
  const movieId=recordId(movie), existing=readAttempt(storage,userId,movieId);
  if(existing)return existing;
  if(!validQuote(movie))throw new Error('Invalid rental price or duration.');
  const value={movieId,checkoutReference:uuid(),price:movie.rentalPriceKobo,hours:movie.rentalDurationHours};
  storage.setItem(attemptKey(userId,movieId),JSON.stringify(value));
  return readAttempt(storage,userId,movieId);
}
export const attemptMatches=(attempt,movie)=>validQuote(movie)&&attempt.movieId===recordId(movie)&&
  attempt.price===movie.rentalPriceKobo&&attempt.hours===movie.rentalDurationHours;
export function checkoutPayload(attempt) {
  return {movieId:attempt.movieId,checkoutReference:attempt.checkoutReference};
}
export function confirmedCheckout(data) {
  const rentalId=recordId(data?.rental), invoiceId=recordId(data?.invoice);
  if(data.invoice.status!=='paid')throw new Error('Checkout was not confirmed. Check your rental history.');
  return {rentalId,invoiceId,replayed:data.replayed===true};
}
