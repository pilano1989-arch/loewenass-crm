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
run('V67 requires fresh explicit request, current staff role, download, reference, no hold and current version',async t=>{
 const {db}=await setup67(t);
 await db.exec('set role service_role');assert.equal((await db.query('select * from la_archive_claim_clear_v67()')).rows.length,0);
 for(const id of [customer,other,advisor]){await actor(db,id);await assert.rejects(db.query("select la_archive_request_clear_v67($1,1,'QA archive','',true)",[customer]),/actor_not_authorized/);}
 await actor(db,staff);await assert.rejects(db.query("select la_archive_request_clear_v67($1,1,'QA archive','',true)",[customer]),/archive_download_required/);
 await receipt(db);await actor(db,staff);
 await assert.rejects(db.query("select la_archive_request_clear_v67($1,1,'QA archive','',false)",[customer]),/archive_confirmation_required/);
 await assert.rejects(db.query("select la_archive_request_clear_v67($1,1,'','',true)",[customer]),/archive_confirmation_required/);
 await assert.rejects(db.query("select la_archive_request_clear_v67($1,0,'QA archive','',true)",[customer]),/retention_changed/);
 await db.exec('reset role');await db.query("update la_deleted_customers_v61 set hold_reason='Pending legal review'");await actor(db,staff);
 await assert.rejects(db.query("select la_archive_request_clear_v67($1,1,'QA archive','',true)",[customer]),/archive_on_hold/);
 await db.exec('reset role');await db.query("update la_deleted_customers_v61 set hold_reason=null");await actor(db,staff);
 assert.equal((await db.query("select la_archive_request_clear_v67($1,1,'QA archive','',true) v",[customer])).rows[0].v,2);
 await assert.rejects(db.query('select * from la_archive_claim_clear_v67($1)',[customer]),/permission denied/);
 await db.exec('reset role;set role service_role');const a=(await db.query('select * from la_archive_claim_clear_v67($1)',[customer])).rows[0];assert.equal(a.state,'checking');assert.equal(a.confirmed_by,staff);assert.ok(a.delete_requested_at);
 assert.equal((await db.query('select * from la_archive_claim_clear_v67($1)',[customer])).rows.length,0);
 await assert.rejects(db.query('select la_archive_finish_clear_v67($1,$2)',[customer,a.lease_token]),/archive_lease_invalid/);
});
run('V67 storage must be absent before completion; journals, identity and customer delivery remain; foreign dossier untouched',async t=>{
 const {db,bundle}=await setup67(t);await receipt(db);
 const contract=(await db.query("insert into contracts(customer_id,category,provider,product_name) values($1,'QA','QA','QA') returning id",[customer])).rows[0].id;
 const investment=(await db.query("insert into investment_accounts(customer_id,contract_id,title,goal_amount_cents) values($1,$2,'QA',100) returning id",[customer,contract])).rows[0].id;
 await db.query("insert into investment_snapshots(investment_id,value_date,value_cents,contributions_cents) values($1,current_date,100,100)",[investment]);
 await db.query("insert into private.la_payment_bases_v41 values($1)",[investment]);
 await db.query("insert into mandates(customer_id,template_id,status,customer_name_snapshot,customer_email_snapshot,confirms_maklerauftrag,confirms_maklervollmacht,confirms_datenschutz,signature_method,signed_at,signed_pdf_path,document_sha256,evidence_sha256) values($1,'77777777-7777-4777-8777-777777777777','signed','Synthetic','qa@example.invalid',true,true,true,'external',now(),$2,repeat('a',64),repeat('b',64))",[customer,'signed/'+customer+'/mandate.pdf']);
 await db.query("insert into la_customer_notes_v28 values($1,'Private QA note'),($2,'Foreign note')",[customer,other]);
 await db.query("insert into la_customer_master_data_v25 values($1),($2)",[customer,other]);
 await db.query("update la_offboarding_v47 set selection='{\"notes\":[{\"text\":\"QA private\"}],\"files\":[],\"formatVersion\":56}' where id=$1",[bundle]);
 await db.query("insert into storage.objects values('loewenass-contract-documents',$1),('loewenass-contract-documents',$2),('loewenass-offboarding',$3)",[customer+'/contract/doc.pdf',other+'/contract/doc.pdf',bundle+'.zip']);
 const before=(await db.query('select count(*)::int n from la_operations_log_v35')).rows[0].n;
 await actor(db,staff);await db.query("select la_archive_request_clear_v67($1,1,'QA archive','',true)",[customer]);
 await db.exec('reset role;set role service_role');const a=(await db.query('select * from la_archive_claim_clear_v67($1)',[customer])).rows[0];
 await assert.rejects(db.query("update la_customer_notes_v28 set note='changed' where customer_id=$1",[customer]),/archive_read_only/);
 await db.query("update la_deleted_customers_v61 set state='clearing' where customer_id=$1",[customer]);
 await assert.rejects(db.query('select la_archive_finish_clear_v67($1,$2)',[customer,a.lease_token]),/archive_files_remaining/);
 await db.exec('reset role');await db.query("delete from storage.objects where bucket_id='loewenass-contract-documents' and name=$1",[customer+'/contract/doc.pdf']);await db.exec('set role service_role');
 assert.equal((await db.query('select la_archive_finish_clear_v67($1,$2) ok',[customer,a.lease_token])).rows[0].ok,true);
 await db.exec('reset role');
 assert.equal((await db.query('select state from la_deleted_customers_v61')).rows[0].state,'minimal');
 assert.equal((await db.query('select * from la_customer_notes_v28 where customer_id=$1',[customer])).rows.length,0);
 assert.equal((await db.query('select note from la_customer_notes_v28 where customer_id=$1',[other])).rows[0].note,'Foreign note');
 assert.equal((await db.query('select * from profiles where id=$1',[customer])).rows.length,1);
 assert.equal((await db.query('select * from contracts where customer_id=$1',[customer])).rows.length,0);
 assert.equal((await db.query('select * from investment_snapshots where investment_id=$1',[investment])).rows.length,0);
 assert.equal((await db.query('select * from private.la_payment_bases_v41 where investment_id=$1',[investment])).rows.length,0);
 assert.equal((await db.query('select status from mandates where customer_id=$1',[customer])).rows[0].status,'signed');
 assert.equal((await db.query('select * from auth.users where id=$1',[customer])).rows.length,1);
 assert.equal((await db.query("select * from storage.objects where bucket_id='loewenass-offboarding'")).rows.length,1);
 assert.equal((await db.query('select selection from la_offboarding_v47 where id=$1',[bundle])).rows[0].selection.notes,undefined);
 assert.equal((await db.query('select count(*)::int n from la_operations_log_v35')).rows[0].n,before+2);
 await assert.rejects(db.query('delete from la_operations_log_v35'),/unveraenderbar/);
 await assert.rejects(db.query('delete from la_deletion_documentation_v52'),/unveraenderbar/);
});
