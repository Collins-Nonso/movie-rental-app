'use strict';
const fs=require('node:fs/promises');
const path=require('node:path');
const crypto=require('node:crypto');
const {spawn}=require('node:child_process');
const {MAX_BYTES,MediaError,mediaRoot,mediaPath,inspectMp4,receiveMp4}=require('./core');
const INPUT_FORMATS={mp4:'mov',mov:'mov','3gp':'mov',avi:'avi',mkv:'matroska',webm:'matroska'};
const MIME_FORMATS={'video/mp4':'mp4','video/x-msvideo':'avi','video/avi':'avi','video/3gpp':'3gp','video/quicktime':'mov','video/x-matroska':'mkv','video/webm':'webm'};
const QUALITY=['original','720','1080'];
const CONVERT_TIMEOUT=30*60*1000;
const own=(o,k)=>Object.hasOwn(o,k);
function inputOptions(req){
  const mime=(req.headers['content-type']||'').split(';')[0].trim().toLowerCase();
  const supplied=req.headers['x-video-format'];
  const format=supplied||MIME_FORMATS[mime];
  const quality=req.headers['x-video-quality']||'original';
  const convert=Boolean(format!=='mp4'||quality!=='original'||req.headers['x-video-transcode']==='true');
  if(!own(INPUT_FORMATS,format)||!QUALITY.includes(quality)||(!own(MIME_FORMATS,mime)&&mime!=='application/octet-stream')||
      (own(MIME_FORMATS,mime)&&MIME_FORMATS[mime]!==format)||
      (req.headers['content-encoding']&&req.headers['content-encoding']!=='identity'))throw new MediaError(415,'Choose MP4, AVI, 3GP, MOV, MKV or WebM');
  return {format,quality,convert};
}
async function runFfmpeg(args,{timeout=CONVERT_TIMEOUT,signal,output,limit=MAX_BYTES}={}){
  return new Promise((resolve,reject)=>{
    if(signal?.aborted)return reject(new MediaError(400,'Video conversion interrupted'));
    let failure=null,done=false,checking=false;
    const child=spawn(process.env.MOVIE_SHOP_FFMPEG_PATH||'ffmpeg',args,{shell:false,windowsHide:true,stdio:['ignore','ignore','ignore']});
    const stop=error=>{if(!failure)failure=error;child.kill('SIGKILL');};
    const abort=()=>stop(new MediaError(400,'Video conversion interrupted'));
    const timer=setTimeout(()=>stop(new MediaError(408,'Video conversion exceeded its time limit')),timeout);
    const sizeTimer=output?setInterval(async()=>{
      if(checking||done)return;checking=true;
      try{const stat=await fs.stat(output);if(stat.size>limit)stop(new MediaError(413,'Converted video exceeds the storage limit'));}catch{}finally{checking=false;}
    },500):null;
    const finish=error=>{
      if(done)return;done=true;clearTimeout(timer);if(sizeTimer)clearInterval(sizeTimer);signal?.removeEventListener('abort',abort);
      error?reject(error):resolve();
    };
    child.once('error',()=>finish(new MediaError(422,'FFmpeg is unavailable. Install it or upload a browser-ready MP4')));
    child.once('close',code=>finish(failure||(code===0?null:new MediaError(422,'Video conversion failed. Check the source format and FFmpeg installation'))));
    signal?.addEventListener('abort',abort,{once:true});if(signal?.aborted)abort();
  });
}
async function receiveVideo(req,root=mediaRoot(),limit=MAX_BYTES,signal){
  const {format,quality,convert}=inputOptions(req);
  if(!convert)return receiveMp4(req,root,limit);
  const len=req.headers['content-length'];
  if(len!==undefined&&(!/^\d+$/.test(len)||Number(len)>limit))throw new MediaError(413,'Video exceeds the upload limit');
  await fs.mkdir(root,{recursive:true,mode:0o700});
  const revision=crypto.randomUUID(), input=path.join(root,revision+'.source'), output=path.join(root,revision+'.converted.mp4');
  let handle,bytes=0;
  try{
    handle=await fs.open(input,'wx',0o600);
    for await(const chunk of req.iterator({destroyOnReturn:false})){
      bytes+=chunk.length;if(bytes>limit){req.resume();throw new MediaError(413,'Video exceeds the upload limit');}
      await handle.writeFile(chunk);
    }
    await handle.close();handle=null;
    if(!bytes||req.aborted||!req.complete||(len!==undefined&&bytes!==Number(len)))throw new MediaError(400,'Upload interrupted');
    const max=quality==='720'?720:1080;
    // Explicit demuxer, local files only, no shell; do not upscale smaller inputs.
    const args=['-hide_banner','-loglevel','error','-nostdin','-protocol_whitelist','file','-f',INPUT_FORMATS[format]];
    if(INPUT_FORMATS[format]==='mov')args.push('-enable_drefs','0');
    args.push('-i',input,'-map','0:v:0','-map','0:a:0?','-map_metadata','-1','-map_chapters','-1','-sn','-dn',
      '-vf',`scale=w='min(iw,${max===720?1280:1920})':h='min(ih,${max})':force_original_aspect_ratio=decrease:force_divisible_by=2`,
      '-c:v','libx264','-preset','veryfast','-crf','23','-pix_fmt','yuv420p','-c:a','aac','-b:a','128k','-threads','2','-filter_threads','1',
      '-movflags','+faststart','-fs',String(limit+1024*1024),'-f','mp4','-n',output);
    await runFfmpeg(args,{output,limit,signal});
    const stat=await fs.stat(output);
    if(stat.size>limit)throw new MediaError(413,'Converted video exceeds the storage limit');
    const info=await inspectMp4(output);
    await fs.rename(output,mediaPath(revision,root));
    return {revision,...info};
  }finally{
    if(handle)await handle.close().catch(()=>{});
    await fs.unlink(input).catch(()=>{});await fs.unlink(output).catch(()=>{});
  }
}
module.exports={inputOptions,receiveVideo,runFfmpeg,INPUT_FORMATS,QUALITY};
