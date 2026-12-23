'use strict';
const mongoose=require('mongoose');
const schema=new mongoose.Schema({
  _id:{type:String,required:true},
  user:{type:mongoose.Schema.Types.ObjectId,ref:'User',required:true,immutable:true},
  movie:{type:mongoose.Schema.Types.ObjectId,ref:'Movie',required:true,immutable:true},
  rating:{type:Number,required:true,min:1,max:5,validate:Number.isInteger},
  comment:{type:String,trim:true,maxlength:500,default:''},
},{timestamps:true});
schema.index({movie:1,updatedAt:-1});
module.exports=mongoose.model('MovieReview',schema);
