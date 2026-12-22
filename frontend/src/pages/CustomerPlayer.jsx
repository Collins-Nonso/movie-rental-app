import {useEffect,useRef,useState} from 'react';
import {Link,useParams} from 'react-router-dom';
import {ArrowLeft,RefreshCw} from 'lucide-react';
import {playbackUrl,playbackAccess,saveProgress,watchHistory} from '../api/streaming.js';
import {getSession} from '../auth/session.js';
import {errorMessage} from '../api/client.js';
import {formatDate} from '../utils/format.js';
import {useAdminQuery} from '../hooks/useAdminQuery.js';
import {QueryContent} from '../components/AdminTools.jsx';
import {StatusBadge} from '../components/Status.jsx';

function clock(seconds){const n=Math.max(0,Math.floor(seconds||0));return [Math.floor(n/3600),Math.floor(n/60)%60,n%60].map(x=>String(x).padStart(2,'0')).join(':');}
function Player({id}){
  const [attempt,retry]=useState(0),[access,setAccess]=useState(null),[error,setError]=useState(''),[saved,setSaved]=useState(''),[loading,setLoading]=useState(true);
  const video=useRef(null),latest=useRef(null),active=useRef(null),write=useRef(null),queued=useRef(null),initialized=useRef(false);
  function remember(){
    const v=video.current, current=latest.current, context=active.current;
    if(!v||!current||!context||!initialized.current||!Number.isFinite(v.currentTime)||Date.now()>=Date.parse(current.rentalEndsAt))return;
    const position=Math.min(v.currentTime,current.durationSeconds);
    queued.current={position,revision:current.mediaRevision,version:context.version};
    if(write.current)return;
    const drain=async()=>{
      while(queued.current && active.current===context){
        const item=queued.current;queued.current=null;
        try{await saveProgress(id,item.revision,item.position,item.version);if(active.current===context)setSaved('Progress saved');}
        catch{if(active.current===context)setSaved('Progress could not be saved. Continue watching or pause to retry.');}
      }
    };
    const promise=drain();write.current=promise;
    promise.finally(()=>{if(write.current===promise)write.current=null;});
  }
  useEffect(()=>{
    const context={version:getSession()?.version,controller:new AbortController()};
    active.current=context;latest.current=null;initialized.current=false;queued.current=null;write.current=null;
    let loadingAccess=false, stopped=false;
    setAccess(null);setError('');setSaved('');setLoading(true);
    function stop(message){
      if(stopped||active.current!==context)return;stopped=true;
      video.current?.pause();latest.current=null;queued.current=null;
      setAccess(null);setLoading(false);setError(message);
    }
    async function refresh(){
      if(stopped||loadingAccess)return;loadingAccess=true;
      try{
        const src=playbackUrl(id);
        const next=await playbackAccess(id,context.controller.signal,context.version);
        if(active.current!==context||stopped)return;
        if(!next.mediaRevision||!Number.isFinite(next.durationSeconds)||next.durationSeconds<=0||
          !Number.isFinite(Date.parse(next.expiresAt))||!Number.isFinite(Date.parse(next.rentalEndsAt))||
          Math.min(Date.parse(next.expiresAt),Date.parse(next.rentalEndsAt))<=Date.now())
          throw new Error('Invalid playback authorization.');
        if(latest.current&&latest.current.mediaRevision!==next.mediaRevision){stop('The video was replaced. Reopen the player.');return;}
        const initial=!latest.current;latest.current={...next,src};
        if(initial)setAccess(latest.current);
        setLoading(false);
      }catch(err){if(!context.controller.signal.aborted)stop(errorMessage(err)||'Playback is unavailable.');}
      finally{loadingAccess=false;}
    }
    refresh();
    const renew=setInterval(refresh,60000);
    const tick=setInterval(()=>{
      const ticket=latest.current;
      if(ticket&&Date.now()>=Math.min(Date.parse(ticket.expiresAt),Date.parse(ticket.rentalEndsAt)))stop('Playback access has ended. Reopen the player to check your rental.');
    },1000);
    const persist=setInterval(()=>{if(video.current&&!video.current.paused)remember();},15000);
    return()=>{stopped=true;context.controller.abort();clearInterval(renew);clearInterval(tick);clearInterval(persist);
      if(active.current===context){active.current=null;latest.current=null;queued.current=null;}
    };
  },[id,attempt]);
  function resume(){
    const v=video.current;if(!v||!access||initialized.current)return;
    const max=Number.isFinite(v.duration)?Math.max(0,v.duration-0.25):access.durationSeconds;
    const position=access.completed?0:Math.min(max,Math.max(0,access.positionSeconds||0));
    if(position>0)v.currentTime=position;initialized.current=true;
  }
  return <div className="dashboard"><div className="page-heading"><div><Link className="customer-textlink" to={'/customer/rentals/'+id}><ArrowLeft size={16}/> Back to rental</Link><h1>{access?.title||'Watch movie'}</h1>{access&&<p>Rental ends {formatDate(access.rentalEndsAt,true)} WAT</p>}</div></div>
    {loading&&<section className="panel media-panel" role="status">Checking rental access…</section>}
    {error&&<section className="panel media-panel"><p role="alert">{error}</p><button className="button secondary" onClick={()=>retry(x=>x+1)}><RefreshCw size={16}/> Reopen player</button></section>}
    {access&&<section className="panel player-panel">
      <video ref={video} key={access.mediaRevision} src={access.src} controls playsInline preload="metadata" controlsList="nodownload" disablePictureInPicture aria-label="Movie player" onLoadedMetadata={resume} onPause={remember} onEnded={remember} onError={()=>setSaved('Video could not play. Reopen the player to retry.')}/>
      <div className="player-footer"><div><strong>{access.completed?'Start again':access.positionSeconds>0?`Resume from ${clock(access.positionSeconds)}`:'Start watching'}</strong><p role="status">{saved||'Your viewing position is saved periodically and when you pause.'}</p></div><button className="button secondary" onClick={()=>retry(x=>x+1)}><RefreshCw size={16}/> Reopen player</button></div>
    </section>}
  </div>;
}
export default function CustomerPlayer(){const {id}=useParams();return <Player key={id} id={id}/>;}
export function CustomerHistory(){
  const load=useRef(watchHistory).current;
  const query=useAdminQuery(load,'watch-history');
  return <div className="dashboard"><div className="page-heading"><div><h1>Watch history</h1><p>Your latest 50 saved viewing records.</p></div><button className="button secondary" disabled={query.loading} onClick={query.refresh}><RefreshCw size={16}/> Refresh</button></div>
    <QueryContent query={query}>{data=><div className="panel customer-record-list">{data.items.length?data.items.map(item=><article key={item.id} className="history-row"><div><strong>{item.title}</strong><p>{item.completed?'Completed':`Saved at ${clock(item.positionSeconds)}`}{!item.currentVersion?' · Earlier video version':''}</p><small>{formatDate(item.updatedAt,true)} WAT</small></div><StatusBadge status={item.status}/>{item.canWatch?<Link className="button primary" to={'/customer/rentals/'+item.rentalId+'/watch'}>{item.completed?'Watch again':'Continue watching'}</Link>:<Link className="button secondary" to={'/customer/rentals/'+item.rentalId}>Rental details</Link>}</article>):<div className="empty-panel">No viewing history yet. Start watching a rented movie.</div>}</div>}</QueryContent>
  </div>;
}
