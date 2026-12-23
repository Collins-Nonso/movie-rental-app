'use strict';
const {randomUUID}=require('node:crypto');
const {performance}=require('node:perf_hooks');
const groups=new Set(['auth','movies','users','wallet','rentals','invoices','payments','webhooks','withdrawals','admin','streaming','images','account','engagement','operations','monitoring','health','ready']);
const methods=new Set(['GET','HEAD','POST','PUT','PATCH','DELETE','OPTIONS']);
function category(path){
  const match=/^\/api\/v1\/([^/]+)(?:\/|$)/.exec(path||'');
  return match&&groups.has(match[1])?match[1]:'other';
}
function createMonitor({write=entry=>console.log(JSON.stringify(entry)),clock=()=>performance.now(),now=()=>Date.now()}={}){
  const started=now(),stats={requests:0,inFlight:0,aborted:0,totalDurationMs:0,maxDurationMs:0,statusClasses:{'2xx':0,'3xx':0,'4xx':0,'5xx':0,other:0},groups:{}};
  function middleware(req,res,next){
    const requestId=randomUUID(),start=clock(),group=category(req.path),method=methods.has(req.method)?req.method:'OTHER';
    req.requestId=requestId;res.setHeader('X-Request-Id',requestId);
    stats.inFlight++;
    let finished=false;
    function finish(aborted){
      if(finished)return;finished=true;stats.inFlight--;
      const ms=Math.max(0,Math.round(clock()-start)),status=aborted?0:res.statusCode;
      stats.requests++;stats.aborted+=Number(aborted);stats.totalDurationMs+=ms;stats.maxDurationMs=Math.max(stats.maxDurationMs,ms);
      const cls=status>=200&&status<600?Math.floor(status/100)+'xx':'other';
      stats.statusClasses[cls]++;
      const item=stats.groups[group]||(stats.groups[group]={requests:0,errors:0,totalDurationMs:0});
      item.requests++;item.errors+=Number(status>=500);item.totalDurationMs+=ms;
      // Never log URL, query, credentials, bodies, IP addresses or identifiers.
      write({event:'request',requestId,method,group,status,durationMs:ms,aborted});
    }
    res.once('finish',()=>finish(false));res.once('close',()=>finish(!res.writableFinished));
    next();
  }
  function snapshot(){
    return {uptimeSeconds:Math.max(0,Math.floor((now()-started)/1000)),requests:stats.requests,inFlight:stats.inFlight,aborted:stats.aborted,
      averageDurationMs:stats.requests?Math.round(stats.totalDurationMs/stats.requests):0,maxDurationMs:stats.maxDurationMs,
      statusClasses:{...stats.statusClasses},groups:Object.entries(stats.groups).map(([group,item])=>({group,requests:item.requests,errors:item.errors,averageDurationMs:Math.round(item.totalDurationMs/item.requests)}))};
  }
  return {middleware,snapshot};
}
function createReadiness({state,ping,timeoutMs=2000}){
  let draining=false,flight=null;
  return {
    drain(){draining=true;},
    async ready(){
      if(draining||state()!==1)return false;
      if(!flight){
        // Only one DB probe at a time even when callers time out.
        flight=Promise.resolve().then(ping).then(()=>true,()=>false).finally(()=>{flight=null;});
      }
      let timer;
      try{
        const result=await Promise.race([flight,new Promise(resolve=>{timer=setTimeout(()=>resolve(false),timeoutMs);})]);
        return !draining&&state()===1&&result===true;
      }finally{clearTimeout(timer);}
    }
  };
}
function publicError(error){
  const raw=error?.status??error?.statusCode;
  const status=Number.isInteger(raw)&&raw>=400&&raw<=599?raw:500;
  if(error?.type==='entity.parse.failed')return {status:400,message:'Invalid JSON body'};
  if(error?.type==='entity.too.large'||status===413)return {status:413,message:'Request body too large'};
  // No exception text for unexpected server failures. Intended business 4xx errors
  // remain actionable; known parser failures never reflect user input.
  const message=status>=500?'Internal Server Error':(typeof error?.message==='string'&&error.message.length<=240&&!error?.type?error.message:'Invalid request');
  return {status,message};
}
module.exports={createMonitor,createReadiness,category,publicError};
