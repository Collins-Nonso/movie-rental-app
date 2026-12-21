import {useCallback} from 'react';
import {Link,useParams} from 'react-router-dom';
import {ArrowLeft,Printer,RefreshCw} from 'lucide-react';
import {getAdminDetails} from '../api/admin.js';
import {useAdminQuery} from '../hooks/useAdminQuery.js';
import {QueryContent} from '../components/AdminTools.jsx';
import {BrandMark} from '../components/Brand.jsx';
import {documentModel} from '../utils/documents.js';

export default function AdminDocument({kind}){
  const {id}=useParams();
  const load=useCallback(async signal=>documentModel(kind,await getAdminDetails(kind,id,signal),id),[kind,id]);
  const query=useAdminQuery(load,kind+':'+id);
  return <div className="admin-print-page">
    <div className="page-heading print-controls">
      <div><Link className="customer-textlink" to={'/admin/'+kind}><ArrowLeft size={16}/> Back to {kind}</Link>
        <h1>Document preview</h1><p>Print a paper copy or select Save as PDF in the print dialog.</p></div>
      <div className="page-actions">
        <button className="button secondary" onClick={query.refresh} disabled={query.loading}><RefreshCw size={16}/> Refresh</button>
        <button className="button primary" disabled={!query.data||query.loading||!!query.error} onClick={()=>window.print()}><Printer size={17}/> Print / Save as PDF</button>
      </div>
    </div>
    <QueryContent query={query} text="Loading document…">{d=><article className="print-document panel" aria-label={d.title}>
      <header className="print-doc-head"><div className="print-doc-brand"><BrandMark className="brand-icon"/><strong>Movie Shop</strong></div><div className={'print-doc-status '+(d.complete?'doc-complete':'doc-unconfirmed')}>{d.status}</div></header>
      <div className="print-doc-title"><h2>{d.title}</h2><p>Reference: <strong>{d.reference}</strong></p></div>
      {d.warning&&<p className="print-doc-warning">{d.warning}</p>}
      <div className="print-doc-party"><div><small>Customer</small><strong>{d.customer}</strong><span>{d.email}</span></div><div><small>Currency</small><strong>{d.currency}</strong></div></div>
      <table className="print-doc-table"><thead><tr><th scope="col">Description</th><th scope="col">Amount</th></tr></thead><tbody><tr><td>{d.description}</td><td>{d.amount}</td></tr></tbody></table>
      <div className="print-doc-total"><span>Recorded total</span><strong>{d.amount}</strong></div>
      <dl className="print-doc-fields">{d.rows.map(([name,value])=><div key={name}><dt>{name}</dt><dd>{value}</dd></div>)}</dl>
      <footer className="print-doc-footer">{d.disclaimer}</footer>
    </article>}</QueryContent>
    {query.error&&<p className="print-controls muted-note">Printing is disabled until a valid record can be retrieved.</p>}
  </div>;
}
