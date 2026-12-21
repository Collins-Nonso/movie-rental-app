import { useMemo,useState } from 'react';
import { Search,RefreshCw } from 'lucide-react';
import { catalogue } from '../api/customer.js';
import { useAdminQuery } from '../hooks/useAdminQuery.js';
import { QueryContent,FilterSelect } from '../components/AdminTools.jsx';
import { MovieGrid } from '../components/CustomerMovies.jsx';
import { catalogueMatches,publicMovie } from '../utils/customer.js';
export default function CustomerCatalogue(){
  const query=useAdminQuery(catalogue,'catalogue');
  const [search,setSearch]=useState(''),[genre,setGenre]=useState('');
  const movies=query.data||[];
  const genres=useMemo(()=>[...new Set(movies.filter(publicMovie).flatMap(m=>Array.isArray(m.genres)?m.genres:[]))].sort(),[movies]);
  const filtered=movies.filter(m=>catalogueMatches(m,search,genre));
  return <div className="dashboard"><div className="page-heading"><div><h1>Movie catalogue</h1><p>Discover available movies and choose your next rental.</p></div><button className="button secondary" disabled={query.loading} onClick={query.refresh}><RefreshCw size={16}/> Refresh</button></div>
    <div className="panel catalogue-filters"><label className="search-input"><Search size={18}/><input aria-label="Search movies" placeholder="Search movies, genres or language" value={search} onChange={e=>setSearch(e.target.value)}/></label><FilterSelect label="Genre" value={genre} onChange={setGenre} options={[[ '', 'All genres'],...genres.map(g=>[g,g]) ]}/><button className="button secondary" onClick={()=>{setSearch('');setGenre('');}}>Clear filters</button></div>
    <QueryContent query={query}>{()=> <><p className="metric-detail">{filtered.length} {filtered.length===1?'movie':'movies'} found</p><MovieGrid movies={filtered}/></>}</QueryContent>
  </div>;
}
