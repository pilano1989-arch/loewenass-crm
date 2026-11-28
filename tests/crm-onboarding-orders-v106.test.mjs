import test from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs/promises';
import {setupManagementDb} from './helpers/management-db.mjs';
import {DOCUMENT_TYPES,documentClassification,documentTypeCode,documentCategoryCode,isDocumentCodeComplete} from '../lib/crm-document-catalog.mjs';
import {ORDER_FORM_CODE,onboardingOrderStatus} from '../lib/crm-onboarding-orders.mjs';
const modulePath=process.env.LOEWENASS_PGLITE_MODULE;
test('Skripts and flyers keep their type across areas; material orders remain forms',()=>{
 assert.equal(DOCUMENT_TYPES.SKR,'Skript');assert.equal(DOCUMENT_TYPES.FL,'Flyer');assert.equal(DOCUMENT_TYPES.FO,'Formular');assert(!Object.hasOwn(DOCUMENT_TYPES,'MBS'));assert(!Object.hasOwn(DOCUMENT_TYPES,'VK'));
 assert.equal(documentTypeCode('AK-FO_Leitfaden','SKR'),'AK-SKR_Leitfaden');assert.equal(documentCategoryCode('AK-SKR_Leitfaden','03'),'03-SKR_Leitfaden');assert.equal(documentCategoryCode('AK-SKR_Leitfaden',''),'Leitfaden');
 assert.equal(documentClassification('AK-SKR_Leitfaden').type,'SKR');assert(isDocumentCodeComplete('AK-SKR_Leitfaden'));assert(isDocumentCodeComplete('AK-FL_Unternehmen'));assert(!isDocumentCodeComplete('AK-SKR_'));
 assert.equal(ORDER_FORM_CODE,'SO-FO_Materialbestellung');assert.equal(documentClassification(ORDER_FORM_CODE).categoryId,'SO');assert.equal(onboardingOrderStatus(null),'Nach Vertragsanforderung verfügbar');assert.equal(onboardingOrderStatus({contract_requested_on:'2026-01-01',order_status:'open'}),'Bestellung noch offen');assert.equal(onboardingOrderStatus({contract_requested_on:'2026-01-01',order_status:'ordered'}),'Bestellung übermittelt');
});
test('Actual requests unlock onboarding orders with role, sequence, correction and journal controls',{skip:!modulePath},async t=>{
 const {db,actor,wf,management:m,audit,id}=await setupManagementDb(t,modulePath);
 await db.exec('alter table storage.objects add unique(bucket_id,name);grant select,insert,update,delete on storage.objects to authenticated,anon;');
 await db.exec(await fs.readFile(new URL('../supabase/LoewenAss_V105_Controlled_materials.sql',import.meta.url),'utf8'));
 await actor(1);const cid=id(601),historic=id(602);const create=async(cid,email='advisor@example.invalid')=>wf('create',{id:cid,kind:'onboarding',person_name:'Test Partner',person_email:email,title:'Onboarding'});
 const step=async(cid,stepId,status='done',extra={})=>{const d=(await wf('get',{id:cid})).case,def=d.template.steps.find(s=>s.id===stepId);return wf('step_save',{id:cid,revision:d.revision,step_id:stepId,step:{status,checks:Object.fromEntries(def.checks.map(ch=>[ch.id,true])),...extra}});};
 await create(historic,'legacy@example.invalid');for(const s of ['application','response','kickoff'])await step(historic,s);
 await db.exec('reset role');const before=(await db.query('select count(*)::int n from la_operations_log_v35')).rows[0].n;
 await db.exec(await fs.readFile(new URL('../supabase/LoewenAss_V106_Document_types_orders.sql',import.meta.url),'utf8'));
 assert.equal((await db.query('select count(*)::int n from la_operations_log_v35')).rows[0].n,before,'Installing software fabricates no business evidence');
 const rpc=async(action,data={})=>(await db.query('select public.la_onboarding_order_v106($1,$2::jsonb) r',[action,JSON.stringify(data)])).rows[0].r;
 const library=async(action,data={})=>(await db.query('select public.la_document_library_v105($1,$2::jsonb) r',[action,JSON.stringify(data)])).rows[0].r;
 const today=(await db.query("select (now() at time zone 'Europe/Berlin')::date::text d")).rows[0].d;
 let task;
 await t.test('Historical completions are preserved; reads do not invent an order',async()=>{
  await actor(1);const old=await rpc('get',{case_id:historic});assert(old.historical);assert(!old.resolved);assert.equal(old.revision,0);assert.equal((await wf('get',{id:historic})).case.steps.kickoff.status,'done');await step(historic,'kickoff');
  assert.equal((await audit('select count(*)::int n from private.la_onboarding_orders_v106')).rows[0].n,0);
  await create(cid);for(const s of ['application','response'])await step(cid,s);task=await rpc('get',{case_id:cid});assert.equal(task.can_confirm,true);assert.equal(task.historical,false);assert.equal(task.revision,0);
 });
 await t.test('Only active authorized roles read; own partner may order but cannot confirm a request',async()=>{
  for(const [n,role]of[[0,'anon'],[4,'authenticated'],[6,'authenticated'],[1,'service_role']]){await actor(n,role);await assert.rejects(()=>rpc('get',{case_id:cid}),/permission|Kein Zugriff/);}
  await actor(5);await assert.rejects(()=>rpc('get',{case_id:cid}),/nicht verfügbar/);
  await actor(3);const own=await rpc('get',{case_id:cid});assert(own.can_order);assert(!own.can_confirm);await assert.rejects(()=>rpc('request_save',{case_id:cid,revision:0,contract_requested_on:today,contract_reference:'Actual request'}),/nur Admin und Backoffice/);await assert.rejects(()=>rpc('order_save',{case_id:cid,revision:0,order_status:'ordered'}),/Zuerst die tatsächlich/);await assert.rejects(()=>db.query('select * from private.la_onboarding_orders_v106'),/permission/);
 });
 await t.test('A checkbox cannot bypass the actual request and material-order task',async()=>{
  await actor(1);await assert.rejects(()=>step(cid,'kickoff'),/Vor dem Kick-off-Abschluss/);
  await assert.rejects(()=>rpc('request_save',{case_id:cid,revision:0,contract_requested_on:'2099-01-01',contract_reference:'Actual request'}),/Anforderungsdatum/);
  task=await rpc('request_save',{case_id:cid,revision:0,contract_requested_on:today,contract_reference:'Private request reference'});assert.equal(task.revision,1);assert(!task.resolved);
  await assert.rejects(()=>step(cid,'kickoff'),/Materialbestellung/);await assert.rejects(()=>rpc('request_save',{case_id:cid,revision:0,contract_requested_on:today,contract_reference:'Retry'}),/zwischenzeitlich geändert/);
 });
 await t.test('Ordering needs a real transmission; partner cannot exempt or rewrite it',async()=>{
  await actor(3);await assert.rejects(()=>rpc('order_save',{case_id:cid,revision:1,order_status:'na',exception_reason:'No material needed'}),/begründen Admin/);
  const data={case_id:cid,revision:1,order_status:'ordered',ordered_on:today,order_items:'Private card details',order_reference:'Private transmission reference'};
  await assert.rejects(()=>rpc('order_save',{...data,ordered_on:'2000-01-01'}),/Übermittlungsdatum/);await assert.rejects(()=>rpc('order_save',{...data,order_reference:''}),/Versandverweis/);
  task=await rpc('order_save',data);assert(task.resolved);assert.equal(task.revision,2);await assert.rejects(()=>rpc('order_save',{...data,revision:2,change_reason:'Correction reason'}),/korrigieren Admin/);
  await actor(2);await step(cid,'kickoff');assert.equal((await wf('get',{id:cid})).case.steps.kickoff.status,'done');
 });
 await t.test('Staff corrections require reasons and preserve chronological consistency',async()=>{
  await assert.rejects(()=>rpc('order_save',{case_id:cid,revision:2,order_status:'na',exception_reason:'No material needed'}),/Korrekturgrund/);
  task=await rpc('order_save',{case_id:cid,revision:2,order_status:'na',exception_reason:'Material already available',change_reason:'Order was recorded against the wrong case'});assert.equal(task.order_status,'na');assert(task.resolved);assert.equal(task.order_reference,'');
  await assert.rejects(()=>rpc('request_save',{case_id:cid,revision:3,contract_requested_on:today,contract_reference:'Updated request reference'}),/Korrekturgrund/);
  task=await rpc('request_save',{case_id:cid,revision:3,contract_requested_on:today,contract_reference:'Updated request reference',change_reason:'Clarified actual transmission'});assert.equal(task.revision,4);
  const d=(await wf('get',{id:cid})).case;await wf('case_save',{id:cid,revision:d.revision,reason:'Onboarding ended',case:{...d,lifecycle:'closed'}});assert.equal((await rpc('get',{case_id:cid})).can_order,false);await assert.rejects(()=>rpc('order_save',{case_id:cid,revision:4,order_status:'na',exception_reason:'Already available',change_reason:'Correction reason'}),/Keine Berechtigung/);
 });
 await t.test('Three-letter scripts share the same approval, storage and onboarding rules',async()=>{
  await actor(1);let d=await m('document_save',{id:id(610),document_id:'AK-SKR_Leitfaden',title:'Skript',version:'1.0',fingerprint:'',source_reference:'',responsible_email:'bo@example.invalid',authority:'loewen',status:'draft',approval_evidence:'',valid_from:null});
  await assert.rejects(()=>m('document_save',{...d,status:'approved',valid_from:today,approval_evidence:'Actual review'}),/Datei oder.*Ablageort/);
  const hash='a'.repeat(64),f=await library('file_reserve',{document_version_id:d.id,revision:d.revision,filename:'AK-SKR_Leitfaden_V1-0.pdf',mime:'application/pdf',size:20,sha256:hash});
  await db.query('insert into storage.objects(bucket_id,name,metadata) values($1,$2,$3::jsonb)',['loewenass-controlled-documents',f.path,JSON.stringify({size:20,mimetype:'application/pdf'})]);d=await library('file_confirm',{document_version_id:d.id,file_id:f.id,sha256:hash});
  await actor(3);assert.equal((await library('list')).length,0);assert.equal((await db.query('select name from storage.objects')).rows.length,0);
  await actor(1);await m('document_save',{...d,status:'approved',valid_from:today,approval_evidence:'Actual review'});await actor(3);assert.equal((await library('list'))[0].document_id,'AK-SKR_Leitfaden');assert.equal((await db.query('select name from storage.objects')).rows.length,1);
 });
 await t.test('Business audit covers the new table without copying request or order contents',async()=>{
  const triggers=(await audit("select tgname from pg_trigger where tgrelid='private.la_onboarding_orders_v106'::regclass and not tgisinternal")).rows;assert(triggers.some(r=>r.tgname==='la_business_audit_v95'));
  const logs=(await audit("select actor_id,changed_fields,details from la_operations_log_v35 where subject_type='la_onboarding_orders_v106'")).rows;assert(logs.length>=4);assert(logs.some(l=>l.actor_id==='00000000-0000-4000-8000-000000000003'&&l.changed_fields.includes('order_status')));assert(!JSON.stringify(logs).includes('Private'));assert(!JSON.stringify(logs).includes('Material already available'));
 });
});
