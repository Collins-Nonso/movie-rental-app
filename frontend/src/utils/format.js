export function formatKobo(kobo) {
  if (!Number.isSafeInteger(kobo)) return '—';
  return new Intl.NumberFormat('en-NG', {
    style: 'currency', currency: 'NGN', minimumFractionDigits: 2,
  }).format(kobo / 100);
}
export function formatCount(value) {
  return Number.isSafeInteger(value) ? new Intl.NumberFormat('en-NG').format(value) : '—';
}
export function formatDate(value, time = false) {
  if (!value) return '—';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '—';
  return new Intl.DateTimeFormat('en-NG', {
    dateStyle: 'medium',
    ...(time ? { timeStyle: 'short' } : {}),
    timeZone: 'Africa/Lagos',
  }).format(date);
}
export function fullName(user) {
  return [user?.firstName, user?.lastName].filter(Boolean).join(' ') || 'Unknown customer';
}
export function initials(user) {
  return [user?.firstName, user?.lastName].filter(Boolean)
    .map(v => v[0].toUpperCase()).join('') || 'U';
}
export function label(value) {
  return typeof value === 'string'
    ? value.replaceAll('_', ' ').replace(/^./, v => v.toUpperCase()) : '—';
}
