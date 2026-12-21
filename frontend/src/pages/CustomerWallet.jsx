import {useCallback,useState} from 'react';
import {Link} from 'react-router-dom';
import {ArrowRight,RefreshCw} from 'lucide-react';
import {walletBalance} from '../api/customer.js';
import {ledger} from '../api/customerWallet.js';
import {useAdminQuery} from '../hooks/useAdminQuery.js';
import {WalletBalance} from '../components/CustomerMoney.jsx';
import {QueryContent,PageControls,FilterSelect,Details,Dialog,Table} from '../components/AdminTools.jsx';
import {StatusBadge} from '../components/Status.jsx';
import {formatDate,formatKobo,label} from '../utils/format.js';
import {validReference} from '../utils/customerWallet.js';
export default function CustomerWallet(){
  const [page,setPage]=useState(1),[type,setType]=useState(''),[selected,setSelected]=useState(null);
  const limit=10;
  const wallet=useAdminQuery(walletBalance,'wallet');
  const load=useCallback(signal=>ledger({page,limit,...(type?{type}:{})},signal),[page,type]);
  const history=useAdminQuery(load,`${page}:${type}`);
  function refresh(){wallet.refresh();history.refresh();}
  return <div className="dashboard"><div className="page-heading"><div><h1>My wallet</h1><p>Manage your balance and review recorded transactions.</p></div><button className="button secondary" disabled={wallet.loading||history.loading} onClick={refresh}><RefreshCw size={16}/> Refresh</button></div>
    <div className="money-grid"><WalletBalance query={wallet} actions/><section className="panel money-section"><div className="panel-heading"><h2>Payment activity</h2></div><Link className="money-quick-link" to="/customer/deposits"><div><strong>Deposits</strong><small>Fund wallet or check an OPay deposit</small></div><ArrowRight size={18}/></Link><Link className="money-quick-link" to="/customer/withdrawals"><div><strong>Withdrawals</strong><small>Verify a beneficiary and review payout history</small></div><ArrowRight size={18}/></Link></section></div>
    <section className="panel money-section"><div className="page-heading"><div><h2>Transaction history</h2><p>Values and statuses are supplied by the wallet ledger.</p></div><FilterSelect label="Transaction type" value={type} options={[[ '', 'All types'],['deposit','Deposit'],['withdrawal','Withdrawal'],['rental_payment','Rental payment']]} onChange={v=>{setType(v);setPage(1);}}/></div>
      <QueryContent query={history}>{d=><><Table columns={['Reference','Type','Amount','Status','Date','Actions']} rows={d.items} empty="No transactions found." renderRow={r=><tr key={r._id??r.id??r.reference}><td data-label="Reference" className="wrap-text">{r.reference??'—'}</td><td data-label="Type">{label(r.type)}</td><td data-label="Amount" className="amount-cell">{formatKobo(r.amountKobo)}</td><td data-label="Status"><StatusBadge status={r.status}/></td><td data-label="Date">{formatDate(r.createdAt,true)}</td><td data-label="Actions"><button className="button secondary" onClick={()=>setSelected(r)}>View details</button></td></tr>}/><PageControls page={page} total={d.total} totalPages={d.totalPages} hasNext={d.hasNext} count={d.items.length} onPage={setPage} loading={history.loading}/></>}</QueryContent>
    </section>
    {selected&&<Dialog title="Wallet transaction details" onClose={()=>setSelected(null)}><div className="detail-intro"><div><h3 className="wrap-id">{selected.reference??'Transaction'}</h3><p>{label(selected.type)}</p></div><StatusBadge status={selected.status}/></div><div className="transaction-amount"><span>Amount</span><strong>{formatKobo(selected.amountKobo)}</strong><span>{selected.currency??'—'}</span></div><Details fields={[[ 'Provider',selected.provider],['Description',selected.description],['Date',formatDate(selected.createdAt,true)],['Provider reference',selected.providerReference]]}/>{validReference('deposit',selected.reference)&&<Link className="button primary" to={'/customer/deposits/'+selected.reference}>Deposit status <ArrowRight size={16}/></Link>}{validReference('withdrawal',selected.reference)&&<Link className="button primary" to={'/customer/withdrawals/'+selected.reference}>Withdrawal status <ArrowRight size={16}/></Link>}</Dialog>}
  </div>;
}
