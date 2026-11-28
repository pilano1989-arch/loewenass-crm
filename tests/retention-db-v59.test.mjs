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
 await db.exec(await read('migrations/20261014112634_retention_workflow_v59.sql'));
 await db.query('select la_retention_tick_v59()');
 const task=(await db.query('select * from la_retention_tasks_v59')).rows[0];
 return {db,request:req.id,bundle:b.id,today,task};
}
const run=(name,fn)=>test(name,{skip:!modulePath},fn);
const invoke=async(db,t,action,data={},operation=randomUUID())=>(await db.query('select la_retention_manage_v59($1,$2,$3,$4,$5) id',[action,t.id,operation,t.version,data])).rows[0].id;
const plan=(today)=>({category:'Vertragsunterlagen - synthetischer Test',legalBasis:'Geprüfter Testzweck und Fristbeginn dokumentiert.',locations:'Testserver, App, Arbeitskopien und Sicherungen',kind:'review',dueOn:today,retainUntil:'',ownerId:staff,note:'Prüfung anhand der Testfallvorgaben abgeschlossen.'});
run('seed is idempotent, historical review date is not treated as deletion, notices exclude advisors/customers',async t=>{
 const {db,task}=await setup(t);assert.equal(task.kind,'review');assert.equal(task.retain_until,null);
 await db.query('select la_retention_tick_v59()');assert.equal((await db.query('select count(*)::int n from la_retention_tasks_v59')).rows[0].n,1);
 for(const id of [customer,other,advisor]){await actor(db,id);assert.equal((await db.query('select * from la_retention_tasks_v59')).rows.length,0);assert.equal((await db.query('select * from la_retention_history_v59')).rows.length,0);assert.equal((await db.query('select * from la_retention_notices_v59')).rows.length,0);await assert.rejects(invoke(db,task,'plan',plan(task.due_on)),/actor_not_authorized/);await assert.rejects(db.query('select la_retention_tick_v59()'),/permission denied/);}
 await actor(db,staff);assert.equal((await db.query('select * from la_retention_tasks_v59')).rows.length,1);await assert.rejects(db.query("update la_retention_tasks_v59 set state='completed'"),/permission denied/);
});
run('plan requires scope, real owner and legal basis; retained records cannot be confirmed early',async t=>{
 const {db,task,today}=await setup(t);await actor(db,staff);
 await assert.rejects(invoke(db,task,'plan',{...plan(today),ownerId:customer}),/retention_owner_required/);
 await assert.rejects(invoke(db,task,'plan',{...plan(today),legalBasis:''}),/retention_plan_incomplete/);
 await assert.rejects(invoke(db,task,'plan',{...plan(today),kind:'delete',retainUntil:today}),/retention_end_invalid/);
 await invoke(db,task,'plan',plan(today));const updated=(await db.query('select * from la_retention_tasks_v59')).rows[0];
 await assert.rejects(invoke(db,updated,'complete',{dataDeleted:true,documentsDeleted:true,note:'Nicht fällige Bestätigung muss abgewiesen werden.'}),/deletion_not_due/);
 await assert.rejects(invoke(db,task,'plan',plan(today)),/retention_changed/);
});
run('archive and deletion attestations bind actual actor and immutable journal; retries do not duplicate',async t=>{
 const {db,task}=await setup(t);await actor(db,staff);
 const today=(await db.query("select (now() at time zone 'Europe/Berlin')::date::text d")).rows[0].d;
 const yesterday=(await db.query("select ((now() at time zone 'Europe/Berlin')::date-1)::text d")).rows[0].d;
 await invoke(db,task,'plan',{...plan(today),kind:'delete',retainUntil:yesterday});let row=(await db.query('select * from la_retention_tasks_v59')).rows[0];
 await invoke(db,row,'archive',{confirmed:true,archiveRef:'Testserver/QA-ONLY',note:'Testkopie vollständig, lesbar und berechtigt abgelegt.'});row=(await db.query('select * from la_retention_tasks_v59')).rows[0];assert.equal(row.archived_by,staff);
 await assert.rejects(invoke(db,row,'complete',{dataDeleted:true,documentsDeleted:false,note:'Dokumente noch offen.'}),/deletion_confirmation_required/);
 const op=randomUUID(),data={dataDeleted:true,documentsDeleted:true,note:'QA: Daten, Dokumente und Testkopien kontrolliert entfernt.',actorName:'FORGED'};
 await invoke(db,row,'complete',data,op);await invoke(db,row,'complete',data,op);const done=(await db.query('select * from la_retention_tasks_v59')).rows[0];assert.equal(done.completed_by,staff);assert.equal(done.completed_name,'Synthetic Test');assert.equal(done.state,'completed');
 assert.equal((await db.query('select count(*)::int n from la_retention_history_v59 where operation_id=$1',[op])).rows[0].n,1);
 await assert.rejects(db.query("delete from la_retention_history_v59"),/permission denied/);
 await db.exec('reset role');await assert.rejects(db.query("update la_retention_history_v59 set note='Tampered'"),/unver|immutable|not permitted|append|operation.*not|journal/i);
 assert.ok((await db.query("select count(*)::int n from la_operations_log_v35 where event_type='retention_complete_v59'")).rows[0].n>=1);
});
run('holds stop completion and need bounded follow-up; inactive staff denied',async t=>{
 const {db,task,today}=await setup(t);await actor(db,admin);await invoke(db,task,'hold',{dueOn:today,note:'Test: Sicherungskopien bleiben bis zur geprüften Bereinigung.'});let row=(await db.query('select * from la_retention_tasks_v59')).rows[0];assert.equal(row.state,'hold');assert.equal(row.kind,'review');await assert.rejects(invoke(db,row,'complete',{dataDeleted:true,documentsDeleted:true,note:'Darf nicht abgeschlossen werden.'}),/deletion_not_due/);
 await db.exec('reset role');await db.query('update profiles set is_active=false where id=$1',[staff]);await actor(db,staff);await assert.rejects(invoke(db,row,'plan',plan(today)),/actor_not_authorized/);
});
run('mail claim is leased, recipient fixed to confirmed Backoffice and ambiguous outcome blocks retries',async t=>{
 const {db}=await setup(t);await db.exec('reset role;set role service_role');
 const first=(await db.query('select * from la_retention_claim_v59()')).rows;assert.ok(first.length);assert.equal(first[0].to_email,'backoffice@loewenass.de');assert.equal((await db.query('select * from la_retention_claim_v59()')).rows.length,0);
 const n=first[0];assert.equal((await db.query('select la_retention_finish_v59($1,$2,null,$3) ok',[n.id,randomUUID(),'mail_result_uncertain'])).rows[0].ok,false);
 assert.equal((await db.query('select la_retention_finish_v59($1,$2,null,$3) ok',[n.id,n.lease_token,'mail_result_uncertain'])).rows[0].ok,true);
 assert.equal((await db.query('select state from la_retention_notices_v59 where id=$1',[n.id])).rows[0].state,'blocked');
});
