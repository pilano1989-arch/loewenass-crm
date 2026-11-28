import test from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs/promises';import {setupManagementDb} from './helpers/management-db.mjs';
const migration=await fs.readFile(new URL('../supabase/migrations/20261122212402_customer_duplicate_approval_v164.sql',import.meta.url),'utf8'),modulePath=process.env.LOEWENASS_PGLITE_MODULE;
test('potential duplicate customer creation requires a current Backoffice decision without expanding existing customer access',{skip:!modulePath},async t=>{
 const {db,actor,rpc,wf,audit,id}=await setupManagementDb(t,modulePath);await db.exec('create table public.la_customer_master_data_v25(customer_id uuid primary key,phone text,mobile text);');
 const session=await fs.readFile(new URL('../supabase/migrations/20261115163416_team_customer_access_and_workdesk_v132.sql',import.meta.url),'utf8');await db.exec(session.slice(session.indexOf('CREATE FUNCTION private.la_crm_session_open_v132'),session.indexOf('CREATE FUNCTION private.la_team_advisor_access_v132')));
 const before=(await audit('select count(*)::int n from la_operations_log_v35')).rows[0].n;await db.exec(migration);assert.equal((await audit('select count(*)::int n from la_operations_log_v35')).rows[0].n,before,'DDL does not fabricate business evidence');
 const req=async(action,data={})=>(await db.query('select public.la_customer_duplicates_v164($1,$2::jsonb) r',[action,JSON.stringify(data)])).rows[0].r;
 const payload=n=>({id:id(n),person_name:'New Person '+n,person_email:'fresh'+n+'@example.invalid',phone:'',title:'Beratung',contact_kind:'person'});
 const pending=async n=>(await req('list')).rows.find(r=>r.proposal.id===id(n));
 let request,bo;
 await t.test('only active, unlocked internal accounts read requests; original core entry points are private',async()=>{
  for(const [n,role] of [[0,'anon'],[4,'authenticated'],[6,'authenticated'],[1,'service_role']]){await actor(n,role);await assert.rejects(()=>req('list'),/permission|aktive CRM/);}
  await actor(3);for(const f of ['la_workspace_core_v164','la_workflow_core_v164'])await assert.rejects(()=>db.query('select private.'+f+'($1,$2::jsonb)',['create',JSON.stringify({...payload(200),kind:'customer'})]),/permission/);
  await db.exec('reset role');await db.exec("update private.la_crm_rest_sessions_v80 set locked=true where user_id='00000000-0000-4000-8000-000000000003'");await actor(3);await assert.rejects(()=>req('list'),/entsperren/);await db.exec('reset role');await db.exec("update private.la_crm_rest_sessions_v80 set locked=false");
 });
 await t.test('a distinct person is created normally; a repeated email is queued without creating a second customer case',async()=>{
  await actor(3);const clean=await rpc('create',payload(201));assert.equal(clean.person_key,id(201));const result=await rpc('create',{...payload(202),person_email:' CUSTOMER@example.invalid ',owner_email:'other@example.invalid'});assert.equal(result.duplicate_review_required,true);request=result.request_id;
  assert.equal((await audit(`select count(*)::int n from private.la_workflow_cases_v91 where id='${id(202)}'`)).rows[0].n,0);
  const own=(await req('list')).rows[0];assert.equal(own.proposal.owner_email,'advisor@example.invalid');assert(!own.matches);assert(!own.match_fingerprint);assert(!JSON.stringify(own).includes('00000000-0000-4000-8000-000000000004'));
  assert.equal((await rpc('create',{...payload(202),person_email:' CUSTOMER@example.invalid ',owner_email:'other@example.invalid'})).request_id,request);await assert.rejects(()=>rpc('create',{...payload(202),person_email:'changed@example.invalid'}),/bereits eingereicht/);
  await actor(5);assert.equal((await req('list')).rows.length,0);await assert.rejects(()=>db.query('select * from private.la_customer_intake_requests_v164'),/permission/);
 });
 await t.test('VP and Admin cannot approve; BO sees actual matching fields and must justify its decision',async()=>{
  await actor(2);bo=await pending(202);assert.equal(bo.matches[0].reasons[0],'E-Mail');assert.equal(bo.matches[0].person_key,'00000000-0000-4000-8000-000000000004');
  for(const who of [1,3,5]){await actor(who);await assert.rejects(()=>req('decide',{id:request,revision:1,match_fingerprint:bo.match_fingerprint,decision:'approved',note:'Legitimate distinct person'}),/Nur das Backoffice/);}
  await actor(2);await assert.rejects(()=>req('decide',{id:request,revision:1,match_fingerprint:bo.match_fingerprint,decision:'approved',note:' '}),/begründen/);
 });
 await t.test('approval creates exactly one case assigned to the requesting VP; retry cannot create another',async()=>{
  await actor(2);const decision={id:request,revision:bo.revision,match_fingerprint:bo.match_fingerprint,decision:'approved',note:'Separate person confirmed by BO'};await req('decide',decision);await req('decide',decision);
  const c=(await wf('get',{id:id(202)})).case;assert.equal(c.owner_email,'advisor@example.invalid');assert.equal(c.created_by,'00000000-0000-4000-8000-000000000002');assert.equal(c.person_key,id(202));
  await actor(3);const rows=await req('list',{include_closed:true});assert(rows.has_requests);assert.equal(rows.rows[0].result_person_key,id(202));assert.equal((await wf('get',{id:id(202)})).case.id,id(202));
 });
 await t.test('direct workflow creation cannot bypass the review, and a foreign existing-person marker grants no access',async()=>{
  await actor(3);await assert.rejects(()=>wf('create',{...payload(203),kind:'customer',person_email:'customer@example.invalid'}),/Backoffice/);await assert.rejects(()=>wf('create',{...payload(203),kind:'customer',existing_person_key_v164:'00000000-0000-4000-8000-000000000004'}),/Keine Bearbeitung/);
  const extra=await rpc('create',{...payload(204),person_key:id(201),person_email:'fresh201@example.invalid'});assert.equal(extra.person_key,id(201));const claim=await rpc('create',{...payload(208),case_type:'claim',person_key:id(201)});assert.equal((await wf('get',{id:claim.id})).case.case_type,'claim');const onboarding=await wf('create',{...payload(209),kind:'onboarding',person_email:'customer@example.invalid'});assert.equal((await wf('get',{id:onboarding.id})).case.kind,'onboarding');
 });
 await t.test('German phone formats and normalized names detect possible duplicates without assuming identity',async()=>{
  await db.exec('reset role');await db.query('insert into public.la_customer_master_data_v25 values($1,$2,$3)',['00000000-0000-4000-8000-000000000004','0221 1234567','0170 1234567']);await actor(3);
  assert((await rpc('create',{...payload(205),phone:'+49 170 1234567'})).duplicate_review_required);assert((await rpc('create',{...payload(206),person_name:'CUSTOMER'})).duplicate_review_required);assert((await rpc('create',{...payload(207),phone:'0049 221 1234567'})).duplicate_review_required);
 });
 await t.test('a changed candidate list invalidates an old review before any case is created',async()=>{
  await actor(2);const row=await pending(205);await db.exec('reset role');await db.query('update profiles set full_name=$1 where id=$2',['Customer renamed','00000000-0000-4000-8000-000000000004']);await actor(2);await assert.rejects(()=>req('decide',{id:row.id,revision:row.revision,match_fingerprint:row.match_fingerprint,decision:'approved',note:'Old screen'}),/geändert/);assert.equal((await audit(`select count(*)::int n from private.la_workflow_cases_v91 where id='${id(205)}'`)).rows[0].n,0);
 });
 await t.test('using an existing customer records the decision and never grants a VP access to that customer',async()=>{
  await actor(2);const row=await pending(207),target=row.matches[0].person_key;await req('decide',{id:row.id,revision:row.revision,match_fingerprint:row.match_fingerprint,decision:'existing',target_person_key:target,note:'Already exists; assignment requires normal permissions'});
  await actor(3);const existing=(await req('list',{include_closed:true})).rows.find(r=>r.id===row.id);assert.equal(existing.result_person_key,null);assert(!existing.matches);await assert.rejects(()=>rpc('person',{person_key:target}),/Kein Zugriff/);
 });
 await t.test('rejection keeps the person uncreated; reserved request IDs cannot be reused through another entry point',async()=>{
  await actor(2);const row=await pending(206);await req('decide',{id:row.id,revision:row.revision,match_fingerprint:row.match_fingerprint,decision:'rejected',note:'Not a new customer'});await actor(3);await assert.rejects(()=>wf('create',{...payload(206),kind:'customer',person_name:'Different',person_email:'different@example.invalid'}),/Prüfantrag/);assert.equal((await audit(`select count(*)::int n from private.la_workflow_cases_v91 where id='${id(206)}'`)).rows[0].n,0);
 });
 await t.test('the business journal covers requests, decisions and later fields using real actors and field names only',async()=>{
  const logs=(await audit("select * from la_operations_log_v35 where subject_type='la_customer_intake_requests_v164'")).rows;assert(logs.some(x=>x.actor_id==='00000000-0000-4000-8000-000000000002'&&x.changed_fields.includes('decision_note')));assert(!JSON.stringify(logs).includes('Separate person confirmed'));assert(!JSON.stringify(logs).includes('CUSTOMER@example.invalid'));await db.exec('reset role');await db.exec('alter table private.la_customer_intake_requests_v164 add column future_note text');await actor(2);await db.exec('reset role');await db.query('update private.la_customer_intake_requests_v164 set future_note=$1 where id=$2',['Private future value',request]);const last=(await audit("select * from la_operations_log_v35 where subject_type='la_customer_intake_requests_v164' order by occurred_at desc limit 1")).rows[0];assert(last.changed_fields.includes('future_note'));assert(!JSON.stringify(last).includes('Private future value'));
 });
});
