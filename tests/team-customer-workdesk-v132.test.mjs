import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import {setupManagementDb} from './helpers/management-db.mjs';
const uid=n=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0');
const migration='20261115163416_team_customer_access_and_workdesk_v132.sql';
test('managed hierarchy grants customer work and separates own/team tasks with immediate revocation',{skip:!process.env.LOEWENASS_PGLITE_MODULE},async t=>{
 const {db,actor,wf,rpc,audit,id,management:m}=await setupManagementDb(t,process.env.LOEWENASS_PGLITE_MODULE);
 for(const f of ['LoewenAss_V105_Controlled_materials.sql','LoewenAss_V106_Document_types_orders.sql','LoewenAss_V108_Order_management.sql','LoewenAss_V114_Partner_forms.sql'])await db.exec(await fs.readFile(new URL('../supabase/'+f,import.meta.url),'utf8'));
 for(const f of ['20261113162937_applicant_onboarding_builder_v116.sql','20261113165710_onboarding_tasks_and_booking_v117.sql','20261113174000_onboarding_process_template_lifecycle_v118.sql','20261113184731_central_team_onboarding_structure_v119.sql'])await db.exec(await fs.readFile(new URL('../supabase/migrations/'+f,import.meta.url),'utf8'));
 await db.exec(`insert into profiles(id,role,is_active,full_name,email) values
 ('${uid(8)}','advisor',true,'Nested VP','nested@example.invalid'),('${uid(9)}','advisor',true,'Other leader','outside@example.invalid'),
 ('${uid(10)}','customer',true,'Nested customer','nested-customer@example.invalid'),('${uid(11)}','customer',true,'Foreign customer','foreign-customer@example.invalid');
 insert into staff_access(email,full_name,role,is_active) select email,full_name,role,true from profiles where id in('${uid(8)}','${uid(9)}');
 insert into auth.sessions(id,user_id) select ('60000000-0000-4000-8000-'||right(id::text,12))::uuid,id from profiles where id in('${uid(8)}','${uid(9)}');
 insert into private.la_crm_pin_v80(user_id,pin_hash,pin_version) select id,extensions.crypt('5678',extensions.gen_salt('bf',4)),'50000000-0000-4000-8000-000000000001' from profiles where id in('${uid(8)}','${uid(9)}');
 insert into private.la_crm_rest_sessions_v80(session_id,user_id,locked,verified_pin_version) select id,user_id,false,'50000000-0000-4000-8000-000000000001' from auth.sessions where user_id in('${uid(8)}','${uid(9)}');
 insert into la_customer_advisors_v28(customer_id,advisor_email) values('${uid(4)}','other@example.invalid'),('${uid(10)}','nested@example.invalid'),('${uid(11)}','outside@example.invalid');`);
 const team=async(a,d={})=>(await db.query('select public.la_team_v119($1,$2::jsonb) r',[a,JSON.stringify(d)])).rows[0].r;
 await actor(1);await team('reporting_save',{id:uid(3),revision:0,lead_id:uid(1),level:4});await team('reporting_save',{id:uid(5),revision:0,lead_id:uid(3),level:3});await team('reporting_save',{id:uid(8),revision:0,lead_id:uid(5),level:1});await team('reporting_save',{id:uid(9),revision:0,lead_id:uid(1),level:4});
 const child=id(1321),nested=id(1322),foreign=id(1323),restricted=id(1324),own=id(1325);
 for(const [cid,customer,title] of [[child,4,'Child work'],[nested,10,'Nested work'],[foreign,11,'Foreign work'],[restricted,4,'Restricted work']])await rpc('create',{id:cid,person_key:uid(customer),case_type:'consultation',person_name:title,title});
 await audit(`update private.la_workflow_cases_v91 set restricted=true where id='${restricted}'`);
 await actor(3);await rpc('create',{id:own,case_type:'consultation',person_name:'Own lead',title:'Own work'});
 await assert.rejects(()=>rpc('person',{person_key:uid(4)}),/Kein Zugriff/);
 await db.exec('reset role');const before=(await audit('select count(*)::int n from la_operations_log_v35')).rows[0].n;
 await db.exec(await fs.readFile(new URL('../supabase/migrations/'+migration,import.meta.url),'utf8'));
 assert.equal((await audit('select count(*)::int n from la_operations_log_v35')).rows[0].n,before,'Installing access rules creates no fabricated journal entries');
 const source=await fs.readFile(new URL('../supabase/migrations/20261115091944_customer_app_documents_v124.sql',import.meta.url),'utf8');
 await db.exec(source.match(/CREATE FUNCTION private\.la_app_document_scope_v124\(cid uuid,w boolean DEFAULT false\)[\s\S]*?END;\$\$;/)[0]);
 await actor(1);const due=new Date(Date.now()+7*86400000).toISOString().slice(0,10);
 const teamAction=await m('action_save',{id:id(1326),title:'Team quality work',kind:'improvement',description:'Actual team task',responsible_email:'other@example.invalid',status:'open',due_on:due});
 await m('action_save',{id:id(1327),title:'Own quality work',kind:'improvement',description:'Actual own task',responsible_email:'advisor@example.invalid',status:'open',due_on:due});
 await actor(3);
 await t.test('leaders inherit read/write for active descendants, including another leadership level',async()=>{
  for(const customer of [4,10])assert.equal((await rpc('person',{person_key:uid(customer)})).contact.customer_id,uid(customer));
  for(const cid of [child,nested]){const c=(await wf('get',{id:cid})).case;assert.equal(c.can_edit,true);await wf('case_save',{id:cid,revision:c.revision,case:{...c,next_action:'Follow up through leader'},reason:''});}
  assert.equal((await audit(`select private.la_app_document_scope_v124('${uid(4)}',true) allowed`)).rows[0].allowed,true,'Document scope follows the same current hierarchy');
  const events=(await audit(`select actor_id,changed_fields,details from la_operations_log_v35 where actor_id='${uid(3)}' and subject_type='la_workflow_cases_v91'`)).rows;assert(events.some(e=>e.changed_fields.includes('next_action')));assert(!JSON.stringify(events).includes('Follow up through leader'));
  await assert.rejects(()=>rpc('person',{person_key:uid(11)}),/Kein Zugriff/);await assert.rejects(()=>wf('get',{id:restricted}),/Zugriff|verfügbar/);
 });
 await t.test('own and team lists/counts are disjoint and never include foreign work',async()=>{
  const ownList=await m('workdesk',{scope:'own'}),teamList=await m('workdesk',{scope:'team',actor_id:uid(1)});
  assert.equal(ownList.can_team,true);assert.equal(ownList.own_count,2);assert.equal(teamList.team_count,3);
  assert(ownList.items.some(x=>x.id===own));assert(!ownList.items.some(x=>x.id===child));
  assert.deepEqual(teamList.items.map(x=>x.id).sort(),[child,nested,teamAction.id].sort());assert(!JSON.stringify(teamList).includes('Foreign work'));
  assert(teamList.items.every(x=>x.responsible_name));assert(!teamList.items.some(x=>ownList.items.some(y=>y.id===x.id)));
  await assert.rejects(()=>m('workdesk',{scope:'legacy_all'}),/Aufgaben/);
 });
 await t.test('team task editing preserves administrative approval and ownership controls',async()=>{
  let a=await m('action_get',{id:teamAction.id});assert.equal(a.responsible_email,'other@example.invalid');
  a=await m('action_save',{...a,status:'working',correction:'Followed up by leader'});assert.equal(a.status,'working');
  await assert.rejects(()=>m('action_save',{...a,responsible_email:'advisor@example.invalid'}),/Zuordnung/);
  await assert.rejects(()=>m('action_save',{...a,status:'closed'}),/Zuordnung|Abschluss/);
  const owners=(await m('bootstrap')).owners.map(p=>p.email);assert(owners.includes('other@example.invalid'));assert(owners.includes('nested@example.invalid'));assert(!owners.includes('outside@example.invalid'));
 });
 await t.test('ordinary VPs cannot access peers, leaders or arbitrary team branches',async()=>{
  await actor(8);const list=await m('workdesk',{scope:'team',all:true,root_id:uid(1)});assert.deepEqual(list.items,[]);assert.equal(list.can_team,false);
  await assert.rejects(()=>wf('get',{id:own}),/Zugriff|verfügbar/);await assert.rejects(()=>m('action_get',{id:teamAction.id}),/verfügbar/);
  await actor(5);await assert.rejects(()=>wf('get',{id:own}),/Zugriff|verfügbar/);
  await actor(4);await assert.rejects(()=>m('workdesk',{scope:'team'}),/Zugriff/);
 });
 await t.test('changing the hierarchy immediately removes inherited access and task visibility',async()=>{
  await actor(1);await team('reporting_save',{id:uid(5),revision:1,lead_id:uid(9),level:3});
  await actor(3);await assert.rejects(()=>rpc('person',{person_key:uid(4)}),/Kein Zugriff/);assert.deepEqual((await m('workdesk',{scope:'team'})).items,[]);await assert.rejects(()=>m('action_get',{id:teamAction.id}),/verfügbar/);
  assert.equal((await audit(`select private.la_app_document_scope_v124('${uid(4)}',true) allowed`)).rows[0].allowed,false);
  await actor(9);assert.equal((await wf('get',{id:child})).case.can_edit,true);
  await actor(1);await team('reporting_save',{id:uid(5),revision:2,lead_id:uid(3),level:3});
 });
 await t.test('rest locks, expired sessions and inactive identities cannot use inherited rights',async()=>{
  await actor(3);await audit(`update private.la_crm_rest_sessions_v80 set locked=true where user_id='${uid(3)}'`);
  await assert.rejects(()=>m('workdesk',{scope:'team'}),/gesperrt|abgelaufen/);await assert.rejects(()=>rpc('person',{person_key:uid(4)}),/Kein Zugriff/);
  await audit(`update private.la_crm_rest_sessions_v80 set locked=false where user_id='${uid(3)}'`);await audit(`update auth.sessions set created_at=now()-interval '13 hours' where user_id='${uid(3)}'`);
  await assert.rejects(()=>m('workdesk',{scope:'team'}),/gesperrt|abgelaufen/);
  await audit(`update auth.sessions set created_at=now() where user_id='${uid(3)}'`);await audit("update staff_access set is_active=false where email='other@example.invalid'");
  await assert.rejects(()=>rpc('person',{person_key:uid(4)}),/Kein Zugriff/);
  await audit("update staff_access set is_active=true where email='other@example.invalid'");
 });
 await t.test('Admin/Backoffice retain full scope while new helpers are not public entrypoints',async()=>{
  for(const n of [1,2]){await actor(n);assert.equal((await wf('get',{id:restricted})).case.can_edit,true);const list=await m('workdesk',{scope:'team'});assert(list.items.some(x=>x.id===foreign));}
  for(const role of ['anon','authenticated']){
   const row=(await audit(`select has_function_privilege('${role}','private.la_team_advisor_access_v132(text)','EXECUTE') allowed`)).rows[0];assert.equal(row.allowed,false);
  }
  assert.equal((await audit("select count(*)::int n from pg_trigger where tgrelid='private.la_team_reporting_v119'::regclass and tgname='la_business_audit_v95'")).rows[0].n,1);
 });
});
