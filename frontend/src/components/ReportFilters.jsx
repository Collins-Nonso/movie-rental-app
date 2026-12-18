import {useState} from 'react';
import {Filter} from 'lucide-react';
import {reportRange} from '../utils/reports.js';

export function DateRange({onApply,children,disabled=false}){
  const [from,setFrom]=useState('');
  const [to,setTo]=useState('');
  const [error,setError]=useState('');
  function submit(e){
    e.preventDefault();
    try{const range=reportRange(from,to);setError('');onApply(range);}
    catch(err){setError(err.message);}
  }
  return <div className="report-filter-wrap">
    <form className="report-filters" onSubmit={submit}>
      <label className="field"><span>From (UTC)</span><input type="date" value={from} onChange={e=>setFrom(e.target.value)} disabled={disabled}/></label>
      <label className="field"><span>To (UTC)</span><input type="date" value={to} onChange={e=>setTo(e.target.value)} disabled={disabled}/></label>
      <div className="report-filter-buttons">
        <button className="button primary" type="submit" disabled={disabled}><Filter size={16}/> Apply dates</button>
        <button className="button secondary" type="button" disabled={disabled} onClick={()=>{setFrom('');setTo('');setError('');onApply({});}}>Reset dates</button>
      </div>
      {children}
    </form>
    {error&&<div className="form-error" role="alert">{error}</div>}
  </div>;
}
export function Period({period}){
  return period?.from&&period?.to?<div className="report-period"><span>Reporting period</span><strong>{period.from} – {period.to} ({period.timezone??'UTC'})</strong></div>:null;
}
