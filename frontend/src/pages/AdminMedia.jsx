import {useCallback,useEffect,useRef,useState} from 'react';
import {Link,useParams} from 'react-router-dom';
import {ArrowLeft,Film,UploadCloud,RefreshCw} from 'lucide-react';
import {mediaStatus,uploadMedia} from '../api/streaming.js';
import {errorMessage} from '../api/client.js';
import {getSession} from '../auth/session.js';
import {useAdminQuery} from '../hooks/useAdminQuery.js';
import {QueryContent} from '../components/AdminTools.jsx';
import {formatDate} from '../utils/format.js';
export default function AdminMedia(){
  const {id}=useParams();
  const load=useCallback(signal=>mediaStatus(id,signal),[id]);
  const query=useAdminQuery(load,id);
  const [file,setFile]=useState(null),[confirmed,setConfirmed]=useState(false),[busy,setBusy]=useState(false),[percent,setPercent]=useState(0),[message,setMessage]=useState(''),[blocked,setBlocked]=useState(false);
  const flight=useRef(null), input=useRef(null);
  useEffect(()=>()=>flight.current?.abort(),[]);
  function select(e){setFile(e.target.files?.[0]||null);setConfirmed(false);setMessage('');}
  async function submit(e){
    e.preventDefault();if(flight.current||!file||blocked||!query.data)return;
    if(!file.name.toLowerCase().endsWith('.mp4') || file.size<=0 || file.size>query.data.maxBytes){
      setMessage('Select a non-empty MP4 file within the upload limit.');return;
    }
    if(query.data.ready&&!confirmed)return;
    const controller=new AbortController();flight.current=controller;
    setBusy(true);setPercent(0);setMessage('');
    try{
      await uploadMedia(id,file,query.data.mediaRevision,event=>{if(event.total)setPercent(Math.min(100,Math.round(event.loaded/event.total*100)));},controller.signal,getSession()?.version);
      setFile(null);setConfirmed(false);if(input.current)input.current.value='';
      setMessage('Video uploaded successfully.');query.refresh();
    }catch(error){if(!controller.signal.aborted){setBlocked(true);setMessage(errorMessage(error)+' Refresh media status before retrying.');}}
    finally{if(flight.current===controller){flight.current=null;if(!controller.signal.aborted)setBusy(false);}}
  }
  return <div className="dashboard"><div className="page-heading"><div><Link className="customer-textlink" to="/admin/movies"><ArrowLeft size={16}/> Back to movies</Link><h1>Movie media</h1><p>Upload the private movie file for rental playback.</p></div><button className="button secondary" disabled={busy||query.loading} onClick={()=>{setBlocked(false);query.refresh();}}><RefreshCw size={16}/> Refresh status</button></div>
    <QueryContent query={query}>{media=><section className="panel media-panel">
      <div className="media-heading"><span className="record-icon"><Film size={24}/></span><div><h2>{media.title}</h2><p>{media.ready?'Video uploaded':'No video uploaded'}</p></div></div>
      {media.ready&&<dl className="media-facts"><div><dt>File size</dt><dd>{(media.sizeBytes/1048576).toFixed(1)} MB</dd></div><div><dt>Duration</dt><dd>{Math.round(media.durationSeconds/60)} min</dd></div><div><dt>Uploaded</dt><dd>{formatDate(media.uploadedAt,true)} WAT</dd></div></dl>}
      <form className="media-upload" onSubmit={submit}>
        <label htmlFor="movie-file">MP4 video file</label><input ref={input} id="movie-file" type="file" accept=".mp4,video/mp4" disabled={busy} onChange={select}/>
        <p className="muted-note">Maximum {Math.round(media.maxBytes/1048576)} MB. Use an authorized H.264/AAC MP4, preferably web-optimized (fast start).</p>
        {media.ready&&<label className="media-confirm"><input type="checkbox" checked={confirmed} disabled={busy} onChange={e=>setConfirmed(e.target.checked)}/> Replace the current movie. Customers will need to reopen the player and their saved position for this video will reset.</label>}
        {busy&&<div role="status"><progress max="100" value={percent}/><p>{percent===100?'Validating and saving…':`Uploading ${percent}%`}</p></div>}
        {message&&<p role="status">{message}</p>}
        <div className="dialog-actions"><button type="submit" className="button primary" disabled={busy||blocked||!file||(media.ready&&!confirmed)}><UploadCloud size={17}/>{busy?'Uploading…':media.ready?'Replace video':'Upload video'}</button></div>
      </form>
    </section>}</QueryContent></div>;
}
