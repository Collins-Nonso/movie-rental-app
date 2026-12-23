import { useCallback,useEffect,useRef,useState } from 'react';
import { Link,useNavigate,useParams } from 'react-router-dom';
import { ArrowLeft,Clock,Wallet,Ticket,ShieldCheck } from 'lucide-react';
import toast from 'react-hot-toast';
import { useAuth } from '../auth/AuthProvider.jsx';
import { getSession } from '../auth/session.js';
import { checkoutRental,movieById,walletBalance } from '../api/customer.js';
import { errorMessage } from '../api/client.js';
import { useAdminQuery } from '../hooks/useAdminQuery.js';
import { Dialog,Details,QueryContent } from '../components/AdminTools.jsx';
import MovieEngagement from '../components/MovieEngagement.jsx';
import MovieTrailer from '../components/MovieTrailer.jsx';
import { Poster } from '../components/CustomerMovies.jsx';
import { ErrorPanel,StatusBadge } from '../components/Status.jsx';
import { formatKobo } from '../utils/format.js';
import { recordId } from '../utils/admin.js';
import { attemptKey,attemptMatches,canCheckout,confirmedCheckout,publicMovie,readAttempt,sameQuote,saveAttempt,validQuote } from '../utils/customer.js';

function MovieDetails({id,userId}){
  const navigate=useNavigate();
  const load=useCallback(signal=>movieById(id,signal),[id]);
  const movieQuery=useAdminQuery(load,id);
  const wallet=useAdminQuery(walletBalance,'wallet');
  const [stored,setStored]=useState(()=>{
    try{return {attempt:readAttempt(sessionStorage,userId,id),error:''};}
    catch{return {attempt:null,error:'Checkout storage is unavailable or invalid. Check your rental history before trying again.'};}
  });
  const [quote,setQuote]=useState(null),[busy,setBusy]=useState(false),[error,setError]=useState('');
  const lock=useRef(false), mounted=useRef(false);
  useEffect(()=>{mounted.current=true;return()=>{mounted.current=false;};},[]);
  const movie=movieQuery.data;
  const retry=Boolean(stored.attempt);
  const eligible=!stored.error&&validQuote(movie)&&(retry?attemptMatches(stored.attempt,movie):!wallet.loading&&!wallet.error&&canCheckout(movie,wallet.data));
  async function confirm(){
    if(lock.current||!quote)return;
    lock.current=true;setBusy(true);setError('');
    const version=getSession()?.version;
    try{
      if(version===undefined)throw new Error('Sign in again before checking out.');
      // Recheck the public quote immediately before submitting. No client price in POST.
      const fresh=await movieById(id);
      if(recordId(fresh)!==id||!sameQuote(quote,fresh))throw new Error('The rental price, duration or availability changed. Review the updated details.');
      const existing=readAttempt(sessionStorage,userId,id);
      if(existing&&!attemptMatches(existing,fresh))throw new Error('The saved request has a different quote. Check your rental history before continuing.');
      if(!existing){
        const balance=await walletBalance();
        if(!canCheckout(fresh,balance))throw new Error('Your wallet is not active or does not have enough funds.');
      }
      if(!mounted.current||getSession()?.version!==version)throw new Error('Session changed or checkout page closed.');
      const attempt=saveAttempt(sessionStorage,userId,fresh,()=>crypto.randomUUID());
      if(!attemptMatches(attempt,fresh))throw new Error('Saved checkout quote changed.');
      setStored({attempt,error:''});
      const data=await checkoutRental(attempt,version);
      const result=confirmedCheckout(data);
      if(getSession()?.version!==version)return;
      sessionStorage.removeItem(attemptKey(userId,id));
      if(!mounted.current)return;
      setStored({attempt:null,error:''});setQuote(null);
      toast.success(result.replayed?'Previous rental confirmed.':'Rental confirmed.');
      navigate(`/customer/rentals/${encodeURIComponent(result.rentalId)}`,{state:{invoiceId:result.invoiceId,checkoutConfirmed:true}});
    }catch(err){
      if(mounted.current&&getSession()?.version===version){
        setError(errorMessage(err));
        setQuote(null);movieQuery.refresh();wallet.refresh();
      }
    }finally{lock.current=false;if(mounted.current)setBusy(false);}
  }
  return <div className="dashboard">
    <Link className="customer-textlink" to="/customer/movies"><ArrowLeft size={16}/> Back to movies</Link>
    {stored.error&&<ErrorPanel message={stored.error}/>}
    {error&&<ErrorPanel message={error}/>}
    {retry&&<div className="action-warning"><ShieldCheck size={22}/><div><strong>Previous checkout needs confirmation</strong><p>Check your rental history first. If needed, explicitly retry using the same reference. A retry may complete the original purchase if it was not processed. Reference: <span className="wrap-id">{stored.attempt.checkoutReference}</span></p><Link className="customer-textlink" to="/customer/rentals">Open rental history</Link></div></div>}
    <QueryContent query={movieQuery}>{m=>!publicMovie(m)?<div className="panel empty-panel">This movie is not currently available.</div>:<div className="customer-detail-grid">
      <section className="panel movie-detail"><Poster movie={m} large/><div className="movie-detail-content"><div className="movie-meta">{(m.genres||[]).join(' · ')}</div><h1>{m.title}</h1><div className="movie-meta">{m.releaseYear??'—'} · {m.durationMinutes??'—'} min · {m.language||'—'}</div><p className="movie-description">{m.description||'No description available.'}</p><div className="movie-rental-duration"><Clock size={18}/>{m.rentalDurationHours??'—'} hours rental access</div><MovieTrailer key={m.trailerUrl||'none'} url={m.trailerUrl} title={m.title}/></div></section>
      <section className="panel checkout-panel"><div className="panel-heading"><h2>Rent this movie</h2><Ticket size={22} className="customer-accent"/></div><span className="metric-detail">Rental price</span><strong className="checkout-price">{formatKobo(m.rentalPriceKobo)}</strong>
        <QueryContent query={wallet}>{w=><><div className="checkout-balance"><Wallet size={19}/><span>Wallet balance</span><strong>{formatKobo(w.balanceKobo)}</strong></div><StatusBadge status={w.status}/>{!canCheckout(m,w)&&!retry&&<p className="checkout-notice">{w.status!=='active'?'Your wallet is not active.':'Insufficient wallet balance or invalid rental pricing.'}</p>}</>}</QueryContent>
        {retry&&!attemptMatches(stored.attempt,m)&&<ErrorPanel message="The quote changed. Do not start another purchase; review your rental history or contact support with your saved reference."/>}
        <button className="button primary checkout-button" disabled={!eligible||busy} onClick={()=>{setError('');setQuote(m);}}>{busy?'Checking out…':retry?'Review previous checkout':'Review checkout'}<Ticket size={17}/></button>
        <p className="muted-note">The server sets the final rental price and controls access. No card or gateway payment is made here.</p>
      </section></div>}</QueryContent>
    {publicMovie(movie)&&<MovieEngagement key={id} id={id}/>}
    {quote&&<Dialog title={retry?'Confirm previous checkout':'Confirm rental'} onClose={()=>setQuote(null)} busy={busy}>
      <div className="detail-intro"><div><h3>{quote.title}</h3><p>{quote.rentalDurationHours} hours access</p></div><Ticket size={22}/></div>
      <div className="transaction-amount"><span>Current rental price</span><strong>{formatKobo(quote.rentalPriceKobo)}</strong><span>NGN</span></div>
      <Details fields={[[ 'Payment method','Customer wallet'],['Rental duration',quote.rentalDurationHours+' hours']]}/>
      <p className="muted-note">{retry?'This uses the existing checkout reference. If the previous purchase was not processed, it may charge the displayed price.':'Confirm to request the rental and debit your wallet. The price and duration will be rechecked before submission.'}</p>
      <div className="dialog-actions"><button className="button secondary" disabled={busy} onClick={()=>setQuote(null)}>Cancel</button><button className="button primary" disabled={busy} onClick={confirm}>{busy?'Processing…':retry?'Retry same checkout':'Confirm and rent'}</button></div>
    </Dialog>}
  </div>;
}
export default function CustomerMovieDetails(){
  const {id}=useParams(),{user}=useAuth();
  const userId=recordId(user);
  return <MovieDetails key={userId+':'+id} id={id} userId={userId}/>;
}
