'use strict';
const fs = require('node:fs/promises');
const path = require('node:path');
const crypto = require('node:crypto');
const MAX_BYTES = 512 * 1024 * 1024;
const TICKET_MS = 5 * 60 * 1000;
const ID = /^[a-f0-9]{24}$/i;
const REVISION = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
class MediaError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}
function mediaRoot() {
  if (process.env.NODE_ENV === 'test' && process.env.MOVIE_SHOP_MEDIA_TEST_ROOT)
    return path.resolve(process.env.MOVIE_SHOP_MEDIA_TEST_ROOT);
  return path.resolve(__dirname, '../../../private-media');
}
function mediaPath(revision, root = mediaRoot()) {
  if (!REVISION.test(revision || '')) throw new MediaError(404, 'Video not found');
  return path.join(root, revision + '.mp4');
}
function parseRange(header, size) {
  if (!Number.isSafeInteger(size) || size <= 0) throw new MediaError(416, 'Invalid range');
  if (header == null) return { start: 0, end: size - 1, partial: false };
  const match = /^bytes=(\d*)-(\d*)$/.exec(header);
  const fail = () => { throw new MediaError(416, 'Requested range is not satisfiable'); };
  if (!match || (!match[1] && !match[2])) return fail();
  const [a,b] = match.slice(1).map(x => x === '' ? null : Number(x));
  if ([a,b].some(x=>x !== null && !Number.isSafeInteger(x))) return fail();
  if (a === null) {
    if (b === 0) return fail();
    return { start: Math.max(0,size-b), end:size-1, partial:true };
  }
  if (a >= size || (b !== null && b < a)) return fail();
  return { start:a, end:Math.min(b ?? size-1,size-1), partial:true };
}
function signature(body, secret) {
  const key = crypto.createHmac('sha256',secret).update('movie-shop/stream-ticket/v1').digest();
  return crypto.createHmac('sha256',key).update(body).digest('base64url');
}
function signTicket(payload, secret) {
  const body = Buffer.from(JSON.stringify(payload)).toString('base64url');
  return body + '.' + signature(body,secret);
}
function readTicket(token, secret, now=Date.now()) {
  const fail = () => { throw new MediaError(401,'Playback authorization expired or invalid'); };
  if (typeof token !== 'string' || token.length > 1024) return fail();
  const parts = token.split('.');
  if (parts.length !== 2 || !parts.every(p=>/^[A-Za-z0-9_-]+$/.test(p))) return fail();
  const expected = Buffer.from(signature(parts[0],secret));
  const received = Buffer.from(parts[1]);
  if (expected.length !== received.length || !crypto.timingSafeEqual(expected,received)) return fail();
  let value;
  try { value = JSON.parse(Buffer.from(parts[0],'base64url')); } catch { return fail(); }
  if (!value || !ID.test(value.user || '') || !ID.test(value.session || '') ||
      !ID.test(value.rental || '') || !REVISION.test(value.revision || '') ||
      !Number.isSafeInteger(value.exp) || value.exp <= now || value.exp > now + TICKET_MS) return fail();
  return value;
}
function rentalActive(rental, now=Date.now()) {
  return rental?.status === 'active' && rental.startDate != null && rental.endDate != null &&
    new Date(rental.startDate).getTime() <= now && new Date(rental.endDate).getTime() > now;
}
function validateProgress(value,duration) {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0 || value > duration + 1)
    throw new MediaError(400,'Invalid playback position');
  const positionSeconds = Math.min(duration,Math.round(value*1000)/1000);
  return { positionSeconds, completed: positionSeconds >= duration - Math.min(5,duration*0.05) };
}

