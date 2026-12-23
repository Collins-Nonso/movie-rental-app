import {useRef,useState} from 'react';
import {Link, useOutletContext} from 'react-router-dom';
import {Bell,CheckCheck} from 'lucide-react';
import {markRead} from '../api/engagement.js';
import {getSession} from '../auth/session.js';
import {errorMessage} from '../api/client.js';
export default function CustomerNotifications(){
  const {noticeFeed}=useOutletContext();
  const [busy,setBusy]=useState(false),[error,setError]=useState('');
  const lock=useRef(false);
  const items=noticeFeed.data?.items||[];
  async function mark(keys){
    if(lock.current||!keys.length)return;
    const version=getSession()?.version;if(version===undefined)return;
    lock.current=true;setBusy(true);setError('');
    try{await markRead(keys,version);}
    catch(err){if(getSession()?.version===version)setError(errorMessage(err));}
    finally{if(getSession()?.version===version){noticeFeed.refresh();setBusy(false);}lock.current=false;}
  }
  return <div className="dashboard"><div className="page-heading"><div><h1>Notifications</h1><p>Recent rental and wallet activity, and store announcements.</p></div><button className="button secondary" disabled={busy||noticeFeed.loading||!items.some(x=>!x.read)} onClick={()=>mark(items.filter(x=>!x.read).map(x=>x.key))}><CheckCheck size={18}/>Mark all as read</button></div>
    {error&&<p className="engagement-message" role="status">{error}</p>}
    <section className="panel engagement-panel"><div className="panel-heading"><h2>{noticeFeed.data?noticeFeed.data.unreadCount+' unread':'Activity'} </h2><button className="button secondary" disabled={noticeFeed.loading||busy} onClick={noticeFeed.refresh}>Refresh notifications</button></div>
    {noticeFeed.loading&&!noticeFeed.data?<p>Loading notifications…</p>:noticeFeed.error?<p role="status">{noticeFeed.error}</p>:!items.length?<p className="muted-note">No recent activity.</p>:items.map(item=><article key={item.key} className={'engagement-notice '+(item.read?'':'unread')}><Bell size={19}/><div>{item.path?<Link to={item.path}><strong>{item.title}</strong></Link>:<strong>{item.title}</strong>}<p>{item.detail}</p><small>{new Date(item.at).toLocaleString()}</small></div>{!item.read&&<button className="button secondary" disabled={busy} aria-label={'Mark '+item.title+' as read'} onClick={()=>mark([item.key])}>Mark read</button>}</article>)}</section>
  </div>;
}
