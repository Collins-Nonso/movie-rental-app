import {useCallback,useState} from 'react';
import {Heart,Bookmark} from 'lucide-react';
import {savedMovies} from '../api/engagement.js';
import {useAdminQuery} from '../hooks/useAdminQuery.js';
import {QueryContent} from '../components/AdminTools.jsx';
import {MovieGrid} from '../components/CustomerMovies.jsx';
export default function CustomerSaved(){
  const [kind,setKind]=useState('favourite'),[page,setPage]=useState(1);
  const load=useCallback(signal=>savedMovies(kind,page,signal),[kind,page]);
  const query=useAdminQuery(load,kind+':'+page);
  return <div className="dashboard"><div className="page-heading"><div><h1>My saved movies</h1><p>Keep your favourites and plan your next movie night.</p></div></div>
    <div className="engagement-actions"><button className={'button '+(kind==='favourite'?'primary':'secondary')} aria-pressed={kind==='favourite'} onClick={()=>{setKind('favourite');setPage(1);}}><Heart size={18}/>Favourites</button><button className={'button '+(kind==='watchlist'?'primary':'secondary')} aria-pressed={kind==='watchlist'} onClick={()=>{setKind('watchlist');setPage(1);}}><Bookmark size={18}/>Watchlist</button></div>
    <QueryContent query={query}>{data=><><MovieGrid movies={data.items} empty={kind==='favourite'?'No available favourites yet.':'Your watchlist is empty.'}/><div className="engagement-actions"><button className="button secondary" disabled={page<=1} onClick={()=>setPage(p=>p-1)}>Previous</button><span>Page {page}</span><button className="button secondary" disabled={!data.hasNext||page>=1000} onClick={()=>setPage(p=>p+1)}>Next</button></div></>}</QueryContent>
  </div>;
}
