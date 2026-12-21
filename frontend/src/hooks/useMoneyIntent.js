import {useEffect,useState,useCallback} from 'react';
import {getIntent,intentKey} from '../utils/customerWallet.js';
export function useMoneyIntent(userId,kind){
  const read=useCallback(()=>{
    try{return {intent:getIntent(localStorage,userId,kind),error:''};}
    catch{return {intent:null,error:'Saved request state is unavailable. Do not initiate another transaction; check your history or contact support.'};}
  },[userId,kind]);
  const [state,setState]=useState(read);
  const refresh=useCallback(()=>setState(read()),[read]);
  useEffect(()=>{refresh();function onStorage(e){if(e.key===intentKey(userId,kind)||e.key===null)refresh();}window.addEventListener('storage',onStorage);return()=>window.removeEventListener('storage',onStorage);},[refresh,userId,kind]);
  return {...state,refresh};
}
