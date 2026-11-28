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
 return {db,request:req.id,bundle:b.id,today};
}
const add=async(db,request,options={})=>{
 const o={id:randomUUID(),stage:'general',outcome:'information',note:'Synthetischer nachvollziehbarer Prüfvermerk.',next:null,due:null,corrects:null,reason:null,...options};
 return (await db.query('select la_add_deletion_doc_v52($1,$2,$3,$4,$5,$6,$7,$8,$9) as id',[request,o.id,o.stage,o.outcome,o.note,o.next,o.due,o.corrects,o.reason])).rows[0].id;
};
const run=(name,fn)=>test(name,{skip:!modulePath},fn);
run('documentation is restricted to active Backoffice/Admin, including private RPC, RLS and direct writes',async t=>{
 const {db,request}=await setup(t);
 for(const id of [customer,other,advisor]){await actor(db,id);assert.equal((await db.query('select * from la_deletion_documentation_v52')).rows.length,0);await assert.rejects(add(db,request),/actor_not_authorized/);await assert.rejects(db.query('select la_deletion_doc_context_v52($1)',[request]),/actor_not_authorized/);}
 await actor(db,customer,'anon');await assert.rejects(add(db,request),/permission denied/);
 await db.exec(`reset role;update profiles set is_active=false where id='${staff}'`);await actor(db,staff);await assert.rejects(add(db,request),/actor_not_authorized/);assert.equal((await db.query('select * from la_deletion_documentation_v52')).rows.length,0);
 await actor(db,admin);await assert.rejects(add(db,request),/admin_exception_reason_required/);await add(db,request,{reason:'Vertretung des Backoffice während Abwesenheit.'});
 await assert.rejects(db.exec('insert into la_deletion_documentation_v52(id) values(gen_random_uuid())'),/permission denied/);
 await actor(db,advisor);await assert.rejects(db.query('select private.la_add_deletion_doc_v52($1,$2,$3,$4,$5)',[request,randomUUID(),'general','information','Testvermerk ausreichend lang']),/actor_not_authorized/);
});
run('manual notes capture the real actor, are append-only and idempotent with exactly one matching audit record',async t=>{
 const {db,request}=await setup(t);await actor(db,staff);const id=randomUUID();await add(db,request,{id});assert.equal(await add(db,request,{id}),id);await assert.rejects(add(db,request,{id,note:'Anderer Inhalt für denselben Speicherauftrag.'}),/documentation_conflict/);
 const entry=(await db.query('select * from la_deletion_documentation_v52 where id=$1',[id])).rows[0];assert.equal(entry.actor_id,staff);assert.equal(entry.actor_role,'backoffice');assert.equal(entry.source,'manual');assert.ok(entry.occurred_at);
 await db.exec('reset role');assert.equal((await db.query('select count(*)::int n from la_operations_log_v35 where subject_id=$1',[id])).rows[0].n,1);
 for(const statement of ["update la_deletion_documentation_v52 set note='Changed test note'",'delete from la_deletion_documentation_v52','truncate la_deletion_documentation_v52'])await assert.rejects(db.exec(statement),/unveraenderbar/);
});
run('open tasks require dated next steps; corrections preserve originals and only reference the same request and stage',async t=>{
 const {db,request,today}=await setup(t);await actor(db,staff);
 await assert.rejects(add(db,request,{outcome:'open'}),/follow_up_required/);
 await assert.rejects(add(db,request,{outcome:'open',next:'Nachweis erneut prüfen',due:'2000-01-01'}),/invalid_follow_up_date/);
 const id=await add(db,request,{stage:'identity',outcome:'open',next:'Nachweis erneut prüfen',due:today});
 await assert.rejects(add(db,request,{stage:'scope',corrects:id}),/invalid_correction/);
 const fixed=await add(db,request,{stage:'identity',outcome:'checked',corrects:id,note:'Berichtigung: Berechtigung wurde mit Referenz QA geprüft.'});
 const ctx=(await db.query('select la_deletion_doc_context_v52($1) as data',[request])).rows[0].data;assert.equal(ctx.stages.find(s=>s.stage==='identity').id,fixed);
 assert.equal((await db.query('select outcome from la_deletion_documentation_v52 where id=$1',[id])).rows[0].outcome,'open');
 await db.exec('reset role');await actor(db,other);const second=await requestDeletion(db);await actor(db,staff);await assert.rejects(add(db,second.id,{stage:'identity',corrects:id}),/invalid_correction/);
});
run('baseline is honest; automatic events capture selected changes without codes or tokens',async t=>{
 const {db,request,bundle}=await setup(t);
 const baseline=(await db.query("select * from la_deletion_documentation_v52 where request_id=$1 and source='baseline'",[request])).rows[0];assert.match(baseline.note,/keine nachträglich bestätigte Prüfung/);assert.equal(baseline.actor_role,'system');
 await db.query("update la_offboarding_v47 set customer_mail_at=now(),code_hash='NEVER_LOG_THIS',token_hash='NEVER_LOG_THIS' where id=$1",[bundle]);
 await db.query("insert into la_offboarding_events_v47(bundle_id,event,actor_id) values($1,'customer_mail_accepted',$2)",[bundle,staff]);
 const rows=(await db.query("select * from la_deletion_documentation_v52 where request_id=$1 and source='system'",[request])).rows;
 assert.ok(rows.some(r=>r.evidence.event==='customer_mail_accepted'&&r.actor_id===staff));assert.ok(!JSON.stringify(rows).includes('NEVER_LOG_THIS'));
 await actor(db,staff);await assert.rejects(add(db,request,{corrects:baseline.id}),/invalid_correction/);
});
run('journal failure rolls back both manual and automatic documentation changes',async t=>{
 const {db,request,bundle}=await setup(t);
 await db.exec("create function private.qa_fail_audit() returns trigger language plpgsql as $$begin raise exception 'audit_unavailable';end;$$;create trigger qa_fail before insert on la_operations_log_v35 for each row execute function private.qa_fail_audit();");
 await actor(db,staff);await assert.rejects(add(db,request),/audit_unavailable/);
 assert.equal((await db.query("select count(*)::int n from la_deletion_documentation_v52 where source='manual'")).rows[0].n,0);
 await db.exec('reset role');await assert.rejects(db.query("update la_offboarding_v47 set retention_note='Must roll back this change' where id=$1",[bundle]),/audit_unavailable/);
 assert.equal((await db.query('select retention_note from la_offboarding_v47 where id=$1',[bundle])).rows[0].retention_note,'Einzelprüfung erforderlich');
});
run('closure is transactionally blocked until all five latest checks and a current retention follow-up exist',async t=>{
 const {db,request,bundle,today}=await setup(t);await db.exec('grant select,update on profiles to service_role;grant all on la_deletion_requests_v17 to service_role;set role service_role');
 await assert.rejects(db.query('select la_offboarding_close_v47($1,$2)',[bundle,staff]),/closure_documentation_incomplete/);
 assert.equal((await db.query('select is_active from profiles where id=$1',[customer])).rows[0].is_active,true);
 await actor(db,staff);for(const stage of ['identity','scope','export','recipients','retention'])await add(db,request,{stage,outcome:'checked'});
 await db.exec('reset role;set role service_role');await assert.rejects(db.query('select la_offboarding_close_v47($1,$2)',[bundle,staff]),/retention_documentation_follow_up_required/);
 await actor(db,staff);await add(db,request,{stage:'retention',outcome:'checked',next:'Aufbewahrung anhand der Vorgangsreferenz erneut prüfen',due:today});
 await db.exec('reset role;set role service_role');assert.equal((await db.query('select la_offboarding_close_v47($1,$2) as ok',[bundle,staff])).rows[0].ok,true);
 assert.equal((await db.query('select is_active from profiles where id=$1',[customer])).rows[0].is_active,false);
 assert.equal((await db.query('select is_active from profiles where id=$1',[other])).rows[0].is_active,true);
});
