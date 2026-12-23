import {useState,useEffect} from 'react';
import {Settings as SettingsIcon} from 'lucide-react';
import {settings,updateSettings} from '../api/operations.js';
import {useAdminQuery} from '../hooks/useAdminQuery.js';
import {ManagementHeading,QueryContent} from '../components/AdminTools.jsx';
import {Field,Reason,OperationMessage,useOperation} from '../components/OperationsTools.jsx';
function SettingsForm({data,op}){
  const [form,setForm]=useState(data),[reason,setReason]=useState('');
  useEffect(()=>{setForm(data);setReason('');},[data]);
  const set=(key,value)=>setForm(f=>({...f,[key]:value}));
  return <form className="panel ops-form" onSubmit={e=>{e.preventDefault();op.run(v=>updateSettings({...form,reason},v),'Settings updated.');}}>
    <div className="panel-heading"><h2><SettingsIcon size={19}/> Customer-facing settings</h2><span className="muted-note">Revision {data.revision}</span></div>
    <Field label="Support email (optional)"><input type="email" value={form.supportEmail} maxLength={254} onChange={e=>set('supportEmail',e.target.value)}/></Field>
    <Field label="Support hours"><input value={form.supportHours} maxLength={160} placeholder="e.g. Monday–Friday, 9am–5pm WAT" onChange={e=>set('supportHours',e.target.value)}/></Field>
    <label className="ops-check"><input type="checkbox" checked={form.supportEnabled} onChange={e=>set('supportEnabled',e.target.checked)}/> Allow new support tickets</label>
    <label className="ops-check"><input type="checkbox" checked={form.reviewsEnabled} onChange={e=>set('reviewsEnabled',e.target.checked)}/> Allow verified-renter review submissions and edits</label>
    <p className="muted-note">Existing ticket replies, review deletions and the payment and playback systems are unaffected.</p>
    <Reason value={reason} onChange={setReason} disabled={op.busy}/>
    <OperationMessage op={op}/><button className="button primary" disabled={op.busy}>Save settings</button>
  </form>;
}
export default function AdminSettings(){
  const query=useAdminQuery(settings,'system-settings');
  const op=useOperation(query.refresh);
  return <div className="dashboard"><ManagementHeading title="System settings" description="Manage customer support availability and review submission policies." refresh={query.refresh} loading={query.loading}/><QueryContent query={query}>{data=><SettingsForm data={data} op={op}/>}</QueryContent></div>;
}
