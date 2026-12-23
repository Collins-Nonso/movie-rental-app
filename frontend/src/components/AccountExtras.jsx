import {useEffect,useRef,useState} from 'react';
import {Mail,Camera,Save,Trash2} from 'lucide-react';
import {useAuth} from '../auth/AuthProvider.jsx';
import {getSession,updateUser} from '../auth/session.js';
import {api,errorMessage,responseData} from '../api/client.js';
import {uploadAvatar,removeAvatar} from '../api/images.js';
import {imageFile} from '../utils/media.js';
import {sameAccount} from '../utils/account.js';
export default function AccountExtras({disabled,onRefresh}){
  const {user}=useAuth();
  const [file,setFile]=useState(null),[preview,setPreview]=useState(null),[mode,setMode]=useState(''),[email,setEmail]=useState(''),[password,setPassword]=useState(''),[code,setCode]=useState('');
  const [busy,setBusy]=useState(false),[message,setMessage]=useState(''),[error,setError]=useState(''),[enabled,setEnabled]=useState(null);
  const lock=useRef(false),input=useRef(null),mounted=useRef(false);
  useEffect(()=>{mounted.current=true;return()=>{mounted.current=false;};},[]);
  useEffect(()=>{if(!file){setPreview(null);return;}const url=URL.createObjectURL(file);setPreview(url);return()=>URL.revokeObjectURL(url);},[file]);
  function choose(e){setError('');try{setFile(e.target.files?.[0]?imageFile(e.target.files[0],2*1024*1024):null);}catch(err){setFile(null);e.target.value='';setError(err.message);}}
  async function sync(version){
    const next=responseData(await api.get('/auth/me',{_sessionVersion:version}));
    if(!sameAccount(user,next)||!updateUser(version,next))throw new Error('Account session changed.');
    if(mounted.current)onRefresh();
  }
  async function perform(action){
    if(disabled||lock.current)return;lock.current=true;setBusy(true);setError('');setMessage('');
    const version=getSession()?.version;
    try{
      await action(version);
    }catch(err){if(mounted.current&&getSession()?.version===version)setError(errorMessage(err)||'Action could not be confirmed. Refresh your account before retrying.');}
    finally{lock.current=false;if(mounted.current)setBusy(false);}
  }
  async function avatar(remove=false){
    await perform(async version=>{
      if(remove)await removeAvatar();else await uploadAvatar(file);
      await sync(version);if(!mounted.current)return;
      setFile(null);if(input.current)input.current.value='';
      setMessage(remove?'Profile photo removed.':'Profile photo updated.');
    });
  }
  async function openEmail(){
    setMode('request');setEnabled(null);setError('');setMessage('');
    const version=getSession()?.version;
    try{const data=responseData(await api.get('/account/email/status',{_sessionVersion:version}));if(mounted.current&&getSession()?.version===version)setEnabled(data.enabled===true);}
    catch{if(mounted.current)setEnabled(false);}
  }
  function cancel(){setMode('');setPassword('');setEmail('');setCode('');setError('');}
  async function request(event){
    event.preventDefault();const secret=password;setPassword('');
    await perform(async version=>{
      await api.post('/account/email/request',{email:email.trim(),password:secret},{_sessionVersion:version,_noAutoRetry:true});
      if(mounted.current){setMode('verify');setMessage('Check your new email address for the verification code. Your current email has not changed.');}
    });
  }
  async function verify(event){
    event.preventDefault();
    await perform(async version=>{
      await api.post('/account/email/verify',{code:code.trim()},{_sessionVersion:version,_noAutoRetry:true});
      await sync(version);if(mounted.current){cancel();setMessage('Email address verified and updated.');}
    });
  }
  return <section className="panel account-card account-extras">
    <div className="account-security-row"><span className="account-security-icon"><Camera size={23}/></span><div><h2>Profile photo</h2><p>Personalize your account avatar.</p></div></div>
    <div className="avatar-upload-row">{preview&&<img className="avatar-preview" src={preview} alt="Selected profile photo"/>}<label className="field"><span>Choose profile photo</span><input ref={input} type="file" accept="image/jpeg,image/png,image/webp" disabled={disabled||busy} onChange={choose}/><small>JPEG, PNG or WebP, up to 2 MB.</small></label></div>
    <div className="dialog-actions"><button type="button" className="button secondary" disabled={!user?.avatarRevision||disabled||busy} onClick={()=>avatar(true)}><Trash2 size={16}/> Remove photo</button><button type="button" className="button primary" disabled={!file||disabled||busy} onClick={()=>avatar(false)}><Save size={16}/> Upload photo</button></div>
    <div className="account-security-row email-change-heading"><span className="account-security-icon"><Mail size={23}/></span><div><h2>Email address</h2><p>Confirm your current password and verify ownership of the new email.</p></div></div>
    {!mode?<button type="button" className="button secondary" disabled={disabled||busy} onClick={openEmail}>Change email</button>:<>
      {enabled===null&&<p role="status">Checking email verification service…</p>}
      {enabled===false&&<p className="muted-note">Email verification is not configured. Ask the administrator to configure the verification email sender.</p>}
      {mode==='request'&&enabled&&<form className="email-change-form" onSubmit={request}>
        <label className="field"><span>New email address</span><input type="email" required maxLength={254} value={email} onChange={e=>setEmail(e.target.value)} disabled={busy||disabled}/></label>
        <label className="field"><span>Current password</span><input type="password" autoComplete="current-password" required value={password} onChange={e=>setPassword(e.target.value)} disabled={busy||disabled}/></label>
        <button className="button primary" type="submit" disabled={busy||disabled}>Send verification code</button></form>}
      {mode==='verify'&&<form className="email-change-form" onSubmit={verify}>
        <label className="field"><span>Verification code</span><input autoComplete="one-time-code" required maxLength={32} value={code} onChange={e=>setCode(e.target.value)} disabled={busy||disabled}/></label>
        <button className="button primary" type="submit" disabled={busy||disabled}>Verify and change email</button></form>}
      <button type="button" className="button secondary" disabled={busy} onClick={cancel}>Cancel email change</button>
    </>}
    {error&&<p className="form-error" role="alert">{error}</p>}{message&&<p className="account-success" role="status">{message}</p>}
  </section>;
}
