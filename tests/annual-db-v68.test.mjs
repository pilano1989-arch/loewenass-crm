import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {randomUUID} from 'node:crypto';
import {fixture,actor,customer,other,admin,staff,advisor,modulePath,extract,requestDeletion} from './helpers/lifecycle-db.mjs';
const read=name=>readFile(new URL('../supabase/'+name,import.meta.url),'utf8');
const audit=await read('LoewenAss_V35_Betriebstagebuch.sql');
const migration=await read('migrations/20261013202934_deletion_documentation_v52.sql');
const v47=await read('migrations/20261013072647_customer_offboarding_v47.sql');
const v51=await read('migrations/20261013200855_customer_access_deletion_v51.sql');
async function baseSetup(t){
 const db=await fixture(t);
 await db.exec(`create schema storage;create table storage.buckets(id text primary key,name text,public boolean,file_size_limit bigint,allowed_mime_types text[]);create schema cron;create function cron.schedule(text,text,text) returns bigint language sql as $$ select 1::bigint $$;alter role service_role bypassrls;`);
 await db.exec(audit.slice(audit.indexOf('create table if not exists public.la_operations_log_v35'),audit.indexOf('-- Einzige interne Schreibfunktion.')));
 await db.exec(extract(audit,'private.la_v35_write_event'));
 await db.exec(v47);await db.exec(v51);
 await actor(db,customer);const req=await requestDeletion(db);
 await actor(db,admin);await db.query("select la_review_deletion_v17($1,'approve',null)",[req.id]);
 await db.exec('reset role');
 await db.query("update la_deletion_requests_v17 set deletion_due_at=now()-interval '1 hour' where id=$1",[req.id]);
 await db.exec(migration);
 const b=(await db.query("insert into la_offboarding_v47(request_id,customer_id,created_by,state,expires_at,released_at,customer_mail_at,advisor_mail_at,retention_note,retention_review_at) values($1,$2,$3,'released',now()+interval '7 days',now()-interval '25 hours',now(),now(),'Einzelprüfung erforderlich',now()+interval '30 days') returning id",[req.id,customer,admin])).rows[0];
 const today=(await db.query("select ((now() at time zone 'Europe/Berlin')::date+1)::text as day")).rows[0].day;
 await db.exec(await read('migrations/20261014093321_compact_offboarding_v56.sql'));
 await db.query("update la_offboarding_v47 set state='draft',bundle_hash=repeat('a',64),previewed_at=now(),released_at=null,customer_mail_at=null,advisor_mail_at=null where id=$1",[b.id]);
 await db.exec(await read('migrations/20261014102134_scheduled_offboarding_v57.sql'));
 await db.query('select la_record_offboarding_review_v56($1,$2,$3,$4,true)',[b.id,staff,'Testdaten nach Abschluss prüfen.',today]);
 await db.query("update la_offboarding_v47 set state='released',released_at=now(),customer_mail_at=now(),advisor_mail_at=now(),retention_note='Testdaten nach Abschluss prüfen.',retention_review_at=$2::date+interval '12 hours',expires_at=now()+interval '7 days' where id=$1",[b.id,today]);
 await db.exec(await read('migrations/20261014112634_retention_workflow_v59.sql'));
 await db.query('select la_retention_tick_v59()');
 const task=(await db.query('select * from la_retention_tasks_v59')).rows[0];
 return {db,request:req.id,bundle:b.id,today,task};
}

async function setup61(t){
 const f=await baseSetup(t),{db}=f;
 await db.exec(`create table auth.sessions(id uuid primary key default gen_random_uuid(),user_id uuid);create table auth.refresh_tokens(id bigint,user_id text);
 insert into auth.sessions(user_id) values('${customer}');insert into auth.refresh_tokens values(1,'${customer}');`);
 await db.query('update profiles set advisor_id=$1 where id=$2',[advisor,customer]);
 await db.exec(await read('migrations/20261014115855_deleted_customer_archive_v61.sql'));
 return f;
}
const run=(name,fn)=>test(name,{skip:!modulePath},fn);
async function close(f){
 await f.db.exec('reset role');
 await f.db.query("update la_offboarding_v47 set released_at=now()-interval '25 hours' where id=$1",[f.bundle]);
 await f.db.query('select la_offboarding_close_v47($1,$2)',[f.bundle,staff]);
}

