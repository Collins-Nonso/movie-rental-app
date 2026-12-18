// API reports use UTC date-only periods; do not shift dates through local time.
export function validDateOnly(value) {
  if(typeof value!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(value))return false;
  const date=new Date(value+'T00:00:00Z');
  return !Number.isNaN(date.getTime())&&date.toISOString().slice(0,10)===value;
}
export function reportRange(from,to) {
  if(!from&&!to)return {};
  if(!validDateOnly(from)||!validDateOnly(to))throw new Error('Enter both valid report dates.');
  if(from>to)throw new Error('The start date must not be after the end date.');
  return {from,to};
}
export function matchingPeriod(a,b) {
  return !!a&&!!b&&validDateOnly(a.from)&&validDateOnly(a.to)&&a.from===b.from&&a.to===b.to&&a.timezone===b.timezone;
}
export const exportResources=['transactions','payments','withdrawals','rentals','invoices'];
export function csvName(resource,period) {
  if(!exportResources.includes(resource))throw new Error('Unsupported report export.');
  const range=reportRange(period?.from,period?.to);
  if(!range.from)throw new Error('Load a report period before exporting.');
  return `movie-rental-${resource}-${range.from}-${range.to}.csv`;
}
export function paymentReference(record) {
  if(typeof record?.reference!=='string'||!record.reference.trim())throw new Error('Payment reference is missing.');
  return record.reference;
}
export function canReconcile(record) {
  return record?.provider==='OPay'&&record?.environment==='sandbox'&&typeof record.reference==='string'&&!!record.reference.trim();
}
export function reconcilePayload(reason) {
  const value=typeof reason==='string'?reason.trim():'';
  if(value.length<5||value.length>250)throw new Error('Enter a reason between 5 and 250 characters.');
  return {reason:value};
}
export function linkedId(value) {
  return typeof value==='string'?value:typeof value==='object'&&value?(value._id??value.id??null):null;
}
export function dailyChartRows(items) {
  // Only chart returned days/amounts; no invented zeros.
  const groups=new Map(),types=new Map();
  for(const item of items) {
    if(!validDateOnly(item.date)||typeof item.type!=='string'||!Number.isSafeInteger(item.amountKobo))continue;
    if(!types.has(item.type))types.set(item.type,'series'+types.size);
    if(!groups.has(item.date))groups.set(item.date,{date:item.date});
    const row=groups.get(item.date),key=types.get(item.type);
    const sum=(row[key]??0)+item.amountKobo;
    if(!Number.isSafeInteger(sum))throw new Error('Reported amount exceeds safe integer range.');
    row[key]=sum;
  }
  return {rows:[...groups.values()].sort((a,b)=>a.date.localeCompare(b.date)),series:[...types].map(([type,key])=>({type,key}))};
}
