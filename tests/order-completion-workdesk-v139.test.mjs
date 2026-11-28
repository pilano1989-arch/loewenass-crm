import test from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs/promises';import {setupManagementDb} from './helpers/management-db.mjs';
const uid=n=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0');
const migration=async suffix=>(await fs.readdir(new URL('../supabase/migrations/',import.meta.url))).find(x=>x.endsWith(suffix));
test('material procurement remains open until confirmed fulfilment and appears in the correct workdesk',{skip:!process.env.LOEWENASS_PGLITE_MODULE},async t=>{
 const {db,actor,audit,management:m,rpc}=await setupManagementDb(t,process.env.LOEWENASS_PGLITE_MODULE);
 for(const f of ['LoewenAss_V105_Controlled_materials.sql','LoewenAss_V106_Document_types_orders.sql','LoewenAss_V108_Order_management.sql','LoewenAss_V109_Material_order_classification.sql','LoewenAss_V114_Partner_forms.sql'])await db.exec(await fs.readFile(new URL('../supabase/'+f,import.meta.url),'utf8'));
 for(const suffix of ['_applicant_onboarding_builder_v116.sql','_onboarding_tasks_and_booking_v117.sql','_onboarding_process_template_lifecycle_v118.sql','_central_team_onboarding_structure_v119.sql','_team_customer_access_and_workdesk_v132.sql'])await db.exec(await fs.readFile(new URL('../supabase/migrations/'+await migration(suffix),import.meta.url),'utf8'));
 await db.exec(`alter table profiles add created_at timestamptz default now();create table public.la_customer_master_data_v25(customer_id uuid primary key);alter table storage.objects add unique(bucket_id,name);grant select,insert,update,delete on storage.objects to authenticated,anon;grant select on profiles to authenticated;
 insert into la_customer_advisors_v28(customer_id,advisor_email) values('${uid(4)}','advisor@example.invalid');
 insert into profiles(id,role,is_active,full_name,email) values('${uid(8)}','advisor',true,'Foreign','foreign@example.invalid');
 insert into staff_access(email,full_name,role,is_active) values('foreign@example.invalid','Foreign','advisor',true);
 insert into auth.sessions(id,user_id) values('60000000-0000-4000-8000-000000000008','${uid(8)}');
 insert into private.la_crm_pin_v80(user_id,pin_hash,pin_version) values('${uid(8)}',extensions.crypt('5678',extensions.gen_salt('bf',4)),'50000000-0000-4000-8000-000000000001');
 insert into private.la_crm_rest_sessions_v80(session_id,user_id,locked,verified_pin_version) values('60000000-0000-4000-8000-000000000008','${uid(8)}',false,'50000000-0000-4000-8000-000000000001');`);
 for(const suffix of ['_central_process_documents_v120.sql','_conditional_task_representation_v133.sql'])await db.exec(await fs.readFile(new URL('../supabase/migrations/'+await migration(suffix),import.meta.url),'utf8'));
 const chat=await fs.readFile(new URL('../supabase/LoewenAss_V30_Chat_und_Systemmeldungen.sql',import.meta.url),'utf8');
 await db.exec(chat.slice(chat.indexOf('create table if not exists public.la_chat_messages_v30'),chat.indexOf('create or replace function private.la_record_customer_event_v30')));
 await db.exec(chat.slice(chat.indexOf('create or replace function public.la_chat_threads_v30'),chat.indexOf('-- Realtime aktualisiert')));
 await db.exec(await fs.readFile(new URL('../supabase/migrations/'+await migration('_advisor_absence_incoming_routing_v134.sql'),import.meta.url),'utf8'));

 for(const suffix of ['_leave_monday_friday_35_days_v135.sql','_nrw_vacation_holidays_v136.sql','_vacation_admin_approval_v137.sql','_leave_budget_and_planning_v138.sql','_leave_reminder_access_v138.sql'])await db.exec(await fs.readFile(new URL('../supabase/migrations/'+await migration(suffix),import.meta.url),'utf8'));
 const before=(await audit('select count(*)::int n from la_operations_log_v35')).rows[0].n;
 await db.exec(await fs.readFile(new URL('../supabase/migrations/'+await migration('_material_order_completion_workdesk_v139.sql'),import.meta.url),'utf8'));
 assert.equal((await audit('select count(*)::int n from la_operations_log_v35')).rows[0].n,before);
 const orders=async(action,data={})=>(await db.query('select public.la_orders_v108($1,$2::jsonb) r',[action,JSON.stringify(data)])).rows[0].r;
 const today=(await audit("select (now() at time zone 'Europe/Berlin')::date::text d")).rows[0].d;
 const allTasks=async scope=>(await m('workdesk',{scope})).items.filter(x=>x.source==='order');
 let o;
 await t.test('request, BO review and Admin approval move one order task without exposing personal drafts',async()=>{
  await actor(3);o=await orders('draft_save',{id:uid(13901),revision:0,form_version:0,answers:{f_bedarf:'Private order contents'}});assert((await allTasks('own')).some(x=>x.id===o.id));
  await actor(2);assert(!(await allTasks('team')).some(x=>x.id===o.id));await assert.rejects(()=>orders('get',{id:o.id}),e=>e.code==='42501');
  await actor(3);await assert.rejects(()=>orders('complete',{id:o.id,revision:o.revision,received_and_correct:true}),e=>e.code==='42501');o=await orders('submit',{id:o.id,revision:o.revision,actual_on:today});assert(!(await allTasks('own')).some(x=>x.id===o.id));assert((await allTasks('team')).some(x=>x.id===o.id));
  await actor(2);assert((await allTasks('own')).some(x=>x.id===o.id&&x.responsible_name==='Backoffice'));o=await orders('forward',{id:o.id,revision:o.revision,actual_on:today});assert(!(await allTasks('own')).some(x=>x.id===o.id));
  await actor(1);assert((await allTasks('own')).some(x=>x.id===o.id));o=await orders('approve',{id:o.id,revision:o.revision});
  await actor(2);assert((await allTasks('own')).some(x=>x.id===o.id));await assert.rejects(()=>orders('complete',{id:o.id,revision:o.revision,received_and_correct:true}),e=>e.code==='42501');
 });
 await t.test('placing an order keeps it open; only real receipt confirmation completes it',async()=>{
  await actor(2);o=await orders('ordered',{id:o.id,revision:o.revision,actual_on:today,order_reference:'Private supplier reference'});assert.equal(o.state,'ordered');assert((await allTasks('own')).some(x=>x.id===o.id));assert((await orders('list',{filter:'open'})).items.some(x=>x.id===o.id));assert((await orders('list',{filter:'work'})).items.some(x=>x.id===o.id));
  await actor(8);await assert.rejects(()=>orders('complete',{id:o.id,revision:o.revision,received_and_correct:true}),e=>e.code==='42501');assert(!(await allTasks('team')).some(x=>x.id===o.id));
  await actor(3);assert.equal((await orders('get',{id:o.id})).can_complete,true);for(const value of [false,'true',null])await assert.rejects(()=>orders('complete',{id:o.id,revision:o.revision,received_and_correct:value}),/ausdrücklich bestätigen/);
  await assert.rejects(()=>orders('complete',{id:o.id,revision:o.revision-1,received_and_correct:true}),e=>e.code==='40001');
  o=await orders('complete',{id:o.id,revision:o.revision,received_and_correct:true,completed_by:uid(8),completed_at:'2000-01-01'});assert.equal(o.state,'completed');assert.equal(o.completed_by,uid(3));assert(o.completed_at.startsWith(today));assert(!(await allTasks('own')).some(x=>x.id===o.id));assert(!(await allTasks('team')).some(x=>x.id===o.id));
  await actor(2);assert(!(await allTasks('own')).some(x=>x.id===o.id));assert(!(await allTasks('team')).some(x=>x.id===o.id));assert(!(await orders('list',{filter:'open'})).items.some(x=>x.id===o.id));assert(!(await orders('list',{filter:'ordered'})).items.some(x=>x.id===o.id));assert((await orders('list',{filter:'completed'})).items.some(x=>x.id===o.id));assert((await orders('list',{filter:'all'})).items.some(x=>x.id===o.id));
  const record=await orders('get',{id:o.id});assert.deepEqual(record.events.map(x=>x.action),['submit','forward','approve','ordered','complete']);assert.equal(record.order_reference,'Private supplier reference');
 });
 await t.test('reopening needs Admin/BO and a reason; prior evidence remains and a completion creates no duplicate',async()=>{
  await actor(3);await assert.rejects(()=>orders('reopen',{id:o.id,revision:o.revision,note:'Incorrect checkbox'}),e=>e.code==='42501');await assert.rejects(()=>orders('complete',{id:o.id,revision:o.revision,received_and_correct:true}),e=>e.code==='42501');
  await actor(2);await assert.rejects(()=>orders('reopen',{id:o.id,revision:o.revision,note:''}),/begründen/);o=await orders('reopen',{id:o.id,revision:o.revision,note:'Reception confirmation corrected'});assert.equal(o.state,'ordered');assert.equal(o.completed_at,null);assert((await allTasks('own')).some(x=>x.id===o.id));
  o=await orders('complete',{id:o.id,revision:o.revision,received_and_correct:true});const full=await orders('get',{id:o.id});assert.equal(full.events.filter(x=>x.action==='complete').length,2);assert.equal(full.events.filter(x=>x.action==='reopen').length,1);
 });
 await t.test('Admin self-approval and Backoffice own procurement still follow the agreed paths',async()=>{
  for(const [who,n] of [[1,13902],[2,13903]]){
   await actor(who);let own=await orders('draft_save',{id:uid(n),revision:0,form_version:0,answers:{f_bedarf:'Own material request'}});own=await orders('submit',{id:own.id,revision:own.revision,actual_on:today});
   assert.equal(own.state,who===1?'approved':'approval');
   if(who===2){await assert.rejects(()=>orders('ordered',{id:own.id,revision:own.revision,actual_on:today,order_reference:'Local supplier'}),/finaler Freigabe/);await actor(1);own=await orders('approve',{id:own.id,revision:own.revision});}
   await actor(2);own=await orders('ordered',{id:own.id,revision:own.revision,actual_on:today,order_reference:'Local supplier'});assert((await allTasks('own')).some(x=>x.id===own.id));own=await orders('complete',{id:own.id,revision:own.revision,received_and_correct:true});assert.equal(own.state,'completed');assert(!(await allTasks('own')).some(x=>x.id===own.id));
  }
 });
 await t.test('session locks, deactivated users and private table access fail closed; audit records metadata only',async()=>{
  await actor(3);await audit(`update private.la_crm_rest_sessions_v80 set locked=true where user_id='${uid(3)}'`);await assert.rejects(()=>orders('get',{id:o.id}),e=>e.code==='42501');await audit(`update private.la_crm_rest_sessions_v80 set locked=false where user_id='${uid(3)}'`);
  await audit(`update profiles set is_active=false where id='${uid(3)}'`);await assert.rejects(()=>orders('list',{filter:'all'}),e=>e.code==='42501');await audit(`update profiles set is_active=true where id='${uid(3)}'`);
  await actor(1);await assert.rejects(()=>db.query('update private.la_material_orders_v108 set state=\'completed\''),/permission/);await assert.rejects(()=>db.query(`select private.la_order_own_v139('${uid(3)}','ordered')`),/permission/);
  const logs=(await audit("select changed_fields,details from la_operations_log_v35 where subject_type='la_material_orders_v108'")).rows;assert(logs.some(x=>x.changed_fields.includes('completed_by')&&x.changed_fields.includes('completed_at')));assert(!JSON.stringify(logs).includes('Private order contents'));assert(!JSON.stringify(logs).includes('Private supplier reference'));
  assert.equal((await audit("select count(*)::int n from pg_trigger where tgrelid='private.la_material_orders_v108'::regclass and tgname='la_business_audit_v95'")).rows[0].n,1);
 });
});
