import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import {setupManagementDb} from './helpers/management-db.mjs';
const uid=n=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0');
const version=async suffix=>(await fs.readdir(new URL('../supabase/migrations/',import.meta.url))).find(x=>x.endsWith(suffix));
test('task representation requires a genuine reason/urgency and ends with the concrete task',{skip:!process.env.LOEWENASS_PGLITE_MODULE},async t=>{
 const {db,actor,rpc,wf,audit,id,management:m}=await setupManagementDb(t,process.env.LOEWENASS_PGLITE_MODULE);
 for(const f of ['LoewenAss_V105_Controlled_materials.sql','LoewenAss_V106_Document_types_orders.sql','LoewenAss_V108_Order_management.sql','LoewenAss_V114_Partner_forms.sql'])await db.exec(await fs.readFile(new URL('../supabase/'+f,import.meta.url),'utf8'));
 for(const f of ['20261113162937_applicant_onboarding_builder_v116.sql','20261113165710_onboarding_tasks_and_booking_v117.sql','20261113174000_onboarding_process_template_lifecycle_v118.sql','20261113184731_central_team_onboarding_structure_v119.sql',await version('_team_customer_access_and_workdesk_v132.sql')])await db.exec(await fs.readFile(new URL('../supabase/migrations/'+f,import.meta.url),'utf8'));
 await db.exec(`insert into profiles(id,role,is_active,full_name,email) values('${uid(8)}','advisor',true,'Deputy','deputy@example.invalid'),('${uid(9)}','advisor',true,'Foreign VP','foreign@example.invalid');
 insert into staff_access(email,full_name,role,is_active) select email,full_name,role,true from profiles where id in('${uid(8)}','${uid(9)}');
 insert into auth.sessions(id,user_id) select ('60000000-0000-4000-8000-'||right(id::text,12))::uuid,id from profiles where id in('${uid(8)}','${uid(9)}');
 insert into private.la_crm_pin_v80(user_id,pin_hash,pin_version) select id,extensions.crypt('5678',extensions.gen_salt('bf',4)),'50000000-0000-4000-8000-000000000001' from profiles where id in('${uid(8)}','${uid(9)}');
 insert into private.la_crm_rest_sessions_v80(session_id,user_id,locked,verified_pin_version) select id,user_id,false,'50000000-0000-4000-8000-000000000001' from auth.sessions where user_id in('${uid(8)}','${uid(9)}');
 insert into la_customer_advisors_v28(customer_id,advisor_email) values('${uid(4)}','other@example.invalid');`);
 const team=async(a,d={})=>(await db.query('select public.la_team_v119($1,$2::jsonb) r',[a,JSON.stringify(d)])).rows[0].r;
 await actor(1);for(const [n,lead] of [[3,1],[5,3],[8,3],[9,1]])await team('reporting_save',{id:uid(n),revision:0,lead_id:uid(lead),level:2});
 const cases=[];for(let n=1;n<=4;n++){const cid=id(1330+n);await rpc('create',{id:cid,person_key:uid(4),case_type:'consultation',person_name:'Synthetic customer',title:'Task '+n});cases.push(cid);}
 await db.exec('reset role');await db.exec("create table public.la_customer_master_data_v25(customer_id uuid primary key);alter table storage.objects add unique(bucket_id,name);grant select,insert,update,delete on storage.objects to authenticated,anon;");await db.exec(await fs.readFile(new URL('../supabase/migrations/20261114172135_central_process_documents_v120.sql',import.meta.url),'utf8'));
 const before=(await audit('select count(*)::int n from la_operations_log_v35')).rows[0].n;
 await db.exec('reset role');await db.exec(await fs.readFile(new URL('../supabase/migrations/'+await version('_conditional_task_representation_v133.sql'),import.meta.url),'utf8'));
 assert.equal((await audit('select count(*)::int n from la_operations_log_v35')).rows[0].n,before);
 const rep=async(a,d={})=>(await db.query('select public.la_task_representation_v133($1,$2::jsonb) r',[a,JSON.stringify(d)])).rows[0].r;
 const deadline=new Date(Date.now()+86400000).toISOString();
 const input=async cid=>{const o=await rep('options',{source:'case',task_id:cid});return {source:'case',task_id:cid,task_revision:o.task.revision,deputy_profile_id:uid(8),reason_code:'absence',deadline_reason:'The existing deadline cannot be met during the absence.',required_by:deadline,deadline_at_risk:true,assignment_text:'Handle the current qualification task'};};
 let rid;
 await t.test('no ordinary VP, customer or foreign leader can reassign; reason, urgency, deadline and freshness are mandatory',async()=>{
  for(const n of [4,5,8,9]){await actor(n);await assert.rejects(()=>rep('options',{source:'case',task_id:cases[0]}),/Vertretungsbereich|Sitzung|verfügbar/);}
  await actor(3);const data=await input(cases[0]);
  for(const patch of [{deadline_at_risk:false},{deadline_reason:''},{reason_code:'arbitrary'},{assignment_text:''},{required_by:''},{task_revision:-1},{deputy_profile_id:uid(9)}])await assert.rejects(()=>rep('assign',{...data,...patch}),/Vertretung|Erledigungszeitpunkt|geändert|Struktur/);
  const r=await rep('assign',{...data,appointed_by:uid(9),original_profile_id:uid(9)});rid=r.representation_id;
  await assert.rejects(()=>rep('assign',data),/bereits/);
  const saved=(await audit(`select * from private.la_task_representations_v133 where id='${rid}'`)).rows[0];assert.equal(saved.original_profile_id,uid(5));assert.equal(saved.appointed_by,uid(3));assert.equal(saved.status,'active');
 });
 await t.test('only effective responsibility moves; primary adviser and case owner remain unchanged',async()=>{
  await actor(5);const own=await m('workdesk',{scope:'own'}),team=await m('workdesk',{scope:'team'});assert(!own.items.some(x=>x.id===cases[0]));assert(team.items.some(x=>x.id===cases[0]&&x.original_responsible_name));
  await actor(8);const desk=await m('workdesk',{scope:'own'});assert(desk.items.some(x=>x.id===cases[0]&&x.representation_id===rid));
  const c=(await wf('get',{id:cases[0]})).case;assert.equal(c.owner_email,'other@example.invalid');assert.equal(c.task_representation.deputy_only,true);
  assert.equal((await audit(`select advisor_email from la_customer_advisors_v28 where customer_id='${uid(4)}'`)).rows[0].advisor_email,'other@example.invalid');
  await assert.rejects(()=>wf('case_save',{id:c.id,revision:c.revision,case:{...c,owner_email:'deputy@example.invalid'}}),/Vertretung/);
  await assert.rejects(()=>wf('step_save',{id:c.id,revision:c.revision,step_id:'strategy',step:{status:'working',checks:{}}}),/Vertretung/);
  await assert.rejects(()=>wf('file_reserve',{case_id:c.id,step_id:'strategy',filename:'Proof.pdf',title:'Wrong step',size:100}),/Vertretung/);
 });
 await t.test('return from absence does not end representation; actual completion does, without granting permanent customer access',async()=>{
  await actor(5);assert((await rep('options',{source:'case',task_id:cases[0]})).representation.id===rid);await audit(`update private.la_task_representations_v133 set required_by=now()-interval '2 days',created_at=now()-interval '90 days' where id='${rid}'`);assert.equal((await rep('options',{source:'case',task_id:cases[0]})).representation.status,'active','Deadline and elapsed absence do not expire the representation');
  await actor(8);const current=(await rep('options',{source:'case',task_id:cases[0]})).representation;
  await assert.rejects(()=>rep('complete',{representation_id:rid,revision:current.revision,confirmed:false,result_note:'Actual result'}),/Erledigung/);
  await rep('complete',{representation_id:rid,revision:current.revision,confirmed:true,result_note:'The requested contact and result are documented.'});
  assert.equal((await rep('complete',{representation_id:rid,revision:current.revision,confirmed:true,result_note:'Retry'})).already_ended,true);
  await assert.rejects(()=>wf('get',{id:cases[0]}),/verfügbar/);
  const history=await rep('options',{source:'case',task_id:cases[0]});assert.equal(history.representation.status,'completed');assert.equal(history.task.title,'Vertretungsauftrag');assert.equal(history.can_cancel,false);assert.equal(history.history.length,1);
  await actor(5);assert((await m('workdesk',{scope:'own'})).items.some(x=>x.id===cases[0]));
 });
 await t.test('saving the actual process step ends its representation but keeps the customer process alive',async()=>{
  await actor(3);const r=await rep('assign',await input(cases[1]));
  await actor(8);const c=(await wf('get',{id:cases[1]})).case;
  const result=await wf('step_save',{id:c.id,revision:c.revision,step_id:'qualify',step:{status:'done',checks:{c1:true,c2:true,c3:true},outcome:'appointment',appointment_at:new Date(Date.now()+86400000).toISOString()}});
  assert.equal(result.representation_ended,true);await assert.rejects(()=>wf('get',{id:c.id}),/verfügbar/);
  const saved=(await audit(`select status from private.la_task_representations_v133 where id='${r.representation_id}'`)).rows[0];assert.equal(saved.status,'completed');
  await actor(5);assert.equal((await wf('get',{id:c.id})).case.lifecycle,'active');const original=(await wf('get',{id:c.id})).case;await wf('step_save',{id:c.id,revision:original.revision,step_id:'qualify',step:{...original.steps.qualify,status:'working',reason:'Actual correction after the finished task'}});await actor(8);await assert.rejects(()=>wf('get',{id:c.id}),/verfügbar/);
 });
 await t.test('QM representation can perform work but cannot change ownership or approve its own effectiveness',async()=>{
  await actor(1);let a=await m('action_save',{id:id(1340),title:'Fix actual issue',kind:'improvement',responsible_email:'other@example.invalid',due_on:deadline.slice(0,10),status:'open'});
  await actor(3);const o=await rep('options',{source:'action',task_id:a.id});const r=await rep('assign',{...await input(cases[2]),source:'action',task_id:a.id,task_revision:o.task.revision});
  await actor(8);a=await m('action_get',{id:a.id});await assert.rejects(()=>m('action_save',{...a,status:'closed'}),/Zuordnung|Abschluss/);
  await m('action_save',{...a,status:'verification',correction:'Actual fix performed',success_criterion:'Observed result is correct'});
  await assert.rejects(()=>m('action_get',{id:a.id}),/verfügbar/);assert.equal((await audit(`select status from private.la_task_representations_v133 where id='${r.representation_id}'`)).rows[0].status,'completed');
 });
 await t.test('cancellation stays distinct from completion and history survives another representation',async()=>{
  await actor(3);const assigned=await rep('assign',await input(cases[0]));const opts=await rep('options',{source:'case',task_id:cases[0]});assert.equal(opts.history.length,2);
  await actor(5);await assert.rejects(()=>rep('cancel',{representation_id:assigned.representation_id,revision:1,result_note:'Attempt by the original VP without authority'}),e=>e.code==='42501');
  await actor(3);await rep('cancel',{representation_id:assigned.representation_id,revision:1,result_note:'Wrong person selected; correction documented.'});
  await actor(8);const response=await rep('complete',{representation_id:assigned.representation_id,revision:1,confirmed:true,result_note:'Late retry'});assert.equal(response.already_ended,true);assert.equal(response.status,'cancelled');
 });
 await t.test('deactivation, rest lock, foreign scopes and changed tasks revoke temporary access; audit exposes field names only',async()=>{
  await actor(3);const r=await rep('assign',await input(cases[3]));
  await actor(8);await audit(`update profiles set archived_at=now() where id='${uid(4)}'`);await assert.rejects(()=>wf('get',{id:cases[3]}),/verfügbar/);const hidden=await rep('options',{source:'case',task_id:cases[3]});assert.equal(hidden.task.title,'Vertretungsauftrag');assert.equal(hidden.can_finish,false);await audit(`update profiles set archived_at=null where id='${uid(4)}'`);await audit(`update profiles set is_active=false where id='${uid(8)}'`);await assert.rejects(()=>wf('get',{id:cases[3]}),/Zugriff|verfügbar/);await audit(`update profiles set is_active=true where id='${uid(8)}'`);await audit("update staff_access set is_active=false where email='deputy@example.invalid'");await assert.rejects(()=>rep('options',{source:'case',task_id:cases[3]}),e=>e.code==='42501');await audit("update staff_access set is_active=true where email='deputy@example.invalid'");await audit(`update private.la_crm_rest_sessions_v80 set locked=true where user_id='${uid(8)}'`);await assert.rejects(()=>wf('get',{id:cases[3]}),/verfügbar/);
  await audit(`update private.la_crm_rest_sessions_v80 set locked=false where user_id='${uid(8)}'`);assert((await wf('get',{id:cases[3]})).case.can_edit);
  await actor(1);await team('reporting_save',{id:uid(8),revision:1,lead_id:uid(9),level:2});await actor(8);await assert.rejects(()=>wf('get',{id:cases[3]}),/verfügbar/);
  const trigger=(await audit("select count(*)::int n from pg_trigger where tgrelid='private.la_task_representations_v133'::regclass and tgname='la_business_audit_v95'")).rows[0].n;assert.equal(trigger,1);
  const logs=(await audit("select changed_fields,details from la_operations_log_v35 where subject_type='la_task_representations_v133'")).rows;assert(logs.some(x=>x.changed_fields.includes('deputy_profile_id')));assert(logs.some(x=>x.changed_fields.includes('status')));assert(!JSON.stringify(logs).includes('absence'));
  await assert.rejects(()=>db.query('select * from private.la_task_representations_v133'),/permission/);
 });
});
