'use strict';
const {loadSecretFiles,runtimeConfig}=require('../services/runtime/config');
const mongoose=require('mongoose');
async function main(){
 loadSecretFiles();const config=runtimeConfig();
 if(!config.production||!['local-staging','cloud-demo'].includes(config.mode))throw Error('Preview-only command');
 let body='';for await(const chunk of process.stdin){body+=chunk;if(body.length>4096)throw Error('Input too large');}
 const {email,password}=JSON.parse(body);
 if(typeof email!=='string'||typeof password!=='string')throw Error('Invalid input');
 const {registerSchema}=require('../validators/authValidator');
 const {error,value}=registerSchema.validate({firstName:'Staging',lastName:'Administrator',email,password,confirmPassword:password});
 if(error)throw Error('Invalid email or password (use at least 12 characters; maximum 72 UTF-8 bytes)');
 await require('../config/database')();
 const User=require('../models/User');await User.init();
 if(await User.exists({email:value.email}))throw Error('This account already exists');
 await User.create({firstName:value.firstName,lastName:value.lastName,email:value.email,password:value.password,role:'admin',isActive:true});
 console.log('Preview administrator created.');
}
main().catch(()=>{console.error('Preview administrator creation failed. Verify email, password, unique account and isolated connection.');process.exitCode=1;}).finally(()=>mongoose.disconnect());
