'use strict';
const mongoose=require('mongoose');
const schema=new mongoose.Schema({
  title:{type:String,required:true,maxlength:100},message:{type:String,required:true,maxlength:1000},
  audience:{type:String,enum:['all','customer'],required:true},customer:{type:mongoose.Schema.Types.ObjectId,ref:'User',default:null},
  createdBy:{type:mongoose.Schema.Types.ObjectId,ref:'User',required:true}, durationDays:{type:Number,required:true,min:1,max:30},
  expiresAt:{type:Date,required:true}, archivedAt:{type:Date,default:null},archivedBy:{type:mongoose.Schema.Types.ObjectId,ref:'User'},archiveReason:{type:String,maxlength:250}
},{timestamps:true});
schema.index({archivedAt:1,audience:1,customer:1,expiresAt:1,createdAt:-1});
module.exports=mongoose.model('AppAnnouncement',schema);
