import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {fixture,actor,customer,other,admin,staff,advisor,modulePath,extract} from './helpers/lifecycle-db.mjs';
const migration=await readFile(new URL('../supabase/migrations/20261013200855_customer_access_deletion_v51.sql',import.meta.url),'utf8');
const audit=await readFile(new URL('../supabase/LoewenAss_V35_Betriebstagebuch.sql',import.meta.url),'utf8');
async function setup(t){
 const db=await fixture(t);
 await db.exec(`alter table auth.users add column email text;
 insert into auth.users(id) select id from profiles where id not in(select id from auth.users);
 update auth.users u set email=p.email from profiles p where p.id=u.id;
 alter table profiles add foreign key(id) references auth.users(id) on delete cascade;
 alter table la_customer_advisors_v28 add foreign key(customer_id) references profiles(id) on delete cascade;
 create table auth.sessions(id uuid primary key default gen_random_uuid(),user_id uuid references auth.users(id) on delete cascade);
 create table auth.refresh_tokens(id bigint generated always as identity,user_id text);
 create schema if not exists storage;
 create table storage.objects(owner uuid,owner_id text,name text);
 create table storage.buckets(owner uuid,owner_id text);
 create table storage.s3_multipart_uploads(owner_id text,key text);`);
 await db.exec(audit.slice(audit.indexOf('create table if not exists public.la_operations_log_v35'),audit.indexOf('-- Einzige interne Schreibfunktion.')));
 await db.exec(extract(audit,'private.la_v35_write_event'));
 await db.exec(migration);
 return db;
}
const rpc=async(db,action='inspect',id=customer,email=id+'@example.test',reason='Synthetic QA cleanup')=>(await db.query('select la_manage_customer_deletion_v51($1,$2,$3,$4) as result',[id,action,email,reason])).rows[0].result;
const run=(name,fn)=>test(name,{skip:!modulePath},fn);

run('anonymous, customer, advisor and inactive staff cannot inspect or delete; private entry is guarded too',async t=>{
 const db=await setup(t);
 for(const [id,role] of [[customer,'anon'],[customer,'authenticated'],[advisor,'authenticated']]){
  await actor(db,id,role);
  for(const action of ['inspect','delete_empty','start_offboarding']) await assert.rejects(rpc(db,action),/permission denied|actor_not_authorized/);
 }
 await actor(db,advisor);
 await assert.rejects(db.query('select private.la_manage_customer_deletion_v51($1,$2)',[customer,'delete_empty']),/actor_not_authorized/);
 await db.exec(`reset role;update profiles set is_active=false where id='${staff}'`);
 await actor(db,staff);await assert.rejects(rpc(db),/actor_not_authorized/);
});

run('admin and backoffice can remove only a confirmed empty customer; sessions and dependent access rows are removed with an immutable audit record',async t=>{
 const db=await setup(t);
 for(const [staffId,target] of [[admin,customer],[staff,other]]){
  await db.exec('reset role');
  await db.query('insert into auth.sessions(user_id) values($1)',[target]);
  await db.query('insert into auth.refresh_tokens(user_id) values($1)',[target]);
  await actor(db,staffId);
  assert.equal((await rpc(db,'inspect',target)).canDeleteEmpty,true);
  assert.equal((await rpc(db,'delete_empty',target)).status,'deleted');
  await db.exec('reset role');
  for(const [table,column] of [['auth.users','id'],['profiles','id'],['auth.sessions','user_id'],['auth.refresh_tokens','user_id'],['la_customer_advisors_v28','customer_id']])assert.equal((await db.query(`select count(*)::int n from ${table} where ${column}=$1`,[target])).rows[0].n,0);
  const log=(await db.query("select actor_id,customer_id,details from la_operations_log_v35 where event_type='customer_account_deleted_v51' and customer_id=$1",[target])).rows[0];
  assert.equal(log.actor_id,staffId);assert.equal(log.customer_id,target);assert.equal(log.details,'Synthetic QA cleanup');
 }
 await assert.rejects(db.exec('delete from la_operations_log_v35'),/unveraenderbar/);
 assert.equal((await db.query("select count(*)::int n from profiles where role in ('admin','backoffice','advisor')")).rows[0].n,3);
});

