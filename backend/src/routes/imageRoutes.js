const express=require('express');
const Movie=require('../models/Movie');
const User=require('../models/User');
const Session=require('../models/Session');
const {authenticate}=require('../middleware/authMiddleware');
const {authorize}=require('../middleware/roleMiddleware');
const {ID,REVISION,MediaError}=require('../services/media/core');
const {receiveImage,POSTER_LIMIT,AVATAR_LIMIT,TYPES}=require('../services/media/images');
const router=express.Router();
const admin=[authenticate,authorize('admin')], member=[authenticate,authorize('admin','customer')];
const busy=new Set();
router.use((req,res,next)=>{res.set('Cache-Control','private, no-store');next();});
router.param('id',(req,res,next,id)=>ID.test(id)?next():next(new MediaError(400,'Invalid movie ID')));
router.param('revision',(req,res,next,rev)=>REVISION.test(rev)?next():next(new MediaError(404,'Image not found')));
async function readImage(Model,query,kind,res){
  const doc=await Model.findOne(query).select('+'+kind+'Image +'+kind+'Mime').exec();
  if(!doc||!doc[kind+'Image']||!TYPES.includes(doc[kind+'Mime']))throw new MediaError(404,'Image not found');
  res.set({'Content-Type':doc[kind+'Mime'],'X-Content-Type-Options':'nosniff','Cross-Origin-Resource-Policy':'same-origin'});
  return res.send(Buffer.from(doc[kind+'Image']));
}
async function checkSession(req){
  const [user,session]=await Promise.all([User.exists({_id:req.user._id,isActive:true,role:req.user.role}),Session.exists({_id:req.session._id,user:req.user._id,revokedAt:null,expiresAt:{$gt:new Date()}})]);
  if(!user||!session)throw new MediaError(401,'Upload session is no longer active');
}
async function writeImage(req,res,Model,filter,kind,limit){
  const lock=kind+String(filter._id);
  if(busy.has(lock)||busy.size>=4)throw new MediaError(409,'An image upload is already in progress');
  busy.add(lock);
  try{
    const image=await receiveImage(req,limit);await checkSession(req);
    const result=await Model.findOneAndUpdate(filter,{$set:{[kind+'Image']:image.bytes,[kind+'Mime']:image.type,[kind+'Revision']:image.revision}},{returnDocument:'after',runValidators:true}).select(kind+'Revision');
    if(!result)throw new MediaError(404,'Record not found');
    res.json({success:true,data:{revision:result[kind+'Revision']}});
  }finally{busy.delete(lock);}
}
router.get('/posters/:id/:revision',async(req,res)=>readImage(Movie,{_id:req.params.id,posterRevision:req.params.revision,isDeleted:{$ne:true},isPublished:true,isAvailable:true},'poster',res));
router.get('/admin/movies/:id/poster',...admin,async(req,res)=>readImage(Movie,{_id:req.params.id,isDeleted:{$ne:true}},'poster',res));
router.put('/admin/movies/:id/poster',...admin,async(req,res)=>writeImage(req,res,Movie,{_id:req.params.id,isDeleted:{$ne:true}},'poster',POSTER_LIMIT));
router.delete('/admin/movies/:id/poster',...admin,async(req,res)=>{
  const result=await Movie.findOneAndUpdate({_id:req.params.id,isDeleted:{$ne:true}},{$unset:{posterImage:1,posterMime:1,posterRevision:1}});
  if(!result)throw new MediaError(404,'Movie not found');res.json({success:true,data:{removed:true}});
});
router.get('/me/avatar',...member,async(req,res)=>readImage(User,{_id:req.user._id,isActive:true},'avatar',res));
router.put('/me/avatar',...member,async(req,res)=>writeImage(req,res,User,{_id:req.user._id,isActive:true},'avatar',AVATAR_LIMIT));
router.delete('/me/avatar',...member,async(req,res)=>{
  await User.updateOne({_id:req.user._id,isActive:true},{$unset:{avatarImage:1,avatarMime:1,avatarRevision:1}});
  res.json({success:true,data:{removed:true}});
});
router.use((error,req,res,next)=>{
  if(res.headersSent){res.destroy();return;}
  if(!(error instanceof MediaError))console.error('Image operation failed:',error.name);
  res.status(error instanceof MediaError?error.status:500).json({success:false,message:error instanceof MediaError?error.message:'Image service temporarily unavailable'});
});
module.exports=router;
