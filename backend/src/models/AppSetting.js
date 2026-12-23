'use strict';
const mongoose=require('mongoose');
const schema=new mongoose.Schema({
  _id:{type:String,required:true},
  supportEmail:{type:String,default:'',maxlength:254}, supportHours:{type:String,default:'',maxlength:160},
  supportEnabled:{type:Boolean,default:true}, reviewsEnabled:{type:Boolean,default:true},
  revision:{type:Number,default:0}, updatedBy:{type:mongoose.Schema.Types.ObjectId,ref:'User'},reason:{type:String,maxlength:250}
},{timestamps:true});
module.exports=mongoose.model('AppSetting',schema);
