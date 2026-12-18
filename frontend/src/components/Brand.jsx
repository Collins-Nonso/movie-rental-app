import { Clapperboard } from 'lucide-react';

export default function Brand({ dark = false }) {
  return <div className={`brand ${dark ? 'brand-dark' : ''}`}>
    <span className="brand-icon"><Clapperboard size={22} strokeWidth={2.4} /></span>
    <span><strong>Movie Rental</strong><small>Management workspace</small></span>
  </div>;
}
