import {api,responseData} from './client.js';
import {getSession} from '../auth/session.js';
const config=()=>({_sessionVersion:getSession()?.version,_noAutoRetry:true});
const change=(path,file)=>api.put(path,file,{...config(),headers:{'Content-Type':file.type},timeout:30000}).then(responseData);
export const uploadPoster=(id,file)=>change('/images/admin/movies/'+encodeURIComponent(id)+'/poster',file);
export const removePoster=id=>api.delete('/images/admin/movies/'+encodeURIComponent(id)+'/poster',config()).then(responseData);
export const uploadAvatar=file=>change('/images/me/avatar',file);
export const removeAvatar=()=>api.delete('/images/me/avatar',config()).then(responseData);
export async function loadImage(path,signal,version){
  const response=await api.get(path,{responseType:'blob',signal,_sessionVersion:version});
  const blob=response.data;
  if(!(blob instanceof Blob)||!['image/jpeg','image/png','image/webp'].includes(blob.type))throw new Error('Invalid image');
  return blob;
}
