import {formatDate,formatKobo,label} from './format.js';
const clean=value=>typeof value==='string'&&value.trim()?value:'—';
const id=value=>clean(typeof value==='string'?value:value?.id??value?._id);
const date=value=>value&&formatDate(value,true)!=='—'?formatDate(value,true)+' WAT':'—';
const customerName=user=>clean(user?.fullName||[user?.firstName,user?.lastName].filter(Boolean).join(' '));

export function documentModel(kind,record,expectedId) {
  if(!['invoices','transactions'].includes(kind)||!record||
      id(record)!==expectedId||!expectedId||expectedId==='—'||
      !Number.isSafeInteger(record.amountKobo)||record.amountKobo<0||record.currency!=='NGN'||
      typeof record.status!=='string'||!record.status.trim())
    throw new Error('Cannot print: record identity, amount, currency or status is invalid.');
  const invoice=kind==='invoices';
  const reference=clean(invoice?record.invoiceNumber:record.reference);
  if(reference==='—')throw new Error('Cannot print: reference is missing.');
  const complete=invoice?record.status==='paid':record.status==='successful';
  const title=invoice?'Rental invoice':complete?'Wallet transaction receipt':'Wallet transaction record';
  const description=clean(record.description??(invoice?'Movie rental':label(record.type)));
  const rows=invoice?[
    ['Invoice ID',id(record)],['Issued',date(record.issuedAt)],['Paid',date(record.paidAt)],
    ['Movie',clean(record.rental?.movie?.title??record.movie?.title)],
    ['Rental ID',id(record.rental)],['Transaction ID',id(record.transaction)]
  ]:[
    ['Transaction ID',id(record)],['Transaction type',label(record.type)],['Recorded',date(record.createdAt)],
    ['Last updated',date(record.updatedAt)],['Provider',clean(record.provider)],
    ['Provider reference',clean(record.providerReference)],['Wallet ID',id(record.wallet)]
  ];
  return {title,reference,status:label(record.status),complete,description,rows,
    amount:formatKobo(record.amountKobo),currency:record.currency,
    customer:customerName(record.user),email:clean(record.user?.email),
    disclaimer:invoice?'This is the invoice as recorded by Movie Rental. Payment status is shown exactly as supplied by the backend.':
      'This document records wallet ledger activity. It does not independently confirm a bank payout or payment-provider settlement.',
    warning:!complete?'Not confirmed as '+(invoice?'paid':'successful')+' — this document is not proof of payment.':'',
  };
}
