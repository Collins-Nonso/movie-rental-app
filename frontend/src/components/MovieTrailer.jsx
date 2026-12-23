import {useState} from 'react';
import {Play} from 'lucide-react';
import {trailerSource} from '../utils/media.js';
export default function MovieTrailer({url,title}){
  const source=trailerSource(url),[playing,setPlaying]=useState(false);
  if(!source)return null;
  return <div className="trailer-section">
    <h2>Movie trailer</h2>
    {!playing?<button type="button" className="button secondary" onClick={()=>setPlaying(true)}><Play size={17}/> Play trailer</button>:
      <div className="trailer-frame">{source.kind==='embed'?<iframe src={source.src} title={title+' trailer'} allow="autoplay; encrypted-media; picture-in-picture; fullscreen" allowFullScreen referrerPolicy="strict-origin-when-cross-origin" loading="lazy"/>:
      <video src={source.src} controls playsInline preload="metadata" aria-label={title+' trailer'}/>}</div>}
  </div>;
}
