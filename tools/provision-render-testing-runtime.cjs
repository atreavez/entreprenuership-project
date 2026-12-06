'use strict';
// Explicitly scoped to the user's temporary Render testing database.
// Never use operator credentials in the HTTP API.
const {Client}=require('pg');
const {randomBytes}=require('node:crypto');
const fs=require('node:fs'),path=require('node:path');
const root=path.resolve(__dirname,'..');
const out=path.join(root,'.env.render-runtime');
const role='assettrust_render_runtime';
const dbName='assettrust_testing_db';
const host='dpg-dcaoi0k0916s73cucc40-a.frankfurt-postgres.render.com';
const {REQUIRED_POSTGIS_TABLES}=require('../apps/api/dist/contexts/platform/domain/schema-manifest');
const {Database}=require('../apps/api/dist/database');
const {SchemaProbe}=require('../apps/api/dist/contexts/platform/infrastructure/schema-probe');
const {run}=require('./migrations/run.cjs');
const ident=v=>{if(!/^[a-z][a-z0-9_]*$/.test(v))throw Error('Invalid SQL identifier');return '"'+v+'"';};
async function main(){
 if(process.argv.length!==3||process.argv[2]!=='--create-testing-runtime')throw Error('Explicit --create-testing-runtime required');
 if(fs.existsSync(out))throw Error('Private runtime credentials already exist; refuse to overwrite');
 let u;try{u=new URL(process.env.DATABASE_URL);}catch{throw Error('Valid operator DATABASE_URL required');}
 if(!['postgres:','postgresql:'].includes(u.protocol)||u.hostname!==host||u.pathname!=='/'+dbName||!u.username||!u.password||
    u.searchParams.get('sslmode')!=='verify-full'||u.hash||!(u.port===''||u.port==='5432'))throw Error('Use the exact Render testing operator URL with sslmode=verify-full');
 await run({connectionString:u.toString(),check:true});
 const client=new Client({connectionString:u.toString(),connectionTimeoutMillis:30000});
 const password=randomBytes(32).toString('hex'),runtime=new URL(u);
 runtime.username=role;runtime.password=password;
 let began=false,committed=false,createdFile=false,commitAttempted=false;
 try{
  await client.connect();
  const identity=(await client.query('SELECT current_database() AS db,current_user AS name,rolcreaterole FROM pg_roles WHERE rolname=current_user')).rows[0];
  if(identity?.db!==dbName||identity.rolcreaterole!==true||identity.name===role)throw Error('Expected authorized database operator');
  await client.query('BEGIN');began=true;
  await client.query("SELECT pg_advisory_xact_lock(hashtext('assettrust:render:runtime-provision'))");
  if((await client.query('SELECT 1 FROM pg_roles WHERE rolname=$1',[role])).rowCount)throw Error('Runtime role already exists; refuse to overwrite or rotate');
  const tables=[...REQUIRED_POSTGIS_TABLES,'assettrust_schema_migrations'];
  // Verify exactly the application's reviewed tables exist before granting.
  const found=await client.query("SELECT tablename FROM pg_tables WHERE schemaname='public' AND tablename=ANY($1::text[])",[tables]);
  if(found.rowCount!==tables.length)throw Error('Reviewed application table inventory incomplete');
  fs.writeFileSync(out,'DATABASE_URL='+runtime.toString()+'\n',{flag:'wx',mode:0o600});createdFile=true;
  const r=ident(role),db=ident(dbName),list=tables.map(t=>'public.'+ident(t)).join(',');
  await client.query(`CREATE ROLE ${r} LOGIN NOSUPERUSER NOBYPASSRLS NOCREATEDB NOCREATEROLE NOREPLICATION PASSWORD '${password}'`);
  await client.query(`GRANT CONNECT ON DATABASE ${db} TO ${r}`);
  await client.query(`GRANT USAGE ON SCHEMA public TO ${r}`);
  await client.query(`GRANT SELECT,INSERT,UPDATE,DELETE ON TABLE ${list} TO ${r}`);
  await client.query(`REVOKE INSERT,UPDATE,DELETE ON TABLE public.assettrust_schema_migrations FROM ${r}`);
  await client.query(`REVOKE UPDATE,DELETE ON TABLE public.audit_events FROM ${r}`);
  await client.query(`REVOKE UPDATE,DELETE,TRUNCATE,TRIGGER,REFERENCES ON TABLE public.anchor_job_history FROM ${r}`);
  await client.query(`REVOKE DELETE,TRUNCATE,TRIGGER,REFERENCES ON TABLE public.anchor_jobs FROM ${r}`);
  await client.query(`REVOKE UPDATE,DELETE,TRUNCATE,TRIGGER,REFERENCES ON TABLE public.billing_catalog_versions,public.billing_journal,public.billing_subscriptions FROM ${r}`);
  await client.query(`REVOKE INSERT ON TABLE public.billing_subscriptions FROM ${r}`);
  await client.query(`REVOKE INSERT,UPDATE,DELETE,TRUNCATE,TRIGGER,REFERENCES ON TABLE public.billing_settlements,public.billing_invoices FROM ${r}`);
  await client.query(`GRANT INSERT(id,organization_id,catalog_version,lines,total_ugx),UPDATE(state,revision) ON TABLE public.billing_invoices TO ${r}`);
  await client.query(`REVOKE INSERT,UPDATE,DELETE,TRUNCATE,TRIGGER,REFERENCES ON TABLE public.billing_reconciliation_jobs FROM ${r}`);
  await client.query(`GRANT UPDATE(state,revision,attempts,next_run_at) ON TABLE public.billing_reconciliation_jobs TO ${r}`);
  await client.query(`REVOKE UPDATE,DELETE,TRUNCATE,TRIGGER,REFERENCES ON TABLE public.billing_reconciliation_history FROM ${r}`);
  // No blanket grants on extension objects or on unrelated schemas.
  // Grant only sequences owned by the reviewed application tables.
  const seq=await client.query(`SELECT DISTINCT s.relname FROM pg_class s JOIN pg_namespace sn ON sn.oid=s.relnamespace
    JOIN pg_depend d ON d.classid='pg_class'::regclass AND d.objid=s.oid AND d.refclassid='pg_class'::regclass AND d.deptype IN ('a','i')
    JOIN pg_class t ON t.oid=d.refobjid JOIN pg_namespace tn ON tn.oid=t.relnamespace
    WHERE s.relkind='S' AND sn.nspname='public' AND tn.nspname='public' AND t.relname=ANY($1::text[])`,[tables]);
  for(const s of seq.rows)await client.query(`GRANT USAGE,SELECT ON SEQUENCE public.${ident(s.relname)} TO ${r}`);
  // Do not silently modify workspace-wide PUBLIC privileges.
  const flags=(await client.query("SELECT has_schema_privilege($1,'public','CREATE') AS schema_create,has_database_privilege($1,current_database(),'CREATE') AS database_create",[role])).rows[0];
  if(flags?.schema_create!==false||flags?.database_create!==false)throw Error('Inherited CREATE permission needs operator review');
  commitAttempted=true;await client.query('COMMIT');committed=true;
 }catch(e){
  if(began&&!committed)await client.query('ROLLBACK').catch(()=>{});
  // Preserve the generated credential if commit outcome is uncertain.
  if(createdFile&&!committed&&!commitAttempted)fs.unlinkSync(out);
  throw e;
 }finally{await client.end().catch(()=>{});}
 const original=process.env.DATABASE_URL;
 process.env.DATABASE_URL=runtime.toString();
 const db=new Database();
 try{
  const security=await db.assertRuntimeIsolation();
  const readiness=await new SchemaProbe(db).assertReady();
  console.log(JSON.stringify({runtimeRole:role,security,readiness},null,2));
  console.log('Private runtime connection saved in .env.render-runtime (0600). Never paste it into chat or GitHub.');
 }finally{await db.onModuleDestroy();process.env.DATABASE_URL=original;}
}
main().catch(e=>{
 // Avoid printing a query, connection string or password.
 const msg=String(e?.message||'Unknown error').replace(/postgres(?:ql)?:\/\/[^\s]+/gi,'[redacted URL]').replace(/[a-f0-9]{64}/gi,'[redacted]');
 console.error('Runtime provisioning stopped:',msg);
 console.error('If .env.render-runtime exists, preserve it privately and report only this error; do not rerun or delete the role blindly.');
 process.exitCode=1;
});
