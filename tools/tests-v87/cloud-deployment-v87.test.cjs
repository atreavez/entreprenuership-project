'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const {redirectText}=require('../netlify-api-proxy.cjs'),{createConfig}=require('../prepare-cloud-env.cjs');
test('proxy preserves API path, forces proxy rule and never rewrites auth to index',()=>{
 assert.equal(redirectText('https://assettrust-api.onrender.com'),'/api/* https://assettrust-api.onrender.com/api/:splat 200!\n');
 assert.equal(redirectText(''),'');
 for(const s of ['http://backend.example','https://user:pass@backend.example','https://backend.example/api','https://backend.example?x=1','https://127.0.0.1','https://frontend.netlify.app','https://backend.example\n/* /index.html 200'])assert.throws(()=>redirectText(s));
});
test('cloud secrets are unique, private settings are separate from browser variables',()=>{
 const config=createConfig('https://assettrust-testing.netlify.app');
 const keys=[config.JWT_SECRET,config.MFA_ENCRYPTION_KEY,JSON.parse(config.DOCUMENT_ENCRYPTION_KEYS).initial,config.LOGIN_ABUSE_PEPPER];
 assert(keys.every(x=>/^[a-f0-9]{64}$/.test(x)));assert.equal(new Set(keys).size,4);
 assert.equal(config.WEB_ORIGIN,'https://assettrust-testing.netlify.app');assert.equal(config.VITE_DESIGN_PREVIEW,'false');
 assert(!Object.hasOwn(config,'DATABASE_URL'));assert.throws(()=>createConfig('http://example.netlify.app'));
});
