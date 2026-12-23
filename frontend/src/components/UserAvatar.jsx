import {useEffect,useState} from 'react';
import {loadImage} from '../api/images.js';
import {getSession} from '../auth/session.js';
import {initials} from '../utils/format.js';
export function usePrivateImage(path,revision){
  const [src,setSrc]=useState(null);
  useEffect(()=>{
    setSrc(null);if(!path||!revision)return;
    const controller=new AbortController(),version=getSession()?.version;
    let objectUrl;
    loadImage(path,controller.signal,version).then(blob=>{
      if(controller.signal.aborted||getSession()?.version!==version)return;
      objectUrl=URL.createObjectURL(blob);setSrc(objectUrl);
    }).catch(()=>{});
    return ()=>{controller.abort();if(objectUrl)URL.revokeObjectURL(objectUrl);};
  },[path,revision]);
  return src;
}
export default function UserAvatar({user,large=false}){
  const src=usePrivateImage('/images/me/avatar',user?.avatarRevision);
  const [failed,setFailed]=useState(null);
  return <span className={'avatar '+(large?'large-avatar':'')}>{src&&failed!==src?<img src={src} alt="" onError={()=>setFailed(src)}/>:initials(user)}</span>;
}
