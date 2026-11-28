import test from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs/promises';import {setupManagementDb} from './helpers/management-db.mjs';
const uid=n=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0');const migration=async suffix=>(await fs.readdir(new URL('../supabase/migrations/',import.meta.url))).find(x=>x.endsWith(suffix));
test('actual deadlines stay independent and escalate only inside the agreed windows',{skip:!process.env.LOEWENASS_PGLITE_MODULE},async t=>{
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

 const beforeInstall=(await audit('select count(*)::int n from la_operations_log_v35')).rows[0].n;
 await db.exec(await fs.readFile(new URL('../supabase/migrations/'+await migration('_onboarding_task_carry_and_workdesk_v140.sql'),import.meta.url),'utf8'));
 assert.equal((await audit('select count(*)::int n from la_operations_log_v35')).rows[0].n,beforeInstall);
 const build=async(action,data={})=>(await db.query('select public.la_onboarding_builder_v116($1,$2::jsonb) r',[action,JSON.stringify(data)])).rows[0].r;
 const today=(await audit("select (now() at time zone 'Europe/Berlin')::date::text d")).rows[0].d;
 const before141=(await audit('select count(*)::int n from la_operations_log_v35')).rows[0].n;
 await db.exec(await fs.readFile(new URL('../supabase/migrations/'+await migration('_case_deadline_warnings_v141.sql'),import.meta.url),'utf8'));
 assert.equal((await audit('select count(*)::int n from la_operations_log_v35')).rows[0].n,before141);
 const api=async(action,data={})=>(await db.query('select public.la_case_deadline_v141($1,$2::jsonb) r',[action,JSON.stringify(data)])).rows[0].r;
 const wf=async(action,data={})=>(await db.query('select public.la_workflow_v91($1,$2::jsonb) r',[action,JSON.stringify(data)])).rows[0].r;
 const cid=uid(14101);await actor(3);await rpc('create',{id:cid,case_type:'consultation',person_name:'Synthetic deadline client',title:'Deadline case'});
 const current=async()=>(await api('get',{case_id:cid}));
 const write=async(patch={})=>{const b=await current();return api('save',{case_id:cid,revision:b.deadline?.revision||0,due_at:b.deadline?.due_at||new Date(Date.now()+86400000).toISOString(),source:'Private letter in original Asana task',status:'open',proof:'',...patch});};
 await t.test('business-day windows span weekends, NRW holidays and the year boundary without moving the real deadline',async()=>{
  const row=(await audit("select private.la_deadline_state_v141('2026-11-30 17:00 Europe/Berlin','2026-11-23 00:00 Europe/Berlin') s,private.la_deadline_warning_day_v141('2026-12-28',2)::text h,private.la_deadline_warning_day_v141('2027-01-04',2)::text y")).rows[0];assert.equal(row.s.vp_warn_on,'2026-11-23');assert.equal(row.s.management_warn_on,'2026-11-26');assert.equal(row.s.warning,'soon');assert.equal(row.h,'2026-12-23');assert.equal(row.y,'2026-12-30');
  const edge=(await audit("select private.la_deadline_state_v141('2026-11-30 17:00 Europe/Berlin','2026-11-30 16:59 Europe/Berlin') before,private.la_deadline_state_v141('2026-11-30 17:00 Europe/Berlin','2026-11-30 17:00 Europe/Berlin') after")).rows[0];assert.equal(edge.before.warning,'critical');assert.equal(edge.after.warning,'overdue');
 });
 await t.test('actual deadline and source persist independently from internal follow-up; authority and revision are checked',async()=>{
  const internal=new Date(Date.now()+3600000).toISOString();let c=(await wf('get',{id:cid})).case;await wf('case_save',{id:cid,revision:c.revision,case:{...c,due_at:internal},reason:''});
  let b=await write();assert.equal(new Date(b.internal_due_at).getTime(),new Date(internal).getTime());assert.equal(b.deadline.source,'Private letter in original Asana task');
  await assert.rejects(()=>api('save',{case_id:cid,revision:0}),e=>e.code==='40001');await assert.rejects(()=>write({source:''}),/Frist/);await assert.rejects(()=>write({due_at:'infinity'}),/Frist/);
  await actor(8);await assert.rejects(()=>current(),e=>e.code==='42501');assert(!(await m('workdesk',{scope:'own'})).items.some(x=>x.id===cid));await actor(3);
  await audit("update private.la_crm_rest_sessions_v80 set locked=true where user_id='"+uid(3)+"'");await assert.rejects(()=>current(),e=>e.code==='42501');await audit("update private.la_crm_rest_sessions_v80 set locked=false where user_id='"+uid(3)+"'");
  b=await current();c=(await wf('get',{id:cid})).case;await wf('case_save',{id:cid,revision:c.revision,case:{...c,due_at:null},reason:''});assert.equal((await current()).deadline.due_at,b.deadline.due_at);
 });
 await t.test('a short-notice deadline is immediately visible to the VP and escalates to BO/Admin without duplicate tasks in a view',async()=>{
  await actor(3);let tasks=(await m('workdesk',{scope:'own'}));let row=tasks.items.find(x=>x.source==='case'&&x.id===cid);assert(row.external_deadline.escalated);assert.equal(tasks.items.filter(x=>x.id===cid).length,1);assert.equal(tasks.own_count,tasks.items.length);
  for(const n of[1,2]){await actor(n);tasks=await m('workdesk',{scope:'own'});row=tasks.items.find(x=>x.source==='deadline'&&x.id===cid);assert(row.deadline_escalation);assert.equal(row.responsible_email,'advisor@example.invalid');assert.equal(tasks.items.filter(x=>x.id===cid).length,1);assert.equal(tasks.own_count,tasks.items.length);const team=await m('workdesk',{scope:'team'});assert.equal(team.items.filter(x=>x.id===cid).length,1);}
  await actor(3);const b=await current();await assert.rejects(()=>write({due_at:new Date(Date.now()+20*86400000).toISOString()}),/Grund/);await write({due_at:new Date(Date.now()+20*86400000).toISOString(),reason:'Documented extension granted by provider'});const changed=await current();assert.notEqual(changed.deadline.due_at,b.deadline.due_at);assert.equal(changed.deadline.history.at(-1).previous.due_at,b.deadline.due_at);
  await actor(1);assert(!(await m('workdesk',{scope:'own'})).items.some(x=>x.source==='deadline'&&x.id===cid));await actor(3);
 });
 await t.test('remaining open deadlines block closure; actual fulfilment needs evidence and corrections preserve history',async()=>{
  let c=(await wf('get',{id:cid})).case;await assert.rejects(()=>wf('case_save',{id:cid,revision:c.revision,case:{...c,lifecycle:'closed'},reason:'Case finished'}),/tatsächliche Frist/);
  await assert.rejects(()=>write({status:'met',proof:'Actual delivery reference'}),/ausdrücklich/);await assert.rejects(()=>write({status:'met',confirmed:true,proof:'x'}),/Nachweis/);
  await actor(2);let b=await write({due_at:(await current()).deadline.due_at,status:'met',confirmed:true,proof:'Actual delivery receipt in Asana'});assert.equal(b.deadline.resolved_by,uid(2));assert.equal(b.deadline.resolved_name,'BO');
  await actor(2);assert(!(await m('workdesk',{scope:'own'})).items.some(x=>x.source==='deadline'&&x.id===cid));await actor(3);
  await assert.rejects(()=>write({status:'open',due_at:b.deadline.due_at}),/Grund/);b=await write({status:'open',due_at:b.deadline.due_at,reason:'Previous delivery was assigned to the wrong contract'});assert.equal(b.deadline.status,'open');assert.equal(b.deadline.resolved_at,null);assert(b.deadline.history.some(x=>x.previous?.status==='met'));
  b=await write({due_at:b.deadline.due_at,status:'cancelled',confirmed:true,proof:'Provider withdrew the document request'});c=(await wf('get',{id:cid})).case;await wf('case_save',{id:cid,revision:c.revision,case:{...c,lifecycle:'closed'},reason:'Actual case resolved'});assert.equal((await current()).can_edit,false);await assert.rejects(()=>write(),e=>e.code==='42501');
 });
 await t.test('the five-day warning does not yet produce a two-day management escalation',async()=>{
  await actor(3);const id=uid(14102);await rpc('create',{id,case_type:'consultation',person_name:'Synthetic early warning',title:'Early warning case'});
  const due=(await audit("select (d::date+time '17:00') at time zone 'Europe/Berlin' due from generate_series((now() at time zone 'Europe/Berlin')::date+1,(now() at time zone 'Europe/Berlin')::date+20,interval '1 day')d where extract(isodow from d)<=5 and not exists(select 1 from private.la_nrw_holidays_v136(extract(year from d)::int)h where h.holiday=d::date) order by d offset 3 limit 1")).rows[0].due;
  let b=await api('save',{case_id:id,revision:0,due_at:due,source:'Actual future deadline source',status:'open'});assert.equal(b.deadline.warning,'soon');assert.equal(b.deadline.escalated,false);
  assert((await m('workdesk',{scope:'own'})).items.some(x=>x.id===id&&x.external_deadline.warning==='soon'));
  for(const n of[1,2]){await actor(n);assert(!(await m('workdesk',{scope:'own'})).items.some(x=>x.id===id));assert((await m('workdesk',{scope:'team'})).items.some(x=>x.id===id&&x.external_deadline.warning==='soon'));}
  await actor(3);
 });
 await t.test('task representation receives the warning without acquiring authority to alter the general case deadline',async()=>{
  const id=uid(14102);await actor(1);const c=(await wf('get',{id})).case;
  await db.query('select public.la_task_representation_v133($1,$2::jsonb)',['assign',JSON.stringify({source:'case',task_id:id,task_revision:c.revision,deputy_profile_id:uid(5),assignment_text:'Process the outstanding synthetic task',reason_code:'absence',deadline_reason:'Actual absence makes timely processing impossible',required_by:new Date(Date.now()+86400000).toISOString(),deadline_at_risk:true})]);
  await actor(5);let b=await api('get',{case_id:id});assert.equal(b.can_edit,false);await assert.rejects(()=>api('save',{case_id:id,revision:b.deadline.revision,due_at:b.deadline.due_at,source:b.deadline.source,status:'met',confirmed:true,proof:'A claimed fulfilment'}),e=>e.code==='42501');
  const own=await m('workdesk',{scope:'own'});assert(own.items.some(x=>x.id===id&&x.external_deadline.warning==='soon'));assert.equal(own.items.filter(x=>x.id===id).length,1);await actor(3);assert.equal((await api('get',{case_id:id})).can_edit,true);
 });
 await t.test('business logging contains field metadata without private reference text; direct and anonymous access stays closed',async()=>{
  const logs=(await audit("select changed_fields,details from la_operations_log_v35 where subject_type='la_case_deadlines_v141'")).rows;assert(logs.some(x=>x.changed_fields.includes('due_at')));assert(!JSON.stringify(logs).includes('Private letter'));assert(!JSON.stringify(logs).includes('Actual delivery receipt'));
  await assert.rejects(()=>db.query('select * from private.la_case_deadlines_v141'),/permission/);await assert.rejects(()=>db.query("select private.la_deadline_state_v141(now(),now())"),/permission/);await actor(4);await assert.rejects(()=>current(),e=>e.code==='42501');await actor(0,'anon');await assert.rejects(()=>current(),e=>e.code==='42501');
 });
});
