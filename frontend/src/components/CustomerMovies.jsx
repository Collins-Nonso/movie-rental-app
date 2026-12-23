import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Film, Clock, ArrowUpRight } from 'lucide-react';
import {publicPoster} from '../utils/media.js';
import { safePoster } from '../utils/customer.js';
import { recordId } from '../utils/admin.js';
import { formatKobo } from '../utils/format.js';

export function Poster({movie,large=false}){
  const src=publicPoster(movie)||safePoster(movie?.posterUrl);
  const [failed,setFailed]=useState(null);
  return <div className={`movie-poster ${large?'poster-large':''}`}>
    {src&&failed!==src?<img src={src} alt={movie.title?`${movie.title} poster`:'Movie poster'} loading={large?'eager':'lazy'} referrerPolicy="no-referrer" onError={()=>setFailed(src)}/>:<div className="poster-placeholder" aria-hidden="true"><Film size={large?56:35} strokeWidth={1.3}/></div>}
  </div>;
}
export function MovieCard({movie}){
  return <Link className="movie-card" to={`/customer/movies/${encodeURIComponent(recordId(movie))}`}>
    <Poster movie={movie}/>
    <div className="movie-card-content"><div className="movie-meta">{[movie.releaseYear,...(movie.genres||[]).slice(0,2)].filter(Boolean).join(' · ')}</div>
      <h3>{movie.title}</h3><div className="movie-card-bottom"><div><strong>{formatKobo(movie.rentalPriceKobo)}</strong><small><Clock size={12}/>{movie.rentalDurationHours??'—'}h rental</small></div><ArrowUpRight size={20}/></div></div>
  </Link>;
}
export function MovieGrid({movies,empty='No movies match your filters.'}){
  return movies.length?<div className="customer-movie-grid">{movies.map(movie=><MovieCard key={recordId(movie)} movie={movie}/>)}</div>:<div className="panel empty-panel">{empty}</div>;
}
