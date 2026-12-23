import {useCallback,useEffect,useState} from 'react';
import {notifications} from '../api/engagement.js';
import {errorMessage} from '../api/client.js';
export function useNotifications(userId,path){
  const [revision,setRevision]=useState(0);
  const [state,setState]=useState({userId:null,data:null,loading:true,error:''});
  const refresh=useCallback(()=>setRevision(n=>n+1),[]);
  useEffect(()=>{
    if(!userId)return;
    let active=true,controller;
    async function load(){
      if(controller)return;
      controller=new AbortController();
      setState(s=>({userId,data:s.userId===userId?s.data:null,loading:true,error:''}));
      try{const data=await notifications(controller.signal);if(active)setState({userId,data,loading:false,error:''});}
      catch(err){if(active&&err.code!=='ERR_CANCELED')setState(s=>({userId,data:s.userId===userId?s.data:null,loading:false,error:errorMessage(err)}));}
      finally{controller=null;}
    }
    load();const timer=setInterval(load,60000);
    return()=>{active=false;controller?.abort();clearInterval(timer);};
  },[userId,path,revision]);
  return {...(state.userId===userId?state:{data:null,loading:true,error:''}),refresh};
}
