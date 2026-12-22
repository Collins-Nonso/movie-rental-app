const mongoose = require('mongoose');
const schema = new mongoose.Schema({
  rental:{type:mongoose.Schema.Types.ObjectId,ref:'Rental',required:true},
  user:{type:mongoose.Schema.Types.ObjectId,ref:'User',required:true},
  mediaRevision:{type:String,required:true},
  positionSeconds:{type:Number,required:true,min:0},
  completed:{type:Boolean,default:false}
},{timestamps:true});
schema.index({rental:1,mediaRevision:1},{unique:true});
schema.index({user:1,updatedAt:-1});
module.exports=mongoose.model('PlaybackProgress',schema);
