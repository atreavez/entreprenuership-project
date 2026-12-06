'use strict';
// Generates private backend secrets locally. Never logs keys or writes to Git.
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
function createConfig(webOrigin,random=crypto.randomBytes){
 let u;try{u=new URL(webOrigin);}catch{throw Error('Provide the actual Netlify HTTPS origin');}
 if(u.protocol!=='https:'||u.username||u.password||u.pathname!=='/'||u.search||u.hash||u.port||!u.hostname.endsWith('.netlify.app'))throw Error('Provide the actual Netlify HTTPS origin');
 const key=()=>random(32).toString('hex');
 const jwt=key(),mfa=key(),doc=key(),pepper=key();
 if(new Set([jwt,mfa,doc,pepper]).size!==4)throw Error('Generated secrets must be distinct');
 return {JWT_SECRET:jwt,MFA_ENCRYPTION_KEY:mfa,DOCUMENT_ENCRYPTION_KEYS:JSON.stringify({initial:doc}),DOCUMENT_ACTIVE_KEY_ID:'initial',LOGIN_ABUSE_PEPPER:pepper,WEB_ORIGIN:u.origin,VITE_DESIGN_PREVIEW:'false'};
}
function main(){
 const args=process.argv.slice(2);
 if(args.length!==2||args[0]!=='--netlify-origin')throw Error('Usage: node tools/prepare-cloud-env.cjs --netlify-origin https://YOUR-SITE.netlify.app');
 const env=createConfig(args[1]);
 const root=path.resolve(__dirname,'..'),file=path.join(root,'.env.cloud-private');
 fs.writeFileSync(file,Object.entries(env).map(([k,v])=>k+'='+v).join('\n')+'\n',{flag:'wx',mode:0o600});
 console.log('Private .env.cloud-private created (0600). Copy only to backend secret settings. Database URL, bind/network and scanner configuration require separate verification. Existing files are never overwritten.');
}
if(require.main===module){try{main();}catch(e){console.error(e.code==='EEXIST'?'Private configuration already exists; preserve encryption keys.':e.message);process.exitCode=1;}}
module.exports={createConfig};
