import {api,responseData} from './client.js';
import {customerList} from '../utils/customer.js';
import {bankList,paymentRecord,validReference,verifiedBeneficiary,withdrawalPayload} from '../utils/customerWallet.js';
export const sandboxEnabled=import.meta.env.VITE_OPAY_SANDBOX_ENABLED==='true';
export const cashierOrigins=import.meta.env.VITE_OPAY_CHECKOUT_ORIGINS||'';
const write=(path,body,version)=>api.post(path,body,{_noAutoRetry:true,_sessionVersion:version});
const gate=()=>{if(!sandboxEnabled)throw new Error('OPay sandbox actions are disabled.');};
export async function ledger(params,signal){
  return customerList((await api.get('/wallet/transactions',{params,signal})).data,'transactions',params.page,params.limit);
}
export async function withdrawals(params,signal){
  return customerList((await api.get('/withdrawals',{params,signal})).data,'withdrawals',params.page,params.limit);
}
function refPath(kind,ref){
  if(!validReference(kind,ref))throw new Error('Enter a valid '+(kind==='deposit'?'DEP':'WDR')+' reference.');
  return '/'+(kind==='deposit'?'payments':'withdrawals')+'/'+encodeURIComponent(ref);
}
export async function getMoneyRecord(kind,ref,signal){
  return paymentRecord(kind,responseData(await api.get(refPath(kind,ref),{signal})),ref);
}
export async function verifyMoneyRecord(kind,record,version){
  gate();
  if(record.environment&&record.environment!=='sandbox')throw new Error('Only sandbox verification is enabled.');
  return paymentRecord(kind,responseData(await write(refPath(kind,record.reference)+'/verify',undefined,version)),record.reference,record.amountKobo);
}
export async function deposit(amountKobo,version){
  gate();
  const result=responseData(await write('/payments/deposit',{provider:'OPay',amountKobo},version));
  return paymentRecord('deposit',result,undefined,amountKobo);
}
export async function getBanks(signal){
  gate();
  return bankList((await api.get('/withdrawals/banks',{signal,_noAutoRetry:true})).data);
}
export async function verifyBank(fields,version){
  gate();return verifiedBeneficiary(responseData(await write('/withdrawals/verify-account',fields,version)),fields);
}
export async function withdraw(fields,amountKobo,intent,version){
  gate();return paymentRecord('withdrawal',responseData(await write('/withdrawals',withdrawalPayload(fields,amountKobo,intent),version)),undefined,amountKobo);
}
