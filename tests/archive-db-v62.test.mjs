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
run('V62 migration, staff save, version conflict and denied advisor access',async t=>{
 const f=await setup(t),{db}=f;
 await actor(db,staff);
 let a=(await db.query('select customer_id,version from la_deleted_customers_v61')).rows[0];assert.equal(a.version,1);
 assert.equal((await db.query("select la_archive_save_v62($1,1,'QA Archive','Short note',false,'') v",[customer])).rows[0].v,2);
 assert.equal((await db.query('select external_ref,note from la_deleted_customers_v61')).rows[0].note,'Short note');
 await assert.rejects(db.query("select la_archive_save_v62($1,1,'QA Archive','',false,'')",[customer]),/retention_changed/);
 await assert.rejects(db.query("select la_archive_save_v62($1,2,'QA Archive','',true,'')",[customer]),/archive_download_required/);
 for(const id of [customer,other,advisor]){await actor(db,id);assert.equal((await db.query('select customer_id from la_deleted_customers_v61')).rows.length,0);await assert.rejects(db.query("select la_archive_save_v62($1,2,'QA Archive','',false,'')",[customer]),/actor_not_authorized/);await assert.rejects(db.query("select la_archive_claim_v62('purge')"),/permission denied/);}
});

run('V62 documented handover queues only confirmed Backoffice; erasure is not enabled',async t=>{
 const f=await setup(t),{db}=f;await db.exec('reset role');
 await db.query("update la_deleted_customers_v61 set state='ready',zip_hash=repeat('a',64)");
 await db.query("select private.la_v35_write_event('deletion','archive_package_download_v62','Test download',$1,$2,'customer_archive','qa','{}',null)",[staff,customer]);
 await actor(db,staff);await db.query("select la_archive_save_v62($1,1,'QA archive','',true,'')",[customer]);
 await db.exec('reset role;set role service_role');
 await db.query('select la_archive_tick_v62()');await db.query('select la_archive_tick_v62()');
 const mail=(await db.query('select * from la_archive_mail_v62')).rows;assert.equal(mail.length,1);assert.equal(mail[0].to_email,'backoffice@loewenass.de');assert.equal(mail[0].stage,'handover');
 await assert.rejects(db.query("select * from la_archive_claim_v62('clear')"),/archive_erasure_not_enabled/);
 await assert.rejects(db.query("select * from la_archive_claim_v62('purge')"),/archive_erasure_not_enabled/);
 await db.exec('reset role');assert.ok((await db.query('select * from profiles where id=$1',[customer])).rows.length);
 assert.equal((await db.query('select deletion_enabled from la_deleted_customers_v61')).rows[0].deletion_enabled,false);
 await assert.rejects(db.query('delete from la_operations_log_v35'),/unveraenderbar/);
 await db.query('select la_retention_tick_v59()');
});
