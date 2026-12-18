import { setWalletStatus } from '../api/admin.js';
import { recordId } from '../utils/admin.js';
import { formatDate, formatKobo } from '../utils/format.js';
import { Wallet } from 'lucide-react';
import { StatusBadge } from '../components/Status.jsx';
import { Details } from '../components/AdminTools.jsx';
import { AdminResource, AuditHistory, CustomerCell, RecentRecordTransactions, ViewRecordButton, displayUser } from '../components/AdminRecords.jsx';

function WalletDetails(record) {
  return <>
    <div className="detail-intro"><div><h3>{displayUser(record.user)}</h3><p>{record.user?.email??'Wallet owner'}</p></div><StatusBadge status={record.status}/></div>
    <div className="balance-hero"><div><span>Recorded wallet balance</span><strong>{formatKobo(record.balanceKobo)}</strong></div><Wallet size={25}/></div>
    <Details fields={[['Wallet ID',recordId(record)],['Currency',record.currency],['Created',formatDate(record.createdAt,true)],['Last updated',formatDate(record.updatedAt,true)]]}/>
    <RecentRecordTransactions records={record.recentTransactions}/>
    <AuditHistory records={record.recentAuditLogs}/>
  </>;
}
function walletActions(record) {
  if(!['active','suspended'].includes(record.status))return [];
  const active=record.status==='active';
  return [{title:active?'Suspend wallet':'Reactivate wallet',danger:active,
    description:active?'This changes wallet availability, not its balance. Established settlement obligations may still be processed by the backend.':'This restores wallet availability. It does not credit or debit the wallet.',
    run:reason=>setWalletStatus(recordId(record),active?'suspended':'active',reason),success:active?'Wallet suspended.':'Wallet reactivated.'}];
}
export default function AdminWallets(){
  return <AdminResource resource="wallets" title="Wallet management" description="Inspect customer balances and control wallet availability."
    filterDefinitions={[{key:'status',label:'Status',options:[['','All statuses'],['active','Active'],['suspended','Suspended']]}]}
    columns={['Customer','Wallet ID','Balance','Currency','Status','Updated','Actions']}
    renderRow={(r,view)=><tr key={recordId(r)}><td><CustomerCell user={r.user}/></td><td className="record-id" title={recordId(r)}>{recordId(r)}</td>
      <td className="amount-cell">{formatKobo(r.balanceKobo)}</td><td>{r.currency??'—'}</td><td><StatusBadge status={r.status}/></td><td>{formatDate(r.updatedAt)}</td><td><ViewRecordButton onClick={view} name={recordId(r)}/></td></tr>}
    detailTitle="Wallet details" renderDetails={WalletDetails} actions={walletActions}/>;
}
