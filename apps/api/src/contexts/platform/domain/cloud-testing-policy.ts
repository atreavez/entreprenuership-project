/** Explicit, temporary cloud smoke-test boundary. Default-deny all other routes. */
const GET_PATHS=new Set([
 '/api/v1/healthz','/api/v1/readyz','/api/v1/auth/me','/api/v1/auth/mfa/status','/api/v1/auth/sessions',
 '/api/v1/dashboard','/api/v1/admin-control/me','/api/v1/admin-control/catalog',
 '/api/v1/admin-control/settings','/api/v1/admin-control/changes','/api/v1/admin-control/organizations',
 '/api/v1/audit','/api/v1/audit/verify'
]);
const POST_PATHS=new Set([
 '/api/v1/auth/login','/api/v1/auth/mfa/complete','/api/v1/auth/refresh',
 '/api/v1/auth/logout','/api/v1/auth/logout-all','/api/v1/auth/mfa/step-up'
]);
export function cloudTestingRouteAllowed(method:string,url:string):boolean{
 const path=url.split('?')[0];
 if(method==='GET')return GET_PATHS.has(path);
 if(method==='POST')return POST_PATHS.has(path);
 if(method==='OPTIONS')return GET_PATHS.has(path)||POST_PATHS.has(path);
 return false;
}