run('wrong email, missing reason, staff targets, staff-access collisions and unknown actions fail closed',async t=>{
 const db=await setup(t);await actor(db,admin);
 await assert.rejects(rpc(db,'delete_empty',customer,'wrong@example.test'),/email_confirmation_required/);
 await assert.rejects(rpc(db,'delete_empty',customer,customer+'@example.test','short'),/reason_required/);
 await assert.rejects(rpc(db,'delete_empty',staff),/customer_not_eligible/);
 await assert.rejects(rpc(db,'delete_empty',admin),/customer_not_eligible/);
 await assert.rejects(rpc(db,'unknown'),/invalid_action/);
 await db.exec(`reset role;insert into staff_access(email,role,is_active) values('${customer}@example.test','advisor',true)`);
 await actor(db,admin);await assert.rejects(rpc(db),/customer_not_eligible/);
});

run('customer data added after inspection prevents deletion; staff initiation preserves it and records real actor without inventing customer consent',async t=>{
 const db=await setup(t);await actor(db,staff);assert.equal((await rpc(db)).canDeleteEmpty,true);
 await db.exec(`reset role;create table public.future_customer_data(customer_id uuid,note text);insert into future_customer_data values('${customer}','Synthetic');`);
 await actor(db,staff);await assert.rejects(rpc(db,'delete_empty'),/offboarding_required/);
 const request=await rpc(db,'start_offboarding');assert.equal(request.status,'approved');
 assert.equal((await rpc(db,'start_offboarding')).requestId,request.requestId);
 await db.exec('reset role');
 const row=(await db.query('select * from la_deletion_requests_v17 where id=$1',[request.requestId])).rows[0];
 assert.equal(row.staff_initiated_by,staff);assert.equal(row.reviewed_by,staff);
 assert.equal(row.customer_confirmed_app_deletion,false);assert.equal(row.customer_confirmed_mandate_cancel,false);
 assert.equal(row.request_type,'app_only');
 assert.equal((await db.query('select count(*)::int n from future_customer_data')).rows[0].n,1);
 assert.equal((await db.query("select count(*)::int n from la_operations_log_v35 where event_type='customer_deletion_started_v51'")).rows[0].n,1);
});

run('storage ownership, storage paths and pending uploads prevent empty-account deletion',async t=>{
 const db=await setup(t);
 for(const statement of [
  `insert into storage.objects(owner,name) values('${customer}','unrelated.pdf')`,
  `insert into storage.objects(name) values('signed/${customer}/file.pdf')`,
  `insert into storage.s3_multipart_uploads(owner_id,key) values('${customer}','pending')`,
  `insert into storage.buckets(owner_id) values('${customer}')`
 ]){
  await db.exec('reset role;'+statement);await actor(db,admin);
  assert.equal((await rpc(db)).canDeleteEmpty,false);await assert.rejects(rpc(db,'delete_empty'),/offboarding_required/);
  await db.exec('reset role;truncate storage.objects,storage.s3_multipart_uploads,storage.buckets');
 }
});

run('audit failure rolls back the Auth deletion and session revocation',async t=>{
 const db=await setup(t);
 await db.exec(`insert into auth.sessions(user_id) values('${customer}');
 create function private.qa_fail_audit() returns trigger language plpgsql as $$begin raise exception 'audit_unavailable';end;$$;
 create trigger qa_fail before insert on la_operations_log_v35 for each row execute function private.qa_fail_audit();`);
 await actor(db,admin);await assert.rejects(rpc(db,'delete_empty'),/audit_unavailable/);
 await db.exec('reset role');
 assert.equal((await db.query('select count(*)::int n from auth.users where id=$1',[customer])).rows[0].n,1);
 assert.equal((await db.query('select count(*)::int n from profiles where id=$1',[customer])).rows[0].n,1);
 assert.equal((await db.query('select count(*)::int n from auth.sessions where user_id=$1',[customer])).rows[0].n,1);
});
