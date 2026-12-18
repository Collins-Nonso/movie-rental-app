import { useState } from 'react';
import { AdminResource, CustomerCell, ViewRecordButton, displayUser } from '../components/AdminRecords.jsx';
import { Details } from '../components/AdminTools.jsx';
import { StatusBadge } from '../components/Status.jsx';
import { formatKobo, formatDate, label } from '../utils/format.js';
import { paymentReference, canReconcile, linkedId } from '../utils/reports.js';
import { reconcileRecord } from '../api/reports.js';
import { BadgeCheck, ShieldAlert } from 'lucide-react';

function PaymentDetails({record,kind}) {
  const withdrawal=kind==='withdrawals';
  return <>
    <div className="detail-intro"><div><h3>{record.reference}</h3><p>{withdrawal?'Withdrawal':'Wallet deposit'} · {record.provider??'—'}</p></div><StatusBadge status={record.status}/></div>
    <div className="transaction-amount"><span>Amount</span><strong>{formatKobo(record.amountKobo)}</strong><span>{record.currency??'—'} · {record.environment??'Unknown environment'}</span></div>
    <Details fields={[
      ['Customer',displayUser(record.user)],['Customer email',record.user?.email],
      ['Wallet ID',linkedId(record.wallet)],['Provider reference',record.providerReference],
      ['Provider status',record.providerStatus],['Environment',record.environment],
      ['Created',formatDate(record.createdAt,true)],['Verified',formatDate(record.verifiedAt,true)],
      ...(withdrawal?[['Bank code',record.beneficiary?.bankCode],['Debit transaction',linkedId(record.debitTransaction)],['Reversal transaction',linkedId(record.reversalTransaction)],['Completed',formatDate(record.completedAt,true)]]
        :[['Settlement transaction',linkedId(record.transaction)],['Settled',formatDate(record.settledAt,true)]])
    ]}/>
    {!canReconcile(record)&&<p className="muted-note">Verification is enabled only for sandbox OPay records in this development batch.</p>}
  </>;
}
function Result(result) {
  return <div className="reconciliation-result" role="status"><BadgeCheck size={22}/><div>
    <strong>Verification response received</strong>
    <p>{result.previouslySettled===true?'Already settled — backend reported previous settlement.':'Review the recorded status and refreshed details.'}</p>
    <p>Previous: {label(result.previousStatus)} · Current: {label(result.currentStatus)}</p>
  </div></div>;
}
const statusFilter={key:'status',label:'Status',options:[['','All statuses'],['successful','Successful'],['pending','Pending'],['failed','Failed']]};
const providerFilter={key:'provider',label:'Provider',options:[['','All providers'],['OPay','OPay']]};
export default function AdminPayments(){
  const [resource,setResource]=useState('payments');
  const withdrawal=resource==='withdrawals';
  return <AdminResource key={resource} resource={resource} title={withdrawal?'Withdrawal management':'Payment & reconciliation'}
      description={withdrawal?'Review payout records and verify their recorded status.':'Review wallet deposits and reconcile existing OPay records.'}
      headerContent={<div className="payment-tools"><div className="segmented-admin" aria-label="Payment records">
      <button className={withdrawal?'':'selected'} aria-pressed={!withdrawal} onClick={()=>setResource('payments')}>Deposits</button>
      <button className={withdrawal?'selected':''} aria-pressed={withdrawal} onClick={()=>setResource('withdrawals')}>Withdrawals</button>
    </div>
    <div className="sandbox-notice"><ShieldAlert size={17}/> Reconciliation may settle an existing deposit or withdrawal. Only sandbox OPay records can be verified from this interface.</div></div>}
      searchPlaceholder="Search payment reference" filterDefinitions={[statusFilter,providerFilter]} identify={paymentReference}
      columns={['Reference','Customer','Provider','Environment','Amount','Status','Created','Actions']}
      renderRow={(r,view)=><tr key={paymentReference(r)}><td className="wrap-text"><strong>{r.reference}</strong><small>{r.providerReference??'—'}</small></td><td><CustomerCell user={r.user}/></td>
        <td>{r.provider??'—'}</td><td>{r.environment??'—'}</td><td className="amount-cell">{formatKobo(r.amountKobo)}</td>
        <td><StatusBadge status={r.status}/></td><td>{formatDate(r.createdAt)}</td><td><ViewRecordButton onClick={view} name={r.reference}/></td></tr>}
      detailTitle={withdrawal?'Withdrawal details':'Deposit details'} renderDetails={record=><PaymentDetails record={record} kind={resource}/>}
      actions={record=>canReconcile(record)?[{title:'Verify & reconcile',danger:false,
        description:'Request verification of this existing sandbox record. The backend may settle or reverse an eligible transaction. This does not create a new payment or payout. Review the reference before confirming.',
        run:reason=>reconcileRecord(resource,record,reason),success:'Verification response received.'}]:[]}
      renderActionResult={Result}/>;
}
