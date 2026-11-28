import test from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs/promises';import {setupManagementDb} from './helpers/management-db.mjs';
const uid=n=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0');const migration=async suffix=>(await fs.readdir(new URL('../supabase/migrations/',import.meta.url))).find(x=>x.endsWith(suffix));
test('onboarding carries keep a hard single exception and prevent incomplete final acceptance',{skip:!process.env.LOEWENASS_PGLITE_MODULE},async t=>{
 const {db,actor,audit,management:m}=await setupManagementDb(t,process.env.LOEWENASS_PGLITE_MODULE);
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
 const wf=async(action,data={})=>(await db.query('select public.la_workflow_v91($1,$2::jsonb) r',[action,JSON.stringify(data)])).rows[0].r;
 const today=(await audit("select (now() at time zone 'Europe/Berlin')::date::text d")).rows[0].d;
 const features={booking:false,keys:false,forms:false,order:false,approval:false};
 const template={version:1,steps:[{id:'prep',title:'Vorbereitung',description:'',checks:[],todos:[],features},...Array.from({length:5},(_,i)=>({id:'day'+(i+1),title:'Tag '+(i+1),description:'',checks:[],todos:i===0?[{id:'read',label:'Unterlagen lesen'}]:i===2?[{id:'practice',label:'Praxisaufgabe vorbereiten'}]:[],features}))]};
 await actor(1);let form=await build('template_get');await build('template_save',{revision:form.revision,template});
 await actor(3);const cid=uid(14001);await wf('create',{id:cid,kind:'onboarding',title:'Training',person_name:'Synthetic applicant',person_email:'synthetic@example.invalid',owner_email:'advisor@example.invalid',onboarding_lead_id:uid(3)});
 const get=async()=>(await wf('get',{id:cid})).case;
 const board=async step=>build('todo_board',{case_id:cid,step_id:step});
 const saveStep=async(step,status='done')=>{const c=await get();return wf('step_save',{id:cid,revision:c.revision,step_id:step,step:{status,checks:{},notes:'Actual training'}});};
 const defer=async(b,extra={})=>build('todo_defer',{case_id:cid,case_revision:b.case_revision,step_id:b.phase.step_id,tasks:b.pending.map(x=>({step_id:x.step_id,todo_id:x.todo_id,revision:x.revision})),...extra});
 const saveTodo=async(row,status='done',extra={})=>build('todo_save',{case_id:cid,step_id:row.step_id,todo_id:row.todo_id,revision:row.revision,status,notes:'Actual task result',due_on:row.due_on,...extra});
 await t.test('unvisited definitions become real tasks when the training step starts; role and workdesk scope stay intact',async()=>{
  await actor(3);await saveStep('prep');await saveStep('day1','working');let b=await board('day2');assert.equal(b.pending.length,1);assert.equal(b.pending[0].target_step_id,'day2');assert(b.pending[0].id);assert.equal(b.pending[0].can_defer,true);assert.equal(b.pending[0].requires_important,false);
  assert((await m('workdesk',{scope:'own'})).items.some(x=>x.source==='onboarding_todo'&&x.case_id===cid&&x.step_id==='day2'));
  await saveStep('day1');await assert.rejects(()=>saveStep('day2'),/Zwischenaufgaben/);
  await actor(8);await assert.rejects(()=>board('day2'),e=>e.code==='42501');assert(!(await m('workdesk',{scope:'own'})).items.some(x=>x.case_id===cid));await actor(3);
 });
 await t.test('early postponement is normal; from day 3 an explicit important reason is mandatory and targets cannot be forged',async()=>{
  let b=await board('day2');await defer(b);b=await board('day3');assert.equal(b.pending[0].target_step_id,'day3');assert.equal(b.pending[0].requires_important,true);
  await assert.rejects(()=>defer(b),/besonders wichtigen Grund/);await assert.rejects(()=>defer(b,{important_reason:true,reason:'kurz'}),/besonders wichtigen Grund/);
  await defer(b,{important_reason:true,reason:'Unavoidable operational emergency',next_on:today,target_step_id:'day5'});
  b=await board('day4');assert.equal(b.pending[0].target_step_id,'day4');assert.equal(b.pending[0].strict_deferred,true);assert.equal(b.pending[0].deferral_count,2);assert.equal(b.pending[0].can_defer,false);assert.equal(b.pending[0].deferral_history[1].to,'day4');
  await assert.rejects(()=>defer(b,{important_reason:true,reason:'Another operational emergency'}),/weiteres Aufschieben/);
  await assert.rejects(()=>saveTodo(b.pending[0],'open',{due_on:'2099-01-01'}),/nicht weiter aufgeschoben/);
  await saveStep('day2');await saveStep('day3');await assert.rejects(()=>saveStep('day4'),/Zwischenaufgaben/);
 });
 await t.test('notes and original file slots survive; deleting definitions cannot silently remove already assigned work',async()=>{
  await saveStep('day1');await saveStep('day2');await saveStep('day3');let b=await board('day4');assert.equal(b.pending.length,2);
  let row=b.pending.find(x=>x.todo_id==='read');await saveTodo(row);b=await board('day4');assert.equal(b.pending.length,1);assert.equal(b.pending[0].todo_id,'practice');await assert.rejects(()=>saveStep('day4'),/Zwischenaufgaben/);
  await actor(1);let c=await get(),changed=structuredClone(c.template);changed.steps.find(x=>x.id==='day3').todos=[];await build('case_template_save',{case_id:cid,revision:c.revision,template:changed});
  b=await board('day4');assert.equal(b.pending.length,1);assert.equal(b.pending[0].retired,true);await saveTodo(b.pending[0]);
  await actor(3);await saveStep('day4');await saveStep('day5');c=await get();assert(c.onboarding_partner_at);assert.equal(c.lifecycle,'closed');
  const history=(await build('todo_get',{case_id:cid,step_id:'day1'})).items[0];assert.equal(history.notes,'Actual task result');assert.equal(history.deferral_history.length,2);assert.equal(history.step_id,'day1');
  await assert.rejects(()=>saveTodo(history,'open'),/Nachweis|abgeschlossene/);
 });
 await t.test('the final configured day has no carry target and a separate completion request cannot accept missing work',async()=>{
  await actor(1);let cfg=await build('template_get');const last=structuredClone(template);last.steps.find(x=>x.id==='day1').todos=[];last.steps.find(x=>x.id==='day3').todos=[];last.steps.find(x=>x.id==='day5').todos=[{id:'final',label:'Abschließender Praxisnachweis'}];await build('template_save',{revision:cfg.revision,template:last});
  await actor(3);const id=uid(14002);await wf('create',{id,kind:'onboarding',title:'Final gate',person_name:'Synthetic final applicant',person_email:'final@example.invalid',onboarding_lead_id:uid(3)});
  let b=await build('todo_board',{case_id:id,step_id:'day5'});assert.equal(b.all_pending.length,1);assert.equal(b.all_pending[0].status,'open');
  await assert.rejects(()=>db.query('select public.la_team_v119($1,$2::jsonb)',['complete',JSON.stringify({id})]),/Schritte/);
  for(const sid of ['prep','day1','day2','day3','day4']){const c=(await wf('get',{id})).case;await wf('step_save',{id,revision:c.revision,step_id:sid,step:{status:'done',checks:{}}});}
  b=await build('todo_board',{case_id:id,step_id:'day5'});assert.equal(b.pending.length,1);assert.equal(b.pending[0].can_defer,false);assert.equal(b.pending[0].next_step_id,null);
  await assert.rejects(()=>build('todo_defer',{case_id:id,case_revision:b.case_revision,step_id:'day5',tasks:b.pending.map(x=>({step_id:x.step_id,todo_id:x.todo_id,revision:x.revision})),important_reason:true,reason:'A serious reason still cannot invent a target'}),/weiteres Aufschieben/);
  let c=(await wf('get',{id})).case;await assert.rejects(()=>wf('step_save',{id,revision:c.revision,step_id:'day5',step:{status:'done',checks:{}}}),/Zwischenaufgaben/);
  const row=b.pending[0];await build('todo_save',{case_id:id,step_id:row.step_id,todo_id:row.todo_id,revision:row.revision,status:'done',notes:'Actual final task',due_on:null});
  assert(!(await m('workdesk',{scope:'own'})).items.some(x=>x.source==='onboarding_todo'&&x.case_id===id));
  c=(await wf('get',{id})).case;await wf('step_save',{id,revision:c.revision,step_id:'day5',step:{status:'done',checks:{}}});assert((await wf('get',{id})).case.onboarding_partner_at);
 });
 await t.test('custom onboarding days use their actual sequence; stale requests and locked sessions do not change tasks',async()=>{
  await actor(1);let cfg=await build('template_get');const custom={version:1,steps:Array.from({length:4},(_,i)=>({id:'custom'+i,title:'Individuell '+i,is_onboarding_day:true,checks:[],todos:i===1?[{id:'customtask',label:'Übung'}]:[],features}))};await build('template_save',{revision:cfg.revision,template:custom});
  await actor(3);const id=uid(14003);await wf('create',{id,kind:'onboarding',title:'Custom days',person_name:'Synthetic custom applicant',person_email:'custom@example.invalid',onboarding_lead_id:uid(3)});
  for(const sid of ['custom0','custom1']){const c=(await wf('get',{id})).case;await wf('step_save',{id,revision:c.revision,step_id:sid,step:{status:'done',checks:{}}});}
  let b=await build('todo_board',{case_id:id,step_id:'custom2'});assert.equal(b.phase.day_no,3);assert.equal(b.pending[0].requires_important,true);
  const data={case_id:id,case_revision:b.case_revision,step_id:'custom2',tasks:b.pending.map(x=>({step_id:x.step_id,todo_id:x.todo_id,revision:x.revision})),important_reason:true,reason:'Actual important operational reason'};
  await assert.rejects(()=>build('todo_defer',{...data,case_revision:-1}),e=>e.code==='40001');
  await audit("update private.la_crm_rest_sessions_v80 set locked=true where user_id='"+uid(3)+"'");await assert.rejects(()=>build('todo_defer',data),e=>e.code==='42501');await audit("update private.la_crm_rest_sessions_v80 set locked=false where user_id='"+uid(3)+"'");
  await build('todo_defer',data);b=await build('todo_board',{case_id:id,step_id:'custom3'});const row=b.pending[0];assert.equal(row.strict_deferred,true);assert.equal(row.can_defer,false);
  let saved=await build('todo_save',{case_id:id,step_id:row.step_id,todo_id:row.todo_id,revision:row.revision,status:'done',notes:'Actual result',due_on:row.due_on});saved=await build('todo_save',{case_id:id,step_id:row.step_id,todo_id:row.todo_id,revision:saved.revision,status:'open',notes:'Correction',due_on:saved.due_on});
  assert.equal(saved.strict_deferred,true);await assert.rejects(()=>build('todo_save',{case_id:id,step_id:row.step_id,todo_id:row.todo_id,revision:saved.revision,status:'open',notes:'Correction',due_on:'2099-01-01'}),/nicht weiter aufgeschoben/);
 });
 await t.test('business audit covers carry metadata without copying the important reason; helpers and legacy entry stay private',async()=>{
  const logs=(await audit("select changed_fields,details from la_operations_log_v35 where subject_type='la_onboarding_todos_v117'")).rows;assert(logs.some(x=>x.changed_fields.includes('strict_deferred')));assert(!JSON.stringify(logs).includes('Unavoidable operational emergency'));
  await assert.rejects(()=>db.query(`select private.la_onboarding_builder_base_v140('todo_get','{}')`),/permission/);await assert.rejects(()=>db.query(`select private.la_onboarding_tasks_v140('${cid}',null,null)`),/permission/);
 });
});
