import { useEffect, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, RefreshCw, Search, X, AlertTriangle } from 'lucide-react';
import { ErrorPanel, Loading } from './Status.jsx';
import { errorMessage } from '../api/client.js';
import toast from 'react-hot-toast';

export function ManagementHeading({title,description,refresh,loading,children}) {
  return <div className="page-heading"><div><h1>{title}</h1><p>{description}</p></div>
    <div className="page-actions"><button className="button secondary" onClick={refresh} disabled={loading}><RefreshCw size={16}/> Refresh</button>{children}</div></div>;
}
export function Filters({search, onSearch, placeholder, children}) {
  const [value,setValue] = useState(search ?? '');
  useEffect(()=>setValue(search ?? ''),[search]);
  return <div className="management-filters">
    {onSearch && <form className="management-search" onSubmit={e=>{e.preventDefault();onSearch(value.trim());}}>
      <label className="search-input"><Search size={18}/><input aria-label={placeholder} placeholder={placeholder} value={value} onChange={e=>setValue(e.target.value)}/></label>
      <button className="button secondary" type="submit">Search</button>
      {(value || search) && <button className="button secondary" type="button" onClick={()=>{setValue('');onSearch('');}}>Clear</button>}
    </form>}
    <div className="management-selects">{children}</div>
  </div>;
}
export function FilterSelect({label,value,onChange,options}) {
  return <label className="filter-select"><span>{label}</span><select value={value} onChange={e=>onChange(e.target.value)}>
    {options.map(([key,name])=><option key={key} value={key}>{name}</option>)}
  </select></label>;
}
export function Table({columns,rows,renderRow,empty='No records found.'}) {
  return rows.length ? <div className="table-scroll management-table-scroll" tabIndex={0} aria-label="Scrollable records table">
    <table className="data-table management-table"><thead><tr>{columns.map(c=><th key={c} scope="col">{c}</th>)}</tr></thead>
      <tbody>{rows.map(renderRow)}</tbody></table>
  </div> : <div className="empty-panel">{empty}</div>;
}
export function PageControls({page, total, totalPages, hasNext, count, onPage, loading}) {
  return <div className="pagination"><span>{total===undefined ? `${count} records on this page` : `${total} records`} · Page {page}{totalPages ? ` of ${totalPages}` : ''}</span>
    <div><button className="button secondary" disabled={page<=1||loading} onClick={()=>onPage(page-1)}><ChevronLeft size={15}/> Previous</button>
      <button className="button secondary" disabled={!hasNext||loading} onClick={()=>onPage(page+1)}>Next <ChevronRight size={15}/></button></div></div>;
}
export function QueryContent({query,children,text='Loading records…'}) {
  if(query.loading) return <Loading text={text}/>;
  if(query.error) return <ErrorPanel message={query.error} retry={query.refresh}/>;
  return children(query.data);
}
export function Dialog({title,onClose,busy=false,children,wide=false}) {
  const ref=useRef(null);
  useEffect(()=>{
    const dialog=ref.current;
    dialog.showModal();
    return ()=>{if(dialog.open) dialog.close();};
  },[]);
  return <dialog ref={ref} className={`management-dialog ${wide?'wide-dialog':''}`} aria-label={title}
    onCancel={e=>{e.preventDefault();if(!busy)onClose();}}>
    <div className="dialog-heading"><h2>{title}</h2><button className="icon-button" aria-label="Close dialog" disabled={busy} onClick={onClose}><X size={21}/></button></div>
    <div className="dialog-body">{children}</div>
  </dialog>;
}
export function Details({fields}) {
  return <dl className="detail-fields">{fields.map(([name,value])=><div key={name}><dt>{name}</dt><dd>{value ?? '—'}</dd></div>)}</dl>;
}
export function ReasonAction({action,onCancel,onComplete,onBusy}) {
  const [reason,setReason]=useState('');
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');
  const lock=useRef(false);
  async function submit(e){
    e.preventDefault();
    if(lock.current) return;
    if(reason.trim().length<5){setError('Enter a reason of at least 5 characters.');return;}
    lock.current=true;setBusy(true);onBusy?.(true);setError('');
    try {const result=await action.run(reason.trim());toast.success(action.success);onComplete(true,result);}
    catch(err){toast.error(`${errorMessage(err)} Action not confirmed; refreshing the record.`);onComplete(false);}
    finally{lock.current=false;setBusy(false);onBusy?.(false);}
  }
  return <form className="reason-action" onSubmit={submit}>
    <div className="action-warning"><AlertTriangle size={19}/><div><strong>{action.title}</strong><p>{action.description}</p></div></div>
    {error && <div role="alert" className="form-error">{error}</div>}
    <label className="field"><span>Reason (required)</span><textarea value={reason} onChange={e=>setReason(e.target.value)} required minLength={5} maxLength={250} rows={3} disabled={busy}/></label>
    <div className="dialog-actions"><button className="button secondary" type="button" onClick={onCancel} disabled={busy}>Cancel</button>
      <button className={`button ${action.danger?'danger':'primary'}`} type="submit" disabled={busy}>{busy?'Submitting…':action.title}</button></div>
  </form>;
}
