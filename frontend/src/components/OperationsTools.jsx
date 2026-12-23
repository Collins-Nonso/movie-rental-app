import {useRef,useState} from 'react';
import {getSession} from '../auth/session.js';
import {errorMessage} from '../api/client.js';
import {PageControls,QueryContent} from './AdminTools.jsx';
export function useOperation(refresh){
  const lock=useRef(false),[busy,setBusy]=useState(false),[message,setMessage]=useState(''),[failed,setFailed]=useState(false);
  async function run(action,success='Saved.',onSuccess){
    if(lock.current)return;
    const version=getSession()?.version;if(version===undefined)return;
    lock.current=true;setBusy(true);setMessage('');setFailed(false);
    try{const result=await action(version);if(getSession()?.version===version){setMessage(success);onSuccess?.(result);refresh?.();}}
    catch(error){if(getSession()?.version===version){setFailed(true);setMessage(errorMessage(error)+' Check the refreshed record before retrying.');refresh?.();}}
    finally{lock.current=false;setBusy(false);}
  }
  return {busy,message,failed,run};
}
export function OperationMessage({op}){return op.message?<p className={'ops-message '+(op.failed?'ops-error':'')} role="status">{op.message}</p>:null;}
export function Field({label,children}){return <label className="field"><span>{label}</span>{children}</label>;}
export function Reason({value,onChange,disabled}){return <Field label="Reason (required)"><textarea value={value} onChange={e=>onChange(e.target.value)} disabled={disabled} rows={2} required minLength={5} maxLength={250}/></Field>;}
export function List({query,page,setPage,children,empty='No records found.'}){
  return <QueryContent query={query}>{data=><><div className="ops-list">{data.items.length?data.items.map(children):<p className="muted-note">{empty}</p>}</div><PageControls page={page} count={data.items.length} hasNext={data.hasNext} onPage={setPage} loading={query.loading}/></>}</QueryContent>;
}
export const localDate=value=>value?new Date(value).toLocaleString():'—';
