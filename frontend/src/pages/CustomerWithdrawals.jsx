import {useCallback,useEffect,useRef,useState} from 'react';
import {Link,useParams,useNavigate} from 'react-router-dom';
import {ArrowLeft,Landmark,RefreshCw,ShieldCheck} from 'lucide-react';
import {useAuth} from '../auth/AuthProvider.jsx';
import {getSession} from '../auth/session.js';
import {walletBalance} from '../api/customer.js';
import {getBanks,verifyBank,withdraw,withdrawals,sandboxEnabled} from '../api/customerWallet.js';
import {useAdminQuery} from '../hooks/useAdminQuery.js';
import {useMoneyIntent} from '../hooks/useMoneyIntent.js';
import {WalletBalance,SandboxNotice,ReferenceLookup,PendingIntent,MoneyRecordView} from '../components/CustomerMoney.jsx';
import {Dialog,Details,PageControls,QueryContent,Table} from '../components/AdminTools.jsx';
import {ErrorPanel,StatusBadge} from '../components/Status.jsx';
import {errorMessage} from '../api/client.js';
import {recordId} from '../utils/admin.js';
import {formatKobo,formatDate} from '../utils/format.js';
import {bankFields,maskAccount,parseAmount,walletUsable,withMoneyLock,startIntent,saveIntent,getIntent} from '../utils/customerWallet.js';
export default function CustomerWithdrawals(){
  const {user}=useAuth(),userId=recordId(user),navigate=useNavigate();
  const wallet=useAdminQuery(walletBalance,'withdraw-wallet'),pending=useMoneyIntent(userId,'withdrawal');
  const [page,setPage]=useState(1),[banks,setBanks]=useState(null),[bankSearch,setBankSearch]=useState(''),[bankCode,setBankCode]=useState(''),[account,setAccount]=useState(''),[amount,setAmount]=useState(''),[beneficiary,setBeneficiary]=useState(null);
  const [busy,setBusy]=useState(false),[error,setError]=useState(''),[quote,setQuote]=useState(null),[retry,setRetry]=useState(null);
  const lock=useRef(false),mounted=useRef(false),limit=10;
  useEffect(()=>{mounted.current=true;return()=>{mounted.current=false;};},[]);
  const load=useCallback(signal=>withdrawals({page,limit},signal),[page]);
  const history=useAdminQuery(load,`withdrawals:${page}`);
  const available=sandboxEnabled&&!pending.error&&!pending.intent&&!wallet.loading&&walletUsable(wallet.data);
  function resetBeneficiary(){setBeneficiary(null);setQuote(null);}
  async function action(work){
    if(lock.current)return;
    lock.current=true;setBusy(true);setError('');
    const version=getSession()?.version;
    try{await work(version);}catch(e){if(mounted.current&&getSession()?.version===version)setError(errorMessage(e));}
    finally{lock.current=false;if(mounted.current)setBusy(false);}
  }
  async function loadBanks(){if(!available)return;await action(async version=>{const list=await getBanks();if(mounted.current&&getSession()?.version===version){setBanks(list);resetBeneficiary();}});}
  async function checkBank(){
    if(!available)return;
    await action(async version=>{setBeneficiary(null);const fields=bankFields(bankCode,account);const verified=await verifyBank(fields,version);if(mounted.current&&getSession()?.version===version)setBeneficiary(verified);});
  }
  function review(){
    setError('');
    try{
      if(!available||!beneficiary||beneficiary.bankCode!==bankCode||beneficiary.accountNumber!==account)throw new Error('Verify the selected beneficiary first.');
      const kobo=parseAmount(amount,'withdrawal');
      if(wallet.data.balanceKobo<kobo)throw new Error('Insufficient wallet balance.');
      setQuote({fields:beneficiary,amountKobo:kobo,retry:false});
    }catch(e){setError(errorMessage(e));}
  }
  async function confirm(){
    if(!quote||!sandboxEnabled)return;
    const q=quote;
    await action(async version=>{
      try{
        await withMoneyLock(navigator.locks,userId,'withdrawal',async()=>{
          if(!mounted.current||getSession()?.version!==version)throw new Error('Session changed.');
          let intent;
          if(q.retry){
            intent=getIntent(localStorage,userId,'withdrawal');
            if(!intent||intent.reference||intent.key!==q.key||intent.amountKobo!==q.amountKobo)throw new Error('Saved withdrawal changed.');
          }else{
            const fresh=await walletBalance();
            if(!mounted.current||!walletUsable(fresh)||fresh.balanceKobo<q.amountKobo||getSession()?.version!==version)throw new Error('Insufficient or unavailable wallet balance.');
            intent=startIntent(localStorage,userId,'withdrawal',q.amountKobo,()=>crypto.randomUUID());
            setRetry({...q,key:intent.key,retry:true});pending.refresh();
          }
          const data=await withdraw(q.fields,q.amountKobo,intent,version);
          saveIntent(localStorage,userId,'withdrawal',{...intent,reference:data.reference});pending.refresh();
          if(mounted.current&&getSession()?.version===version){setRetry(null);setAccount('');setBeneficiary(null);setQuote(null);wallet.refresh();history.refresh();navigate('/customer/withdrawals/'+data.reference);}
        });
      }catch(e){setQuote(null);pending.refresh();wallet.refresh();history.refresh();throw e;}
    });
  }
  const filteredBanks=(banks||[]).filter(b=>(b.bankName+' '+b.bankCode).toLowerCase().includes(bankSearch.toLowerCase())||b.bankCode===bankCode);
  return <div className="dashboard"><div className="page-heading"><div><h1>Withdraw funds</h1><p>Verify the beneficiary and request a sandbox bank transfer.</p></div><Link className="button secondary" to="/customer/wallet"><ArrowLeft size={16}/> Back to wallet</Link></div><SandboxNotice/>
    <PendingIntent kind="withdrawal" userId={userId} state={pending} busy={busy} onRetry={retry&&pending.intent?.key===retry.key&&!pending.intent?.reference?()=>setQuote(retry):undefined}/>
    {error&&<ErrorPanel message={error}/>}
    <div className="money-grid"><section className="panel money-section"><div className="panel-heading"><h2>Bank transfer</h2><Landmark size={22} className="customer-accent"/></div>
      {!banks?<button className="button secondary" disabled={!available||busy} onClick={loadBanks}>{busy?'Loading…':'Load supported banks'}</button>:<div className="money-form">
        <label className="field"><span>Search banks</span><input value={bankSearch} onChange={e=>setBankSearch(e.target.value)} placeholder="Bank name or code" disabled={!available||busy}/></label>
        <label className="field"><span>Bank</span><select aria-label="Bank" value={bankCode} onChange={e=>{setBankCode(e.target.value);resetBeneficiary();}} disabled={!available||busy}><option value="">Select a bank</option>{filteredBanks.map(b=><option key={b.bankCode} value={b.bankCode}>{b.bankName} ({b.bankCode})</option>)}</select></label>
        <label className="field"><span>Account number</span><input inputMode="numeric" autoComplete="off" maxLength={10} value={account} onChange={e=>{setAccount(e.target.value.replace(/\D/g,''));resetBeneficiary();}} disabled={!available||busy} placeholder="10-digit account number"/></label>
        <button className="button secondary" disabled={!available||busy||!bankCode||account.length!==10} onClick={checkBank}>{busy?'Checking…':'Verify bank account'}</button>
        {beneficiary&&<div className="beneficiary-confirmed"><ShieldCheck size={20}/><div><strong>{beneficiary.accountName}</strong><p>Verified beneficiary · {maskAccount(beneficiary.accountNumber)}</p></div></div>}
        <label className="field"><span>Amount (NGN)</span><input inputMode="decimal" value={amount} onChange={e=>setAmount(e.target.value)} disabled={!available||busy} placeholder="100.00"/></label><p className="metric-detail">The backend validates the amount, available balance and sandbox fee rules.</p>
        <button className="button primary" disabled={!available||busy||!beneficiary} onClick={review}>Review withdrawal</button></div>}
    </section><WalletBalance query={wallet}/></div>
    <section className="panel money-section"><h2>Find a withdrawal</h2><ReferenceLookup kind="withdrawal"/></section>
    <section className="panel money-section"><div className="page-heading"><h2>Withdrawal history</h2><button className="button secondary" disabled={history.loading} onClick={history.refresh}><RefreshCw size={16}/> Refresh</button></div>
      <QueryContent query={history}>{d=><><Table columns={['Reference','Amount','Bank code','Status','Date','Actions']} rows={d.items} empty="No withdrawals found." renderRow={r=><tr key={r.reference}><td data-label="Reference" className="wrap-text">{r.reference}</td><td data-label="Amount">{formatKobo(r.amountKobo)}</td><td data-label="Bank code">{r.bankCode??'—'}</td><td data-label="Status"><StatusBadge status={r.status}/></td><td data-label="Date">{formatDate(r.createdAt,true)}</td><td data-label="Actions"><Link className="button secondary" to={'/customer/withdrawals/'+encodeURIComponent(r.reference)}>View status</Link></td></tr>}/><PageControls page={page} total={d.total} totalPages={d.totalPages} hasNext={d.hasNext} count={d.items.length} onPage={setPage} loading={history.loading}/></>}</QueryContent>
    </section>
    {quote&&<Dialog title={quote.retry?'Confirm same withdrawal retry':'Confirm withdrawal'} busy={busy} onClose={()=>setQuote(null)}><div className="transaction-amount"><span>Requested amount</span><strong>{formatKobo(quote.amountKobo)}</strong><span>NGN</span></div><Details fields={[[ 'Beneficiary',quote.fields.accountName],['Bank',banks?.find(b=>b.bankCode===quote.fields.bankCode)?.bankName||quote.fields.bankCode],['Account',maskAccount(quote.fields.accountNumber)]]}/><p className="muted-note">{quote.retry?'This reuses the original idempotency key and exact beneficiary. If the original was not processed, it may complete the transfer.':'This requests a sandbox payout from your wallet. Review the beneficiary and amount before confirming.'}</p><div className="dialog-actions"><button className="button secondary" disabled={busy} onClick={()=>setQuote(null)}>Cancel</button><button className="button primary" disabled={busy} onClick={confirm}>{busy?'Submitting…':quote.retry?'Retry same withdrawal':'Confirm withdrawal'}</button></div></Dialog>}
  </div>;
}
export function CustomerWithdrawalDetails(){const {reference}=useParams(),{user}=useAuth();return <div className="dashboard"><Link className="customer-textlink" to="/customer/withdrawals"><ArrowLeft size={16}/> Back to withdrawals</Link><SandboxNotice/><MoneyRecordView key={reference} kind="withdrawal" refValue={reference} userId={recordId(user)}/></div>;}
