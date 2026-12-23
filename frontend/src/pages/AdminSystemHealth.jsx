import {useCallback} from 'react';
import {Activity,Clock,ShieldCheck,Server} from 'lucide-react';
import {api,responseData} from '../api/client.js';
import {useAdminQuery} from '../hooks/useAdminQuery.js';
import {ManagementHeading,QueryContent,Table} from '../components/AdminTools.jsx';
export default function AdminSystemHealth(){
  const load=useCallback(signal=>api.get('/monitoring',{signal}).then(responseData),[]);
  const query=useAdminQuery(load,'system-health');
  return <div className="dashboard"><ManagementHeading title="System health" description="Live process metrics and database readiness. Refresh to get a new snapshot." refresh={query.refresh} loading={query.loading}/>
    <QueryContent query={query}>{data=><><section className="ops-health-grid">
      {[['Database readiness',data.ready?'Ready':'Unavailable',ShieldCheck],['Process uptime',Math.floor(data.uptimeSeconds/60)+' min',Server],['Completed requests',data.requests,Activity],['Average response',data.averageDurationMs+' ms',Clock]].map(([label,value,Icon])=><article key={label} className="panel ops-health-card"><Icon size={24}/><p>{label}</p><strong>{value}</strong></article>)}
      </section><section className="panel ops-panel"><h2>Request outcomes</h2><div className="ops-health-grid">{Object.entries(data.statusClasses).map(([key,value])=><div key={key} className="ops-health-card"><small>{key==='other'?'Other / interrupted':key}</small><strong>{value}</strong></div>)}</div><p className="muted-note">In flight: {data.inFlight} · Aborted: {data.aborted} · Maximum duration: {data.maxDurationMs} ms</p></section>
      <section className="panel ops-panel"><h2>API activity</h2><Table columns={['Area','Requests','Server errors','Average duration']} rows={data.groups} renderRow={row=><tr key={row.group}><td>{row.group}</td><td>{row.requests}</td><td>{row.errors}</td><td>{row.averageDurationMs} ms</td></tr>}/><p className="muted-note">Metrics are process-local, reset on restart and include streaming transfer time. No request contents or credentials are shown.</p></section></>}</QueryContent>
    </div>;
}
