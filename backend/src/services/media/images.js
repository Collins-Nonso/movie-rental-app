'use strict';
const crypto=require('node:crypto');
const {MediaError}=require('./core');
const POSTER_LIMIT=5*1024*1024, AVATAR_LIMIT=2*1024*1024;
const TYPES=['image/jpeg','image/png','image/webp'];
function imageType(bytes) {
  if(!Buffer.isBuffer(bytes)||bytes.length<16) return null;
  if(bytes[0]===0xff&&bytes[1]===0xd8&&bytes[2]===0xff&&bytes[bytes.length-2]===0xff&&bytes[bytes.length-1]===0xd9)return 'image/jpeg';
  if(bytes.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10]))&&bytes.toString('ascii',12,16)==='IHDR'&&bytes.subarray(-8,-4).toString('ascii')==='IEND') {
    return bytes.length>=45&&bytes.readUInt32BE(16)>0&&bytes.readUInt32BE(20)>0&&bytes.readUInt32BE(16)<=8192&&bytes.readUInt32BE(20)<=8192?'image/png':null;
  }
  if(bytes.toString('ascii',0,4)==='RIFF'&&bytes.toString('ascii',8,12)==='WEBP'&&['VP8 ','VP8L','VP8X'].includes(bytes.toString('ascii',12,16))&&bytes.readUInt32LE(4)+8===bytes.length)return 'image/webp';
  return null;
}
async function receiveImage(req,limit) {
  const declared=(req.headers['content-type']||'').split(';')[0].trim().toLowerCase();
  if(!TYPES.includes(declared)||req.headers['content-encoding']&&req.headers['content-encoding']!=='identity')throw new MediaError(415,'Select a JPEG, PNG or WebP image');
  if(req.headers['content-length']!==undefined&&(!/^\d+$/.test(req.headers['content-length'])||Number(req.headers['content-length'])>limit))throw new MediaError(413,'Image exceeds the upload limit');
  const chunks=[];let size=0;
  for await(const chunk of req.iterator({destroyOnReturn:false})){
    size+=chunk.length;
    if(size>limit){req.resume();throw new MediaError(413,'Image exceeds the upload limit');}
    chunks.push(chunk);
  }
  if(req.aborted||!req.complete)throw new MediaError(400,'Image upload interrupted');
  const bytes=Buffer.concat(chunks,size),type=imageType(bytes);
  if(!type||type!==declared)throw new MediaError(400,'Invalid or mismatched image format');
  return {bytes,type,revision:crypto.randomUUID()};
}
module.exports={imageType,receiveImage,POSTER_LIMIT,AVATAR_LIMIT,TYPES};
