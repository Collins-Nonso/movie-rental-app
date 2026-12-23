import {useCallback,useState} from 'react';
import {LifeBuoy,MessageSquare} from 'lucide-react';
import {settings,tickets,ticket,createTicket,replyTicket,setTicketStatus,requestId} from '../api/operations.js';
import {useAdminQuery} from '../hooks/useAdminQuery.js';
import {ManagementHeading,FilterSelect,QueryContent} from '../components/AdminTools.jsx';
import {Field,Reason,OperationMessage,useOperation,List,localDate} from '../components/OperationsTools.jsx';
const blank=()=>({requestId:requestId(),subject:'',category:'account',message:''});
const categories=[['account','Account'],['rentals','Rentals'],['streaming','Streaming'],['wallet','Wallet / payment'],['other','Other']];
function TicketThread({admin,id,close,listRefresh}){
  const load=useCallback(signal=>ticket(admin,id,signal),[admin,id]),query=useAdminQuery(load,id);
  const [message,setMessage]=useState(''),[reason,setReason]=useState('');
  const op=useOperation(()=>{query.refresh();listRefresh();});
  return <section className="panel ops-panel"><button className="button secondary" onClick={close}>Back to tickets</button>
    <OperationMessage op={op}/>
    <QueryContent query={query}>{t=><><div className="ops-record-head"><div><h2>{t.subject}</h2><small>Ticket {t._id} · {t.category}</small>{admin&&<small>Customer ID: {t.user}</small>}</div><span className="ops-pill">{t.status}</span></div>
      <div className="ops-thread">{t.messages.map((m,i)=><article key={i} className={'ops-bubble '+(m.role==='admin'?'ops-admin-bubble':'')}><strong>{m.role==='admin'?'Support team':'Customer'}</strong><small>{localDate(m.at)}</small><p>{m.text}</p></article>)}</div>
      {t.status==='open'&&t.messages.length<50?<form className="ops-form" onSubmit={e=>{e.preventDefault();op.run(v=>replyTicket(admin,id,{message,revision:t.revision},v),'Reply sent.',()=>setMessage(''));}}><Field label="Reply"><textarea value={message} onChange={e=>setMessage(e.target.value)} required minLength={3} maxLength={2000} rows={3}/></Field><button className="button primary" disabled={op.busy}>Send reply</button></form>:<p className="muted-note">{t.status==='resolved'?'This ticket is resolved.':'This conversation reached its message limit.'}</p>}
      {admin&&<form className="ops-form" onSubmit={e=>{e.preventDefault();op.run(v=>setTicketStatus(id,{revision:t.revision,status:t.status==='open'?'resolved':'open',reason},v),'Status updated.',()=>setReason(''));}}><Reason value={reason} onChange={setReason} disabled={op.busy}/><button className="button secondary" disabled={op.busy}>{t.status==='open'?'Resolve ticket':'Reopen ticket'}</button></form>}
    </>}</QueryContent>
  </section>;
}
export default function SupportCentre({admin=false}){
  const [page,setPage]=useState(1),[status,setStatus]=useState('all'),[selected,setSelected]=useState(null),[form,setForm]=useState(blank);
  const load=useCallback(signal=>tickets(admin,page,status,signal),[admin,page,status]),query=useAdminQuery(load,admin+':'+page+':'+status);
  const config=useAdminQuery(settings,'support-config'),op=useOperation(query.refresh);
  const set=(k,v)=>setForm(f=>({...f,[k]:v}));
  return <div className="dashboard"><ManagementHeading title={admin?'Support tickets':'Help centre'} description={admin?'Review customer requests, reply and resolve support issues.':'Get help with your Movie Shop account, rentals and payments.'} refresh={()=>{query.refresh();config.refresh();}} loading={query.loading}/>
  {!admin&&<><section className="panel ops-panel"><h2><LifeBuoy size={19}/> Frequently asked questions</h2>
    {[['How do I watch a rented movie?','Open My rentals and select an active rental. Playback is only available while the rental is active.'],['What if my deposit or withdrawal is pending?','Check the transaction in your wallet and use the available verification option. Do not submit a duplicate payment. Contact support with the reference if you need assistance.'],['How do I manage my account?','Open My account to update your name, avatar or verified email address.']].map(([q,a])=><details className="ops-faq" key={q}><summary>{q}</summary><p>{a}</p></details>)}
    <QueryContent query={config}>{s=><div>{s.supportEmail&&<p>Support email: {s.supportEmail}</p>}{s.supportHours&&<p>Support hours: {s.supportHours}</p>}{!s.supportEnabled&&<p className="muted-note">New tickets are paused. You may still reply to open tickets.</p>}</div>}</QueryContent></section>
    {!selected&&config.data?.supportEnabled&&<form className="panel ops-form" onSubmit={e=>{e.preventDefault();op.run(v=>createTicket(form,v),'Ticket created.',t=>{setForm(blank());setSelected(t._id);});}}><h2><MessageSquare size={19}/> Open a support ticket</h2><Field label="Subject"><input required minLength={3} maxLength={120} value={form.subject} onChange={e=>set('subject',e.target.value)}/></Field>
    <Field label="Category"><select value={form.category} onChange={e=>set('category',e.target.value)}>{categories.map(([v,label])=><option key={v} value={v}>{label}</option>)}</select></Field><Field label="Describe your issue"><textarea required minLength={3} maxLength={2000} rows={4} value={form.message} onChange={e=>set('message',e.target.value)}/></Field>
    <p className="muted-note">Never include passwords, PINs, OTPs or card details.</p><button className="button primary" disabled={op.busy}>Submit ticket</button><OperationMessage op={op}/></form>}</>}
    {selected?<TicketThread key={admin+':'+selected} admin={admin} id={selected} close={()=>{setSelected(null);query.refresh();}} listRefresh={query.refresh}/>:<section className="panel ops-panel"><h2>{admin?'Customer support queue':'My support tickets'}</h2>{admin&&<FilterSelect label="Ticket status" value={status} onChange={v=>{setStatus(v);setPage(1);}} options={[['all','All tickets'],['open','Open'],['resolved','Resolved']]}/>}
    <List query={query} page={page} setPage={setPage}>{t=><article className="ops-record" key={t._id}><div className="ops-record-head"><h3>{t.subject}</h3><span className="ops-pill">{t.status}</span></div><small>{t.category} · {localDate(t.updatedAt)}</small>{admin&&<small>Customer ID: {t.user}</small>}<button className="button secondary" onClick={()=>setSelected(t._id)}>Open ticket</button></article>}</List></section>}
  </div>;
}
