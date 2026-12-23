'use strict';
const mongoose=require('mongoose');
const schema=new mongoose.Schema({
  _id:{type:String,required:true},
  user:{type:mongoose.Schema.Types.ObjectId,ref:'User',required:true,immutable:true},
  movie:{type:mongoose.Schema.Types.ObjectId,ref:'Movie',required:true,immutable:true},
  rating:{type:Number,required:true,min:1,max:5,validate:Number.isInteger},
  removedByOwner:{type:Boolean,default:false},
  hidden:{type:Boolean,default:false},
  moderationRevision:{type:Number,default:0},
  moderationReason:{type:String,maxlength:250},
  moderatedBy:{type:mongoose.Schema.Types.ObjectId,ref:'User'},
  moderatedAt:{type:Date},
  comment:{type:String,trim:true,maxlength:500,default:''},
},{timestamps:true});
schema.index({movie:1,updatedAt:-1});
module.exports=mongoose.model('MovieReview',schema);
