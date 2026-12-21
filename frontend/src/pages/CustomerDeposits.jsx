import {useEffect,useRef,useState} from 'react';
import {Link,useParams} from 'react-router-dom';
import {ArrowLeft,ArrowUpRight,CreditCard} from 'lucide-react';
import {useAuth} from '../auth/AuthProvider.jsx';
import {getSession} from '../auth/session.js';
import {walletBalance} from '../api/customer.js';
import {deposit,sandboxEnabled,cashierOrigins} from '../api/customerWallet.js';
import {useAdminQuery} from '../hooks/useAdminQuery.js';
import {useMoneyIntent} from '../hooks/useMoneyIntent.js';
import {WalletBalance,SandboxNotice,ReferenceLookup,PendingIntent,MoneyRecordView} from '../components/CustomerMoney.jsx';
import {Dialog,Details} from '../components/AdminTools.jsx';
import {ErrorPanel,StatusBadge} from '../components/Status.jsx';
import {errorMessage} from '../api/client.js';
import {recordId} from '../utils/admin.js';
import {formatKobo} from '../utils/format.js';
import {checkoutOrigins,safeCheckoutUrl,startIntent,saveIntent,parseAmount,walletUsable,withMoneyLock} from '../utils/customerWallet.js';
export default function CustomerDeposits(){
  const {user}=useAuth(),userId=recordId(user);
  const wallet=useAdminQuery(walletBalance,'deposit-wallet'),pending=useMoneyIntent(userId,'deposit');
  const [input,setInput]=useState(''),[quote,setQuote]=useState(null),[busy,setBusy]=useState(false),[error,setError]=useState(''),[result,setResult]=useState(null);
  const lock=useRef(false),mounted=useRef(false);
  useEffect(()=>{mounted.current=true;return()=>{mounted.current=false;};},[]);
  let origins=[],configError='';
  try{origins=checkoutOrigins(cashierOrigins);}catch(e){configError=e.message;}
  const enabled=sandboxEnabled&&origins.length>0&&!configError&&!pending.error&&!pending.intent&&!wallet.loading&&walletUsable(wallet.data);
  function review(e){e.preventDefault();setError('');try{if(!enabled)throw new Error('Deposit actions are not available.');setQuote(parseAmount(input,'deposit'));}catch(e){setError(errorMessage(e));}}
  async function confirm(){
    if(lock.current||quote==null||!enabled)return;
    lock.current=true;setBusy(true);setError('');
    const version=getSession()?.version;
    try{
      await withMoneyLock(navigator.locks,userId,'deposit',async()=>{
        if(!mounted.current||getSession()?.version!==version)throw new Error('Session changed.');
        const fresh=await walletBalance();if(!mounted.current||!walletUsable(fresh)||getSession()?.version!==version)throw new Error('Wallet is not available.');
        const intent=startIntent(localStorage,userId,'deposit',quote,()=>crypto.randomUUID());pending.refresh();
        const data=await deposit(quote,version);
        saveIntent(localStorage,userId,'deposit',{...intent,reference:data.reference});pending.refresh();
        if(mounted.current&&getSession()?.version===version){setResult(data);setQuote(null);wallet.refresh();}
      });
    }catch(e){if(mounted.current&&getSession()?.version===version){setError(errorMessage(e));setQuote(null);pending.refresh();wallet.refresh();}}
    finally{lock.current=false;if(mounted.current)setBusy(false);}
  }
  const url=result&&(!result.environment||result.environment==='sandbox')?safeCheckoutUrl(result.checkoutUrl,origins):null;
  return <div className="dashboard"><div className="page-heading"><div><h1>Fund wallet</h1><p>Initialize an OPay hosted payment and verify its settlement.</p></div><Link className="button secondary" to="/customer/wallet"><ArrowLeft size={16}/> Back to wallet</Link></div><SandboxNotice/>
    <PendingIntent kind="deposit" userId={userId} state={pending} busy={busy}/>
    {error&&<ErrorPanel message={error}/>}
    <div className="money-grid"><section className="panel money-section"><div className="panel-heading"><h2>New OPay deposit</h2><CreditCard size={21} className="customer-accent"/></div>
      {sandboxEnabled&&!origins.length&&<ErrorPanel message={configError||'Configure the exact authorized sandbox cashier origin before initializing deposits.'}/>}
      <form className="money-form" onSubmit={review}><label className="field"><span>Amount (NGN)</span><input inputMode="decimal" placeholder="1000.00" value={input} onChange={e=>setInput(e.target.value)} disabled={busy} required/></label><p className="metric-detail">NGN 100–100,000 based on the existing deposit validator; the backend remains authoritative.</p><div className="amount-presets">{['100','500','1000','5000'].map(n=><button key={n} type="button" className="button secondary" onClick={()=>setInput(n)} disabled={busy}>{formatKobo(Number(n)*100)}</button>)}</div><button className="button primary" type="submit" disabled={!enabled||busy}>Review deposit</button></form>
      <p className="muted-note">Card and bank payment credentials are entered only on the approved hosted cashier. No local balance credit is applied until the backend verifies settlement.</p>
    </section><WalletBalance query={wallet}/></div>
    {result&&<section className="panel money-section"><div className="page-heading"><div><h2>Deposit initialized</h2><p className="wrap-id">{result.reference}</p></div><StatusBadge status={result.status}/></div><Details fields={[[ 'Amount',formatKobo(result.amountKobo)],['Provider',result.provider],['Environment',result.environment??'Not returned']]}/>
      {url&&!['successful','failed'].includes(result.status)?<a href={url} target="_blank" rel="noopener noreferrer" referrerPolicy="no-referrer" className="button primary cashier-link">Open OPay cashier <ArrowUpRight size={17}/></a>:<p className="muted-note">No approved cashier link is available for this record. Use the reference to check its status; do not initialize another deposit.</p>}<Link className="customer-textlink" to={'/customer/deposits/'+result.reference}>Check deposit status <ArrowUpRight size={16}/></Link></section>}
    <section className="panel money-section"><h2>Check an existing deposit</h2><ReferenceLookup kind="deposit"/></section>
    {quote!==null&&<Dialog title="Confirm OPay deposit" busy={busy} onClose={()=>setQuote(null)}><div className="transaction-amount"><span>Amount to initialize</span><strong>{formatKobo(quote)}</strong><span>NGN</span></div><p className="muted-note">This creates a hosted sandbox payment order. You must complete payment separately at the cashier. It will not be automatically submitted again.</p><div className="dialog-actions"><button className="button secondary" disabled={busy} onClick={()=>setQuote(null)}>Cancel</button><button className="button primary" disabled={busy} onClick={confirm}>{busy?'Initializing…':'Initialize deposit'}</button></div></Dialog>}
  </div>;
}
export function CustomerDepositDetails(){const {reference}=useParams(),{user}=useAuth();return <div className="dashboard"><Link className="customer-textlink" to="/customer/deposits"><ArrowLeft size={16}/> Back to deposits</Link><SandboxNotice/><MoneyRecordView key={reference} kind="deposit" refValue={reference} userId={recordId(user)}/></div>;}
