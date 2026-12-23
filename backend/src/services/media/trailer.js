'use strict';
function trailerSource(value) {
  if(typeof value!=='string'||value.length>1000)return null;
  let url;try{url=new URL(value);}catch{return null;}
  if(url.protocol!=='https:'||url.username||url.password||url.port)return null;
  const host=url.hostname.toLowerCase();
  let id;
  if(host==='youtu.be')id=url.pathname.match(/^\/([A-Za-z0-9_-]{11})\/?$/)?.[1];
  else if(['youtube.com','www.youtube.com','m.youtube.com','www.youtube-nocookie.com'].includes(host)){
    id=url.pathname==='/watch'?url.searchParams.get('v'):url.pathname.match(/^\/(?:embed|shorts)\/([A-Za-z0-9_-]{11})\/?$/)?.[1];
  }
  if(id&&/^[A-Za-z0-9_-]{11}$/.test(id))return {kind:'embed',src:'https://www.youtube-nocookie.com/embed/'+id};
  if(['vimeo.com','www.vimeo.com','player.vimeo.com'].includes(host)){
    id=url.pathname.match(/^\/(?:video\/)?(\d{1,20})\/?$/)?.[1];
    if(id)return {kind:'embed',src:'https://player.vimeo.com/video/'+id};
  }
  // Direct files must be HTTPS and a browser-native video format. No server-side fetch.
  if(/\.(mp4|webm)$/i.test(url.pathname))return {kind:'video',src:url.href};
  return null;
}
module.exports={trailerSource};
