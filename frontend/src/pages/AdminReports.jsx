import {useCallback,useRef,useState} from 'react';
import {ArrowDownLeft,ArrowUpRight,Banknote,RotateCcw,Download,ChartColumn} from 'lucide-react';
import {BarChart,Bar,XAxis,YAxis,Tooltip,CartesianGrid,ResponsiveContainer,Legend} from 'recharts';
import toast from 'react-hot-toast';
import MetricCard from '../components/MetricCard.jsx';
import {ManagementHeading,QueryContent,Table} from '../components/AdminTools.jsx';
import {DateRange,Period} from '../components/ReportFilters.jsx';
import {useAdminQuery} from '../hooks/useAdminQuery.js';
import {downloadReport,loadReports} from '../api/reports.js';
import {errorMessage} from '../api/client.js';
import {dailyChartRows,exportResources} from '../utils/reports.js';
import {formatCount,formatKobo,formatDate,label} from '../utils/format.js';

const palette=['var(--chart-accent)','#477ec3','#c68a35','#9965cc','#728197'];
const money=o=>formatKobo(o?.amountKobo);
function GroupTable({title,items,withAmount=true,transaction=false}){
  if(!Array.isArray(items))return null;
  return <section className="panel report-breakdown">
    <div className="panel-heading"><h2>{title}</h2></div>
    <Table columns={[...(transaction?['Type','Status']:['Status']),'Count',...(withAmount?['Amount']:[])]} rows={items}
      renderRow={(r,i)=><tr key={i}>{transaction?<><td>{label(r.group?.type)}</td><td>{label(r.group?.status)}</td></>:<td>{label(r.group)}</td>}
        <td>{formatCount(r.count)}</td>{withAmount&&<td className="amount-cell">{money(r)}</td>}</tr>}/>
  </section>;
}
function DailyChart({items}){
  const {rows,series}=dailyChartRows(items);
  return <section className="panel chart-panel report-chart">
    <div className="panel-heading"><div><h2>Daily transaction amounts</h2><p>Transaction amounts by type and UTC date (NGN)</p></div><ChartColumn size={22}/></div>
    {!rows.length?<div className="empty-panel">No daily transaction data for this period.</div>:<>
      <div className="chart-area" role="img" aria-label="Daily transaction amounts chart">
        <ResponsiveContainer width="100%" height="100%" minWidth={0}>
          <BarChart data={rows} maxBarSize={56} margin={{top:8,right:10,left:0,bottom:10}}>
            <CartesianGrid vertical={false} stroke="var(--chart-grid)" strokeDasharray="4 4"/>
            <XAxis dataKey="date" tickFormatter={v=>v.slice(5)} tick={{fontSize:11,fill:"var(--muted)"}} tickLine={false} minTickGap={18}/>
            <YAxis tickFormatter={v=>new Intl.NumberFormat('en-NG',{notation:'compact',maximumFractionDigits:1}).format(v/100)} tick={{fontSize:11,fill:"var(--muted)"}} width={56}/>
            <Tooltip formatter={(v,k)=>[formatKobo(v),label(series.find(s=>s.key===k)?.type??k)]}/>
            <Legend formatter={k=>label(series.find(s=>s.key===k)?.type??k)}/>
            {series.map((s,i)=><Bar key={s.key} dataKey={s.key} fill={palette[i%palette.length]} radius={[3,3,0,0]} isAnimationActive={false}/>)}
          </BarChart>
        </ResponsiveContainer>
      </div>
      <details className="chart-data"><summary>View daily report data</summary>
        <Table columns={['UTC date','Transaction type','Count','Amount']} rows={items} renderRow={(r,i)=><tr key={i}><td>{r.date}</td><td>{label(r.type)}</td><td>{formatCount(r.count)}</td><td>{money(r)}</td></tr>}/>
      </details>
    </>}
  </section>;
}
function ExportPanel({period,onBusy,busy}){
  const [resource,setResource]=useState('transactions');
  const [error,setError]=useState('');
  const lock=useRef(false);
  async function download(){
    if(lock.current)return;
    lock.current=true;onBusy(true);setError('');
    try{await downloadReport(resource,period);toast.success('CSV download requested.');}
    catch(err){setError(err.response?.status===401?'Session expired. Refresh the report before trying the export again.':errorMessage(err));}
    finally{lock.current=false;onBusy(false);}
  }
  return <section className="panel export-panel"><div className="panel-heading"><div><h2>Export CSV</h2><p>Download a server-generated report for the displayed period. Exports are recorded in audit logs.</p></div></div>
    <div className="export-controls"><label className="filter-select"><span>Report resource</span><select value={resource} onChange={e=>setResource(e.target.value)} disabled={busy}>{exportResources.map(r=><option key={r} value={r}>{label(r)}</option>)}</select></label>
    <button className="button primary" onClick={download} disabled={busy}><Download size={17}/>{busy?'Exporting…':'Download CSV'}</button></div>
    {error&&<div role="alert" className="form-error">{error}</div>}
  </section>;
}
export default function AdminReports(){
  const [range,setRange]=useState({});
  const [exportBusy,setExportBusy]=useState(false);
  const key=JSON.stringify(range);
  const load=useCallback(signal=>loadReports(JSON.parse(key),signal),[key]);
  const query=useAdminQuery(load,key);
  return <div className="management-page">
    <ManagementHeading title="Reports & analytics" description="Revenue, transaction activity, rentals and wallet summaries." refresh={query.refresh} loading={query.loading||exportBusy}/>
    <section className="panel"><DateRange onApply={setRange} disabled={exportBusy}/></section>
    <QueryContent query={query} text="Loading reports…">{({summary:s,daily,topMovies})=>{
      const totals=s.successfulTransactions??{};
      return <>
        <div className="report-context"><Period period={s.period}/><span>Payments: {s.paymentEnvironment??'—'} · Withdrawals: {s.withdrawalEnvironment??'—'}</span><span>Generated: {formatDate(s.generatedAt,true)} WAT</span></div>
        <div className="metric-grid">
          <MetricCard title="Wallet deposits" value={money(totals.walletDeposits)} detail="Successful deposits" Icon={ArrowDownLeft}/>
          <MetricCard title="Wallet withdrawals" value={money(totals.walletWithdrawals)} detail="Successful withdrawals" Icon={ArrowUpRight} tone="blue"/>
          <MetricCard title="Gross rental charges" value={money(totals.grossRentalCharges)} detail="Not net profit" Icon={Banknote} tone="amber"/>
          <MetricCard title="Refund credits" value={money(totals.refundCredits)} detail="Successful refund credits" Icon={RotateCcw} tone="violet"/>
        </div>
        <div className="report-note">Basis: record creation date (UTC), current recorded statuses. Wallet balances are a current snapshot, not historical balances. Deposits are not rental revenue.</div>
        <DailyChart items={daily}/>
        <section className="panel"><div className="panel-heading"><div><h2>Top movies</h2><p>Backend-ranked movies for this period</p></div></div>
          <Table columns={['Movie','Rentals','Gross charges']} rows={topMovies} renderRow={(r,i)=><tr key={r.movieId??i}><td><strong>{r.title??'—'}</strong></td><td>{formatCount(r.rentalCount)}</td><td className="amount-cell">{money(r.grossCharges)}</td></tr>}/>
        </section>
        <div className="report-breakdowns">
          <GroupTable title="Transaction breakdown" items={s.transactions} transaction/>
          <GroupTable title="Payment records" items={s.payments}/>
          <GroupTable title="Withdrawal records" items={s.withdrawals}/>
          <GroupTable title="Rentals" items={s.rentals} withAmount={false}/>
          <GroupTable title="Invoices" items={s.invoices}/>
          <GroupTable title="Wallet balances (current snapshot)" items={s.walletBalances}/>
        </div>
        <ExportPanel period={s.period} onBusy={setExportBusy} busy={exportBusy}/>
      </>;
    }}</QueryContent>
  </div>;
}
