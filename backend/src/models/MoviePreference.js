'use strict';
const mongoose=require('mongoose');
const schema=new mongoose.Schema({
  _id:{type:String,required:true},
  user:{type:mongoose.Schema.Types.ObjectId,ref:'User',required:true,immutable:true},
  movie:{type:mongoose.Schema.Types.ObjectId,ref:'Movie',required:true,immutable:true},
  favourite:{type:Boolean,default:false},
  watchlist:{type:Boolean,default:false},
},{timestamps:true});
schema.index({user:1,favourite:1,updatedAt:-1});
schema.index({user:1,watchlist:1,updatedAt:-1});
module.exports=mongoose.model('MoviePreference',schema);
