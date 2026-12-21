import { api, publicApi, responseData } from './client.js';
import { customerList, checkoutPayload } from '../utils/customer.js';
const path=(base,id)=>`${base}/${encodeURIComponent(id)}`;
export const catalogue=async signal=>
  customerList((await publicApi.get('/movies',{signal})).data,'movies').items;
export const movieById=async(id,signal)=>responseData(await publicApi.get(path('/movies',id),{signal}));
export const walletBalance=async signal=>responseData(await api.get('/wallet/balance',{signal}));
export async function customerRecords(resource,params,signal) {
  if(!['rentals','invoices'].includes(resource)) throw new Error('Unsupported customer resource');
  const response=await api.get('/'+resource,{params,signal});
  return customerList(response.data,resource,params.page,params.limit);
}
export async function customerRecord(resource,id,signal) {
  if(!['rentals','invoices'].includes(resource)) throw new Error('Unsupported customer resource');
  return responseData(await api.get(path('/'+resource,id),{signal}));
}
// Backend calculates price, validates ownership and atomically debits wallet.
// Deliberately no auto-replay: reuse reference only after explicit user confirmation.
export const checkoutRental=async(attempt,version)=>responseData(await api.post('/rentals/checkout',checkoutPayload(attempt),{_sessionVersion:version,_noAutoRetry:true}));
