import { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { Film, Plus, Pencil, Archive } from 'lucide-react';
import toast from 'react-hot-toast';
import { listMovies, movieDetails, createMovie, updateMovie, archiveMovie } from '../api/admin.js';
import { uploadPoster,removePoster } from '../api/images.js';
import MovieTrailer from '../components/MovieTrailer.jsx';
import { usePrivateImage } from '../components/UserAvatar.jsx';
import { GENRES,genreList,imageFile } from '../utils/media.js';
import { safePoster } from '../utils/customer.js';
import { errorMessage } from '../api/client.js';
import { useAdminQuery } from '../hooks/useAdminQuery.js';
import { emptyMovie, movieForm, movieMatches, moviePayload, recordId } from '../utils/admin.js';
import { formatKobo } from '../utils/format.js';
import { ManagementHeading, Filters, FilterSelect, QueryContent, Table, PageControls, Dialog } from '../components/AdminTools.jsx';
import { StatusBadge } from '../components/Status.jsx';

function MovieForm({record,onClose,onDone,onBusy}) {
  const [form,setForm]=useState(()=>record?movieForm(record):{...emptyMovie});
  const [error,setError]=useState('');
  const [busy,setBusy]=useState(false);
  const [poster,setPoster]=useState(null),[remove,setRemove]=useState(false),[preview,setPreview]=useState(null);
  const existingImage=usePrivateImage(record?'/images/admin/movies/'+recordId(record)+'/poster':null,record?.posterRevision);
  useEffect(()=>{if(!poster){setPreview(null);return;}const url=URL.createObjectURL(poster);setPreview(url);return()=>URL.revokeObjectURL(url);},[poster]);
  const lock=useRef(false);
  const change=(key,value)=>setForm(old=>({...old,[key]:value}));
  const input=(key,title,props={})=><label className="field"><span>{title}</span><input {...props} value={form[key]} onChange={e=>change(key,e.target.value)}/></label>;
  async function submit(e) {
    e.preventDefault();
    if(lock.current)return;
    setError('');
    let body;
    try{body=moviePayload(form,record);}catch(err){setError(err.message);return;}
    lock.current=true;setBusy(true);onBusy(true);
    let saved=false;
    try {
      const result=record?await updateMovie(recordId(record),body):await createMovie(body);
      saved=true;
      const id=record?recordId(record):recordId(result);
      if(poster)await uploadPoster(id,poster);
      else if(remove&&record?.posterRevision)await removePoster(id);
      toast.success(record?'Movie updated.':'Movie created.');onDone();
    } catch(err) {
      // Movie metadata may already be committed; never recreate it on an image failure.
      if(saved){toast.error('Movie details saved, but poster change was not confirmed. Reopen Edit movie to retry.');onDone();return;}
      // Do not repeat a write with an unknown outcome automatically.
      setError(errorMessage(err));
      if(!err.response || err.response.status>=500) {
        toast.error('Save could not be confirmed. Refresh the catalogue before retrying.');
        onDone();
      }
    } finally {lock.current=false;setBusy(false);onBusy(false);}
  }
  return <form className="movie-form" onSubmit={submit}>
    {error&&<div className="form-error" role="alert">{error}</div>}
    <fieldset disabled={busy} className="movie-form-fields">
      {input('title','Movie title',{required:true,maxLength:200})}
      <label className="field"><span>Description</span><textarea rows={4} required value={form.description} onChange={e=>change('description',e.target.value)}/></label>
      <fieldset className="genre-field"><legend>Genres (select one or more)</legend><div className="genre-options">{[...new Set([...GENRES,...genreList(form.genres)])].map(genre=><label key={genre}><input type="checkbox" checked={genreList(form.genres).includes(genre)} onChange={e=>{const selected=genreList(form.genres);change('genres',e.target.checked?[...selected,genre]:selected.filter(g=>g!==genre));}}/>{genre}</label>)}</div></fieldset>
      <div className="form-pair">{input('releaseYear','Release year',{required:true,type:'number',min:1888,step:1})}{input('durationMinutes','Duration (minutes)',{required:true,type:'number',min:1,step:1})}</div>
      <div className="form-pair">{input('language','Language',{required:true})}{input('posterUrl','Poster URL (optional)',{type:'url',placeholder:'https://…'})}</div>
      <div className="poster-upload-field"><div className="poster-upload-preview">{(preview||(!remove&&(existingImage||safePoster(form.posterUrl))))?<img src={preview||existingImage||safePoster(form.posterUrl)} alt="Poster preview" referrerPolicy="no-referrer"/>:<Film size={30}/>}</div><div className="poster-upload-controls">
        <label className="field"><span>Upload movie poster</span><input type="file" accept="image/jpeg,image/png,image/webp" onChange={e=>{setError('');const file=e.target.files?.[0];if(!file){setPoster(null);return;}try{setPoster(imageFile(file,5*1024*1024));setRemove(false);}catch(err){e.target.value='';setPoster(null);setError(err.message);}}}/></label>
        <p className="muted-note">JPEG, PNG or WebP, up to 5 MB. An uploaded poster takes priority over the optional URL.</p>
        {record?.posterRevision&&<label className="media-confirm"><input type="checkbox" checked={remove} disabled={Boolean(poster)} onChange={e=>setRemove(e.target.checked)}/> Remove existing uploaded poster</label>}
      </div></div>
      {input('trailerUrl','Trailer link (optional)',{type:'url',placeholder:'https://www.youtube.com/watch?v=…'})}
      <p className="muted-note">YouTube, Vimeo or direct HTTPS MP4/WebM links play on the movie details page.</p>
      <MovieTrailer key={form.trailerUrl||'none'} url={form.trailerUrl} title={form.title||'Movie'}/>
      <div className="form-pair">{input('price','Rental price (₦)',{required:true,inputMode:'decimal',placeholder:'1500.00'})}{input('rentalDurationHours','Rental period (hours)',{required:true,type:'number',min:1,step:1})}</div>
      <div className="movie-toggles">
        <label><input type="checkbox" checked={form.isAvailable} onChange={e=>change('isAvailable',e.target.checked)}/> Available for rental</label>
        <label><input type="checkbox" checked={form.isPublished} onChange={e=>change('isPublished',e.target.checked)}/> Published in public catalogue</label>
      </div>
      <p className="muted-note">Only published, available and non-archived titles appear in the public catalogue.</p>
    </fieldset>
    <div className="dialog-actions"><button className="button secondary" type="button" onClick={onClose} disabled={busy}>Cancel</button><button className="button primary" type="submit" disabled={busy}>{busy?'Saving…':record?'Save changes':'Create movie'}</button></div>
  </form>;
}
function AdminPoster({movie}){
  const src=usePrivateImage("/images/admin/movies/"+recordId(movie)+"/poster",movie.posterRevision);
  const image=src||safePoster(movie.posterUrl);
  return <span className="record-icon admin-poster-thumb">{image?<img src={image} alt="" referrerPolicy="no-referrer"/>:<Film size={19}/>}</span>;
}
function MovieEditor({id,onClose,onDone}) {
  const [busy,setBusy]=useState(false);
  const load=useCallback(signal=>id?movieDetails(id,signal):Promise.resolve(null),[id]);
  const query=useAdminQuery(load,id??'new');
  return <Dialog title={id?'Edit movie':'Add movie'} onClose={onClose} busy={busy} wide>
    <QueryContent query={query} text="Loading movie…">{record=><MovieForm record={record} onClose={onClose} onDone={onDone} onBusy={setBusy}/>}</QueryContent>
  </Dialog>;
}
function ArchiveDialog({movie,onClose,onDone}) {
  const [busy,setBusy]=useState(false);
  const lock=useRef(false);
  async function confirm(){
    if(lock.current)return;
    lock.current=true;setBusy(true);
    try{await archiveMovie(recordId(movie));toast.success('Movie archived.');}
    catch(err){toast.error(`${errorMessage(err)} Archive not confirmed; refreshing catalogue.`);}
    finally{setBusy(false);onDone();}
  }
  return <Dialog title="Archive movie" onClose={onClose} busy={busy}>
    <p className="dialog-copy">Archive <strong>{movie.title}</strong>? It will be removed from the active catalogue. Existing historical records are retained by the backend.</p>
    <div className="dialog-actions"><button className="button secondary" disabled={busy} onClick={onClose}>Cancel</button><button className="button danger" disabled={busy} onClick={confirm}>{busy?'Archiving…':'Archive movie'}</button></div>
  </Dialog>;
}
export default function AdminMovies() {
  const [search,setSearch]=useState('');
  const [filter,setFilter]=useState('');
  const [page,setPage]=useState(1);
  const [editor,setEditor]=useState(null);
  const [archive,setArchive]=useState(null);
  const query=useAdminQuery(listMovies,'movies');
  const close=()=>{setEditor(null);setArchive(null);};
  const done=()=>{close();query.refresh();};
  return <div className="management-page">
    <ManagementHeading title="Movie management" description="Manage your rental catalogue, pricing and publishing." refresh={query.refresh} loading={query.loading}>
      <button className="button primary" onClick={()=>setEditor({id:null})}><Plus size={18}/> Add movie</button>
    </ManagementHeading>
    <section className="panel">
      <Filters search={search} onSearch={v=>{setSearch(v);setPage(1);}} placeholder="Search movies">
        <FilterSelect label="Visibility" value={filter} onChange={v=>{setFilter(v);setPage(1);}} options={ [['','All movies'],['published','Published'],['draft','Draft'],['unavailable','Unavailable']] }/>
      </Filters>
      <QueryContent query={query}>{movies=>{
        const matches=movies.filter(m=>movieMatches(m,search,filter));
        const limit=10;
        const current=Math.max(1,Math.min(page,Math.ceil(matches.length/limit)));
        const rows=matches.slice((current-1)*limit,current*limit);
        return <><Table columns={['Movie','Release','Rental price','Rental period','Visibility','Availability','Actions']} rows={rows} renderRow={movie=><tr key={recordId(movie)}>
          <td><div className="record-name"><AdminPoster movie={movie}/><div><strong>{movie.title}</strong><small>{movie.genres?.join(', ')||'—'}</small></div></div></td>
          <td>{movie.releaseYear||'—'}</td><td className="amount-cell">{formatKobo(movie.rentalPriceKobo)}</td><td>{movie.rentalDurationHours??'—'} h</td>
          <td><StatusBadge status={movie.isPublished?'published':'draft'}/></td><td><StatusBadge status={movie.isAvailable?'available':'unavailable'}/></td>
          <td><div className="table-actions"><Link className="button secondary compact" aria-label={`Manage video for ${movie.title}`} to={`/admin/movies/${recordId(movie)}/media`}><Film size={14}/> Media</Link><button className="button secondary compact" aria-label={`Edit ${movie.title}`} onClick={()=>setEditor({id:recordId(movie)})}><Pencil size={14}/> Edit</button>
            <button className="button secondary compact danger-text" aria-label={`Archive ${movie.title}`} onClick={()=>setArchive(movie)}><Archive size={14}/> Archive</button></div></td>
        </tr>}/>
        <PageControls page={current} count={rows.length} total={matches.length} totalPages={Math.ceil(matches.length/limit)} hasNext={current*limit<matches.length} onPage={setPage}/></>;
      }}</QueryContent>
    </section>
    {editor&&<MovieEditor id={editor.id} onClose={close} onDone={done}/>}
    {archive&&<ArchiveDialog movie={archive} onClose={close} onDone={done}/>}
  </div>;
}
