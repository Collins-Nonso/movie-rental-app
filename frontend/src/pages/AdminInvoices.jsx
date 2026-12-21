import { Link } from 'react-router-dom';
import { Printer } from 'lucide-react';
import { AdminResource, CustomerCell, ViewRecordButton, displayUser } from '../components/AdminRecords.jsx';
import { Details } from '../components/AdminTools.jsx';
import { StatusBadge } from '../components/Status.jsx';
import { recordId } from '../utils/admin.js';
import { linkedId } from '../utils/reports.js';
import { formatKobo, formatDate } from '../utils/format.js';

function InvoiceDetails(r){
  return <>
    <div className="detail-intro"><div><h3>{r.invoiceNumber??'Invoice'}</h3><p>{recordId(r)}</p></div><StatusBadge status={r.status}/></div>
    <div className="transaction-amount"><span>Invoice amount</span><strong>{formatKobo(r.amountKobo)}</strong><span>{r.currency??'—'}</span></div>
    <Details fields={[['Customer',displayUser(r.user)],['Customer email',r.user?.email],['Description',r.description],
      ['Movie',r.rental?.movie?.title??r.movie?.title],['Rental ID',linkedId(r.rental)],['Transaction ID',linkedId(r.transaction)],
      ['Issued',formatDate(r.issuedAt,true)],['Paid',formatDate(r.paidAt,true)],['Created',formatDate(r.createdAt,true)]]}/>
    <div className="dialog-actions"><Link className="button secondary" to={`/admin/invoices/${encodeURIComponent(recordId(r))}/print`}><Printer size={16}/> Print / save invoice</Link></div>
    <p className="muted-note">Read-only invoice. The backend controls payment and invoice status.</p>
  </>;
}
export default function AdminInvoices(){
  return <AdminResource resource="invoices" title="Invoice management" description="Inspect rental invoices, payment status and linked records."
    searchPlaceholder="Search invoice number" filterDefinitions={[{key:'status',label:'Status',options:[['','All statuses'],['paid','Paid']]}]}
    columns={['Invoice number','Customer','Amount','Issued','Paid','Status','Actions']}
    renderRow={(r,view)=><tr key={recordId(r)}><td><strong>{r.invoiceNumber??'—'}</strong><small>{r.description??''}</small></td><td><CustomerCell user={r.user}/></td>
      <td className="amount-cell">{formatKobo(r.amountKobo)}</td><td>{formatDate(r.issuedAt??r.createdAt)}</td><td>{formatDate(r.paidAt)}</td>
      <td><StatusBadge status={r.status}/></td><td><ViewRecordButton onClick={view} name={r.invoiceNumber??recordId(r)}/></td></tr>}
    detailTitle="Invoice details" renderDetails={InvoiceDetails}/>;
}
