import { useCallback } from 'react';
import { Link } from 'react-router-dom';
import { Wallet, Ticket, ReceiptText, ArrowRight, RefreshCw } from 'lucide-react';
import { BrandMark } from '../components/Brand.jsx';
import { useAuth } from '../auth/AuthProvider.jsx';
import { catalogue, walletBalance, customerRecords } from '../api/customer.js';
import { useAdminQuery } from '../hooks/useAdminQuery.js';
import { QueryContent } from '../components/AdminTools.jsx';
import { MovieGrid } from '../components/CustomerMovies.jsx';
import { publicMovie, rentalTitle } from '../utils/customer.js';
import { formatKobo,formatDate } from '../utils/format.js';
import { StatusBadge } from '../components/Status.jsx';
import { recordId } from '../utils/admin.js';

export default function CustomerHome(){
  const {user}=useAuth();
  const wallet=useAdminQuery(walletBalance,'wallet');
  const movies=useAdminQuery(catalogue,'catalogue');
  const loadRentals=useCallback(signal=>customerRecords('rentals',{status:'active',page:1,limit:4},signal),[]);
  const loadInvoices=useCallback(signal=>customerRecords('invoices',{page:1,limit:4},signal),[]);
  const rentals=useAdminQuery(loadRentals,'active'),invoices=useAdminQuery(loadInvoices,'recent');
  return <div className="dashboard customer-dashboard">
    <div className="customer-hero"><div><h1>Welcome back, {user.firstName||'movie lover'}.</h1><p>Find your next movie and manage your rentals in one place.</p><Link className="button primary" to="/customer/movies">Explore movies <ArrowRight size={17}/></Link></div><BrandMark className="hero-mark" size={108}/></div>
    <div className="customer-summary">
      <section className="panel"><div className="panel-heading"><h2>My wallet</h2><button className="icon-button" aria-label="Refresh wallet" onClick={wallet.refresh} disabled={wallet.loading}><RefreshCw size={17}/></button></div>
        <QueryContent query={wallet}>{balance=><><div className="balance-hero"><div><span>Available balance</span><strong>{formatKobo(balance.balanceKobo)}</strong></div><Wallet size={26}/></div><div className="mt-3"><StatusBadge status={balance.status}/> <Link className="customer-textlink" to="/customer/wallet">Manage wallet <ArrowRight size={15}/></Link></div></>}</QueryContent></section>
      <section className="panel"><div className="panel-heading"><h2>My rentals</h2><Ticket size={21} className="customer-accent"/></div><QueryContent query={rentals}>{data=><><strong className="metric-value">{data.total??data.items.length}{data.total===undefined&&data.hasNext?'+':''}</strong><p className="metric-detail">{data.total===undefined?'Active rentals loaded':'Active rentals'}</p><Link className="customer-textlink" to="/customer/rentals">View library <ArrowRight size={15}/></Link></>}</QueryContent></section>
      <section className="panel"><div className="panel-heading"><h2>My invoices</h2><ReceiptText size={21} className="customer-accent"/></div><QueryContent query={invoices}>{data=><><strong className="metric-value">{data.total??data.items.length}{data.total===undefined&&data.hasNext?'+':''}</strong><p className="metric-detail">{data.total===undefined?'Invoices loaded':'Total invoices'}</p><Link className="customer-textlink" to="/customer/invoices">View invoices <ArrowRight size={15}/></Link></>}</QueryContent></section>
    </div>
    <section className="customer-section"><div className="page-heading"><div><h2>Explore movies</h2></div><Link className="button secondary" to="/customer/movies">All movies <ArrowRight size={16}/></Link></div><QueryContent query={movies}>{data=><MovieGrid movies={data.filter(publicMovie).slice(0,4)} empty="No movies currently available."/ >}</QueryContent></section>
    <section className="panel"><div className="panel-heading"><h2>Active rentals</h2><Link className="customer-textlink" to="/customer/rentals">See library <ArrowRight size={15}/></Link></div><QueryContent query={rentals}>{data=>data.items.length?<div className="customer-recent">{data.items.map(r=><Link key={recordId(r)} to={`/customer/rentals/${recordId(r)}`}><div><strong>{rentalTitle(r)}</strong><small>Ends {formatDate(r.endDate,true)} WAT</small></div><StatusBadge status={r.status}/></Link>)}</div>:<p className="metric-detail">No active rentals. Browse the catalogue to get started.</p>}</QueryContent></section>
  </div>;
}
