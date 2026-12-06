'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {cloudTestingRouteAllowed:allowed}=require('../apps/api/dist/contexts/platform/domain/cloud-testing-policy');
const {validateRuntimeConfig}=require('../apps/api/dist/contexts/platform/domain/runtime-config');
const {randomBytes}=require('node:crypto');
const key=()=>randomBytes(32).toString('hex');
const base={NODE_ENV:'production',API_BIND_HOST:'127.0.0.1',DATABASE_URL:'postgresql://assettrust_render_runtime:fake@private-db/assettrust_testing_db',WEB_ORIGIN:'https://test.netlify.app',JWT_SECRET:key(),MFA_ENCRYPTION_KEY:key(),DOCUMENT_ENCRYPTION_KEYS:JSON.stringify({initial:key()}),DOCUMENT_ACTIVE_KEY_ID:'initial',LOGIN_ABUSE_PEPPER:key()};
test('normal production still requires scanner',()=>assert.ok(validateRuntimeConfig(base).issues.some(x=>x.code==='DOCUMENT_SCANNER_REQUIRED')));
test('restricted profile requires designated runtime and loopback',()=>{
 const env={...base,ASSETTRUST_CLOUD_TESTING:'YES'};
 assert.equal(validateRuntimeConfig(env).ok,true);
 for(const patch of [{NODE_ENV:'development'},{API_BIND_HOST:'0.0.0.0'},{DATABASE_URL:'postgresql://operator:fake@private-db/assettrust_testing_db'}])
  assert.equal(validateRuntimeConfig({...env,...patch}).ok,false);
});
test('explicit routes only, including encoded or alternate paths',()=>{
 for(const p of ['/api/v1/auth/login','/api/v1/auth/mfa/complete','/api/v1/auth/refresh'])assert.equal(allowed('POST',p),true);
 assert.equal(allowed('GET','/api/v1/admin-control/catalog?scope=platform'),true);
 for(const p of ['/api/v1/documents/upload','/api/v1/auth/register','/api/v1/admin-control/changes','/api/v1/billing/invoices','/api/v1/auth/login/','/api/v1/auth/%6cogin','/api/v1/auth/login/../register'])assert.equal(allowed('POST',p),false);
 assert.equal(allowed('GET','/api/v1/documents/abc/file'),false);
});
