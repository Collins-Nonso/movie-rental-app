export default function MetricCard({ title, value, detail, Icon, tone = 'teal' }) {
  return <article className="metric-card">
    <div className="metric-top"><span>{title}</span><span className={`metric-icon ${tone}`}><Icon size={20} /></span></div>
    <strong className="metric-value">{value}</strong>
    <span className="metric-detail">{detail}</span>
  </article>;
}
