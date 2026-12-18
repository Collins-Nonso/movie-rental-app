import { AlertCircle, LoaderCircle } from 'lucide-react';
import { label } from '../utils/format.js';

export function StatusBadge({ status }) {
  const tone = ['successful', 'active', 'paid', 'published', 'available'].includes(status) ? 'positive'
    : ['failed', 'suspended', 'cancelled', 'reversed', 'unavailable', 'inactive'].includes(status) ? 'negative' : 'neutral';
  return <span className={`status ${tone}`}><span className="status-dot" />{label(status)}</span>;
}
export function Loading({ text = 'Loading…' }) {
  return <div className="state-panel" role="status"><LoaderCircle className="animate-spin" size={24} />{text}</div>;
}
export function ErrorPanel({ message, retry }) {
  return <div className="error-panel" role="alert">
    <AlertCircle size={19} className="shrink-0" />
    <div className="flex-1">{message}</div>
    {retry && <button className="button secondary" onClick={retry}>Retry</button>}
  </div>;
}
