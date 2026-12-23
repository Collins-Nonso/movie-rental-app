import {useCallback,useState} from 'react';
import {reviews,moderate} from '../api/operations.js';
import {useAdminQuery} from '../hooks/useAdminQuery.js';
import {ManagementHeading,Dialog,FilterSelect} from '../components/AdminTools.jsx';
import {Reason,OperationMessage,useOperation,List,localDate} from '../components/OperationsTools.jsx';
export default function AdminReviews(){
  const [page,setPage]=useState(1),[state,setState]=useState('all'),[selected,setSelected]=useState(null),[reason,setReason]=useState('');
  const load=useCallback(signal=>reviews(page,state,signal),[page,state]),query=useAdminQuery(load,state+':'+page);
  const op=useOperation(query.refresh);
  return <div className="dashboard"><ManagementHeading title="Review moderation" description="Hide or restore verified-renter reviews and their contribution to movie ratings." refresh={query.refresh} loading={query.loading}/>
    <OperationMessage op={op}/>
    <section className="panel ops-panel"><FilterSelect label="Visibility" value={state} onChange={v=>{setState(v);setPage(1);}} options={[['all','All reviews'],['visible','Visible'],['hidden','Hidden']]}/>
    <List query={query} page={page} setPage={setPage}>{r=><article className="ops-record" key={r._id}><div className="ops-record-head"><div><h3>{r.movie?.title||'Unavailable movie'}</h3><span className="engagement-rating">{r.rating} / 5</span></div><span className="ops-pill">{r.hidden?'Hidden':'Visible'}</span></div><p>{r.comment||'Rating only'}</p><small>{localDate(r.updatedAt)}{r.moderationReason?' · '+r.moderationReason:''}</small><button className="button secondary" disabled={op.busy} onClick={()=>{setSelected(r);setReason('');}}>{r.hidden?'Restore review':'Hide review'}</button></article>}</List></section>
    {selected&&<Dialog title={selected.hidden?'Restore review':'Hide review'} busy={op.busy} onClose={()=>setSelected(null)}><form className="ops-form" onSubmit={e=>{e.preventDefault();op.run(v=>moderate(selected._id,{hidden:!selected.hidden,revision:selected.moderationRevision??0,reason},v),'Review moderation saved.',()=>setSelected(null));}}><p>{selected.hidden?'Make this review visible again?':'Remove this review and its rating from the public summary?'}</p><Reason value={reason} onChange={setReason} disabled={op.busy}/><OperationMessage op={op}/><button className="button primary" disabled={op.busy}>Confirm {selected.hidden?'restore':'hide'}</button></form></Dialog>}
  </div>;
}
