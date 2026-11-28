import test from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs/promises';import {setupManagementDb} from './helpers/management-db.mjs';
const uid=n=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0');const migration=async suffix=>(await fs.readdir(new URL('../supabase/migrations/',import.meta.url))).find(x=>x.endsWith(suffix));
test('overdue actual deadlines automatically open one human quality review',{skip:!process.env.LOEWENASS_PGLITE_MODULE},async t=>{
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
 await db.exec(`create schema cron;create table cron.job(jobid bigserial primary key,jobname text unique,schedule text,command text,active boolean default true);create function cron.schedule(text,text,text) returns bigint language plpgsql as $$declare n bigint;begin insert into cron.job(jobname,schedule,command) values($1,$2,$3) on conflict(jobname) do update set schedule=excluded.schedule,command=excluded.command returning jobid into n;return n;end;$$;`);
 const before142=(await audit('select count(*)::int n from la_operations_log_v35')).rows[0].n;
 await db.exec(await fs.readFile(new URL('../supabase/migrations/'+await migration('_deadline_quality_review_v142.sql'),import.meta.url),'utf8'));
 assert.equal((await audit('select count(*)::int n from la_operations_log_v35')).rows[0].n,before142);
 const create=async n=>{const id=uid(n);await actor(3);await rpc('create',{id,case_type:'consultation',person_name:'Synthetic review client',title:'Deadline quality case'});return id;};
 const future=new Date(Date.now()+86400000).toISOString(),past=new Date(Date.now()-3600000).toISOString();
 const deadline=async(id,patch={})=>{const b=await api('get',{case_id:id});return api('save',{case_id:id,revision:b.deadline?.revision||0,due_at:b.deadline?.due_at||future,source:'Private original deadline source',status:'open',...patch});};
 const actions=async id=>(await m('actions_list',{deadline_only:true})).filter(x=>x.case_id===id);
 const save=async(a,patch={})=>m('action_save',{...a,...patch});let id,a;
 await t.test('a past-due entry opens a review immediately without inventing a nonconformity or human approval',async()=>{
  id=await create(14201);await deadline(id,{due_at:past});await actor(1);a=(await actions(id))[0];assert(a);assert.equal(a.status,'open');assert.equal(a.deadline_review_result,'');assert.equal(a.created_by,null);assert.equal(a.deadline_occurrences.length,1);assert.equal(a.responsible_email,'admin@example.invalid');assert.equal(a.checked_by,null);assert.equal(a.kind,'control');
  assert((await api('get',{case_id:id})).quality_check.id===a.id);
  await actor(3);assert.equal((await api('get',{case_id:id})).quality_check,null);await assert.rejects(()=>m('action_get',{id:a.id}),e=>e.code==='42501');await assert.rejects(()=>save(a),e=>e.code==='42501');
 });
 await t.test('the server scan runs without CRM login and repeated scans cannot produce duplicate checks',async()=>{
  const timed=await create(14202);await deadline(timed);await actor(1);assert.equal((await actions(timed)).length,0);
  await audit('alter table private.la_case_deadlines_v141 disable trigger la_deadline_quality_v142');await audit(`update private.la_case_deadlines_v141 set due_at='${past}' where case_id='${timed}'`);await audit('alter table private.la_case_deadlines_v141 enable trigger la_deadline_quality_v142');
  await actor(0,'postgres');let r=await db.query('select private.la_deadline_quality_scan_v142() n');assert.equal(r.rows[0].n,1);r=await db.query('select private.la_deadline_quality_scan_v142() n');assert.equal(r.rows[0].n,0);
  const system=(await db.query("select actor_role from la_operations_log_v35 where subject_type='la_qm_actions_v100' order by occurred_at desc limit 1")).rows[0];assert.equal(system.actor_role,'system');await actor(1);assert.equal((await actions(timed)).length,1);
  const job=(await audit("select * from cron.job where jobname='loewenass-deadline-quality-v142'")).rows[0];assert.equal(job.schedule,'* * * * *');assert(job.command.includes('la_deadline_quality_scan_v142'));
  await actor(3);await assert.rejects(()=>db.query('select private.la_deadline_quality_scan_v142()'),/permission/);
 });
 await t.test('a new overdue date continues the existing open check and stale editors cannot overwrite it',async()=>{
  await actor(1);let before=(await actions(id))[0];before=await save(before,{status:'working',deadline_review_result:'not_missed',deadline_customer_effects:'Initial evidence assessment still in progress'});await actor(3);await deadline(id,{due_at:new Date(Date.now()-1800000).toISOString(),reason:'Provider corrected the actual external deadline'});await actor(1);const after=(await actions(id))[0];assert.equal(after.id,before.id);assert.equal(after.deadline_occurrences.length,2);assert.equal(after.revision,before.revision+1);assert.equal(after.deadline_review_result,'');await assert.rejects(()=>save(before),e=>e.code==='40001');a=after;
  await assert.rejects(()=>save(a,{case_id:uid(14202)}),/Vorgangsbezug/);await assert.rejects(()=>save(a,{responsible_email:'advisor@example.invalid'}),/Verantwortung/);
 });
 await t.test('BO and Admin each get one shared open check, with no duplicate inside a workdesk view',async()=>{
  for(const n of[1,2]){await actor(n);const b=await m('workdesk',{scope:'own'}),rows=b.items.filter(x=>x.source==='action'&&x.id===a.id);assert.equal(rows.length,1);assert.equal(rows[0].deadline_quality,true);assert.equal(rows[0].can_represent,false);assert.equal(b.own_count,b.items.length);const all=await m('actions_list',{deadline_only:true,open_only:true});assert(all.some(x=>x.id===a.id));}
  await actor(8);assert(!(await m('workdesk',{scope:'own'})).items.some(x=>x.id===a.id));await assert.rejects(()=>m('action_get',{id:a.id}),e=>e.code==='42501');
 });
 await t.test('completing or rescheduling the operational deadline never silently closes its quality review',async()=>{
  await actor(3);await deadline(id,{status:'met',confirmed:true,proof:'Actual submission receipt now documented'});let c=(await wf('get',{id})).case;await wf('case_save',{id,revision:c.revision,case:{...c,lifecycle:'closed'},reason:'Operational case completed'});
  await actor(2);assert(!['closed','na'].includes((await actions(id))[0].status));assert((await m('workdesk',{scope:'own'})).items.some(x=>x.source==='action'&&x.id===a.id));
 });
 await t.test('closure needs the human outcome, customer consequences and evidence; unsupported dismissal fails',async()=>{
  await actor(2);a=(await actions(id))[0];const completion={status:'closed',correction:'Original receipts reviewed and operational documentation corrected',effect_evidence:'Receipt dated before the original deadline, verified in source file',checked_on:today};
  await assert.rejects(()=>save(a,completion),/Prüfergebnis/);await assert.rejects(()=>save(a,{...completion,deadline_review_result:'not_missed',deadline_customer_effects:''}),/Kundenfolgen/);await assert.rejects(()=>save(a,{status:'na',reason:'Dismiss without evidence'}),/Prüfung abgeschlossen/);
  a=await save(a,{...completion,deadline_review_result:'not_missed',deadline_customer_effects:'No actual customer loss; timely submission supported by original receipt.'});assert.equal(a.status,'closed');assert.equal(a.checked_by,uid(2));assert.equal(a.deadline_review_result,'not_missed');
  assert(!(await m('workdesk',{scope:'own'})).items.some(x=>x.source==='action'&&x.id===a.id));assert(!(await m('actions_list',{deadline_only:true,open_only:true})).some(x=>x.id===a.id));assert((await actions(id)).some(x=>x.id===a.id));
 });
 await t.test('closed findings are not recreated for the same deadline and a confirmed miss needs cause and measures',async()=>{
  await actor(0,'postgres');await db.query('select private.la_deadline_quality_scan_v142()');await actor(1);assert.equal((await actions(id)).length,1);
  const check=(await actions(uid(14202)))[0],completion={status:'closed',deadline_review_result:'missed',deadline_customer_effects:'Potential customer disadvantage identified for review',correction:'Provider contacted and remedial steps agreed',effect_evidence:'Remedial steps checked against provider confirmation',checked_on:today};
  await assert.rejects(()=>save(check,completion),/Ursache/);const done=await save(check,{...completion,cause:'Original documents were not sent before the due time'});assert.equal(done.status,'closed');
  await actor(0,'postgres');await db.query('select private.la_deadline_quality_scan_v142()');await actor(1);assert.equal((await actions(uid(14202))).length,1);
  await actor(3);await deadline(uid(14202),{due_at:new Date(Date.now()-900000).toISOString(),reason:'A genuinely different actual deadline now applies'});await actor(1);const history=await actions(uid(14202));assert.equal(history.length,2);assert.equal(history.filter(x=>x.status==='closed').length,1);assert.equal(history.filter(x=>x.status==='open').length,1);
 });
 await t.test('a deadline completed before the next scheduled scan still captures the earlier overdue open state',async()=>{
  const fast=await create(14203);await deadline(fast);
  await audit('alter table private.la_case_deadlines_v141 disable trigger la_deadline_quality_v142');await audit(`update private.la_case_deadlines_v141 set due_at='${past}' where case_id='${fast}'`);await audit('alter table private.la_case_deadlines_v141 enable trigger la_deadline_quality_v142');
  await deadline(fast,{status:'met',confirmed:true,proof:'Actual evidence entered after the recorded deadline'});await actor(2);const found=await actions(fast);assert.equal(found.length,1);assert.equal(found[0].status,'open');assert.equal(found[0].deadline_review_result,'');
 });
 await t.test('ordinary QM actions keep their established permissions and cannot forge automatic-detection metadata',async()=>{
  await actor(1);let ordinary=await m('action_save',{id:uid(14299),title:'Ordinary improvement',kind:'improvement',description:'Existing manual process',reference:'',iso_point:null,case_id:null,responsible_email:'advisor@example.invalid',status:'open',due_on:today,deadline_detected_at:past,deadline_review_result:'missed',deadline_customer_effects:'Forged metadata'});assert.equal(ordinary.deadline_detected_at,null);assert.equal(ordinary.deadline_review_result,'');
  assert(!(await m('actions_list',{deadline_only:true})).some(x=>x.id===ordinary.id));await actor(3);ordinary=await save(ordinary,{status:'working'});assert.equal(ordinary.status,'working');await actor(1);ordinary=await save(ordinary,{status:'na',reason:'No longer needed after actual review'});assert.equal(ordinary.status,'na');
 });
 await t.test('journal captures changed fields without copying source or assessment text; helper access stays private',async()=>{
  const logs=(await audit("select changed_fields,details from la_operations_log_v35 where subject_type='la_qm_actions_v100'")).rows;assert(logs.some(x=>x.changed_fields.includes('deadline_occurrences')));assert(!JSON.stringify(logs).includes('Private original deadline source'));assert(!JSON.stringify(logs).includes('Potential customer disadvantage'));
  await assert.rejects(()=>db.query('select * from private.la_qm_actions_v100'),/permission/);await actor(0,'anon');await assert.rejects(()=>m('actions_list',{deadline_only:true}),e=>e.code==='42501');
 });
});
