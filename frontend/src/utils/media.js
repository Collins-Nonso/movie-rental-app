export const GENRES=['Action','Adventure','Animation','Biography','Comedy','Crime','Documentary','Drama','Family','Fantasy','History','Horror','Music','Musical','Mystery','Romance','Science Fiction','Sport','Thriller','War','Western'];
export function genreList(input){
  return [...new Set((Array.isArray(input)?input:String(input||'').split(',')).map(v=>String(v).trim()).filter(Boolean))];
}
export function trailerSource(value){
  if(typeof value!=='string'||value.length>1000)return null;
  let url;try{url=new URL(value);}catch{return null;}
  if(url.protocol!=='https:'||url.username||url.password||url.port)return null;
  const host=url.hostname.toLowerCase();let id;
  if(host==='youtu.be')id=url.pathname.match(/^\/([A-Za-z0-9_-]{11})\/?$/)?.[1];
  else if(['youtube.com','www.youtube.com','m.youtube.com','www.youtube-nocookie.com'].includes(host))
    id=url.pathname==='/watch'?url.searchParams.get('v'):url.pathname.match(/^\/(?:embed|shorts)\/([A-Za-z0-9_-]{11})\/?$/)?.[1];
  if(id&&/^[A-Za-z0-9_-]{11}$/.test(id))return {kind:'embed',src:'https://www.youtube-nocookie.com/embed/'+id};
  if(['vimeo.com','www.vimeo.com','player.vimeo.com'].includes(host)){
    id=url.pathname.match(/^\/(?:video\/)?(\d{1,20})\/?$/)?.[1];
    if(id)return {kind:'embed',src:'https://player.vimeo.com/video/'+id};
  }
  if(/\.(mp4|webm)$/i.test(url.pathname))return {kind:'video',src:url.href};
  return null;
}
export const VIDEO_TYPES={mp4:'video/mp4',avi:'video/x-msvideo','3gp':'video/3gpp',mov:'video/quicktime',mkv:'video/x-matroska',webm:'video/webm'};
export function videoFormat(name){
  const extension=String(name).split('.').pop().toLowerCase();
  return Object.hasOwn(VIDEO_TYPES,extension)?extension:null;
}
export function imageFile(file,limit){
  if(!file||!['image/jpeg','image/png','image/webp'].includes(file.type)||file.size<=0||file.size>limit)
    throw new Error('Choose a JPEG, PNG or WebP image within the size limit.');
  return file;
}
export function publicPoster(movie){
  const id=movie?.id??movie?._id, rev=movie?.posterRevision;
  return /^[a-f0-9]{24}$/i.test(id||'')&&/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(rev||'')?'/api/v1/images/posters/'+id+'/'+rev:null;
}
