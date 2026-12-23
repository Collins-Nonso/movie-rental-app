'use strict';
const mongoose=require('mongoose');
const schema=new mongoose.Schema({
  _id:{type:String,required:true},
  user:{type:mongoose.Schema.Types.ObjectId,required:true,immutable:true},
  key:{type:String,required:true,immutable:true},
  readAt:{type:Date,required:true}
});
schema.index({user:1,key:1});
module.exports=mongoose.model('NotificationReceipt',schema);