async function setup(t){
 const f=await setup61(t),{db}=f;await close(f);await db.exec('reset role');
 await db.exec(`create table storage.objects(bucket_id text,name text);alter table auth.users add column email text;
 create table private.la_payment_changes_v41(investment_id uuid);create table private.la_payment_bases_v41(investment_id uuid);create table private.la_investment_closures_v41(investment_id uuid);
 create table contract_documents(id uuid primary key,customer_id uuid,contract_id uuid);
 create table la_consultation_notes_v32(id uuid primary key,customer_id uuid);
 create table la_consultation_note_files_v32(id uuid primary key,customer_id uuid);
 create table la_customer_master_data_v25(customer_id uuid);create table la_customer_notes_v28(customer_id uuid,note text);
 
 `);
 await db.exec(await read('migrations/20261015120547_compact_archive_handover_v62.sql'));
 return f;
}

async function setup67(t){
 const f=await setup(t),{db}=f;
 await db.exec(`create table if not exists referrals(id uuid primary key,referrer_id uuid);create table if not exists referral_contacts(referral_id uuid);create table if not exists referral_reward_claims(id uuid primary key,referrer_id uuid);
 grant usage on schema private,public,auth to service_role;grant select,insert,update,delete on all tables in schema public to service_role;`);
 await db.exec(await read('migrations/20261015141915_customer_handover_delete_v67.sql'));
 await db.query("update la_deleted_customers_v61 set state='ready',zip_hash=repeat('a',64),prepared_at=now()-interval '1 minute'");
 return f;
}
async function receipt(db){await db.exec('reset role');await db.query("select private.la_v35_write_event('deletion','archive_package_download_v62','Test download',$1,$2,'customer_archive','qa','{}',null)",[staff,customer]);}

