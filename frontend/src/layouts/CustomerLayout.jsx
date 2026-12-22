import { useEffect,useState } from 'react';
import { NavLink, Link, Outlet, useLocation } from 'react-router-dom';
import { LayoutDashboard, Film, Ticket, History, ReceiptText, Wallet, CreditCard, ArrowUpRight, UserCircle, Menu, X, LogOut, ChevronRight } from 'lucide-react';
import toast from 'react-hot-toast';
import Brand from '../components/Brand.jsx';
import ThemeToggle from '../components/ThemeToggle.jsx';
import { useAuth } from '../auth/AuthProvider.jsx';
import { fullName,initials } from '../utils/format.js';
const nav=[['/customer','Overview',LayoutDashboard],['/customer/movies','Movie catalogue',Film],
  ['/customer/rentals','My rentals',Ticket],['/customer/history','Watch history',History],['/customer/invoices','My invoices',ReceiptText],['/customer/wallet','Wallet',Wallet],['/customer/deposits','Deposits',CreditCard],['/customer/withdrawals','Withdrawals',ArrowUpRight],['/customer/account','My account',UserCircle]];
export default function CustomerLayout(){
  const {user,signOut}=useAuth();
  const [open,setOpen]=useState(false),[busy,setBusy]=useState(false);
  const location=useLocation();
  useEffect(()=>setOpen(false),[location.pathname]);
  useEffect(()=>{
    if(!open)return;
    const close=e=>{if(e.key==='Escape')setOpen(false);};
    window.addEventListener('keydown',close);return()=>window.removeEventListener('keydown',close);
  },[open]);
  async function logout(){setBusy(true);const revoked=await signOut();revoked?toast.success('Signed out.'):toast.error('Signed out locally. Server logout could not be confirmed.');}
  const current=nav.slice().reverse().find(([path])=>location.pathname===path||location.pathname.startsWith(path+'/'));
  return <div className="workspace customer-workspace">
    {open&&<button className="sidebar-overlay" aria-label="Close navigation" onClick={()=>setOpen(false)}/>}
    <aside className={`sidebar ${open?'is-open':''}`} aria-label="Customer navigation">
      <div className="sidebar-brand"><Link to="/customer" aria-label="Movie Shop overview"><Brand dark subtitle="Customer workspace"/></Link>
        <button className="mobile-close icon-button" aria-label="Close navigation" onClick={()=>setOpen(false)}><X size={20}/></button></div>
      <nav>{nav.map(([path,label,Icon])=><NavLink key={path} end={path==='/customer'} to={path} className={({isActive})=>`nav-link ${isActive?'active':''}`}><Icon size={19}/><span>{label}</span></NavLink>)}</nav>
      <div className="sidebar-bottom"><button className="nav-link signout" onClick={logout} disabled={busy}><LogOut size={19}/>{busy?'Signing out…':'Sign out'}</button></div>
    </aside>
    <div className="workspace-main">
      <header className="topbar"><div className="topbar-left"><button className="menu-toggle icon-button" aria-label="Open navigation" aria-expanded={open} onClick={()=>setOpen(true)}><Menu size={24}/></button><span className="breadcrumb-root">My workspace</span><ChevronRight size={15} className="breadcrumb-arrow"/><span className="breadcrumb-current">{current?.[1]||'Overview'}</span></div>
        <div className="topbar-actions"><ThemeToggle/><Link to="/customer/account" className="user-chip" aria-label="Open account"><span className="avatar">{initials(user)}</span><span className="user-chip-text"><strong>{fullName(user)}</strong><small>Customer</small></span></Link></div></header>
      <main className="main-content"><Outlet/></main>
    </div>
  </div>;
}
