import { useCallback, useState } from 'react';
import { Eye } from 'lucide-react';
import { getAdminDetails, listAdmin } from '../api/admin.js';
import { useAdminQuery } from '../hooks/useAdminQuery.js';
import { recordId } from '../utils/admin.js';
import { formatDate, formatKobo, fullName, label } from '../utils/format.js';
import { StatusBadge } from './Status.jsx';
import { ManagementHeading, Filters, FilterSelect, QueryContent, Table, PageControls, Dialog, ReasonAction } from './AdminTools.jsx';

export const displayUser = user => typeof user==='object' && user ? (user.fullName || fullName(user)) : '—';
export const statusForCustomer = record => record.isActive===true?'active':record.isActive===false?'suspended':record.status;
export function CustomerCell({user}) {
  return <div className="record-copy"><strong>{displayUser(user)}</strong><small>{user?.email??'—'}</small></div>;
}
export function ViewRecordButton({onClick,name}) {
  return <button className="button secondary compact" aria-label={`View ${name}`} onClick={onClick}><Eye size={15}/> View</button>;
}
export function RecentRecordTransactions({records}) {
  if(!Array.isArray(records))return null;
  return <section className="detail-section"><h3>Recent transactions</h3>
    <Table columns={['Reference','Type','Amount','Status']} rows={records} empty="No recent transactions." renderRow={(r,i)=><tr key={r.id??r._id??r.reference??i}>
      <td>{r.reference??'—'}</td><td>{label(r.type)}</td><td className="amount-cell">{formatKobo(r.amountKobo)}</td><td><StatusBadge status={r.status}/></td>
    </tr>}/>
  </section>;
}
export function AuditHistory({records}) {
  if(!Array.isArray(records))return null;
  return <section className="detail-section"><h3>Recent administrative actions</h3>
    {records.length?<div className="audit-list">{records.map((r,i)=><article key={r.id??r._id??i}><strong>{label(r.action??r.type)}</strong><p>{r.reason??'—'}</p><small>{formatDate(r.createdAt,true)}</small></article>)}</div>:<p className="muted-note">No recent administrative actions.</p>}
  </section>;
}
function RecordDialog({resource,id,title,onClose,onUpdated,renderDetails,actions,renderActionResult}) {
  const [selected,setSelected]=useState(null);
  const [busy,setBusy]=useState(false);
  const [notice,setNotice]=useState('');
  const [actionResult,setActionResult]=useState(null);
  const load=useCallback(signal=>getAdminDetails(resource,id,signal),[resource,id]);
  const query=useAdminQuery(load,id);
  return <Dialog title={title} busy={busy} onClose={onClose} wide>
    {actionResult && renderActionResult && renderActionResult(actionResult)}
    <QueryContent query={query} text="Loading details…">{record=><>
      {renderDetails(record)}
      {notice&&<p className="form-error" role="alert">{notice}</p>}
      {actions&&(!selected?<div className="dialog-actions action-choices">
        {actions(record).map(action=><button key={action.title} className={`button ${action.danger?'danger':'secondary'}`} onClick={()=>{setActionResult(null);setNotice('');setSelected(action);}}>{action.title}</button>)}
      </div>:<ReasonAction action={selected} onBusy={setBusy} onCancel={()=>setSelected(null)} onComplete={(success,result)=>{
        setActionResult(success?result:null);setSelected(null);setNotice(success?'':'Action not confirmed. Review the refreshed details before retrying.');query.refresh();onUpdated();
      }}/>)}
    </>}</QueryContent>
  </Dialog>;
}
export function AdminResource({resource,title,description,searchPlaceholder,filterDefinitions,columns,renderRow,detailTitle,renderDetails,actions,identify=recordId,renderActionResult,headerContent}) {
  const [search,setSearch]=useState('');
  const [filters,setFilters]=useState({});
  const [page,setPage]=useState(1);
  const [selected,setSelected]=useState(null);
  const limit=10;
  const params={page,limit,...(search?{search}:{}),...Object.fromEntries(Object.entries(filters).filter(([,v])=>v))};
  const key=JSON.stringify(params);
  const load=useCallback(signal=>listAdmin(resource,JSON.parse(key),signal),[resource,key]);
  const query=useAdminQuery(load,key);
  return <div className="management-page">
    <ManagementHeading title={title} description={description} refresh={query.refresh} loading={query.loading}/>
    {headerContent}
    <section className="panel">
      <Filters search={search} onSearch={searchPlaceholder?v=>{setSearch(v);setPage(1);}:undefined} placeholder={searchPlaceholder}>
        {filterDefinitions.map(f=><FilterSelect key={f.key} label={f.label} value={filters[f.key]??''} options={f.options} onChange={v=>{setFilters(old=>({...old,[f.key]:v}));setPage(1);}}/>)}
      </Filters>
      <QueryContent query={query}>{data=><>
        <Table columns={columns} rows={data.items} renderRow={r=>renderRow(r,()=>setSelected(identify(r)))}/>
        <PageControls page={page} total={data.total} totalPages={data.totalPages} count={data.items.length} hasNext={data.hasNext} onPage={setPage}/>
      </>}</QueryContent>
    </section>
    {selected&&<RecordDialog resource={resource} id={selected} title={detailTitle} onClose={()=>setSelected(null)} onUpdated={query.refresh} renderDetails={renderDetails} actions={actions} renderActionResult={renderActionResult}/>}
  </div>;
}
