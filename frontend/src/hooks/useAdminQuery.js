import { useEffect, useState } from 'react';
import { errorMessage } from '../api/client.js';

// Never display the results of a previous query under a new search/filter.
export function useAdminQuery(load, key) {
  const [revision,setRevision] = useState(0);
  const [state,setState] = useState({key:null,revision:-1,data:null,error:'',loading:true});
  useEffect(()=>{
    const controller = new AbortController();
    let active = true;
    setState({key,revision,data:null,error:'',loading:true});
    Promise.resolve().then(()=>load(controller.signal))
      .then(data=>{if (active) setState({key,revision,data,error:'',loading:false});})
      .catch(error=>{if(active && error.code!=='ERR_CANCELED') setState({key,revision,data:null,error:errorMessage(error),loading:false});});
    return ()=>{active=false;controller.abort();};
  },[load,key,revision]);
  const refresh = ()=>setRevision(n=>n+1);
  const visible = state.key===key && state.revision===revision ? state : {data:null,error:'',loading:true};
  return {...visible,refresh};
}
