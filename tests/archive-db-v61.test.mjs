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

async function setup(t){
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
run('only completed customers move to archive; sessions and both advisor assignments are removed atomically',async t=>{
 const f=await setup(t),{db}=f;
 assert.equal((await db.query('select * from la_deleted_customers_v61')).rows.length,0);
 await close(f);
 const a=(await db.query('select * from la_deleted_customers_v61')).rows[0];assert.equal(a.customer_id,customer);assert.equal(a.request_id,f.request);
 const p=(await db.query('select * from profiles where id=$1',[customer])).rows[0];assert.equal(p.is_active,false);assert.ok(p.archived_at);assert.equal(p.advisor_id,null);
 assert.equal((await db.query('select * from la_customer_advisors_v28 where customer_id=$1',[customer])).rows.length,0);
 assert.equal((await db.query('select * from auth.sessions')).rows.length,0);assert.equal((await db.query('select * from auth.refresh_tokens')).rows.length,0);
 const expected=(await db.query("select ((archived_at at time zone 'Europe/Berlin')::date+interval '1 year')::date::text d from la_deleted_customers_v61")).rows[0].d;assert.equal(new Date(a.review_due_on).toISOString().slice(0,10),expected);
 await close(f);assert.equal((await db.query('select * from la_deleted_customers_v61')).rows.length,1);
});
run('stale advisor and customer credentials cannot read archive, chat or notifications, staff can',async t=>{
 const f=await setup(t),{db}=f;
 await actor(db,customer);await db.query('insert into la_chat_messages_v30(customer_id,body) values($1,$2)',[customer,'Synthetic archived message']);
 await actor(db,advisor);assert.equal((await db.query('select * from la_chat_messages_v30 where customer_id=$1',[customer])).rows.length,1);
 await close(f);
 for(const id of [customer,other,advisor]){await actor(db,id);assert.equal((await db.query('select * from la_deleted_customers_v61')).rows.length,0);assert.equal((await db.query('select * from la_chat_messages_v30 where customer_id=$1',[customer])).rows.length,0);assert.equal((await db.query('select * from la_chat_threads_v30() where customer_id=$1',[customer])).rows.length,0);assert.equal((await db.query('select * from la_system_notifications_v30 where customer_id=$1',[customer])).rows.length,0);await assert.rejects(db.query('insert into la_chat_messages_v30(customer_id,body) values($1,$2)',[customer,'Forbidden']),/Keine Berechtigung/);}
 await actor(db,customer);assert.equal((await db.query('select id from profiles where id=$1',[customer])).rows.length,0);
 for(const id of [admin,staff]){await actor(db,id);assert.equal((await db.query('select * from la_deleted_customers_v61')).rows.length,1);assert.equal((await db.query('select * from la_chat_messages_v30 where customer_id=$1',[customer])).rows.length,1);}
});
run('archive cannot be reactivated/reassigned through a stale UI or forged direct write',async t=>{
 const f=await setup(t),{db}=f;await close(f);await db.exec('reset role');
 await assert.rejects(db.query('update profiles set is_active=true where id=$1',[customer]),/customer_archived/);
 await assert.rejects(db.query('update profiles set advisor_id=$1 where id=$2',[advisor,customer]),/customer_archived/);
 await assert.rejects(db.query('update profiles set archived_at=null where id=$1',[customer]),/customer_archived/);
 await assert.rejects(db.query('insert into la_customer_advisors_v28(customer_id,advisor_email) values($1,$2)',[customer,'advisor@example.test']),/customer_archived/);
 await actor(db,advisor);await assert.rejects(db.query('select private.la_archive_customer_v61($1,$2)',[customer,f.request]),/permission denied/);
});
run('one-year archive review preserves earlier promised date and stops new server-storage instructions',async t=>{
 const f=await setup(t),{db}=f;await close(f);await db.exec('reset role;set role service_role');await db.query('select la_retention_tick_v59()');await db.query('select la_retention_tick_v59()');
 const tasks=(await db.query("select * from la_retention_tasks_v59 where source_key like 'app-archive:%'")).rows;assert.equal(tasks.length,1);assert.equal(tasks[0].kind,'review');assert.equal(tasks[0].retain_until,null);assert.equal(new Date(tasks[0].due_on).toISOString().slice(0,10),(await db.query("select (now() at time zone 'Europe/Berlin')::date::text d")).rows[0].d);
 const pending=(await db.query("select * from la_retention_notices_v59 where state='pending'")).rows;assert.ok(pending.some(n=>n.stage==='app-archived'&&n.template_version===61));assert.ok(!pending.some(n=>['archive','archive-expiry'].includes(n.stage)));
});
