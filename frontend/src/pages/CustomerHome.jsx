import { useEffect, useState } from 'react';
import { Wallet, LogOut, RefreshCw } from 'lucide-react';
import toast from 'react-hot-toast';
import Brand from '../components/Brand.jsx';
import AccountPage from './AccountPage.jsx';
import { useAuth } from '../auth/AuthProvider.jsx';
import { api, errorMessage, responseData } from '../api/client.js';
import { formatKobo } from '../utils/format.js';
import { ErrorPanel, Loading, StatusBadge } from '../components/Status.jsx';

export default function CustomerHome() {
  const { signOut } = useAuth();
  const [busy, setBusy] = useState(false);
  const [revision, setRevision] = useState(0);
  const [state, setState] = useState({ loading: true, balance: null, error: '' });

  useEffect(() => {
    const controller = new AbortController();
    setState(old => ({ ...old, loading: true, error: '' }));
    api.get('/wallet/balance', { signal: controller.signal })
      .then(response => { if (!controller.signal.aborted) setState({ loading: false, balance: responseData(response), error: '' }); })
      .catch(error => { if (!controller.signal.aborted) setState({ loading: false, balance: null, error: errorMessage(error) }); });
    return () => controller.abort();
  }, [revision]);

  async function logout() {
    setBusy(true);
    const revoked = await signOut();
    revoked ? toast.success('Signed out.') : toast.error('Signed out locally. Server logout could not be confirmed.');
  }

  return <div className="customer-shell">
    <header className="customer-header"><Brand />
      <button className="button secondary" onClick={logout} disabled={busy}><LogOut size={17} />Sign out</button>
    </header>
    <main className="customer-main">
      <AccountPage />
      <section className="panel customer-wallet">
        <div className="panel-heading"><h2>My wallet</h2><button aria-label="Refresh wallet" className="icon-button" disabled={state.loading} onClick={() => setRevision(n => n + 1)}><RefreshCw size={18} /></button></div>
        {state.loading && !state.balance && <Loading text="Loading wallet…" />}
        {state.error && <ErrorPanel message={state.error} retry={() => setRevision(n => n + 1)} />}
        {state.balance && <div className="balance-hero"><div><span>Available balance</span><strong>{formatKobo(state.balance.balanceKobo)}</strong></div><Wallet size={27} /></div>}
        {state.balance && <div className="mt-4"><StatusBadge status={state.balance.status} /></div>}
      </section>
    </main>
  </div>;
}
