import {api,responseData} from './client.js';
import {listEnvelope} from '../utils/admin.js';
import {canReconcile,paymentReference,reconcilePayload,reportRange,matchingPeriod,csvName} from '../utils/reports.js';

export async function reconcileRecord(resource,record,reason) {
  if(!['payments','withdrawals'].includes(resource)||!canReconcile(record))throw new Error('Only sandbox OPay records can be reconciled here.');
  return responseData(await api.post(`/admin/${resource}/${encodeURIComponent(paymentReference(record))}/verify`,reconcilePayload(reason)));
}
export async function loadReports(params,signal) {
  const range=reportRange(params.from,params.to);
  const summary=responseData(await api.get('/admin/reports/summary',{params:range,signal}));
  // Pin all requests to the server-selected period, including across midnight.
  const fixed=reportRange(summary.period?.from,summary.period?.to);
  if(!fixed.from)throw new Error('Report period missing from API response.');
  if(range.from && (range.from!==fixed.from||range.to!==fixed.to))throw new Error('The server returned a different report period.');
  const [daily,top]=await Promise.all([
    api.get('/admin/reports/daily',{params:fixed,signal}).then(responseData),
    api.get('/admin/reports/top-movies',{params:fixed,signal}).then(responseData)
  ]);
  if(!matchingPeriod(summary.period,daily.period)||!matchingPeriod(summary.period,top.period)||!Array.isArray(daily.items)||!Array.isArray(top.items))throw new Error('Report responses do not describe the same period.');
  return {summary,daily:daily.items,topMovies:top.items};
}
export async function loadAudit(params,signal) {
  const query={...reportRange(params.from,params.to),page:params.page,limit:params.limit,...(params.action?{action:params.action}:{})};
  const response=await api.get('/admin/audit-logs',{params:query,signal});
  const data=responseData(response);
  return {...listEnvelope(response.data,params.page,params.limit),period:data.period};
}
export async function downloadReport(resource,period) {
  const filename=csvName(resource,period);
  const response=await api.get(`/admin/reports/export/${resource}`,{
    params:reportRange(period.from,period.to),responseType:'blob',headers:{Accept:'text/csv'},_noAutoRetry:true,timeout:30000
  });
  const type=(response.headers['content-type']||response.data?.type||'').split(';')[0].trim().toLowerCase();
  if(type!=='text/csv'||!(response.data instanceof Blob)||response.data.size===0)throw new Error('The API did not return a CSV file.');
  const url=URL.createObjectURL(response.data);
  const a=document.createElement('a');a.href=url;a.download=filename;
  document.body.appendChild(a);
  try{a.click();}finally{a.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);}
  return filename;
}
