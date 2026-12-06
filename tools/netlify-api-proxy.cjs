'use strict';
const fs=require('node:fs'),path=require('node:path');
const root=path.resolve(__dirname,'..');
function redirectText(value){
 if(value===undefined||value==='')return '';
 if(typeof value!=='string'||value!==value.trim())throw Error('Invalid backend origin');
 let u;try{u=new URL(value);}catch{throw Error('Invalid backend origin');}
 if(u.protocol!=='https:'||u.username||u.password||u.pathname!=='/'||u.search||u.hash||u.port||
   !/^[a-z0-9][a-z0-9-]*(?:\.[a-z0-9][a-z0-9-]*)+$/i.test(u.hostname)||u.hostname.endsWith('.localhost')||
   u.hostname.endsWith('.local')||/^\d+(\.\d+){3}$/.test(u.hostname)||u.hostname.endsWith('.netlify.app'))throw Error('Backend must be a distinct public HTTPS origin');
 return '/api/* '+u.origin+'/api/:splat 200!\n';
}
function main(){
 const dist=path.join(root,'apps/web/dist');
 if(!fs.existsSync(path.join(dist,'index.html')))throw Error('Build web before generating proxy routes');
 const text=redirectText(process.env.ASSETTRUST_API_ORIGIN);
 const target=path.join(dist,'_redirects');
 if(text){if(fs.existsSync(target))throw Error('Existing redirects require explicit review');fs.writeFileSync(target,text,{flag:'wx'});console.log('Same-origin API proxy prepared. Live health and session acceptance still required.');}
 else console.log('No backend origin configured. Frontend only; registration will not work.');
}
if(require.main===module){try{main();}catch(e){console.error(e.message);process.exitCode=1;}}
module.exports={redirectText};
