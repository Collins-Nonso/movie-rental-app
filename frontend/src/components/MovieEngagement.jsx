import {useCallback,useEffect,useRef,useState} from 'react';
import {Heart,Bookmark,Star} from 'lucide-react';
import {engagement,setPreference,saveReview,removeReview} from '../api/engagement.js';
import {getSession} from '../auth/session.js';
import {errorMessage} from '../api/client.js';
import {useAdminQuery} from '../hooks/useAdminQuery.js';

export default function MovieEngagement({id}){
  const load=useCallback(signal=>engagement(id,signal),[id]);
  const query=useAdminQuery(load,id);
  const [busy,setBusy]=useState(false),[message,setMessage]=useState('');
  const [rating,setRating]=useState(5),[comment,setComment]=useState('');
  const locked=useRef(false),alive=useRef(false);
  useEffect(()=>{alive.current=true;return()=>{alive.current=false;};},[]);
  useEffect(()=>{
    if(query.data){setRating(query.data.ownReview?.rating??5);setComment(query.data.ownReview?.comment??'');}
  },[query.data]);
  async function act(operation){
    if(locked.current)return;
    const version=getSession()?.version;
    if(version===undefined)return;
    locked.current=true;setBusy(true);setMessage('');
    try{
      await operation(version);
      if(alive.current&&getSession()?.version===version)query.refresh();
    }catch(err){if(alive.current&&getSession()?.version===version){setMessage(errorMessage(err));query.refresh();}}
    finally{locked.current=false;if(alive.current)setBusy(false);}
  }
  if(query.loading)return <section className="panel engagement-panel"><h2>Saved movies and reviews</h2><p className="muted-note">Loading…</p></section>;
  if(query.error||!query.data)return <section className="panel engagement-panel"><h2>Saved movies and reviews</h2><p className="muted-note">{query.error||'Unavailable'}</p><button className="button secondary" onClick={query.refresh}>Retry saved movies and reviews</button></section>;
  const data=query.data;
  return <section className="panel engagement-panel">
    <div className="engagement-actions">
      {[['favourite','Favourited','Add to favourites',Heart],['watchlist','On watchlist','Add to watchlist',Bookmark]].map(([kind,on,off,Icon])=><button key={kind} type="button" className="button secondary" aria-pressed={!!data.preferences[kind]} disabled={busy} onClick={()=>act(v=>setPreference(id,kind,!data.preferences[kind],v))}><Icon size={18} fill={data.preferences[kind]?'currentColor':'none'}/>{data.preferences[kind]?on:off}</button>)}
    </div>
    <div className="panel-heading"><h2>Ratings and reviews</h2><span className="engagement-rating"><Star size={18} fill="currentColor"/> {data.count?Number(data.average).toFixed(1)+' / 5 · '+data.count+' rating'+(data.count===1?'':'s'):'Not rated yet'}</span></div>
    {message&&<p className="engagement-message" role="status">{message}</p>}
    {data.ownReview?.hidden&&<p className="muted-note">Your review is hidden by moderation. Editing it does not make it public.</p>}
    {data.canReview?<form className="engagement-form" onSubmit={e=>{e.preventDefault();act(v=>saveReview(id,rating,comment,v));}}>
      <label htmlFor="movie-rating">Your rating</label><select id="movie-rating" value={rating} onChange={e=>setRating(Number(e.target.value))} disabled={busy}>{[5,4,3,2,1].map(n=><option key={n} value={n}>{n} {n===1?'star':'stars'}</option>)}</select>
      <label htmlFor="movie-review">Your review (optional)</label><textarea id="movie-review" rows={3} maxLength={500} value={comment} onChange={e=>setComment(e.target.value)} disabled={busy} placeholder="Share your experience with this movie."/>
      <div className="engagement-actions"><button className="button primary" disabled={busy} type="submit">{data.ownReview?'Update review':'Submit review'}</button>{data.ownReview&&<button type="button" className="button secondary" disabled={busy} onClick={()=>act(v=>removeReview(id,v))}>Delete my review</button>}</div>
    </form>:<><p className="muted-note">{data.reviewsEnabled===false?'Review submissions are currently paused.':'Rent this movie to leave a verified review.'}</p>{data.ownReview&&<button className="button secondary" disabled={busy} onClick={()=>act(v=>removeReview(id,v))}>Delete my review</button>}</>}
    <div className="engagement-reviews">{data.reviews.map((review,index)=><article className="engagement-review" key={review.updatedAt+':'+index}><strong>Verified renter · {review.rating}/5</strong><small>{new Date(review.updatedAt).toLocaleDateString()}</small>{review.comment&&<p>{review.comment}</p>}</article>)}</div>
    {!data.reviews.length&&<p className="muted-note">Be the first verified renter to leave a review.</p>}
    {data.count>data.reviews.length&&<p className="muted-note">Showing the latest {data.reviews.length} reviews.</p>}
  </section>;
}
