'use strict';
// Restricted smoke-test gateway. Only the gateway binds publicly; Nest stays loopback.
const http=require('node:http'),{spawn}=require('node:child_process'),path=require('node:path');
const {cloudTestingRouteAllowed}=require('../apps/api/dist/contexts/platform/domain/cloud-testing-policy');
const {validateRuntimeConfig,apiListenPort}=require('../apps/api/dist/contexts/platform/domain/runtime-config');
const API_PORT=4000,MAX_BODY=16384;
const root=path.resolve(__dirname,'..');
const HOP=new Set(['connection','keep-alive','proxy-authenticate','proxy-authorization','te','trailer','transfer-encoding','upgrade','expect','forwarded','x-forwarded-for','x-forwarded-host','x-forwarded-port','x-forwarded-proto','x-real-ip']);
function cleanHeaders(headers){
 const banned=new Set([...HOP,...String(headers.connection||'').toLowerCase().split(',').map(s=>s.trim())]);
 return Object.fromEntries(Object.entries(headers).filter(([k])=>!banned.has(k.toLowerCase())));
}
function fail(res,status,message){
 if(res.headersSent){res.destroy();return;}
 res.writeHead(status,{'content-type':'application/json','cache-control':'no-store','x-content-type-options':'nosniff'});
 res.end(JSON.stringify({statusCode:status,message}));
}
function createGateway(){
 const server=http.createServer(async(req,res)=>{
  if(!cloudTestingRouteAllowed(req.method||'',req.url||'')){req.resume();return fail(res,503,'Unavailable in restricted cloud testing');}
  try{
   const chunks=[];let total=0;
   for await(const chunk of req){
    total+=chunk.length;
    if(total>MAX_BODY){fail(res,413,'Request too large');return;}
    chunks.push(chunk);
   }
   if(req.method!=='POST'&&total!==0)return fail(res,400,'Unexpected request body');
   const headers=cleanHeaders(req.headers);
   headers.host='127.0.0.1:'+API_PORT;
   delete headers['content-length'];
   if(req.method==='POST')headers['content-length']=String(total);
   const upstream=http.request({host:'127.0.0.1',port:API_PORT,path:req.url,method:req.method,headers,timeout:25000},reply=>{
    res.writeHead(reply.statusCode||502,cleanHeaders(reply.headers));reply.pipe(res);
   });
   upstream.on('timeout',()=>upstream.destroy());
   upstream.on('error',()=>fail(res,503,'Backend unavailable'));
   res.on('close',()=>{if(!res.writableEnded)upstream.destroy();});
   upstream.end(Buffer.concat(chunks,total));
  }catch{fail(res,400,'Invalid request');}
 });
 server.requestTimeout=30000;server.headersTimeout=10000;server.maxHeadersCount=64;
 return server;
}
async function main(){
 if(process.env.ASSETTRUST_CLOUD_TESTING!=='YES'||process.env.NODE_ENV!=='production')throw Error('Explicit restricted production-security testing configuration required');
 const publicPort=apiListenPort(process.env.PORT||'10000');
 if(publicPort===API_PORT)throw Error('Public port must differ from private API port');
 const env={...process.env,PORT:String(API_PORT),API_BIND_HOST:'127.0.0.1'};
 const assessment=validateRuntimeConfig(env);
 if(!assessment.ok)throw Error('Startup configuration rejected: '+assessment.issues.map(x=>x.code).join(', '));
 const child=spawn(process.execPath,['apps/api/dist/main.js'],{cwd:root,env,stdio:'inherit'});
 const server=createGateway();
 let stopping=false;
 function stop(code){if(stopping)return;stopping=true;server.close();child.kill('SIGTERM');process.exitCode=code;setTimeout(()=>process.exit(code),3000).unref();}
 child.on('error',()=>stop(1));child.on('exit',()=>stop(1));
 process.on('SIGTERM',()=>stop(0));process.on('SIGINT',()=>stop(0));
 server.on('error',()=>stop(1));
 for(let i=0;i<60&&!stopping;i++){
  try{
   const r=await fetch('http://127.0.0.1:'+API_PORT+'/api/v1/readyz',{signal:AbortSignal.timeout(2000)});
   if(r.ok&&(await r.json()).ok===true){
    server.listen(publicPort,'0.0.0.0',()=>console.log('Restricted cloud testing gateway listening; document and business mutations disabled'));
    return;
   }
  }catch{}
  await new Promise(r=>setTimeout(r,1000));
 }
 if(!stopping)stop(1);
}
if(require.main===module)main().catch(e=>{console.error(e.message);process.exitCode=1});
module.exports={createGateway,cleanHeaders};
