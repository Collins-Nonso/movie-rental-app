const mongoose = require('mongoose');
const schema = new mongoose.Schema({
  _id: {type:mongoose.Schema.Types.ObjectId,ref:'Movie'},
  revision: {type:String,required:true},
  sizeBytes: {type:Number,required:true,min:1},
  durationSeconds: {type:Number,required:true,min:0},
  uploadedBy: {type:mongoose.Schema.Types.ObjectId,ref:'User',required:true},
  uploadedAt: {type:Date,required:true}
},{versionKey:false});
module.exports=mongoose.model('MovieMedia',schema);
