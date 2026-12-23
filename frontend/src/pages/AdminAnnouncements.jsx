import {useCallback,useState} from 'react';
import {Bell} from 'lucide-react';
import {announcements,publishAnnouncement,archiveAnnouncement,requestId} from '../api/operations.js';
import {useAdminQuery} from '../hooks/useAdminQuery.js';
import {ManagementHeading,Dialog} from '../components/AdminTools.jsx';
import {Field,Reason,OperationMessage,useOperation,List,localDate} from '../components/OperationsTools.jsx';
const blank=()=>({requestId:requestId(),title:'',message:'',audience:'all',customerId:'',durationDays:7});
export default function AdminAnnouncements(){
  const [page,setPage]=useState(1),[form,setForm]=useState(blank),[selected,setSelected]=useState(null),[reason,setReason]=useState('');
  const load=useCallback(signal=>announcements(page,signal),[page]),query=useAdminQuery(load,'announcements:'+page);
  const op=useOperation(query.refresh);
  const set=(k,v)=>setForm(f=>({...f,[k]:v}));
  return <div className="dashboard"><ManagementHeading title="Announcements" description="Publish in-app messages for every customer or one selected account." refresh={query.refresh} loading={query.loading}/>
    <form className="panel ops-form" onSubmit={e=>{e.preventDefault();if(!window.confirm(form.audience==='all'?'Publish this announcement to all customers?':'Publish this announcement to the selected customer?'))return;op.run(v=>publishAnnouncement({...form,customerId:form.audience==='all'?null:form.customerId},v),'Announcement published.',()=>{setForm(blank());setPage(1);});}}>
      <div className="panel-heading"><h2><Bell size={19}/> New announcement</h2></div>
      <Field label="Announcement title"><input required minLength={3} maxLength={100} value={form.title} onChange={e=>set('title',e.target.value)}/></Field>
      <Field label="Message"><textarea required minLength={3} maxLength={1000} rows={3} value={form.message} onChange={e=>set('message',e.target.value)}/></Field>
      <div className="ops-columns"><Field label="Audience"><select value={form.audience} onChange={e=>set('audience',e.target.value)}><option value="all">All customers</option><option value="customer">One customer</option></select></Field>
      <Field label="Visible for (days)"><input type="number" required min={1} max={30} value={form.durationDays} onChange={e=>set('durationDays',Number(e.target.value))}/></Field></div>
      {form.audience==='customer'&&<Field label="Customer ID"><input required pattern="[a-fA-F0-9]{24}" value={form.customerId} onChange={e=>set('customerId',e.target.value)} placeholder="24-character customer ID"/><small>Copy the customer ID from Customers → customer details.</small></Field>}
      <OperationMessage op={op}/><button className="button primary" disabled={op.busy}>Publish announcement</button>
    </form>
    <section className="panel ops-panel"><h2>Announcement history</h2><List query={query} page={page} setPage={setPage}>{a=><article className="ops-record" key={a._id}><div className="ops-record-head"><div><h3>{a.title}</h3><small>{a.audience==='all'?'All customers':'One customer · '+a.customer}</small></div><span className="ops-pill">{a.archivedAt?'Archived':new Date(a.expiresAt)<=new Date()?'Expired':'Active'}</span></div><p>{a.message}</p><small>Published {localDate(a.createdAt)} · Expires {localDate(a.expiresAt)}</small>{!a.archivedAt&&<button className="button secondary" disabled={op.busy} onClick={()=>{setSelected(a);setReason('');}}>Archive announcement</button>}</article>}</List></section>
    {selected&&<Dialog title="Archive announcement" busy={op.busy} onClose={()=>setSelected(null)}><form className="ops-form" onSubmit={e=>{e.preventDefault();op.run(v=>archiveAnnouncement(selected._id,reason,v),'Announcement archived.',()=>setSelected(null));}}><p>Remove this announcement from customer feeds?</p><Reason value={reason} onChange={setReason} disabled={op.busy}/><OperationMessage op={op}/><button className="button primary" disabled={op.busy}>Confirm archive</button></form></Dialog>}
  </div>;
}
