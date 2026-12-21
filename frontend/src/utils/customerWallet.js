import { nairaToKobo } from './admin.js';
import { customerList } from './customer.js';
export const DEPOSIT_MIN=10000, DEPOSIT_MAX=10000000; // Previous backend validation logs.
const uuid='[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}';
export const validReference=(kind,value)=>typeof value==='string'&&new RegExp('^'+(kind==='deposit'?'DEP-':'WDR-')+uuid+'$','i').test(value);
const validKey=value=>typeof value==='string'&&new RegExp('^'+uuid+'$','i').test(value);
export const terminal=status=>['successful','failed','cancelled','expired','reversed'].includes(status);
export function parseAmount(input,kind){
  const kobo=nairaToKobo(input);
  if(kobo<=0)throw new Error('Enter an amount greater than zero.');
  if(kind==='deposit'&&(kobo<DEPOSIT_MIN||kobo>DEPOSIT_MAX))throw new Error('Enter a deposit from NGN 100 to NGN 100,000.');
  return kobo;
}
export const walletUsable=w=>w?.status==='active'&&w.currency==='NGN'&&Number.isSafeInteger(w.balanceKobo)&&w.balanceKobo>=0;
export function checkoutOrigins(value=''){
  return String(value).split(',').map(v=>v.trim()).filter(Boolean).map(v=>{
    const url=new URL(v);
    if(url.protocol!=='https:'||url.username||url.password||url.pathname!=='/'||url.search||url.hash||url.port)throw new Error('Use exact HTTPS cashier origins without paths, credentials or ports.');
    return url.origin;
  });
}
export function safeCheckoutUrl(value,origins){
  try{
    const url=new URL(value);
    if(url.protocol!=='https:'||url.username||url.password||!origins.includes(url.origin))return null;
    return url.href;
  }catch{return null;}
}
export function paymentRecord(kind,data,expectedReference,expectedAmount){
  const r=kind==='withdrawal'?(data?.withdrawal??data):data?.payment??data;
  if(!r||!validReference(kind,r.reference)||r.provider!=='OPay'||r.currency!=='NGN'||
     !Number.isSafeInteger(r.amountKobo)||r.amountKobo<=0||typeof r.status!=='string'||
     (expectedReference&&r.reference!==expectedReference)||(expectedAmount!==undefined&&r.amountKobo!==expectedAmount))
    throw new Error('Unexpected payment record. Check the reference with support before making another transaction.');
  return {...r,replayed:data?.replayed===true||r.replayed===true};
}
export function bankList(envelope){
  const banks=customerList(envelope,'banks').items;
  const valid=banks.filter(b=>typeof b.bankCode==='string'&&/^\d{3,6}$/.test(b.bankCode)&&typeof b.bankName==='string'&&b.bankName.trim());
  return [...new Map(valid.map(b=>[b.bankCode,{bankCode:b.bankCode,bankName:b.bankName}])).values()].sort((a,b)=>a.bankName.localeCompare(b.bankName));
}
export function bankFields(bankCode,accountNumber){
  if(!/^\d{3,6}$/.test(bankCode)||!/^\d{10}$/.test(accountNumber))throw new Error('Select a bank and enter a 10-digit account number.');
  return {bankCode,accountNumber};
}
export function verifiedBeneficiary(data,fields){
  const b=data?.beneficiary??data?.account??data;
  if(!b||typeof b.accountName!=='string'||!b.accountName.trim()||
      (b.bankCode!=null&&String(b.bankCode)!==fields.bankCode)||
      (b.accountNumber!=null&&String(b.accountNumber)!==fields.accountNumber))
    throw new Error('The verified bank account does not match the requested beneficiary.');
  return {...fields,accountName:b.accountName};
}
export const maskAccount=value=>'••••••'+String(value).slice(-4);
export const intentKey=(userId,kind)=>'movie-rental:money:'+encodeURIComponent(userId)+':'+kind;
export function getIntent(storage,userId,kind){
  const raw=storage.getItem(intentKey(userId,kind));
  if(!raw)return null;
  const x=JSON.parse(raw);
  if(!x||x.kind!==kind||!validKey(x.key)||!Number.isSafeInteger(x.amountKobo)||x.amountKobo<=0||
    (x.reference!=null&&!validReference(kind,x.reference)))throw new Error('Saved payment state is invalid. Contact support before making another transaction.');
  return {kind,key:x.key,amountKobo:x.amountKobo,reference:x.reference??null};
}
export function saveIntent(storage,userId,kind,value){
  // Never persist bank account, beneficiary name, gateway URL, token or credentials.
  storage.setItem(intentKey(userId,kind),JSON.stringify({kind,key:value.key,amountKobo:value.amountKobo,reference:value.reference??null}));
  return getIntent(storage,userId,kind);
}
export function startIntent(storage,userId,kind,amountKobo,makeKey){
  if(getIntent(storage,userId,kind))throw new Error('A previous request is unresolved. Check its status first.');
  return saveIntent(storage,userId,kind,{key:makeKey(),amountKobo,reference:null});
}
export function clearIntent(storage,userId,kind,key){
  if(getIntent(storage,userId,kind)?.key!==key)throw new Error('The saved request changed. Refresh the page.');
  storage.removeItem(intentKey(userId,kind));
}
export function withdrawalPayload(fields,amountKobo,intent){
  if(intent.amountKobo!==amountKobo)throw new Error('Withdrawal amount changed.');
  return {...bankFields(fields.bankCode,fields.accountNumber),amountKobo,idempotencyKey:intent.key};
}
export async function withMoneyLock(locks,userId,kind,work){
  if(!locks?.request)throw new Error('Secure browser locking is unavailable. Use a supported browser on HTTPS or localhost.');
  return locks.request(intentKey(userId,kind),{ifAvailable:true},async lock=>{
    if(!lock)throw new Error('This request is already being handled in another tab.');
    return work();
  });
}
