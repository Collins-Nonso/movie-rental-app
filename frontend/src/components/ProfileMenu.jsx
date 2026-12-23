import {useEffect,useRef,useState} from 'react';
import {Link,useLocation} from 'react-router-dom';
import {ChevronDown,Settings,LogOut,LayoutDashboard,Ticket,Wallet,Film} from 'lucide-react';
import {fullName} from '../utils/format.js';
import UserAvatar from './UserAvatar.jsx';
export default function ProfileMenu({user,onLogout,busy}){
  const [open,setOpen]=useState(false);
  const root=useRef(null),trigger=useRef(null);const location=useLocation();
  const admin=user?.role==='admin',base=admin?'/admin':'/customer';
  useEffect(()=>setOpen(false),[location.pathname]);
  useEffect(()=>{
    if(!open)return;
    const pointer=e=>{if(!root.current?.contains(e.target))setOpen(false);};
    const key=e=>{if(e.key==='Escape'){setOpen(false);trigger.current?.focus();}};
    document.addEventListener('pointerdown',pointer);document.addEventListener('keydown',key);
    return()=>{document.removeEventListener('pointerdown',pointer);document.removeEventListener('keydown',key);};
  },[open]);
  return <div className="profile-menu-root" ref={root}>
    <button type="button" ref={trigger} className="user-chip profile-trigger" aria-label="Open account" aria-expanded={open} aria-controls="profile-menu" onClick={()=>setOpen(v=>!v)}><UserAvatar user={user}/><span className="user-chip-text"><strong>{fullName(user)}</strong><small>{admin?'Administrator':'Customer'}</small></span><ChevronDown size={15}/></button>
    {open&&<div className="profile-menu" id="profile-menu"><div className="profile-menu-heading"><strong>{fullName(user)}</strong><small>{user?.email}</small></div>
      <Link to={base+'/account'} onClick={()=>setOpen(false)}><Settings size={17}/> Account settings</Link>
      <Link to={admin?'/admin/dashboard':'/customer'} onClick={()=>setOpen(false)}><LayoutDashboard size={17}/> Overview</Link>
      <Link to={admin?'/admin/movies':'/customer/rentals'} onClick={()=>setOpen(false)}>{admin?<Film size={17}/>:<Ticket size={17}/>} {admin?'Manage movies':'My rentals'}</Link>
      {!admin&&<Link to="/customer/wallet" onClick={()=>setOpen(false)}><Wallet size={17}/> Wallet</Link>}
      <button type="button" disabled={busy} className="profile-logout" onClick={()=>{setOpen(false);onLogout();}}><LogOut size={17}/> {busy?'Signing out…':'Logout'}</button>
    </div>}
  </div>;
}
