import { useEffect, useState } from 'react';
import { Mail, Phone, ShieldCheck, UserRound, RefreshCw } from 'lucide-react';
import { useAuth } from '../auth/AuthProvider.jsx';
import { api, errorMessage, responseData } from '../api/client.js';
import { getSession, updateUser } from '../auth/session.js';
import { fullName, initials, label, formatDate } from '../utils/format.js';
import { ErrorPanel, StatusBadge } from '../components/Status.jsx';

export default function AccountPage() {
  const { user } = useAuth();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [revision, setRevision] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    const version = getSession()?.version;
    setLoading(true); setError('');
    api.get('/auth/me', { signal: controller.signal })
      .then(response => { if (!controller.signal.aborted) updateUser(version, responseData(response)); })
      .catch(err => { if (!controller.signal.aborted) setError(errorMessage(err)); })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [revision]);

  const fields = [
    { Icon: UserRound, label: 'Full name', value: fullName(user) },
    { Icon: Mail, label: 'Email address', value: user?.email },
    { Icon: Phone, label: 'Phone number', value: user?.phone || 'Not provided' },
    { Icon: ShieldCheck, label: 'Role', value: label(user?.role) },
  ];

  return <div className="account-page">
    <div className="page-heading"><div><h1>My account</h1><p>Your account information.</p></div>
      <button className="button secondary" disabled={loading} onClick={() => setRevision(n => n + 1)}>
        <RefreshCw size={16} className={loading ? 'animate-spin' : ''} /> Refresh
      </button>
    </div>
    {error && <ErrorPanel message={error} retry={() => setRevision(n => n + 1)} />}
    <section className="panel account-card">
      <div className="account-profile"><span className="avatar large-avatar">{initials(user)}</span>
        <div><h2>{fullName(user)}</h2><p>Member since {formatDate(user?.createdAt)}</p></div>
        <StatusBadge status={user?.isActive === false ? 'suspended' : 'active'} />
      </div>
      <div className="account-fields">
        {fields.map(({ Icon, label: name, value }) => <div key={name} className="account-field">
          <Icon size={20} /><div><small>{name}</small><strong>{value || '—'}</strong></div>
        </div>)}
      </div>
    </section>
  </div>;
}
