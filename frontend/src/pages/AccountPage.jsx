import { useEffect, useRef, useState } from 'react';
import { Mail, Phone, ShieldCheck, UserRound, RefreshCw, Pencil, LogOut, Save } from 'lucide-react';
import toast from 'react-hot-toast';
import { useAuth } from '../auth/AuthProvider.jsx';
import { api, errorMessage, responseData } from '../api/client.js';
import { clearSession, getSession, updateUser } from '../auth/session.js';
import UserAvatar from '../components/UserAvatar.jsx';
import AccountExtras from '../components/AccountExtras.jsx';
import { fullName, label, formatDate } from '../utils/format.js';
import { ErrorPanel, StatusBadge } from '../components/Status.jsx';
import { Dialog } from '../components/AdminTools.jsx';
import { profileFields, profilePatch, sameAccount } from '../utils/account.js';

export default function AccountPage() {
  const { user } = useAuth();
  const customer=user?.role==='customer';
  const [loading,setLoading]=useState(true),[error,setError]=useState(''),[revision,setRevision]=useState(0);
  const [editing,setEditing]=useState(false),[form,setForm]=useState(null),[baseline,setBaseline]=useState(null);
  const [busy,setBusy]=useState(false),[confirm,setConfirm]=useState(false),[notice,setNotice]=useState('');
  const [confirmed,setConfirmed]=useState(false);
  const lock=useRef(false), mounted=useRef(false);
  useEffect(()=>{mounted.current=true;return()=>{mounted.current=false;};},[]);
  useEffect(()=>{
    const controller=new AbortController(), current=getSession();
    setLoading(true);setError('');setConfirmed(false);
    api.get('/auth/me',{signal:controller.signal,_sessionVersion:current?.version})
      .then(response=>{
        if(controller.signal.aborted||getSession()?.version!==current?.version)return;
        const next=responseData(response);
        if(!sameAccount(current?.user,next))throw new Error('Profile identity could not be confirmed.');
        if(updateUser(current.version,next)){setConfirmed(true);setBaseline(next);}
      }).catch(e=>{if(!controller.signal.aborted)setError(errorMessage(e));})
      .finally(()=>{if(!controller.signal.aborted)setLoading(false);});
    return()=>controller.abort();
  },[revision]);
  const refresh=()=>{setEditing(false);setForm(null);setNotice('');setRevision(v=>v+1);};
  function edit(){
    setError('');setNotice('');setForm(profileFields(baseline));setEditing(true);
  }
  async function save(event){
    event.preventDefault();
    if(lock.current||!confirmed||!baseline)return;
    let body;
    try{body=profilePatch(form,baseline);}catch(e){setError(e.message);return;}
    const current=getSession();
    if(!current||!sameAccount(current.user,baseline))return;
    lock.current=true;setBusy(true);setError('');setNotice('');
    let acknowledged=false;
    try{
      const response=await api.patch('/users/me',body,{_sessionVersion:current.version,_noAutoRetry:true});
      if(response?.data?.success!==true)throw new Error('Profile update was not confirmed.');
      acknowledged=true;
      // Read the authoritative full profile rather than accepting a partial PATCH response.
      const next=responseData(await api.get('/auth/me',{_sessionVersion:current.version}));
      if(!sameAccount(current.user,next))throw new Error('Profile identity could not be confirmed.');
      if(updateUser(current.version,next)&&mounted.current){
        setBaseline(next);setConfirmed(true);setEditing(false);setForm(null);
        setNotice('Profile updated successfully.');
      }
    }catch(e){
      if(mounted.current&&getSession()?.version===current.version){
        setError(acknowledged?'The update was acknowledged, but the latest profile could not be loaded. Refresh before making another change.':(errorMessage(e)||'Update not confirmed.')+' Refresh your profile before trying again.');
        setConfirmed(false);setEditing(false);setForm(null);
      }
    }finally{lock.current=false;if(mounted.current)setBusy(false);}
  }
  async function logoutAll(){
    if(lock.current||!customer)return;
    const current=getSession();if(!current)return;
    lock.current=true;setBusy(true);
    let ok=false;
    try{
      const result=await api.post('/auth/logout-all',undefined,{_sessionVersion:current.version,_noAutoRetry:true});
      ok=result?.data?.success===true;
    }catch{/* Never replay a revocation request after an uncertain outcome. */}
    finally{
      if(clearSession(current.version)) {
        if(ok)toast.success('Signed out of all devices.');
        else toast.error('Signed out locally. Other sessions could not be confirmed revoked.');
      }
      lock.current=false;
      if(mounted.current){setBusy(false);setConfirm(false);}
    }
  }

  const fields=[
    {Icon:UserRound,label:'Full name',value:fullName(user)},
    {Icon:Mail,label:'Email address',value:user?.email},
    {Icon:Phone,label:'Phone number',value:user?.phone||'Not provided'},
    {Icon:ShieldCheck,label:'Role',value:label(user?.role)}
  ];
  return <div className="account-page account-management">
    <div className="page-heading"><div><h1>My account</h1><p>{customer?'Manage your profile and account sessions.':'Manage your administrator profile.'}</p></div>
      <button className="button secondary" disabled={loading||busy||editing} onClick={refresh}><RefreshCw size={16} className={loading?'animate-spin':''}/> Refresh</button>
    </div>
    {error&&<ErrorPanel message={error} retry={editing?undefined:refresh}/>}
    {notice&&<p className="account-success" role="status">{notice}</p>}
    <section className="panel account-card">
      <div className="account-profile"><UserAvatar user={user} large/>
        <div className="account-identity"><h2>{fullName(user)}</h2><p>Member since {formatDate(user?.createdAt)}</p></div>
        <StatusBadge status={user?.isActive===false?'suspended':'active'}/>
      </div>
      <div className="account-fields">{fields.map(({Icon,label:name,value})=><div key={name} className="account-field">
        <Icon size={20}/><div><small>{name}</small><strong>{value||'—'}</strong></div>
      </div>)}</div>
      {!editing&&<div className="account-action"><button className="button primary" disabled={loading||busy||!confirmed} onClick={edit}><Pencil size={16}/> Edit profile</button></div>}
      {editing&&<form className="account-edit" onSubmit={save}>
        <h3>Edit personal information</h3>
        <div className="account-edit-grid">
          {[['firstName','First name','given-name',50],['lastName','Last name','family-name',50],['phone','Phone number','tel',16]].map(([key,name,auto,max])=><label className="field" key={key}><span>{name}</span>
            <input type={key==='phone'?'tel':'text'} autoComplete={auto} value={form[key]} required={key!=='phone'} maxLength={max} disabled={busy} onChange={e=>setForm(f=>({...f,[key]:e.target.value}))}/>
          </label>)}
          <label className="field"><span>Email address (read-only)</span><input value={user.email??''} readOnly disabled/></label>
        </div>
        <div className="dialog-actions"><button className="button secondary" type="button" disabled={busy} onClick={()=>{setEditing(false);setError('');setForm(null);}}>Cancel</button>
          <button className="button primary" type="submit" disabled={busy}><Save size={16}/>{busy?'Saving…':'Save changes'}</button></div>
      </form>}
    </section>
    <AccountExtras disabled={loading||busy||editing||!confirmed} onRefresh={refresh}/>
    {customer&&<section className="panel account-card account-security">
      <div className="account-security-row"><span className="account-security-icon"><ShieldCheck size={23}/></span><div><h2>Account security</h2><p>Revoke your current session and all other signed-in sessions.</p></div></div>
      <button className="button danger" disabled={busy||editing} onClick={()=>setConfirm(true)}><LogOut size={16}/> Sign out all devices</button>
    </section>}
    {confirm&&<Dialog title="Sign out all devices?" busy={busy} onClose={()=>setConfirm(false)}><p>All active sessions for this account, including this one, will be revoked. You will need to sign in again.</p>
      <div className="dialog-actions"><button className="button secondary" disabled={busy} onClick={()=>setConfirm(false)}>Cancel</button>
        <button className="button danger" disabled={busy} onClick={logoutAll}>{busy?'Signing out…':'Confirm sign out all devices'}</button></div></Dialog>}
  </div>;
}
