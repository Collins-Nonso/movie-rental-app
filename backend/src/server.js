require("dotenv").config({quiet:true});
const {loadSecretFiles,runtimeConfig}=require("./services/runtime/config");
const dns=require("node:dns");
const mongoose=require('mongoose');
const fs=require('node:fs/promises');
const fsConstants=require('node:fs').constants;
let config,app,server,rentalTimer,payoutTimer,rentalWork=null,stopping=false,phase="configuration";
const log=(event,fields={})=>console.log(JSON.stringify({event,...fields}));

async function start(){
  loadSecretFiles();
  config=runtimeConfig();
  // Keep the Windows development workaround. Containers use their system DNS,
  // unless an operator explicitly configures a valid resolver list.
  const resolvers=process.env.MONGO_DNS_SERVERS||(config.production?'':'8.8.8.8,8.8.4.4');
  if(resolvers)dns.setServers(resolvers.split(',').map(v=>v.trim()));
  phase="application";
  app=require('./app');
  const connectDB=require('./config/database');
  phase="database";
  await connectDB();
  if(stopping)return;
  phase="indexes";
  const models=['Wallet','Transaction','Rental','Invoice','Payment','Withdrawal','AdminAuditLog','MovieMedia','PlaybackProgress','MoviePreference','MovieReview','NotificationReceipt','AppSetting','AppAnnouncement','SupportTicket','User','Session','Movie'].map(name=>require('./models/'+name));
  // Index initialization is startup work, not part of every expiry tick.
  for(const model of models){await model.init();await model.createIndexes();if(stopping)return;}
  phase="storage";
  const mediaRoot=require('./services/media/core').mediaRoot();
  if(config.production){await fs.mkdir(mediaRoot,{recursive:true,mode:0o700});await fs.access(mediaRoot,fsConstants.R_OK|fsConstants.W_OK);}
  const {expireRentals}=require('./services/rentalService');
  const run=()=>{
    if(stopping||rentalWork)return;
    rentalWork=Promise.resolve().then(expireRentals).then(expired=>{if(expired>0)log('rental_expiration',{expired});},()=>log('rental_expiration_failed')).finally(()=>{rentalWork=null;});
  };
  run();rentalTimer=setInterval(run,60000);rentalTimer.unref();
  // A disabled payout configuration must never start network reconciliation.
  if(require('./config/withdrawal').enabled)payoutTimer=require('./services/payments/payoutReconciliationJob').startPayoutReconciliationJob();
  phase="listen";
  server=app.listen(config.port,'0.0.0.0',()=>log('server_ready',{port:config.port,environment:config.production?'production':process.env.NODE_ENV||'development',mode:config.mode}));
  server.headersTimeout=60000;
  server.requestTimeout=10*60*1000; // private video uploads have a separate size limit
  server.keepAliveTimeout=5000;
  server.on('error',()=>{log('listen_failed');void shutdown('listen_error',1);});
}
async function shutdown(signal,code=0){
  if(stopping)return;
  stopping=true;app?.locals.readiness?.drain();clearInterval(rentalTimer);clearInterval(payoutTimer);
  log('shutdown_started',{signal});
  const forced=setTimeout(()=>{server?.closeAllConnections();log('shutdown_timeout');process.exit(1);},30000);
  try{
    if(server)await new Promise(resolve=>server.close(()=>resolve()));
    if(rentalWork)await rentalWork;
    await mongoose.disconnect();
    clearTimeout(forced);log('shutdown_complete');process.exit(code);
  }catch{clearTimeout(forced);log('shutdown_failed');process.exit(1);}
}
process.once('SIGINT',()=>void shutdown('SIGINT'));
process.once('SIGTERM',()=>void shutdown('SIGTERM'));
start().catch(error=>{log('startup_failed',{phase,...(phase==='configuration'?{message:error.message}: {})});void shutdown('startup_error',1);});
