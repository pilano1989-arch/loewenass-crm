import assert from 'node:assert/strict';
import test from 'node:test';
import {readFile} from 'node:fs/promises';
import {fixture,actor,customer,other,admin,staff,modulePath} from './helpers/investment-db.mjs';
const read=name=>readFile(new URL('../'+name,import.meta.url),'utf8');
const base=await read('supabase/LoewenAss_Neuaufbau_V15.sql');
const doc=await read('supabase/LoewenAss_V21_Vertragsdokumente.sql');
const chat=await read('supabase/LoewenAss_V30_Chat_und_Systemmeldungen.sql');
const migration=await read('supabase/migrations/20261012092420_harden_staff_and_document_writes_v45.sql');
const advisor='66666666-6666-4666-8666-666666666666';
const contract='77777777-7777-4777-8777-777777777777',document='88888888-8888-4888-8888-888888888888';
const opts={skip:!modulePath};
async function setup(t,{patched=true}={}) {
 const {db}=await fixture();t.after(()=>db.close());
 await db.exec(`create role service_role; create function auth.role() returns text language sql stable as $$select current_user::text$$;
 alter table profiles add column email text, add column full_name text, add column deactivated_at timestamptz, add column created_at timestamptz default now();
 update profiles set email=case role when 'admin' then 'admin@example.test' when 'backoffice' then 'office@example.test' else id::text||'@example.test' end;
 insert into profiles(id,role,is_active,email,full_name) values ('${advisor}','advisor',true,'advisor@example.test','Test Advisor');
 create table staff_access(email text primary key,full_name text,mobile text,role text,is_active boolean,is_customer_advisor boolean default false,updated_at timestamptz default now());
 insert into staff_access(email,role,is_active,is_customer_advisor) values ('admin@example.test','admin',true,false),('office@example.test','backoffice',true,false),('advisor@example.test','advisor',true,true);
 alter table staff_access enable row level security;
 grant select,insert,update on staff_access to authenticated;
 create policy staff_read on staff_access for select to authenticated using(private.is_staff());
 create policy staff_access_admin_insert on staff_access for insert to authenticated with check(private.is_staff());
 create policy staff_access_contact_update_v28 on staff_access for update to authenticated using(private.is_staff()) with check(private.is_staff());
 insert into contracts(id,customer_id,category,provider,product_name) values ('${contract}','${customer}','investment','Test','Test');`);
 for(const name of ['is_admin','sync_staff_access_profile'])await db.exec(base.match(new RegExp(`create or replace function private\\.${name}\\([\\s\\S]*?\\n\\$\\$;`))[0]);
 await db.exec('grant execute on function private.is_admin() to authenticated; create trigger staff_access_sync_profile after insert or update or delete on staff_access for each row execute function private.sync_staff_access_profile();');
 const legacy=doc.slice(doc.indexOf('create table if not exists public.contract_documents'),doc.indexOf('insert into storage.buckets')).replaceAll('c.customer_id = contract_documents.customer_id','c.customer_id = customer_id');
 await db.exec(legacy);if(patched)await db.exec(migration);
 return db;
}
async function insertDocument(db,owner=customer) {
 return db.query('insert into contract_documents(id,contract_id,customer_id,display_name,file_name,storage_path,file_size_bytes,uploaded_by) values ($1,$2,$3,$4,$5,$6,$7,$8)',[document,contract,owner,'Test PDF','test.pdf',`${owner}/${contract}/${document}.pdf`,100,admin]);
}
test('regression reproduces both old defects with synthetic data',opts,async t=>{
 const db=await setup(t,{patched:false});await actor(db,staff);
 await db.exec("update staff_access set role='admin' where email='office@example.test'");
 await db.exec('reset role');assert.equal((await db.query('select role from profiles where id=$1',[staff])).rows[0].role,'admin');
 await actor(db,admin);await insertDocument(db,other); // Old policy accepts the wrong owner.
});
test('backoffice contact edit allowed, privilege changes and role escalation blocked',opts,async t=>{
 const db=await setup(t);await actor(db,staff);
 await db.exec("update staff_access set full_name='Test Contact',mobile='000' where email='advisor@example.test'");
 for(const update of ["role='admin'","is_active=false","email='new@example.test'"])await assert.rejects(db.exec(`update staff_access set ${update} where email='office@example.test'`),/Administrator required/);
 await assert.rejects(db.exec("insert into staff_access(email,role,is_active) values ('new@example.test','admin',true)"),/Administrator required|row-level security/);
 await db.exec('reset role');assert.equal((await db.query('select role from profiles where id=$1',[staff])).rows[0].role,'backoffice');
});
test('admin role changes work, migration repeatable, inactive staff denied',opts,async t=>{
 const db=await setup(t);await db.exec(migration);await actor(db,admin);
 await db.exec("update staff_access set role='advisor' where email='office@example.test'");
 await db.exec('reset role');assert.equal((await db.query('select role from profiles where id=$1',[staff])).rows[0].role,'advisor');
 await db.query('update profiles set is_active=false where id=$1',[admin]);await actor(db,admin);
 assert.equal((await db.exec("update staff_access set role='admin' where email='office@example.test' returning email"))[0].rows.length,0);
});
test('document owner must match contract on insert and update; customers cannot write',opts,async t=>{
 const db=await setup(t);await actor(db,admin);
 await assert.rejects(insertDocument(db,other),/row-level security/);await insertDocument(db);
 await assert.rejects(db.query('update contract_documents set customer_id=$1,storage_path=$2 where id=$3',[other,`${other}/${contract}/${document}.pdf`,document]),/row-level security/);
 await db.exec("update contract_documents set display_name='Updated test PDF'");
 await actor(db,customer);assert.equal((await db.query('select id from contract_documents')).rows.length,1);
 assert.equal((await db.query("update contract_documents set display_name='Forbidden' returning id")).rows.length,0);
 await actor(db,other);assert.equal((await db.query('select id from contract_documents')).rows.length,0);
 await actor(db,advisor);assert.equal((await db.query('select id from contract_documents')).rows.length,0);
 await actor(db,'','anon');await assert.rejects(db.query('select id from contract_documents'),/permission denied/);
});
test('contract isolation prevents foreign reads, writes, owner transfer and customer deletion',opts,async t=>{
 const db=await setup(t);await actor(db,other);assert.equal((await db.query('select id from contracts')).rows.length,0);
 assert.equal((await db.query("update contracts set provider='Forbidden' returning id")).rows.length,0);
 await assert.rejects(db.query("insert into contracts(customer_id,category,provider,product_name) values ($1,'test','test','test')",[customer]),/row-level security/);
 await actor(db,customer);await db.query("update contracts set provider='Allowed' where id=$1",[contract]);
 await assert.rejects(db.query('update contracts set customer_id=$1 where id=$2',[other,contract]),/row-level security/);
 assert.equal((await db.query('delete from contracts returning id')).rows.length,0);
 await db.exec('reset role');await db.query('update profiles set is_active=false where id=$1',[customer]);await actor(db,customer);assert.equal((await db.query('select id from contracts')).rows.length,0);
});
test('chat restricts customer and advisor scopes and prevents sender spoofing or editing',opts,async t=>{
 const db=await setup(t);
 await db.exec(`create table la_customer_advisors_v28(customer_id uuid,advisor_email text);insert into la_customer_advisors_v28 values ('${customer}','advisor@example.test');
 grant select on profiles to authenticated;alter table profiles enable row level security;
 create policy own_profile on profiles for select to authenticated using(id=auth.uid() or private.is_staff());`);
 await db.exec(chat.slice(chat.indexOf('create table if not exists public.la_chat_messages_v30'),chat.indexOf('-- Der Trigger akzeptiert')));
 await actor(db,customer);await db.query('insert into la_chat_messages_v30(customer_id,body) values ($1,$2)',[customer,'Test message']);
 await assert.rejects(db.query('insert into la_chat_messages_v30(customer_id,body) values ($1,$2)',[other,'Forbidden']),/Keine Berechtigung/);
 await assert.rejects(db.query('insert into la_chat_messages_v30(customer_id,body,sender_id) values ($1,$2,$3)',[customer,'Forged',admin]),/permission denied/);
 await assert.rejects(db.exec("update la_chat_messages_v30 set body='Changed'"),/permission denied/);
 const message=(await db.query('select sender_id,sender_role from la_chat_messages_v30')).rows[0];assert.deepEqual(message,{sender_id:customer,sender_role:'customer'});
 await actor(db,other);assert.equal((await db.query('select id from la_chat_messages_v30')).rows.length,0);
 await actor(db,advisor);assert.equal((await db.query('select id from la_chat_messages_v30')).rows.length,1);
 await db.query('insert into la_chat_messages_v30(customer_id,body) values ($1,$2)',[customer,'Advisor answer']);
 await assert.rejects(db.query('insert into la_chat_messages_v30(customer_id,body) values ($1,$2)',[other,'Forbidden']),/Keine Berechtigung/);
 await db.exec('reset role');await db.exec('delete from la_customer_advisors_v28');await actor(db,advisor);assert.equal((await db.query('select id from la_chat_messages_v30')).rows.length,0);
});
