import { Link } from 'react-router-dom';
import { Printer } from 'lucide-react';
import { recordId } from '../utils/admin.js';
import { formatDate, formatKobo, label } from '../utils/format.js';
import { StatusBadge } from '../components/Status.jsx';
import { Details } from '../components/AdminTools.jsx';
import { AdminResource, CustomerCell, ViewRecordButton, displayUser } from '../components/AdminRecords.jsx';

function TransactionDetails(record) {
  return <>
    <div className="detail-intro"><div><h3>{record.reference??'Transaction'}</h3><p>{label(record.type)}</p></div><StatusBadge status={record.status}/></div>
    <div className="transaction-amount"><span>Transaction amount</span><strong>{formatKobo(record.amountKobo)}</strong><span>{record.currency??'NGN'}</span></div>
    <Details fields={[['Transaction ID',recordId(record)],['Customer',displayUser(record.user)],['Customer email',record.user?.email],
      ['Wallet ID',typeof record.wallet==='string'?record.wallet:record.wallet?._id??record.wallet?.id],
      ['Provider',record.provider],['Provider reference',record.providerReference],
      ['Description',record.description],['Created',formatDate(record.createdAt,true)],['Last updated',formatDate(record.updatedAt,true)]]}/>
    <div className="dialog-actions"><Link className="button secondary" to={`/admin/transactions/${encodeURIComponent(recordId(record))}/print`}><Printer size={16}/> Print / save transaction</Link></div>
    <p className="muted-note">Transactions are read-only. Payment verification and reconciliation are handled by the backend.</p>
  </>;
}
export default function AdminTransactions(){
  return <AdminResource resource="transactions" title="Transaction management" description="Inspect the recorded wallet and rental transaction history."
    searchPlaceholder="Search transaction reference"
    filterDefinitions={[
      {key:'type',label:'Type',options:[['','All types'],['deposit','Deposit'],['withdrawal','Withdrawal'],['rental_payment','Rental payment']]},
      {key:'status',label:'Status',options:[['','All statuses'],['successful','Successful'],['pending','Pending'],['failed','Failed']]}
    ]}
    columns={['Reference','Customer','Type','Provider','Amount','Status','Date','Actions']}
    renderRow={(r,view)=><tr key={recordId(r)}><td><strong className="wrap-text">{r.reference??'—'}</strong></td><td><CustomerCell user={r.user}/></td>
      <td>{label(r.type)}</td><td>{r.provider??'—'}</td><td className="amount-cell">{formatKobo(r.amountKobo)}</td><td><StatusBadge status={r.status}/></td>
      <td>{formatDate(r.createdAt)}</td><td><ViewRecordButton onClick={view} name={r.reference??recordId(r)}/></td></tr>}
    detailTitle="Transaction details" renderDetails={TransactionDetails}/>;
}
