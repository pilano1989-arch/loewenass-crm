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
async function setup(t){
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
 return {db,request:req.id,bundle:b.id,today};
}

const run=(name,fn)=>test(name,{skip:!modulePath},fn);
const schedule=async(db,id,who=staff)=> (await db.query('select la_schedule_offboarding_v57($1,$2,true) due',[id,who])).rows[0].due;
const claim=async db=>(await db.query('select * from la_claim_offboarding_v57()')).rows[0];
async function notice(db,id){const c=await claim(db);await db.query('select la_notice_offboarding_v57($1,$2,$3)',[id,c.lease_token,'synthetic-mail']);return c;}
async function age(db,id){await db.query("update la_offboarding_v47 set close_due_at=now()-interval '1 second',close_next_attempt_at=now()-interval '1 second',released_at=now()-interval '25 hours',close_notice_mail_at=now()-interval '25 hours' where id=$1",[id]);}
run('schedule immediately, idempotent deadline, no deactivation before successful notice plus 24h',async t=>{
 const {db,bundle}=await setup(t);const due=await schedule(db,bundle);assert.equal(String(await schedule(db,bundle)),String(due));
 assert.equal((await db.query('select is_active from profiles where id=$1',[customer])).rows[0].is_active,true);
 const c=await claim(db);assert.ok(c);assert.equal(await claim(db),undefined);
 await assert.rejects(db.query('select la_execute_offboarding_v57($1,$2)',[bundle,c.lease_token]),/closure_not_due/);
 await db.query('select la_notice_offboarding_v57($1,$2,$3)',[bundle,c.lease_token,'synthetic-mail']);assert.equal(await claim(db),undefined);
 assert.equal((await db.query("select close_due_at>=close_notice_mail_at+interval '24 hours' ok from la_offboarding_v47 where id=$1",[bundle])).rows[0].ok,true);
 await age(db,bundle);const ready=await claim(db);await db.query('select la_execute_offboarding_v57($1,$2)',[bundle,ready.lease_token]);
 assert.equal((await db.query('select is_active from profiles where id=$1',[customer])).rows[0].is_active,false);
 await assert.rejects(db.query('select la_finish_offboarding_v57($1,$2)',[bundle,ready.lease_token]),/closure_not_completed/);
 await db.query('update la_offboarding_v47 set closure_mail_at=now() where id=$1',[bundle]);
 assert.equal((await db.query('select la_finish_offboarding_v57($1,$2) ok',[bundle,ready.lease_token])).rows[0].ok,true);
 assert.equal((await db.query('select la_finish_offboarding_v57($1,$2) ok',[bundle,ready.lease_token])).rows[0].ok,false);
 assert.equal((await db.query("select count(*)::int n from la_system_notifications_v30 where event_key='scheduled_closure_completed'")).rows[0].n,1);
});
run('only active admin/backoffice can schedule; browser cannot call service RPC; customer deadline is isolated',async t=>{
 const {db,bundle}=await setup(t);await assert.rejects(schedule(db,bundle,customer),/actor_not_authorized/);await assert.rejects(schedule(db,bundle,advisor),/actor_not_authorized/);
 await schedule(db,bundle);await notice(db,bundle);
 await actor(db,staff);await assert.rejects(schedule(db,bundle),/permission denied/);
 await actor(db,customer);assert.ok((await db.query('select la_my_offboarding_status_v57() s')).rows[0].s.due_at);
 await actor(db,other);assert.equal((await db.query('select la_my_offboarding_status_v57() s')).rows[0].s,null);
 await db.exec('reset role');await db.query('update profiles set is_active=false where id=$1',[staff]);await age(db,bundle);const c=await claim(db);
 await assert.rejects(db.query('select la_execute_offboarding_v57($1,$2)',[bundle,c.lease_token]),/actor_not_authorized/);
});
run('failed notice blocks closure, bounded retry and abandoned leases recover without duplicate claims',async t=>{
 const {db,bundle}=await setup(t);await schedule(db,bundle);let c=await claim(db);
 await db.query("update la_offboarding_v47 set close_lease_until=now()-interval '1 minute' where id=$1",[bundle]);const replacement=await claim(db);assert.notEqual(c.lease_token,replacement.lease_token);
 assert.equal((await db.query("select la_finish_offboarding_v57($1,$2,'smtp_connection_failed',true) ok",[bundle,c.lease_token])).rows[0].ok,false);
 await db.query("select la_finish_offboarding_v57($1,$2,'mail_result_uncertain',false)",[bundle,replacement.lease_token]);
 assert.equal((await db.query('select close_state from la_offboarding_v47 where id=$1',[bundle])).rows[0].close_state,'blocked');assert.equal(await claim(db),undefined);
 assert.equal((await db.query('select is_active from profiles where id=$1',[customer])).rows[0].is_active,true);
});
run('changed package, missing delivery and audit write failure fail closed',async t=>{
 const {db,bundle}=await setup(t);await db.query('update la_offboarding_v47 set advisor_mail_at=null where id=$1',[bundle]);await assert.rejects(schedule(db,bundle),/closure_not_ready/);
 await db.query('update la_offboarding_v47 set advisor_mail_at=now() where id=$1',[bundle]);
 await db.exec("create function private.qa_fail_v57() returns trigger language plpgsql as $$begin raise exception 'audit_unavailable';end;$$;create trigger qa_fail_v57 before insert on la_operations_log_v35 for each row execute function private.qa_fail_v57();");await assert.rejects(schedule(db,bundle),/audit_unavailable/);
 assert.equal((await db.query('select close_requested_at from la_offboarding_v47 where id=$1',[bundle])).rows[0].close_requested_at,null);
 await db.exec('drop trigger qa_fail_v57 on la_operations_log_v35');await schedule(db,bundle);await notice(db,bundle);await age(db,bundle);
 await db.query("update la_offboarding_v47 set bundle_hash=repeat('b',64) where id=$1",[bundle]);const c=await claim(db);await assert.rejects(db.query('select la_execute_offboarding_v57($1,$2)',[bundle,c.lease_token]),/closure_package_changed/);
});

run('a forged earlier due time never bypasses 24 hours from customer notice; cancelled request cannot execute',async t=>{
 const {db,bundle,request}=await setup(t);await schedule(db,bundle);await notice(db,bundle);
 await db.query("update la_offboarding_v47 set close_due_at=now()-interval '1 second',close_next_attempt_at=now()-interval '1 second',released_at=now()-interval '25 hours' where id=$1",[bundle]);
 const c=await claim(db);await assert.rejects(db.query('select la_execute_offboarding_v57($1,$2)',[bundle,c.lease_token]),/closure_not_due/);
 await db.query("update la_offboarding_v47 set close_notice_mail_at=now()-interval '25 hours' where id=$1",[bundle]);
 await db.query("update la_deletion_requests_v17 set status='cancelled' where id=$1",[request]);
 await assert.rejects(db.query('select la_execute_offboarding_v57($1,$2)',[bundle,c.lease_token]),/closure_not_ready/);
 assert.equal((await db.query('select is_active from profiles where id=$1',[customer])).rows[0].is_active,true);
});
