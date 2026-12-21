import {useState,useRef,useEffect} from 'react';
import {Link,useNavigate} from 'react-router-dom';
import {ArrowUpRight,ArrowDownLeft,Wallet,RefreshCw,ShieldCheck,Search,AlertTriangle} from 'lucide-react';
import {walletBalance} from '../api/customer.js';
import {getMoneyRecord,verifyMoneyRecord,sandboxEnabled,cashierOrigins} from '../api/customerWallet.js';
import {useAdminQuery} from '../hooks/useAdminQuery.js';
import {getSession} from '../auth/session.js';
import {errorMessage} from '../api/client.js';
import {QueryContent,Details,Dialog} from './AdminTools.jsx';
import {StatusBadge,ErrorPanel} from './Status.jsx';
import {formatKobo,formatDate,label} from '../utils/format.js';
import {clearIntent,getIntent,terminal,validReference,withMoneyLock,checkoutOrigins,safeCheckoutUrl} from '../utils/customerWallet.js';
export function WalletBalance({query,actions=false}){
  return <section className="panel wallet-balance-panel"><div className="panel-heading"><h2>My wallet</h2><button className="icon-button" aria-label="Refresh wallet" onClick={query.refresh} disabled={query.loading}><RefreshCw size={18}/></button></div>
    <QueryContent query={query}>{w=><><div className="balance-hero"><div><span>Available balance</span><strong>{formatKobo(w.balanceKobo)}</strong></div><Wallet size={27}/></div><div className="wallet-status-row"><StatusBadge status={w.status}/><span>{w.currency??'—'}</span></div></>}</QueryContent>
    {actions&&<div className="wallet-action-row"><Link className="button primary" to="/customer/deposits"><ArrowDownLeft size={18}/> Fund wallet</Link><Link className="button secondary" to="/customer/withdrawals"><ArrowUpRight size={18}/> Withdraw</Link></div>}
  </section>;
}
export function SandboxNotice(){
  return <div className="sandbox-notice"><ShieldCheck size={19}/><div><strong>{sandboxEnabled?'OPay sandbox enabled':'OPay sandbox actions disabled'}</strong><p>{sandboxEnabled?'Use only authorized sandbox payment and bank fixtures. The backend must also be configured for sandbox.':'Balance, history and saved references remain available. Enable sandbox actions in your local frontend configuration only after checking the backend.'}</p></div></div>;
}
export function ReferenceLookup({kind,initial=''}){
  const [value,setValue]=useState(initial),[error,setError]=useState('');
  const navigate=useNavigate();
  return <form className="reference-lookup" onSubmit={e=>{e.preventDefault();const ref=value.trim();if(!validReference(kind,ref)){setError('Enter a valid '+(kind==='deposit'?'DEP':'WDR')+' reference.');return;}setError('');navigate('/customer/'+(kind==='deposit'?'deposits':'withdrawals')+'/'+encodeURIComponent(ref));}}>
    <label className="field"><span>{kind==='deposit'?'Deposit':'Withdrawal'} reference</span><input value={value} onChange={e=>setValue(e.target.value)} placeholder={kind==='deposit'?'DEP-…':'WDR-…'} maxLength={40} required/></label><button type="submit" className="button secondary"><Search size={16}/> Check status</button>{error&&<div className="lookup-error"><ErrorPanel message={error}/></div>}
  </form>;
}
export function PendingIntent({kind,userId,state,onRetry,busy=false}){
  const [confirm,setConfirm]=useState(false),[error,setError]=useState('');
  const intent=state.intent;
  if(state.error)return <ErrorPanel message={state.error}/>;
  if(!intent)return null;
  async function dismiss(){
    try{
      await withMoneyLock(navigator.locks,userId,kind,async()=>{clearIntent(localStorage,userId,kind,intent.key);});
      state.refresh();setConfirm(false);setError('');
    }catch(e){setError(errorMessage(e));}
  }
  return <div className="action-warning money-pending"><AlertTriangle size={20}/><div><strong>Previous {kind} request needs review</strong><p>{formatKobo(intent.amountKobo)} · {intent.reference||'No provider reference confirmed'}</p>
    <p>{intent.reference?'Check its server status before starting another request.':'The outcome is unknown. Do not create another request until support has confirmed the original outcome.'}</p><p className="wrap-id">Local request key: {intent.key}</p>
    <div className="money-pending-actions">{intent.reference?<Link className="button secondary" to={'/customer/'+(kind==='deposit'?'deposits':'withdrawals')+'/'+intent.reference}>Check saved reference</Link>:onRetry&&<button className="button secondary" disabled={busy} onClick={onRetry}>Review same withdrawal retry</button>}
      <button className="button secondary" onClick={()=>setConfirm(true)} disabled={busy}>Resolve saved request</button></div></div>
    {confirm&&<Dialog title="Resolve saved request" onClose={()=>setConfirm(false)}><p className="muted-note">Only remove this local marker after checking your account history and confirming with support that it is safe to start a new request. Removing the marker does not cancel, refund or change the server transaction.</p>{error&&<ErrorPanel message={error}/>}<div className="dialog-actions"><button className="button secondary" onClick={()=>setConfirm(false)}>Cancel</button><button className="button primary" onClick={dismiss}>I confirmed the outcome</button></div></Dialog>}
  </div>;
}
export function MoneyRecordView({kind,refValue,userId,initialRecord}){
  const [revision,setRevision]=useState(0),[record,setRecord]=useState(initialRecord??null),[loading,setLoading]=useState(!initialRecord),[busy,setBusy]=useState(false),[error,setError]=useState('');
  const lock=useRef(false),active=useRef(true);
  const wallet=useAdminQuery(walletBalance,'wallet-status');
  useEffect(()=>{active.current=true;return()=>{active.current=false;};},[]);
  useEffect(()=>{
    if(!refValue)return;
    const controller=new AbortController();
    setLoading(true);setError('');
    getMoneyRecord(kind,refValue,controller.signal).then(r=>{if(!controller.signal.aborted){setRecord(r);setLoading(false);}})
      .catch(e=>{if(!controller.signal.aborted){setRecord(null);setError(errorMessage(e));setLoading(false);}});
    return()=>controller.abort();
  },[kind,refValue,revision]);
  async function verify(){
    if(lock.current||!record||loading)return;
    lock.current=true;setBusy(true);setError('');
    const version=getSession()?.version;
    try{
      const result=await verifyMoneyRecord(kind,record,version);
      if(!active.current||getSession()?.version!==version)return;
      setRecord(result);wallet.refresh();
    }catch(e){if(active.current&&getSession()?.version===version){setError(errorMessage(e));wallet.refresh();}}
    finally{lock.current=false;if(active.current)setBusy(false);}
  }
  async function finish(){
    try{
      await withMoneyLock(navigator.locks,userId,kind,async()=>{
        const intent=getIntent(localStorage,userId,kind);
        if(!intent||intent.reference!==record.reference||intent.amountKobo!==record.amountKobo||!terminal(record.status))throw new Error('This record does not match a completed saved request.');
        clearIntent(localStorage,userId,kind,intent.key);
      });
      setError('');setRevision(v=>v+1);
    }catch(e){setError(errorMessage(e));}
  }
  let approvedUrl=null;
  try{if(kind==='deposit'&&sandboxEnabled&&record&&!terminal(record.status)&&(!record.environment||record.environment==='sandbox'))approvedUrl=safeCheckoutUrl(record.checkoutUrl,checkoutOrigins(cashierOrigins));}catch{}
  let matching=false;
  try{const x=getIntent(localStorage,userId,kind);matching=x?.reference===record?.reference&&x?.amountKobo===record?.amountKobo&&terminal(record?.status);}catch{}
  return <div className="money-grid"><section className="panel money-section"><div className="page-heading"><div><h2>{kind==='deposit'?'Deposit':'Withdrawal'} status</h2><p className="wrap-id">{refValue}</p></div><button className="button secondary" disabled={loading||busy} onClick={()=>setRevision(v=>v+1)}><RefreshCw size={16}/> Refresh</button></div>
    {loading&&<p role="status" className="metric-detail">Loading status…</p>}{error&&<ErrorPanel message={error}/>}
    {record&&!loading&&<><div className="transaction-amount"><span>Recorded amount</span><strong>{formatKobo(record.amountKobo)}</strong><StatusBadge status={record.status}/></div>
      <Details fields={[[ 'Provider',record.provider],['Environment',record.environment??'Not returned'],['Currency',record.currency],['Provider status',record.providerStatus],['Bank code',kind==='withdrawal'?record.bankCode:undefined],['Created',formatDate(record.createdAt,true)],['Settled / completed',formatDate(record.settledAt??record.completedAt,true)]]}/>
      <p className="muted-note">{record.status==='successful'?'The backend reports this transaction as successful.':terminal(record.status)?'The server reports a final non-success status. Check the wallet ledger for any recorded reversal.':'The backend has not confirmed successful settlement. Do not treat this as a completed payment.'}</p>
      {approvedUrl&&<a href={approvedUrl} target="_blank" rel="noopener noreferrer" referrerPolicy="no-referrer" className="button secondary cashier-link">Open OPay cashier <ArrowUpRight size={16}/></a>}<div className="wallet-action-row"><button className="button primary" disabled={!sandboxEnabled||busy||Boolean(record.environment&&record.environment!=='sandbox')} onClick={verify}>{busy?'Verifying…':'Verify with OPay'}</button>{matching&&<button className="button secondary" onClick={finish}>Clear completed request</button>}</div></>}
    </section><WalletBalance query={wallet}/></div>;
}
