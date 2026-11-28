import test from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs/promises';
import {setupManagementDb} from './helpers/management-db.mjs';
import {sidebarWidth,sidebarMaximum,keyboardSidebarWidth,sidebarWidthKey} from '../app/crm-sidebar-size.mjs';
test('Sidebar resizing preserves a usable work area and supports keyboard limits',()=>{
 assert.equal(sidebarWidth(null),256);assert.equal(sidebarWidth('bad'),256);assert.equal(sidebarWidth(''),256);
 assert.equal(sidebarWidth('999'),440);assert.equal(sidebarWidth(-1),200);assert.equal(sidebarWidth(420,800),320);
 assert.equal(sidebarMaximum(768),288);assert.equal(sidebarMaximum(NaN),440);
 assert.equal(keyboardSidebarWidth('ArrowRight',256,1280),272);assert.equal(keyboardSidebarWidth('ArrowLeft',208,1280,true),200);
 assert.equal(keyboardSidebarWidth('Home',300,1280),200);assert.equal(keyboardSidebarWidth('End',256,800),320);
 assert.equal(keyboardSidebarWidth('Tab',256,1280),null);assert.notEqual(sidebarWidthKey('A'),sidebarWidthKey('B'));
});

const modulePath=process.env.LOEWENASS_PGLITE_MODULE;
test('Compact master editing respects roles, concurrent edits, privacy and the shared customer record',{skip:!modulePath},async t=>{
 const {db,actor,rpc,audit,id}=await setupManagementDb(t,modulePath);
 await db.exec(`create table la_customer_master_data_v25(customer_id uuid primary key references profiles(id),first_name text,last_name text,street text,house_number text,postal_code text,city text,phone text,mobile text,birth_date date,employer text,occupation text,iban text,identity_document_number text,goals text[] default '{}');
 create function auth.role() returns text language sql stable as $$select current_setting('role')$$;`);
 const v35=await fs.readFile(new URL('../supabase/LoewenAss_V35_Betriebstagebuch.sql',import.meta.url),'utf8');
 await db.exec(v35.slice(v35.indexOf('create or replace function private.la_v35_capture_change()'),v35.indexOf('revoke all on function private.la_v35_capture_change()')));
 await db.exec(`drop trigger la_business_audit_v95 on la_customer_master_data_v25;create trigger la_v35_audit_change after insert or update or delete on la_customer_master_data_v25 for each row execute function private.la_v35_capture_change();create trigger la_v35_audit_change after insert or update or delete on profiles for each row execute function private.la_v35_capture_change();`);
 const before=(await db.query('select count(*)::integer n from la_operations_log_v35')).rows[0].n;
 await db.exec(await fs.readFile(new URL('../supabase/LoewenAss_V101_Contact_summary.sql',import.meta.url),'utf8'));
 assert.equal((await db.query('select count(*)::integer n from la_operations_log_v35')).rows[0].n,before,'Installing UI support does not fabricate business evidence');
 const customer='00000000-0000-4000-8000-000000000004';
 const call=async(action,key=customer,data={})=>(await db.query('select la_contact_v101($1,$2::jsonb) r',[action,JSON.stringify({person_key:key,...data})])).rows[0].r;
 await t.test('Only active Admin and Backoffice may read or edit the extra master fields',async()=>{
  for(const [n,role]of[[0,'anon'],[3,'authenticated'],[4,'authenticated'],[5,'authenticated'],[6,'authenticated'],[1,'service_role']]){await actor(n,role);await assert.rejects(()=>call('get'),/permission|Admin und Backoffice/);await assert.rejects(()=>call('save',customer,{fields:{first_name:'forbidden'}}),/permission|Admin und Backoffice/);}
  await actor(1);const a=await call('get');assert.equal(a.type,'customer');assert.equal(a.fields.first_name,'Customer');await actor(2);assert.equal((await call('get')).etag,a.etag);
  await assert.rejects(()=>call('get','00000000-0000-4000-8000-000000000001'),/nicht zur Bearbeitung/);
 });
 await t.test('Existing phone details remain editable when no master row has been created yet',async()=>{
  const key='00000000-0000-4000-8000-000000000007';await db.exec('reset role');await db.query("insert into profiles(id,role,is_active,full_name,email,phone) values($1,'customer',true,'No Master','nomaster@example.invalid','111')",[key]);await actor(1);
  const a=await call('get',key);assert.equal(a.fields.phone,'111');const b=await call('save',key,{etag:a.etag,kind:'person',fields:{...a.fields,street:'Street'}});assert.equal(b.fields.phone,'111');assert.equal(b.fields.street,'Street');
 });
 await t.test('Saving is atomic across master data and the customer list and preserves sensitive fields',async()=>{
  await db.exec('reset role');await db.query('insert into la_customer_master_data_v25(customer_id,iban,identity_document_number,goals) values($1,$2,$3,$4)',[customer,'SECRET-IBAN','SECRET-ID',['Vorsorge']]);await actor(1);
  const a=await call('get');assert(!JSON.stringify(a).includes('SECRET-'));assert(!('iban' in a.fields));
  const saved=await call('save',customer,{etag:a.etag,kind:'person',fields:{...a.fields,first_name:'Anna',last_name:'Beispiel',phone:'0221',mobile:'0170',street:'Beispielweg',house_number:'1',postal_code:'50667',city:'Köln',birth_date:'1990-01-01',occupation:'Beamtin',employer:'Stadt',role:'admin',iban:'overwrite-attempt'}});
  assert.equal(saved.fields.name,'Anna Beispiel');assert.equal(saved.fields.phone,'0221');assert.equal(saved.fields.mobile,'0170');assert.notEqual(saved.etag,a.etag);
  const p=(await audit(`select full_name,phone,role from profiles where id='${customer}'`)).rows[0];assert.deepEqual(p,{full_name:'Anna Beispiel',phone:'0170',role:'customer'});
  const privateData=(await audit(`select iban,identity_document_number,goals from la_customer_master_data_v25 where customer_id='${customer}'`)).rows[0];assert.equal(privateData.iban,'SECRET-IBAN');assert.equal(privateData.identity_document_number,'SECRET-ID');assert.deepEqual(privateData.goals,['Vorsorge']);
  await assert.rejects(()=>call('save',customer,{etag:a.etag,kind:'person',fields:{...a.fields,first_name:'Stale'}}),/zwischenzeitlich/);
  const logs=(await audit("select actor_id,changed_fields,details from la_operations_log_v35 where subject_type in ('customer','customer_profile','master_data') or customer_id='"+customer+"'")).rows;assert(logs.some(l=>l.actor_id==='00000000-0000-4000-8000-000000000001'&&l.changed_fields.includes('first_name')));assert(!JSON.stringify(logs).includes('SECRET-'));assert(!JSON.stringify(logs).includes('Beispielweg'));
 });
 await t.test('A direct edit or invalid payload is rejected without changing the saved customer',async()=>{
  await actor(2);const a=await call('get');await db.exec('reset role');await db.query('update la_customer_master_data_v25 set city=$1 where customer_id=$2',['Bonn',customer]);await actor(2);
  await assert.rejects(()=>call('save',customer,{etag:a.etag,kind:'person',fields:{...a.fields,city:'Stale'}}),/zwischenzeitlich/);
  const b=await call('get');await assert.rejects(()=>call('save',customer,{etag:b.etag,kind:'person',fields:{...b.fields,first_name:'',last_name:''}}),/Name und Kontaktdaten/);
  await assert.rejects(()=>call('save',customer,{etag:b.etag,kind:'person',fields:{...b.fields,birth_date:'2999-01-01'}}),/Geburtsdatum/);
  assert.equal((await call('get')).fields.city,'Bonn');
  const company=await call('save',customer,{etag:b.etag,kind:'company',fields:{...b.fields,first_name:'Beispiel GmbH',last_name:''}});assert.equal(company.kind,'company');assert.equal(company.fields.first_name,'Beispiel GmbH');assert.equal(company.fields.last_name,'');
 });
 let lead,second;
 await t.test('Lead edits update all consultation and claim identity snapshots in one transaction',async()=>{
  await actor(1);lead=await rpc('create',{id:id(101),case_type:'consultation',person_name:'Interest',person_email:'lead@example.invalid',phone:'123',title:'Beratung'});
  second=await rpc('create',{id:id(102),person_key:lead.person_key,case_type:'claim',person_name:'Interest',person_email:'lead@example.invalid',phone:'123',title:'Schaden'});
  const a=await call('get',lead.person_key),b=await call('save',lead.person_key,{etag:a.etag,kind:'person',fields:{name:'New Lead',email:'NEW@example.invalid',phone:'456'}});assert.equal(b.fields.name,'New Lead');assert.equal(b.email,'new@example.invalid');
  const cases=(await rpc('person',{person_key:lead.person_key})).cases;assert.equal(cases.length,2);assert(cases.every(c=>c.person_name==='New Lead'&&c.person_email==='new@example.invalid'&&c.phone==='456'));
  assert.equal((await rpc('contacts')).find(c=>c.person_key===lead.person_key).name,'New Lead');
  await assert.rejects(()=>call('save',lead.person_key,{etag:a.etag,kind:'company',fields:{name:'Stale',email:'',phone:''}}),/zwischenzeitlich/);
  await actor(3);await assert.rejects(()=>call('save',lead.person_key,{etag:b.etag,kind:'person',fields:b.fields}),/Admin und Backoffice/);
 });
 await t.test('New or converted cases invalidate an open lead editor',async()=>{
  await actor(1);const a=await call('get',lead.person_key);await rpc('create',{id:id(103),person_key:lead.person_key,case_type:'consultation',person_name:'New Lead',title:'Weitere Beratung'});
  await assert.rejects(()=>call('save',lead.person_key,{etag:a.etag,kind:'person',fields:{name:'Stale',email:'',phone:''}}),/zwischenzeitlich/);
  const b=await call('get',lead.person_key);await db.exec('reset role');await db.query('update private.la_workflow_cases_v91 set customer_id=$1 where id=$2',[customer,second.id]);await actor(1);
  await assert.rejects(()=>call('save',lead.person_key,{etag:b.etag,kind:'person',fields:{name:'Stale',email:'',phone:''}}),/zugeordnet|Bearbeitung|zwischenzeitlich/);
 });
 await t.test('Inactive staff membership and archived customers cannot be edited',async()=>{
  await db.exec('reset role');await db.exec("update staff_access set is_active=false where email='bo@example.invalid'");await actor(2);await assert.rejects(()=>call('get'),/Admin und Backoffice/);
  await db.exec('reset role');await db.query('update profiles set archived_at=now() where id=$1',[customer]);await actor(1);await assert.rejects(()=>call('get'),/nicht zur Bearbeitung/);
 });
});
