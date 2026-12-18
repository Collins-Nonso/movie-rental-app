import {useCallback,useState} from 'react';
import {ManagementHeading,QueryContent,Table,PageControls,FilterSelect} from '../components/AdminTools.jsx';
import {DateRange,Period} from '../components/ReportFilters.jsx';
import {loadAudit} from '../api/reports.js';
import {useAdminQuery} from '../hooks/useAdminQuery.js';
import {formatDate} from '../utils/format.js';
import {recordId} from '../utils/admin.js';

export default function AdminAuditLogs(){
  const [range,setRange]=useState({});
  const [action,setAction]=useState('');
  const [page,setPage]=useState(1);
  const params={...range,action,page,limit:10};
  const key=JSON.stringify(params);
  const load=useCallback(signal=>loadAudit(JSON.parse(key),signal),[key]);
  const query=useAdminQuery(load,key);
  return <div className="management-page">
    <ManagementHeading title="Audit logs" description="Review recorded administrative actions, reasons and target references." refresh={query.refresh} loading={query.loading}/>
    <section className="panel">
      <DateRange onApply={r=>{setRange(r);setPage(1);}}>
        <FilterSelect label="Action" value={action} onChange={v=>{setAction(v);setPage(1);}} options={ [['','All actions'],['REPORT_EXPORTED','Report exported']] }/>
      </DateRange>
      <QueryContent query={query}>{data=><>
        <Period period={data.period}/>
        <Table columns={['Action','Administrator ID','Target type','Target ID','Reason','Date (WAT)']} rows={data.items}
          renderRow={r=><tr key={recordId(r)}><td><strong className="wrap-text">{r.action?.replaceAll('_',' ')??'—'}</strong></td><td className="record-id">{r.adminId??'—'}</td><td>{r.targetType??'—'}</td><td className="record-id">{r.targetId??'—'}</td><td><span className="audit-reason">{r.reason??'—'}</span></td><td>{formatDate(r.createdAt,true)}</td></tr>}/>
        <PageControls page={page} total={data.total} totalPages={data.totalPages} count={data.items.length} hasNext={data.hasNext} onPage={setPage}/>
      </>}</QueryContent>
    </section>
  </div>;
}
