import test from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs/promises';
import {setupManagementDb} from './helpers/management-db.mjs';
import {addressProofFile,addressText} from '../app/crm-address-change-model.mjs';
const modulePath=process.env.LOEWENASS_PGLITE_MODULE,migration=await fs.readFile(new URL('../supabase/migrations/20261123080719_address_change_confirmation_v165.sql',import.meta.url),'utf8');
test('proofs accept real PDFs, screenshots and mail, reject misleading or oversized files',async()=>{
 const f=(name,text)=>new File([text],name);assert.equal(await addressProofFile(f('Mail.eml','From: a@example.invalid\r\nSubject: Change\r\n\r\nMail')),'message/rfc822');assert.equal(await addressProofFile(f('Proof.pdf','%PDF-1.7\n')),'application/pdf');assert.equal(await addressProofFile(new File([new Uint8Array([137,80,78,71,13,10,26,10])],'Shot.png')),'image/png');assert.equal(await addressProofFile(new File([new Uint8Array([255,216,255])],'Shot.jpg')),'image/jpeg');
 for(const bad of [f('bad.pdf','<html>bad</html>'),f('bad.eml','not a mail'),f('../Proof.pdf','%PDF-1.7'),f('bad.svg','<svg/>'),new File([new Uint8Array(10485761)],'huge.pdf')])await assert.rejects(()=>addressProofFile(bad));assert.equal(addressText({street:'Testweg',house_number:'2',postal_code:'50667',city:'Köln'}),'Testweg 2\n50667 Köln');
});
test('address change receipts reuse notifications, keep work in Asana and enforce secure, version-bound evidence',{skip:!modulePath},async t=>{
 const {db,actor,audit}=await setupManagementDb(t,modulePath),customer='00000000-0000-4000-8000-000000000004';
 await db.exec(`create table public.la_customer_master_data_v25(customer_id uuid primary key references profiles(id),street text,house_number text,postal_code text,city text,phone text,goals text[] default '{}',created_at timestamptz default now(),updated_at timestamptz default now());
 create table public.la_system_notifications_v30(id uuid primary key default gen_random_uuid(),customer_id uuid,event_key text,event_label text,entity_type text,entity_id uuid,actor_id uuid,created_at timestamptz default clock_timestamp());
 create function private.la_archive_clear_files_v67(uuid,uuid) returns jsonb language plpgsql security definer set search_path='' as $$begin if $2 is null then raise exception 'archive_lease_invalid';end if;return '[]'::jsonb;end$$;
 grant select,insert on storage.objects to authenticated;grant select,insert,update on la_customer_master_data_v25 to authenticated;
 `);
 const session=await fs.readFile(new URL('../supabase/migrations/20261115163416_team_customer_access_and_workdesk_v132.sql',import.meta.url),'utf8');await db.exec(session.slice(session.indexOf('CREATE FUNCTION private.la_crm_session_open_v132'),session.indexOf('CREATE FUNCTION private.la_team_advisor_access_v132')));
 const count=async(sql)=>(await audit(sql)).rows[0];
 const before=(await count('select count(*)::int n from la_operations_log_v35')).n;await db.exec(migration);await db.exec('create trigger la_customer_master_data_events_v30 after insert or update on la_customer_master_data_v25 for each row execute function private.la_record_master_data_event_v30();');
 assert.equal((await count('select count(*)::int n from la_operations_log_v35')).n,before,'DDL is not business evidence');
 const call=async(action,data={})=>(await db.query('select public.la_address_changes_v165($1,$2::jsonb) r',[action,JSON.stringify({customer_id:customer,...data})])).rows[0].r;
 const setAddress=async(city,street='Testweg')=>db.query('update la_customer_master_data_v25 set city=$1,street=$2 where customer_id=$3',[city,street,customer]);
 const latest=async()=>(await call('get')).rows[0];let receipt,file;
 await t.test('initial data is not a move; normalized unchanged saves do not add a receipt',async()=>{
  await actor(4);await db.query("insert into la_customer_master_data_v25(customer_id,street,city) values($1,'Testweg','Köln')",[customer]);await setAddress('Köln');assert.equal((await count('select count(*)::int n from private.la_address_changes_v165')).n,0);assert.equal((await count('select count(*)::int n from la_system_notifications_v30')).n,1);
  await db.query('update la_customer_master_data_v25 set phone=$1 where customer_id=$2',['123',customer]);assert.equal((await count('select count(*)::int n from private.la_address_changes_v165')).n,0);
 });
 await t.test('one actual move produces one receipt and one existing internal notification, not a second work item',async()=>{
  const notifications=(await count('select count(*)::int n from la_system_notifications_v30')).n;await actor(4);await setAddress('Bonn');assert.equal((await count('select count(*)::int n from private.la_address_changes_v165')).n,1);assert.equal((await count('select count(*)::int n from la_system_notifications_v30')).n,notifications+1);
  const notif=await count("select entity_type,entity_id,actor_id from la_system_notifications_v30 where event_key='address_change'");await actor(2);receipt=await latest();assert.equal(notif.entity_id,receipt.id);assert.equal(notif.actor_id,customer);assert.equal(receipt.address.city,'Bonn');assert.equal(receipt.previous_address.city,'Köln');assert(receipt.current);assert.equal(receipt.confirmed_at,null);
  await actor(4);await setAddress('Bonn',' Testweg ');assert.equal((await count('select count(*)::int n from private.la_address_changes_v165')).n,1);
 });
 await t.test('only active BO/Admin in an unlocked session can read, confirm or access evidence',async()=>{
  for(const [n,role]of [[0,'anon'],[3,'authenticated'],[4,'authenticated'],[5,'authenticated'],[6,'authenticated'],[1,'service_role']]){await actor(n,role);await assert.rejects(()=>call('get'),/permission|Admin und Backoffice/);}
  await actor(2);await assert.rejects(()=>db.query('select * from private.la_address_changes_v165'),/permission/);await assert.rejects(()=>db.query('select private.la_address_current_v165($1,$2)',[customer,receipt.id]),/permission/);
  await db.exec('reset role');await db.exec("update private.la_crm_rest_sessions_v80 set locked=true where user_id='00000000-0000-4000-8000-000000000002'");await actor(2);await assert.rejects(()=>call('get'),/entsperrter/);await db.exec('reset role');await db.exec('update private.la_crm_rest_sessions_v80 set locked=false');await actor(2);
 });
 await t.test('date and Asana link are checked; confirmation is explicit and optional evidence is not forced',async()=>{
  await actor(2);const data={id:receipt.id,revision:receipt.revision,asana_url:'https://app.asana.com/0/123/456',note:'',informed:true};
  for(const extra of [{informed_on:'2999-01-01'},{informed_on:'2000-01-01'},{informed_on:null},{informed_on:'2026-11-23',asana_url:'https://app.asana.com.evil.invalid/0/123/456'}])await assert.rejects(()=>call('save',{...data,...extra}),/Versanddatum|Asana-Aufgabenadresse/);
  const day=(await count("select (now() at time zone 'Europe/Berlin')::date::text d")).d;
  receipt=(await call('save',{...data,informed_on:day})).rows[0];assert(receipt.confirmed_at);assert.equal(receipt.confirmed_name,'BO');assert.equal(receipt.files.length,0);assert.equal(receipt.asana_url,data.asana_url);
  await assert.rejects(()=>call('save',{...data,informed_on:day}),/zwischenzeitlich/);
  await assert.rejects(()=>call('save',{id:receipt.id,revision:receipt.revision,informed:false,note:''}),/Rücknahme/);
  await actor(1);receipt=(await call('save',{id:receipt.id,revision:receipt.revision,informed:false,note:'Versand noch nicht vollständig',asana_url:receipt.asana_url})).rows[0];assert.equal(receipt.confirmed_at,null);assert.equal(receipt.confirmed_by,null);
 });
 await t.test('proof uploads are scoped, immutable, metadata-confirmed and remain internal',async()=>{
  await actor(2);const payload={id:receipt.id,revision:receipt.revision,file_id:'b0000000-0000-4000-8000-000000000001',filename:'Versand.eml',mime_type:'message/rfc822',size:25};file=await call('file_reserve',payload);assert.equal(file.confirmed,false);assert(file.path.startsWith(customer+'/'+receipt.id+'/'));
  await assert.rejects(()=>call('file_confirm',{...payload}),/vollständig/);await assert.rejects(()=>db.query("insert into storage.objects(bucket_id,name,metadata) values('loewenass-address-proofs','forged/path','{}')"),/row-level security/);
  await db.query('insert into storage.objects(bucket_id,name,metadata) values($1,$2,$3)', ['loewenass-address-proofs',file.path,{size:24,mimetype:file.mime_type}]);await assert.rejects(()=>call('file_confirm',payload),/vollständig/);
  await db.exec('reset role');await db.query('update storage.objects set metadata=$1 where name=$2',[{size:25,mimetype:file.mime_type},file.path]);await actor(2);receipt=(await call('file_confirm',payload)).rows[0];assert(receipt.files[0].confirmed);
  for(const n of [3,4,5]){await actor(n);assert.equal((await db.query('select * from storage.objects')).rows.length,0);await assert.rejects(()=>db.query('insert into storage.objects(bucket_id,name,metadata) values($1,$2,$3)', ['loewenass-address-proofs',file.path,{size:25,mimetype:file.mime_type}]),/row-level security/);}
  await actor(2);assert.equal((await db.query('select * from storage.objects')).rows.length,1);await assert.rejects(()=>db.query('update storage.objects set metadata=metadata'),/permission/);
 });
 await t.test('a proof can be appended after confirmation without repeating the confirmation or replacing older files',async()=>{
  await actor(2);const day=(await count("select (now() at time zone 'Europe/Berlin')::date::text d")).d;receipt=(await call('save',{id:receipt.id,revision:receipt.revision,informed:true,informed_on:day,asana_url:receipt.asana_url,note:receipt.note})).rows[0];
  const extra=await call('file_reserve',{id:receipt.id,revision:receipt.revision,file_id:'b0000000-0000-4000-8000-000000000002',filename:'Nachtrag.pdf',mime_type:'application/pdf',size:15});await db.query('insert into storage.objects(bucket_id,name,metadata) values($1,$2,$3)',['loewenass-address-proofs',extra.path,{size:15,mimetype:'application/pdf'}]);const after=(await call('file_confirm',{id:receipt.id,revision:receipt.revision,file_id:extra.id})).rows[0];assert.equal(after.confirmed_at,receipt.confirmed_at);assert.equal(after.files.length,2);receipt=after;
 });
 await t.test('a subsequent address makes old receipts read-only and invalidates open confirmations, including a change back',async()=>{
  await actor(4);await setAddress('Düsseldorf');await actor(2);const second=await latest();assert.equal((await call('get')).rows.find(x=>x.id===receipt.id).current,false);await assert.rejects(()=>call('save',{id:receipt.id,revision:receipt.revision,informed:true,informed_on:new Date().toISOString().slice(0,10)}),/erneut geändert/);
  await actor(1);await setAddress('Bonn');await actor(2);assert.notEqual((await latest()).id,receipt.id);await assert.rejects(()=>call('save',{id:receipt.id,revision:receipt.revision,informed:false,note:'Old again'}),/erneut geändert/);assert.notEqual(second.id,receipt.id);
 });
 await t.test('an authorized legacy staff address save is still captured while its separate CRM confirmation is locked',async()=>{
  await db.exec('reset role');await db.exec("update private.la_crm_rest_sessions_v80 set locked=true where user_id='00000000-0000-4000-8000-000000000002'");await actor(2);const n=(await count('select count(*)::int n from private.la_address_changes_v165')).n;await setAddress('Aachen');assert.equal((await count('select count(*)::int n from private.la_address_changes_v165')).n,n+1);await assert.rejects(()=>call('get'),/entsperrter/);await db.exec('reset role');await db.exec('update private.la_crm_rest_sessions_v80 set locked=false');await actor(2);assert.equal((await latest()).address.city,'Aachen');
 });
 await t.test('actual actors and field names enter the business journal without copying address, mail or note contents',async()=>{
  const logs=(await audit("select actor_id,changed_fields,details from la_operations_log_v35 where subject_type in('la_address_changes_v165','la_address_proofs_v165')")).rows;assert(logs.some(l=>l.actor_id===customer&&l.changed_fields.includes('address')));assert(logs.some(l=>l.actor_id==='00000000-0000-4000-8000-000000000002'&&l.changed_fields.includes('confirmed_by')));assert(!JSON.stringify(logs).includes('Testweg'));assert(!JSON.stringify(logs).includes('Versand noch nicht vollständig'));
 });
 await t.test('archive cleanup preserves its existing lease gate, includes all proof objects and blocks incomplete deletion',async()=>{
  await actor(1,'service_role');await assert.rejects(()=>db.query('select public.la_archive_clear_files_v67($1,null)',[customer]),/archive_lease_invalid/);const files=(await db.query('select public.la_archive_clear_files_v67($1,$2) f',[customer,customer])).rows[0].f;assert(files.some(f=>f.path===file.path));assert.equal(files.length,2);await db.exec('reset role');await db.query("insert into la_deleted_customers_v61 values($1,'clearing')",[customer]);await assert.rejects(()=>db.query("update la_deleted_customers_v61 set state='minimal' where customer_id=$1",[customer]),/archive_files_remaining/);await db.query("delete from storage.objects where bucket_id='loewenass-address-proofs' and name like $1",[customer+'/%']);await db.query("update la_deleted_customers_v61 set state='minimal' where customer_id=$1",[customer]);assert.equal((await count('select count(*)::int n from private.la_address_changes_v165')).n,0);assert.equal((await count('select count(*)::int n from private.la_address_proofs_v165')).n,0);
 });
});
