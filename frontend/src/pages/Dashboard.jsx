import { useEffect, useState } from 'react';
import {
  Users, Film, Ticket, Banknote, RefreshCw, Wallet, ArrowDownLeft, ArrowUpRight, Clock3, ReceiptText,
} from 'lucide-react';
import { Area, AreaChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { fetchDashboard } from '../api/dashboard.js';
import { errorMessage } from '../api/client.js';
import { useAuth } from '../auth/AuthProvider.jsx';
import { formatCount, formatDate, formatKobo, fullName, initials, label } from '../utils/format.js';
import MetricCard from '../components/MetricCard.jsx';
import { ErrorPanel, Loading, StatusBadge } from '../components/Status.jsx';

function DetailsRow({ Icon, title, amount, detail, tone = 'teal' }) {
  return <div className="finance-row">
    <div className={`finance-icon ${tone}`}><Icon size={18} /></div>
    <div className="finance-copy"><strong>{title}</strong><small>{detail}</small></div>
    <strong className="finance-amount">{amount}</strong>
  </div>;
}

function GrowthChart({ data }) {
  return <section className="panel chart-panel">
    <div className="panel-heading"><div><h2>Customer growth</h2><p>New registrations over the last 12 months</p></div></div>
    {data.length ? <div className="chart-area" role="img" aria-label="Chart of monthly customer registrations">
      <ResponsiveContainer width="100%" height="100%" minWidth={0}>
        <AreaChart data={data} margin={{ top: 14, right: 10, left: -15, bottom: 0 }}>
          <defs><linearGradient id="growthFill" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="var(--chart-accent)" stopOpacity={0.25} />
            <stop offset="100%" stopColor="var(--chart-accent)" stopOpacity={0.02} />
          </linearGradient></defs>
          <CartesianGrid vertical={false} strokeDasharray="4 4" stroke="var(--chart-grid)" />
          <XAxis dataKey="label" tickFormatter={v => String(v).split(' ')[0]} tick={{ fill: 'var(--muted)', fontSize: 11 }}
            tickLine={false} axisLine={false} minTickGap={13} />
          <YAxis allowDecimals={false} domain={[0, 'auto']} tick={{ fill: 'var(--muted)', fontSize: 11 }}
            tickLine={false} axisLine={false} />
          <Tooltip formatter={v => [formatCount(v), 'Registrations']} />
          <Area type="monotone" dataKey="registrations" stroke="var(--chart-accent)" strokeWidth={2.6}
            fill="url(#growthFill)" dot={false} activeDot={{ r: 4 }} isAnimationActive={false} />
        </AreaChart>
      </ResponsiveContainer>
    </div> : <p className="empty-panel">No registration data available.</p>}
    {data.length > 0 && <details className="chart-data"><summary>View chart data</summary>
      <table><thead><tr><th>Month</th><th>Registrations</th></tr></thead><tbody>
        {data.map(row => <tr key={row.month}><td>{row.label}</td><td>{formatCount(row.registrations)}</td></tr>)}
      </tbody></table>
    </details>}
  </section>;
}

function FinancialSnapshot({ data }) {
  const payments = data.payments;
  return <section className="panel financial-panel" id="financial-summary">
    <div className="panel-heading"><div><h2>Payments & wallets</h2><p>Current recorded balances and payment activity</p></div></div>
    <div className="balance-hero">
      <div><span>Total wallet balances</span><strong>{formatKobo(data.wallets.totalBalanceKobo)}</strong></div>
      <Wallet size={25} strokeWidth={1.8} />
    </div>
    <DetailsRow Icon={ArrowDownLeft} title="Successful deposits" amount={formatKobo(payments.successfulDeposits?.totalKobo)}
      detail={`${formatCount(payments.successfulDeposits?.count)} deposits`} />
    <DetailsRow Icon={ArrowUpRight} title="Successful withdrawals" amount={formatKobo(payments.successfulWithdrawals?.totalKobo)}
      detail={`${formatCount(payments.successfulWithdrawals?.count)} withdrawals`} tone="blue" />
    <DetailsRow Icon={Clock3} title="Pending deposits" amount={formatKobo(payments.pendingDeposits?.totalKobo)}
      detail={`${formatCount(payments.pendingDeposits?.count)} pending`} tone="amber" />
    <DetailsRow Icon={Clock3} title="Pending withdrawals" amount={formatKobo(payments.pendingWithdrawals?.totalKobo)}
      detail={`${formatCount(payments.pendingWithdrawals?.count)} pending`} tone="amber" />
    <DetailsRow Icon={ReceiptText} title="Paid invoices" amount={formatKobo(data.invoices?.paid?.totalKobo)}
      detail={`${formatCount(data.invoices?.paid?.count)} invoices`} tone="violet" />
  </section>;
}

function RecentTransactions({ records }) {
  return <section className="panel transactions-panel" id="recent-transactions">
    <div className="panel-heading"><div><h2>Recent transactions</h2><p>Latest wallet and rental activity</p></div></div>
    {records.length ? <div className="table-scroll" tabIndex={0} aria-label="Recent transactions table">
      <table className="data-table">
        <thead><tr><th>Customer / reference</th><th>Type</th><th>Provider</th><th>Amount</th><th>Status</th><th>Date</th></tr></thead>
        <tbody>{records.map(record => <tr key={record._id || record.reference}>
          <td><strong>{fullName(record.user)}</strong><small className="reference" title={record.reference}>{record.reference || '—'}</small></td>
          <td>{label(record.type)}</td><td>{record.provider || '—'}</td>
          <td className="amount-cell">{formatKobo(record.amountKobo)}</td>
          <td><StatusBadge status={record.status} /></td><td className="date-cell">{formatDate(record.createdAt)}</td>
        </tr>)}</tbody>
      </table>
    </div> : <p className="empty-panel">No transactions yet.</p>}
  </section>;
}

function RecentCustomers({ records }) {
  return <section className="panel recent-customers" id="recent-customers">
    <div className="panel-heading"><div><h2>Recent customers</h2><p>Latest account registrations</p></div></div>
    {records.length ? records.map(customer => <div className="customer-row" key={customer._id || customer.id}>
      <span className="avatar customer-avatar">{initials(customer)}</span>
      <div className="customer-info"><strong>{fullName(customer)}</strong><small title={customer.email}>{customer.email}</small><small>{formatDate(customer.createdAt)}</small></div>
      <StatusBadge status={customer.isActive ? 'active' : 'suspended'} />
    </div>) : <p className="empty-panel">No customers yet.</p>}
  </section>;
}

export default function Dashboard() {
  const { user } = useAuth();
  const [revision, setRevision] = useState(0);
  const [state, setState] = useState({ loading: true, result: null, error: '' });

  useEffect(() => {
    const controller = new AbortController();
    let active = true;
    setState(old => ({ ...old, loading: true, error: '' }));
    fetchDashboard(controller.signal)
      .then(result => { if (active) setState({ loading: false, result, error: '' }); })
      .catch(error => {
        if (active && error.code !== 'ERR_CANCELED') setState(old => ({
          ...old, loading: false, error: errorMessage(error),
        }));
      });
    return () => { active = false; controller.abort(); };
  }, [revision]);

  const retry = () => setRevision(n => n + 1);
  const data = state.result?.summary;

  return <div className="dashboard">
    <div className="page-heading">
      <div><h1>Dashboard overview</h1><p>Welcome, {user?.firstName || 'Administrator'}.</p></div>
      <div className="page-actions">
        {data?.environment && <span className="environment"><span />{label(data.environment)}</span>}
        <button className="button secondary" onClick={retry} disabled={state.loading}>
          <RefreshCw size={17} className={state.loading ? 'animate-spin' : ''} /> Refresh
        </button>
      </div>
    </div>
    {state.error && <ErrorPanel message={state.error} retry={retry} />}
    {state.loading && !data && <Loading text="Loading dashboard…" />}
    {!data && !state.loading && !state.error && <p>No dashboard data available.</p>}
    {data && <>
      <div className="last-updated">Last updated: {formatDate(data.generatedAt, true)} (WAT){state.error ? ' · Last successful snapshot' : ''}</div>
      <div className="metric-grid">
        <MetricCard title="Customers" value={formatCount(data.customers.total)} detail={`${formatCount(data.customers.active)} active accounts`} Icon={Users} />
        <MetricCard title="Movies" value={formatCount(data.movies.total)} detail={`${formatCount(data.movies.published)} published`} Icon={Film} tone="violet" />
        <MetricCard title="Active rentals" value={formatCount(data.rentals.active)} detail={`${formatCount(data.rentals.total)} total rentals`} Icon={Ticket} tone="blue" />
        <MetricCard title="Gross rental charges" value={formatKobo(data.revenue.grossRentalCollectionsKobo)} detail={`${formatCount(data.revenue.rentalPaymentCount)} rental payments`} Icon={Banknote} tone="amber" />
      </div>
      <div className="dashboard-grid">
        <GrowthChart data={state.result.growth} />
        <FinancialSnapshot data={data} />
      </div>
      <div className="activity-grid">
        <RecentTransactions records={data.recentTransactions} />
        <RecentCustomers records={data.recentCustomers} />
      </div>
    </>}
  </div>;
}
