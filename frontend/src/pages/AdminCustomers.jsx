import { setCustomerStatus, revokeCustomerSessions } from '../api/admin.js';
import { recordId } from '../utils/admin.js';
import { formatCount, formatDate, formatKobo } from '../utils/format.js';
import { StatusBadge } from '../components/Status.jsx';
import { Details } from '../components/AdminTools.jsx';
import { AdminResource, AuditHistory, CustomerCell, RecentRecordTransactions, ViewRecordButton, displayUser, statusForCustomer } from '../components/AdminRecords.jsx';

function CustomerDetails(record) {
  const statistics=record.statistics;
  return <>
    <div className="detail-intro"><div><h3>{displayUser(record)}</h3><p>{record.email}</p></div><StatusBadge status={statusForCustomer(record)}/></div>
    <Details fields={[['Customer ID',recordId(record)],['Phone',record.phone],['Registered',formatDate(record.createdAt,true)],
      ['Wallet balance',formatKobo(record.wallet?.balanceKobo)],['Wallet status',record.wallet?.status],['Last updated',formatDate(record.updatedAt,true)]]}/>
    {statistics&&<section className="detail-section"><h3>Account activity</h3><Details fields={[
      ['Total rentals',formatCount(statistics.totalRentals)],['Active rentals',formatCount(statistics.activeRentals)],
      ['Invoices',formatCount(statistics.totalInvoices)],['Transactions',formatCount(statistics.totalTransactions)],
      ['Successful deposits',formatCount(statistics.successfulDeposits)],['Successful withdrawals',formatCount(statistics.successfulWithdrawals)],
      ['Active sessions',formatCount(statistics.activeSessions)]]}/></section>}
    <RecentRecordTransactions records={record.recentTransactions}/>
    <AuditHistory records={record.recentAuditLogs}/>
  </>;
}
function customerActions(record) {
  const id=recordId(record);
  const active=record.isActive;
  const actions=[];
  if(typeof active==='boolean') actions.push({title:active?'Suspend customer':'Reactivate customer',danger:active,
    description:active?'This blocks account access and revokes existing sessions. The wallet balance is not edited.':'This restores account access. Previously revoked sessions remain revoked.',
    run:reason=>setCustomerStatus(id,!active,reason),success:active?'Customer suspended.':'Customer reactivated.'});
  if(active===true) actions.push({title:'Revoke sessions',danger:true,description:'Sign this customer out of all existing sessions.',
    run:reason=>revokeCustomerSessions(id,reason),success:'Customer sessions revoked.'});
  return actions;
}
export default function AdminCustomers(){
  return <AdminResource resource="customers" title="Customer management" description="Review customer accounts, wallet summaries and access status."
    searchPlaceholder="Search name or email" filterDefinitions={[{key:'status',label:'Status',options:[['','All statuses'],['active','Active'],['suspended','Suspended']]}]}
    columns={['Customer','Phone','Wallet balance','Status','Registered','Actions']}
    renderRow={(r,view)=><tr key={recordId(r)}><td><CustomerCell user={r}/></td><td>{r.phone??'—'}</td><td className="amount-cell">{formatKobo(r.wallet?.balanceKobo)}</td>
      <td><StatusBadge status={statusForCustomer(r)}/></td><td>{formatDate(r.createdAt)}</td><td><ViewRecordButton onClick={view} name={displayUser(r)}/></td></tr>}
    detailTitle="Customer details" renderDetails={CustomerDetails} actions={customerActions}/>;
}