// Inspect bounded MP4 box headers without reading or decoding the movie into memory.
async function inspectMp4(file) {
  const invalid = () => { throw new MediaError(400,'Upload a valid MP4 movie with a video track and duration'); };
  const handle = await fs.open(file,'r');
  let boxes = 0;
  async function read(offset,length) {
    const buf = Buffer.alloc(length);
    const result = await handle.read(buf,0,length,offset);
    if (result.bytesRead !== length) return invalid();
    return buf;
  }
  async function scan(start,end,visit) {
    let at = start;
    while (at < end) {
      if (++boxes > 20000 || end-at < 8) return invalid();
      const head = await read(at,8);
      let size = head.readUInt32BE(0), header=8;
      const type = head.toString('ascii',4,8);
      if (size===1) {
        const ext=(await read(at+8,8)).readBigUInt64BE();
        if (ext>BigInt(Number.MAX_SAFE_INTEGER)) return invalid();
        size=Number(ext);header=16;
      } else if (size===0) size=end-at;
      if (size<header || size>end-at) return invalid();
      await visit(type,at+header,at+size,at);
      at += size;
    }
  }
  try {
    const {size} = await handle.stat();
    let ftyp=false,mdat=false,moov=false,video=false,duration=0;
    await scan(0,size,async(type,start,end,offset)=>{
      if (offset===0 && type!=='ftyp') return invalid();
      if (type==='ftyp' && end-start>=8) ftyp=true;
      if (type==='mdat' && end>start) mdat=true;
      if (type!=='moov') return;
      if (moov) return invalid();moov=true;
      await scan(start,end,async(t,s,e)=>{
        if (t==='mvhd') {
          if (e-s<20) return invalid();
          const ver=(await read(s,1))[0];
          if (ver!==0 && ver!==1) return invalid();
          const need=ver===1?32:20;
          if (e-s<need) return invalid();
          const b=await read(s,need);
          const scale=b.readUInt32BE(ver===1?20:12);
          const ticks=ver===1?Number(b.readBigUInt64BE(24)):b.readUInt32BE(16);
          if (scale) duration=ticks/scale;
        }
        if (t==='trak') await scan(s,e,async(t2,s2,e2)=>{
          if(t2==='mdia') await scan(s2,e2,async(t3,s3,e3)=>{
            if(t3==='hdlr' && e3-s3>=12 && (await read(s3+8,4)).toString('ascii')==='vide') video=true;
          });
        });
      });
    });
    if (!ftyp || !mdat || !moov || !video || !Number.isFinite(duration) || duration<=0 || duration>86400) return invalid();
    return {sizeBytes:size,durationSeconds:duration};
  } finally { await handle.close(); }
}

async function receiveMp4(req,root=mediaRoot(),limit=MAX_BYTES) {
  if ((req.headers['content-type']||'').split(';')[0].trim().toLowerCase() !== 'video/mp4' ||
      (req.headers['content-encoding'] && req.headers['content-encoding'] !== 'identity'))
    throw new MediaError(415,'Select an uncompressed MP4 video upload');
  const length=req.headers['content-length'];
  if (length !== undefined && (!/^\d+$/.test(length) || Number(length)>limit))
    throw new MediaError(413,'Video exceeds the upload limit');
  await fs.mkdir(root,{recursive:true,mode:0o700});
  const revision=crypto.randomUUID(), temp=path.join(root,revision+'.tmp');
  let handle, bytes=0, success=false;
  try {
    handle=await fs.open(temp,'wx',0o600);
    for await(const chunk of req.iterator({destroyOnReturn:false})) {
      bytes+=chunk.length;
      if(bytes>limit) { req.resume();throw new MediaError(413,'Video exceeds the upload limit'); }
      await handle.writeFile(chunk);
    }
    if (req.aborted || !req.complete) throw new MediaError(400,'Upload interrupted');
    await handle.close();handle=null;
    if(!bytes || (length!==undefined && bytes!==Number(length))) throw new MediaError(400,'Upload incomplete');
    const info=await inspectMp4(temp);
    await fs.rename(temp,mediaPath(revision,root));
    success=true;
    return {revision,...info};
  } finally {
    if(handle) await handle.close().catch(()=>{});
    if(!success) await fs.unlink(temp).catch(()=>{});
  }
}
module.exports={MAX_BYTES,TICKET_MS,ID,REVISION,MediaError,mediaRoot,mediaPath,parseRange,signTicket,readTicket,rentalActive,validateProgress,inspectMp4,receiveMp4};
