import {videoFormat,VIDEO_TYPES} from '../utils/media.js';
import { api,responseData } from './client.js';
const id = value => {
  if (!/^[a-f0-9]{24}$/i.test(value || '')) throw new Error('Invalid record ID.');
  return value.toLowerCase();
};
export function playbackUrl(rentalId) {
  const base = new URL(api.defaults.baseURL,window.location.origin);
  if (base.origin !== window.location.origin || base.pathname.replace(/\/$/,'') !== '/api/v1' || base.search || base.hash)
    throw new Error('Playback requires the same-origin /api/v1 proxy.');
  return '/api/v1/streaming/rentals/'+id(rentalId)+'/video';
}
export const mediaStatus = (movieId,signal) => api.get('/streaming/admin/movies/'+id(movieId)+'/media',{signal}).then(responseData);
export const uploadMedia = (movieId,file,revision,onUploadProgress,signal,version,quality="original",transcode=false) =>
  api.put('/streaming/admin/movies/'+id(movieId)+'/media',file,{
    headers:{'Content-Type':VIDEO_TYPES[videoFormat(file.name)]||'application/octet-stream','X-Video-Format':videoFormat(file.name),'X-Video-Quality':quality,'X-Video-Transcode':String(transcode),'X-Media-Revision':revision || 'none'},
    timeout:35*60*1000,onUploadProgress,signal,_sessionVersion:version,_noAutoRetry:true
  }).then(responseData);
export const playbackAccess = (rentalId,signal,version) =>
  api.get('/streaming/rentals/'+id(rentalId)+'/access',{signal,_sessionVersion:version}).then(responseData);
export const saveProgress = (rentalId,mediaRevision,positionSeconds,version) =>
  api.put('/streaming/rentals/'+id(rentalId)+'/progress',{mediaRevision,positionSeconds},{_sessionVersion:version,_noAutoRetry:true}).then(responseData);
export const watchHistory = signal => api.get('/streaming/history',{signal}).then(responseData);