async function setup68(t){
 const f=await setup67(t),{db}=f;
 await db.exec('alter table storage.objects add column owner_id text,add column owner uuid;');
 await db.exec(await read('migrations/20261015151047_annual_customer_purge_v68.sql'));
 await db.exec(await read('migrations/20261016062031_annual_identity_cleanup_v68.sql'));
 await db.exec(await read('migrations/20261016062538_annual_worker_status_grant_v68.sql'));
 assert.equal((await db.query("select has_column_privilege('service_role','public.la_retention_settings_v59','annual_last_success_at','UPDATE') ok")).rows[0].ok,true);
 await receipt(db);await actor(db,staff);
 await db.query("select la_archive_request_clear_v67($1,1,'QA external archive','',true)",[customer]);
 await db.exec('reset role;set role service_role');const a=(await db.query('select * from la_archive_claim_clear_v67($1)',[customer])).rows[0];
 await db.query("update la_deleted_customers_v61 set state='clearing' where customer_id=$1",[customer]);
 await db.query('select la_archive_finish_clear_v67($1,$2)',[customer,a.lease_token]);
 await db.exec('reset role');
 await db.query("update la_offboarding_v47 set expires_at=now()-interval '1 day' where id=$1",[f.bundle]);
 return f;
}
async function due(db){await db.query("update la_deleted_customers_v61 set archived_at=now()-interval '1 year 1 hour'");}
async function claim(db){await db.exec('reset role;set role service_role');await db.query('select la_annual_tick_v68()');return (await db.query('select * from la_annual_claim_v68()')).rows[0];}
run('V68 never early; anniversary handles leap year; client roles cannot run worker or see foreign jobs',async t=>{
 const {db}=await setup68(t);
 assert.equal(await claim(db),undefined);
 await db.exec('reset role');
 await db.query("update la_deleted_customers_v61 set archived_at='2028-02-29T12:00:00+01:00'");
 assert.equal(new Date((await db.query('select purge_due_at from la_deleted_customers_v61')).rows[0].purge_due_at).toISOString(),'2029-02-28T11:00:00.000Z');
 await due(db);const j=await claim(db);assert.ok(j);
 for(const id of [customer,other,advisor,staff,admin]){await actor(db,id);await assert.rejects(db.query('select la_annual_tick_v68()'),/permission denied/);await assert.rejects(db.query('select la_annual_database_v68($1,$2)',[j.id,j.lease_token]),/permission denied/);}
 for(const id of [customer,other,advisor]){await actor(db,id);assert.equal((await db.query('select id from la_annual_purge_jobs_v68')).rows.length,0);}
 await actor(db,staff);assert.equal((await db.query('select id from la_annual_purge_jobs_v68')).rows.length,1);
});
run('V68 hold, missing handover, active customer link and remaining storage block deletion',async t=>{
 const {db,bundle}=await setup68(t);await due(db);
 await db.query("update la_deleted_customers_v61 set hold_reason='Test legal hold'");assert.equal(await claim(db),undefined);
 await db.exec('reset role');await db.query("update la_deleted_customers_v61 set hold_reason=null,delete_requested_at=null");assert.equal(await claim(db),undefined);
 await db.exec('reset role');await db.query("update la_deleted_customers_v61 set delete_requested_at=now()");const j=await claim(db);assert.ok(j);
 await db.exec('reset role');await db.query("update la_offboarding_v47 set expires_at=now()+interval '1 day' where id=$1",[bundle]);
 await db.exec('set role service_role');await assert.rejects(db.query('select la_annual_database_v68($1,$2)',[j.id,j.lease_token]),/annual_customer_download_active/);
 await db.exec('reset role');await db.query("update la_offboarding_v47 set expires_at=now()-interval '1 day' where id=$1",[bundle]);
 await db.query("insert into storage.objects(bucket_id,name) values('loewenass-contract-documents',$1)",[customer+'/left.pdf']);await db.exec('set role service_role');
 await assert.rejects(db.query('select la_annual_database_v68($1,$2)',[j.id,j.lease_token]),/annual_files_remaining/);
 await assert.rejects(db.query('select la_annual_database_v68($1,$2)',[j.id,randomUUID()]),/annual_lease_invalid/);
});
run('V68 full transaction deletes only due customer proof; auth must be absent before success; mail clears transient identity',async t=>{
 const {db,request,bundle}=await setup68(t);await due(db);
 await db.query("select private.la_v35_write_event('deletion','foreign_test','Foreign proof',$1,$2,'customer_archive','foreign','{}',null)",[staff,other]);
 await assert.rejects(db.query('delete from la_operations_log_v35'),/unveraenderbar/);
 const j=await claim(db);assert.ok(j);
 assert.equal((await db.query('select la_annual_database_v68($1,$2) ok',[j.id,j.lease_token])).rows[0].ok,true);
 await db.exec('reset role');
 for(const [table,col,id] of [['la_deleted_customers_v61','customer_id',customer],['la_deletion_requests_v17','id',request],['la_offboarding_v47','id',bundle],['la_deletion_documentation_v52','request_id',request],['la_operations_log_v35','customer_id',customer]])assert.equal((await db.query(`select * from ${table} where ${col}=$1`,[id])).rows.length,0,table);
 assert.equal((await db.query('select * from la_operations_log_v35 where customer_id=$1',[other])).rows.length,1);
 assert.equal((await db.query("select * from la_annual_purge_mail_v68 where stage='purged'")).rows.length,0);
 await assert.rejects(db.query('delete from la_operations_log_v35'),/unveraenderbar/);
 await db.exec('set role service_role');await assert.rejects(db.query('select la_annual_complete_v68($1,$2)',[j.id,j.lease_token]),/annual_identity_remaining/);
 await db.exec('reset role');await db.query('delete from profiles where id=$1',[customer]);await db.query('delete from auth.users where id=$1',[customer]);await db.query("select private.la_v35_write_event('accounts','profiles_delete','Synthetic final profile event',null,$1::uuid,'account',$1::uuid::text,'{}',null)",[customer]);await db.exec('set role service_role');
 assert.equal((await db.query('select la_annual_complete_v68($1,$2) ok',[j.id,j.lease_token])).rows[0].ok,true);
 await db.exec('reset role');assert.equal((await db.query('select * from la_operations_log_v35 where customer_id=$1',[customer])).rows.length,0);await db.exec('set role service_role');
 const mails=(await db.query('select * from la_annual_mail_claim_v68()')).rows;assert.equal(mails.length,1);assert.equal(mails[0].stage,'purged');
 await db.query('select la_annual_mail_finish_v68($1,$2,$3,null)',[mails[0].id,mails[0].lease_token,'smtp-synthetic']);
 await db.exec('reset role');assert.equal((await db.query('select * from la_annual_purge_jobs_v68')).rows.length,0);assert.equal((await db.query('select * from la_annual_purge_mail_v68')).rows.length,0);
 assert.equal((await db.query('select * from private.la_annual_purge_gate_v68')).rows.length,0);
});
