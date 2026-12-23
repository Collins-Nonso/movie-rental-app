'use strict';
const express=require('express');
const {authenticate}=require('../middleware/authMiddleware'),{authorize}=require('../middleware/roleMiddleware');
module.exports=({monitor,readiness})=>{
  const router=express.Router();
  router.get('/',authenticate,authorize('admin'),async(req,res)=>{
    res.set('Cache-Control','no-store');
    const ready=await readiness.ready();
    res.json({success:true,data:{ready,...monitor.snapshot()}});
  });
  return router;
};
