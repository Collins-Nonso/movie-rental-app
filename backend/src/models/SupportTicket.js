'use strict';
const mongoose=require('mongoose');
const {categories}=require('../services/operations/core');
const message=new mongoose.Schema({role:{type:String,enum:['customer','admin'],required:true},author:{type:mongoose.Schema.Types.ObjectId,ref:'User',required:true},text:{type:String,required:true,maxlength:2000},at:{type:Date,required:true}},{_id:false});
const schema=new mongoose.Schema({
  user:{type:mongoose.Schema.Types.ObjectId,ref:'User',required:true,immutable:true},
  subject:{type:String,required:true,maxlength:120,immutable:true},category:{type:String,enum:categories,required:true,immutable:true},
  status:{type:String,enum:['open','resolved'],default:'open'},revision:{type:Number,default:0},
  messages:{type:[message],required:true},statusReason:{type:String,maxlength:250},statusBy:{type:mongoose.Schema.Types.ObjectId,ref:'User'}
},{timestamps:true});
schema.index({user:1,updatedAt:-1});schema.index({status:1,updatedAt:-1});
module.exports=mongoose.model('SupportTicket',schema);
