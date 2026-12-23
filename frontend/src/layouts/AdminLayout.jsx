import { useEffect, useState } from 'react';
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { LayoutDashboard, UserCircle, Menu, X, LogOut, ChevronRight, ShieldCheck, Film, Users, Wallet, ArrowLeftRight, CreditCard, Ticket, ReceiptText, ChartColumn, ScrollText, Settings, Bell, Star, LifeBuoy, Activity } from 'lucide-react';
import toast from 'react-hot-toast';
import Brand from '../components/Brand.jsx';
import ThemeToggle from '../components/ThemeToggle.jsx';
import { useAuth } from '../auth/AuthProvider.jsx';
import ProfileMenu from '../components/ProfileMenu.jsx';

const navigation = [
  { path: '/admin/dashboard', label: 'Overview', Icon: LayoutDashboard },
  { path: '/admin/movies', label: 'Movies', Icon: Film },
  { path: '/admin/customers', label: 'Customers', Icon: Users },
  { path: '/admin/wallets', label: 'Wallets', Icon: Wallet },
  { path: '/admin/transactions', label: 'Transactions', Icon: ArrowLeftRight },
  { path: '/admin/payments', label: 'Payments', Icon: CreditCard },
  { path: '/admin/rentals', label: 'Rentals', Icon: Ticket },
  { path: '/admin/invoices', label: 'Invoices', Icon: ReceiptText },
  { path: '/admin/reports', label: 'Reports', Icon: ChartColumn },
  { path: '/admin/audit-logs', label: 'Audit logs', Icon: ScrollText },
  { path: '/admin/system-health', label: 'System health', Icon: Activity },
  { path: '/admin/settings', label: 'System settings', Icon: Settings },
  { path: '/admin/announcements', label: 'Announcements', Icon: Bell },
  { path: '/admin/reviews', label: 'Review moderation', Icon: Star },
  { path: '/admin/support', label: 'Support tickets', Icon: LifeBuoy },
  { path: '/admin/account', label: 'My account', Icon: UserCircle },
];

export default function AdminLayout() {
  const { user, signOut } = useAuth();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const location = useLocation();
  const navigate = useNavigate();

  useEffect(() => { setOpen(false); }, [location.pathname]);
  useEffect(() => {
    if (!open) return;
    const close = event => { if (event.key === 'Escape') setOpen(false); };
    window.addEventListener('keydown', close);
    return () => window.removeEventListener('keydown', close);
  }, [open]);

  async function logout() {
    setBusy(true);
    const revoked = await signOut();
    revoked ? toast.success('Signed out.') : toast.error('Signed out locally. Server logout could not be confirmed.');
    navigate('/login', { replace: true });
  }

  return <div className="workspace">
    {open && <button className="sidebar-overlay" aria-label="Close navigation" onClick={() => setOpen(false)} />}
    <aside className={`sidebar ${open ? 'is-open' : ''}`} aria-label="Admin navigation">
      <div className="sidebar-brand">
        <Link to="/admin/dashboard" aria-label="Movie Shop overview"><Brand dark /></Link>
        <button className="mobile-close icon-button" aria-label="Close navigation" onClick={() => setOpen(false)}><X size={20} /></button>
      </div>
      <div className="nav-group-label">Workspace</div>
      <nav>
        {navigation.map(({ path, label, Icon }) =>
          <NavLink key={path} to={path} className={({ isActive }) => `nav-link ${isActive ? 'active' : ''}`}>
            <Icon size={19} /><span>{label}</span>
          </NavLink>
        )}
      </nav>
      <div className="sidebar-bottom">
        <div className="sidebar-role"><ShieldCheck size={17} /><span>Administrator access</span></div>
        <button className="nav-link signout" onClick={logout} disabled={busy}>
          <LogOut size={19} /><span>{busy ? 'Signing out…' : 'Sign out'}</span>
        </button>
      </div>
    </aside>
    <div className="workspace-main">
      <header className="topbar">
        <div className="topbar-left">
          <button className="menu-toggle icon-button" aria-label="Open navigation" aria-expanded={open} onClick={() => setOpen(true)}><Menu size={24} /></button>
          <span className="breadcrumb-root">Workspace</span><ChevronRight size={15} className="breadcrumb-arrow" />
          <span className="breadcrumb-current">{navigation.find(item => location.pathname === item.path)?.label || 'Overview'}</span>
        </div>
        <div className="topbar-actions"><ThemeToggle/><ProfileMenu user={user} onLogout={logout} busy={busy}/></div>
      </header>
      <main className="main-content"><Outlet /></main>
    </div>
  </div>;
}
