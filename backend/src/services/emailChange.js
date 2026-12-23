'use strict';
const crypto=require('node:crypto');
const {MediaError}=require('./media/core');
const CODE_TTL=15*60*1000, COOLDOWN=60*1000;
const createCode=()=>crypto.randomBytes(24).toString('base64url');
const codeHash=code=>crypto.createHash('sha256').update(code).digest('hex');
function configured(){return Boolean(process.env.RESEND_API_KEY&&process.env.MOVIE_SHOP_EMAIL_FROM);}
async function sendVerification(email,code,fetcher=globalThis.fetch){
  if(!configured())throw new MediaError(503,'Email verification is not configured');
  try{
    const result=await fetcher('https://api.resend.com/emails',{
      method:'POST',redirect:'error',signal:AbortSignal.timeout(12000),
      headers:{Authorization:'Bearer '+process.env.RESEND_API_KEY,'Content-Type':'application/json'},
      body:JSON.stringify({from:process.env.MOVIE_SHOP_EMAIL_FROM,to:[email],subject:'Movie Shop — verify your new email address',text:'Enter this verification code in Movie Shop account settings within 15 minutes:\n\n'+code+'\n\nIf you did not request this change, ignore this message. Your email will not be changed without verification.'})
    });
    if(!result.ok)throw new Error('Provider rejected the message');
  }catch{throw new MediaError(503,'Verification email could not be sent. Try again later');}
}
module.exports={CODE_TTL,COOLDOWN,createCode,codeHash,configured,sendVerification};
