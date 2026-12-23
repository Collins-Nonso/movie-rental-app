const express=require('express');
const fs=require('node:fs/promises');
const {pipeline}=require('node:stream/promises');
const Movie=require('../models/Movie');
const Rental=require('../models/Rental');
const User=require('../models/User');
const Session=require('../models/Session');
const MovieMedia=require('../models/MovieMedia');
const Progress=require('../models/PlaybackProgress');
const {authenticate}=require('../middleware/authMiddleware');
const {authorize}=require('../middleware/roleMiddleware');
const jwt=require('../config/jwt');
const {MAX_BYTES,TICKET_MS,ID,REVISION,MediaError,mediaPath,parseRange,signTicket,readTicket,rentalActive,validateProgress,receiveMp4}=require('../services/media/core');
const {receiveVideo}=require("../services/media/conversion");
const router=express.Router();
const admin=[authenticate,authorize('admin')], customer=[authenticate,authorize('customer')];
const uploads=new Set();
const COOKIE='movie_shop_play';
const success=(res,data)=>res.json({success:true,data});
router.use((req,res,next)=>{res.set('Cache-Control','private, no-store');next();});
router.param('id',(req,res,next,id)=>ID.test(id)?next():next(new MediaError(400,'Invalid record ID')));
const cookiePath=id=>'/api/v1/streaming/rentals/'+id+'/video';
function playbackCookie(req) {
  const matches=(req.headers.cookie||'').split(';').map(x=>x.trim()).filter(x=>x.startsWith(COOKIE+'='));
  return matches.length===1?matches[0].slice(COOKIE.length+1):null;
}
function safeMedia(m) {
  return m?{ready:true,mediaRevision:m.revision,sizeBytes:m.sizeBytes,durationSeconds:m.durationSeconds,uploadedAt:m.uploadedAt}:{ready:false,maxBytes:MAX_BYTES};
}
async function movieForAdmin(id) {
  const movie=await Movie.findOne({_id:id,isDeleted:{$ne:true}}).select('title').lean();
  if(!movie) throw new MediaError(404,'Movie not found');
  return movie;
}
async function rentalFor(user,id) {
  const rental=await Rental.findOne({_id:id,user}).lean();
  if(!rental) throw new MediaError(404,'Rental not found');
  if(!rentalActive(rental)) throw new MediaError(403,'Rental access is not active');
  return rental;
}
async function mediaFor(rental) {
  const media=await MovieMedia.findById(rental.movie).lean();
  if(!media) throw new MediaError(404,'Video is not available yet');
  return media;
}
async function activeSession(user,session) {
  const [account,current]=await Promise.all([
    User.exists({_id:user,isActive:true,role:'customer'}),
    Session.findOne({_id:session,user,revokedAt:null,expiresAt:{$gt:new Date()}}).select('expiresAt').lean()
  ]);
  if(!account || !current) throw new MediaError(401,'Playback session is no longer active');
  return current;
}
async function checkFile(media) {
  try {
    const stat=await fs.stat(mediaPath(media.revision));
    if(!stat.isFile() || stat.size!==media.sizeBytes) throw new Error('File mismatch');
  } catch {throw new MediaError(503,'Video storage is temporarily unavailable');}
}
router.get('/admin/movies/:id/media',...admin,async(req,res)=>{
  const movie=await movieForAdmin(req.params.id);
  const media=await MovieMedia.findById(movie._id).lean();
  success(res,{title:movie.title,...safeMedia(media),maxBytes:MAX_BYTES});
});
router.put('/admin/movies/:id/media',...admin,async(req,res)=>{
  const id=req.params.id;
  if(uploads.size>=2 || uploads.has(id)) throw new MediaError(409,'Another upload is in progress');
  uploads.add(id);
  try {
    const movie=await movieForAdmin(id);
    const previous=await MovieMedia.findById(id).lean();
    const expected=req.get('X-Media-Revision')||'none';
    if(expected!==(previous?.revision||'none')) throw new MediaError(409,'Media changed. Refresh before uploading again');
    const abort=new AbortController();
    const cancel=()=>{if(!res.writableEnded)abort.abort();};
    res.once("close",cancel);
    let uploaded;
    try {uploaded=await receiveVideo(req,undefined,undefined,abort.signal);}
    finally {res.removeListener("close",cancel);}
    if(abort.signal.aborted)throw new MediaError(400,"Upload interrupted");
    // An upload can take minutes: recheck authorization and movie before committing metadata.
    const [stillAdmin,session]=await Promise.all([
      User.exists({_id:req.user._id,isActive:true,role:'admin'}),
      Session.exists({_id:req.session._id,user:req.user._id,revokedAt:null,expiresAt:{$gt:new Date()}})
    ]);
    if(!stillAdmin || !session) throw new MediaError(403,'Upload authorization is no longer active');
    await movieForAdmin(id);
    const fields={...uploaded,uploadedBy:req.user._id,uploadedAt:new Date()};
    let result;
    if(previous) result=await MovieMedia.findOneAndUpdate({_id:movie._id,revision:previous.revision},{$set:fields},{new:true,runValidators:true});
    else {
      try { result=await MovieMedia.create({_id:movie._id,...fields}); }
      catch(error) { if(error.code===11000) throw new MediaError(409,'Media changed. Refresh before uploading again'); throw error; }
    }
    // Keep superseded or ambiguously committed files private; never remove live media.
    if(!result) throw new MediaError(409,'Media changed. Refresh before uploading again');
    success(res,safeMedia(result));
  } finally { uploads.delete(id); }
});
router.get('/rentals/:id/access',...customer,async(req,res)=>{
  const rental=await rentalFor(req.user._id,req.params.id);
  const media=await mediaFor(rental);
  await checkFile(media);
  const progress=await Progress.findOne({rental:rental._id,user:req.user._id,mediaRevision:media.revision}).lean();
  const expires=Math.min(Date.now()+TICKET_MS,+new Date(rental.endDate),+new Date(req.session.expiresAt));
  if(expires<=Date.now()) throw new MediaError(403,'Rental access has ended');
  const ticket=signTicket({user:String(req.user._id),session:String(req.session._id),rental:String(rental._id),revision:media.revision,exp:expires},jwt.accessSecret);
  res.cookie(COOKIE,ticket,{httpOnly:true,sameSite:'strict',secure:process.env.NODE_ENV==='production',path:cookiePath(String(rental._id)),maxAge:expires-Date.now()});
  success(res,{title:rental.movieTitle||'Movie',mediaRevision:media.revision,durationSeconds:media.durationSeconds,positionSeconds:progress?.positionSeconds||0,completed:progress?.completed||false,expiresAt:new Date(expires),rentalEndsAt:rental.endDate});
});
async function serveVideo(req,res) {
  if(req.get('Sec-Fetch-Site')==='cross-site') throw new MediaError(403,'Cross-site playback is not allowed');
  const ticket=readTicket(playbackCookie(req),jwt.accessSecret);
  if(ticket.rental!==req.params.id) throw new MediaError(403,'Playback authorization does not match this rental');
  const session=await activeSession(ticket.user,ticket.session);
  const rental=await rentalFor(ticket.user,ticket.rental);
  const media=await mediaFor(rental);
  if(media.revision!==ticket.revision) throw new MediaError(409,'Video has changed. Reopen the player');
  const deadline=Math.min(+new Date(rental.endDate),+new Date(session.expiresAt));
  if(Math.min(ticket.exp,deadline)<=Date.now()) throw new MediaError(401,'Playback authorization expired');
  await checkFile(media);
  res.set({'Accept-Ranges':'bytes','Cross-Origin-Resource-Policy':'same-origin'});
  let range;
  try {range=parseRange(req.get('Range'),media.sizeBytes);}
  catch(error){res.set('Content-Range','bytes */'+media.sizeBytes);throw error;}
  const {start,end,partial}=range;
  res.status(partial?206:200).set({'Content-Type':'video/mp4','Content-Length':String(end-start+1)});
  if(partial) res.set('Content-Range',`bytes ${start}-${end}/${media.sizeBytes}`);
  if(req.method==='HEAD') return res.end();
  const handle=await fs.open(mediaPath(media.revision),'r');
  if(Math.min(ticket.exp,deadline)<=Date.now()){await handle.close();res.removeHeader('Content-Length');res.removeHeader('Content-Range');res.removeHeader('Content-Type');throw new MediaError(401,'Playback authorization expired');}
  const stream=handle.createReadStream({start,end,autoClose:true});
  const timeout=setTimeout(()=>res.destroy(),Math.max(0,deadline-Date.now()));
  let checking=false;
  const interval=setInterval(async()=>{
    if(checking || res.destroyed)return;checking=true;
    try{
      await activeSession(ticket.user,ticket.session);
      const currentRental=await rentalFor(ticket.user,ticket.rental);
      const currentMedia=await mediaFor(currentRental);
      if(currentMedia.revision!==ticket.revision)res.destroy();
    }catch{res.destroy();}finally{checking=false;}
  },15000);
  try {await pipeline(stream,res);}
  catch(error){if(!res.destroyed)res.destroy();}
  finally{clearTimeout(timeout);clearInterval(interval);await handle.close().catch(()=>{});}
}
router.head('/rentals/:id/video',serveVideo);
router.get('/rentals/:id/video',serveVideo);
router.put('/rentals/:id/progress',...customer,async(req,res)=>{
  const rental=await rentalFor(req.user._id,req.params.id);
  const media=await mediaFor(rental);
  const body=req.body;
  if(!body || Object.keys(body).some(k=>!['mediaRevision','positionSeconds'].includes(k)) || !REVISION.test(body.mediaRevision||''))
    throw new MediaError(400,'Invalid playback progress');
  if(body.mediaRevision!==media.revision) throw new MediaError(409,'Video has changed. Reopen the player');
  const values=validateProgress(body.positionSeconds,media.durationSeconds);
  const key={rental:rental._id,user:req.user._id,mediaRevision:media.revision};
  try {
    await Progress.findOneAndUpdate(key,{$set:values},{upsert:true,runValidators:true});
  } catch(error) {
    if(error.code!==11000)throw error;
    await Progress.updateOne(key,{$set:values},{runValidators:true});
  }
  success(res,values);
});
router.get('/history',...customer,async(req,res)=>{
  const rows=await Progress.find({user:req.user._id}).sort({updatedAt:-1,_id:-1}).limit(50).lean();
  const rentals=await Rental.find({_id:{$in:rows.map(r=>r.rental)},user:req.user._id}).select('movieTitle status startDate endDate movie').lean();
  const map=new Map(rentals.map(r=>[String(r._id),r]));
  const media=await MovieMedia.find({_id:{$in:rentals.map(r=>r.movie)}}).select('revision').lean();
  const versions=new Map(media.map(m=>[String(m._id),m.revision]));
  const items=rows.flatMap(row=>{
    const r=map.get(String(row.rental));if(!r)return [];
    return [{id:String(row._id),rentalId:String(r._id),title:r.movieTitle||'Movie',positionSeconds:row.positionSeconds,completed:row.completed,updatedAt:row.updatedAt,rentalEndsAt:r.endDate,status:r.status==='active'&&!rentalActive(r)?'expired':r.status,canWatch:rentalActive(r)&&versions.has(String(r.movie)),currentVersion:versions.get(String(r.movie))===row.mediaRevision}];
  });
  success(res,{items});
});
router.use((error,req,res,next)=>{
  if(res.headersSent){res.destroy();return;}
  if(req.destroyed && !res.writable)return;
  res.removeHeader('Content-Length');res.removeHeader('Content-Type');
  if(!(error instanceof MediaError)) console.error('Streaming request failed:',error.name||'Error');
  res.status(error instanceof MediaError?error.status:500).json({success:false,message:error instanceof MediaError?error.message:'Streaming service temporarily unavailable'});
});
module.exports=router;
