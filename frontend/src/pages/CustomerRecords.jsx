import { useCallback,useEffect,useState } from 'react';
import { Link,useParams,useLocation } from 'react-router-dom';
import { ArrowLeft,ArrowRight,Clock,Ticket,ReceiptText,Printer,RefreshCw } from 'lucide-react';
import { BrandMark } from '../components/Brand.jsx';
import { customerRecords,customerRecord } from '../api/customer.js';
import { useAdminQuery } from '../hooks/useAdminQuery.js';
import { Details,FilterSelect,PageControls,QueryContent } from '../components/AdminTools.jsx';
import { StatusBadge } from '../components/Status.jsx';
import { formatKobo,formatDate } from '../utils/format.js';
import { recordId } from '../utils/admin.js';
import { linkedId,rentalTitle,remainingSeconds,timeLeft } from '../utils/customer.js';

function Countdown({rental}){
  const [now,setNow]=useState(Date.now);
  useEffect(()=>{const timer=setInterval(()=>setNow(Date.now()),1000);return()=>clearInterval(timer);},[]);
  const seconds=remainingSeconds(rental,now);
  return rental.status==='active'?<span className="rental-countdown"><Clock size={15}/>{timeLeft(seconds)}</span>:null;
}
const rentalStatusOptions=[['','All rentals'],['active','Active'],['expired','Expired']];
const invoiceStatusOptions=[['','All invoices'],['paid','Paid']];
export function CustomerRecords({resource}){
  const rentals=resource==='rentals';
  const [page,setPage]=useState(1),[status,setStatus]=useState('');
  const limit=10;
  const load=useCallback(signal=>customerRecords(resource,{page,limit,...(status?{status}:{})},signal),[resource,page,status]);
  const query=useAdminQuery(load,`${resource}:${page}:${status}`);
  return <div className="dashboard"><div className="page-heading"><div><h1>{rentals?'My rentals':'My invoices'}</h1><p>{rentals?'Manage your rental library and access periods.':'View your rental receipts and payment records.'}</p></div><button className="button secondary" disabled={query.loading} onClick={query.refresh}><RefreshCw size={16}/> Refresh</button></div>
    <div className="panel catalogue-filters"><FilterSelect label="Status" value={status} options={rentals?rentalStatusOptions:invoiceStatusOptions} onChange={v=>{setStatus(v);setPage(1);}}/></div>
    <QueryContent query={query}>{data=><><div className="panel customer-record-list">{data.items.length?data.items.map(r=><Link key={recordId(r)} className="customer-record" to={`/customer/${resource}/${encodeURIComponent(recordId(r))}`}><span className="record-icon">{rentals?<Ticket size={23}/>:<ReceiptText size={23}/>}</span><div className="record-title"><strong>{rentals?rentalTitle(r):r.invoiceNumber||'Invoice'}</strong><small>{rentals?`Ends ${formatDate(r.endDate,true)} WAT`:formatDate(r.issuedAt??r.createdAt,true)+' WAT'}</small>{rentals&&<Countdown rental={r}/>}</div><div className="record-price"><strong>{formatKobo(rentals?r.rentalPriceKobo:r.amountKobo)}</strong><StatusBadge status={r.status}/></div><ArrowRight size={18} className="record-arrow"/></Link>):<div className="empty-panel">{rentals?'No rentals found.':'No invoices found.'}{rentals&&!status&&<div><Link className="customer-textlink" to="/customer/movies">Browse movies <ArrowRight size={15}/></Link></div>}</div>}</div>
      <PageControls page={page} total={data.total} totalPages={data.totalPages} hasNext={data.hasNext} count={data.items.length} onPage={setPage} loading={query.loading}/></>}</QueryContent>
  </div>;
}
export function CustomerRecordDetails({resource}){
  const {id}=useParams(),location=useLocation();
  const rentals=resource==='rentals';
  const load=useCallback(signal=>customerRecord(resource,id,signal),[resource,id]);
  const query=useAdminQuery(load,`${resource}:${id}`);
  return <div className="dashboard customer-record-detail">
    <div className="page-heading customer-print-hide"><Link className="customer-textlink" to={`/customer/${resource}`}><ArrowLeft size={16}/> Back to {rentals?'rentals':'invoices'}</Link><div className="page-actions"><button className="button secondary" onClick={query.refresh} disabled={query.loading}><RefreshCw size={16}/> Refresh</button>{!rentals&&query.data&&<button className="button primary" onClick={()=>window.print()}><Printer size={17}/> Print invoice</button>}</div></div>
    <QueryContent query={query}>{r=>rentals?<section className="panel customer-receipt">
      {location.state?.checkoutConfirmed&&<div className="checkout-success" role="status">Rental confirmed. Your rental and invoice are ready.</div>}
      <div className="detail-intro"><div><h1>{rentalTitle(r)}</h1><p>Rental details</p></div><StatusBadge status={r.status}/></div>
      <div className="transaction-amount"><span>Rental price</span><strong>{formatKobo(r.rentalPriceKobo)}</strong><span>{r.currency||'—'}</span></div><Countdown rental={r}/>
      <Details fields={[[ 'Rental ID',recordId(r)],['Movie',rentalTitle(r)],['Access starts',formatDate(r.startDate,true)+' WAT'],['Access ends',formatDate(r.endDate,true)+' WAT'],['Rental duration',Number.isSafeInteger(r.rentalDurationHours)?r.rentalDurationHours+' hours':null],['Transaction ID',linkedId(r.transaction)]]}/>
      <p className="muted-note">{r.status==='active'&&remainingSeconds(r)>0?'Watch the movie while your rental is active.':'Playback is unavailable outside an active rental period.'}</p>
      <div className="dialog-actions customer-print-hide">{r.status==='active'&&remainingSeconds(r)>0&&<Link className="button primary" to={`/customer/rentals/${recordId(r)}/watch`}>Watch movie</Link>}{linkedId(r.movie)&&<Link className="button secondary" to={`/customer/movies/${encodeURIComponent(linkedId(r.movie))}`}>Movie details</Link>}<Link className="button primary" to={location.state?.invoiceId||linkedId(r.invoice)?`/customer/invoices/${encodeURIComponent(location.state?.invoiceId||linkedId(r.invoice))}`:'/customer/invoices'}>View invoice <ArrowRight size={16}/></Link></div>
    </section>:<section className="panel customer-receipt">
      <div className="detail-intro"><div><div className="invoice-brand"><BrandMark size={32}/><p>Movie Shop · Invoice</p></div><h1>{r.invoiceNumber||'Invoice'}</h1></div><StatusBadge status={r.status}/></div>
      <div className="transaction-amount"><span>Invoice amount</span><strong>{formatKobo(r.amountKobo)}</strong><span>{r.currency||'—'}</span></div>
      <Details fields={[[ 'Invoice ID',recordId(r)],['Description',r.description],['Movie',r.rental?.movie?.title||r.movie?.title],['Issued',r.issuedAt?formatDate(r.issuedAt,true)+' WAT':null],['Paid',r.paidAt?formatDate(r.paidAt,true)+' WAT':null],['Rental ID',linkedId(r.rental)],['Transaction ID',linkedId(r.transaction)],['Payment status',r.status]]}/>
      <p className="muted-note">Invoice data is read-only and supplied by the Movie Shop API.</p>
      {linkedId(r.rental)&&<div className="dialog-actions customer-print-hide"><Link className="button secondary" to={`/customer/rentals/${encodeURIComponent(linkedId(r.rental))}`}>View rental <ArrowRight size={16}/></Link></div>}
    </section>}</QueryContent>
  </div>;
}
