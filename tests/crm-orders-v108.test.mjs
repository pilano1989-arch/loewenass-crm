import test from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs/promises';import {setupManagementDb} from './helpers/management-db.mjs';
const modulePath=process.env.LOEWENASS_PGLITE_MODULE;
test('Configurable internal orders enforce requester, Backoffice, CEO approval and actual procurement',{skip:!modulePath},async t=>{
 const {db,actor,wf,audit,id}=await setupManagementDb(t,modulePath);
 for(const f of ['LoewenAss_V105_Controlled_materials.sql','LoewenAss_V106_Document_types_orders.sql'])await db.exec(await fs.readFile(new URL('../supabase/'+f,import.meta.url),'utf8'));
 const before=(await audit('select count(*)::int n from la_operations_log_v35')).rows[0].n;
 await db.exec(await fs.readFile(new URL('../supabase/LoewenAss_V108_Order_management.sql',import.meta.url),'utf8'));
 await db.exec(await fs.readFile(new URL('../supabase/LoewenAss_V109_Material_order_classification.sql',import.meta.url),'utf8'));
 assert.equal((await audit('select count(*)::int n from la_operations_log_v35')).rows[0].n,before,'Software installation creates no orders or confirmations');
 const rpc=async(action,data={})=>(await db.query('select public.la_orders_v108($1,$2::jsonb) r',[action,JSON.stringify(data)])).rows[0].r;
 const source=async(action,data={})=>(await db.query('select public.la_onboarding_order_v106($1,$2::jsonb) r',[action,JSON.stringify(data)])).rows[0].r;
 const today=(await db.query("select (now() at time zone 'Europe/Berlin')::date::text d")).rows[0].d;
 const draft=async(n,answers={f_bedarf:'Private material order',f_details:'Print details'},extra={})=>rpc('draft_save',{id:id(n),revision:0,form_version:0,answers,...extra});
 let advisorOrder,boOrder,ownOrder;
 await t.test('Active internal staff use the form; customers, inactive, anonymous and service callers cannot',async()=>{
  for(const[n,role]of[[0,'anon'],[4,'authenticated'],[6,'authenticated'],[1,'service_role']]){await actor(n,role);await assert.rejects(()=>rpc('form_get'),/permission|Kein Zugriff/);}
  await actor(3);const f=await rpc('form_get');assert.equal(f.version,0);assert.equal(f.can_configure,false);assert.equal(f.document_id,'SO-FO_Materialbestellung');await assert.rejects(()=>rpc('form_save',{version:0,fields:f.fields}),/nur der Admin/);
  advisorOrder=await draft(801,{}, {requester_id:id(1),requester_role:'admin'});assert.equal(advisorOrder.requester_id,'00000000-0000-4000-8000-000000000003');assert.equal(advisorOrder.requester_role,'advisor');await assert.rejects(()=>rpc('submit',{id:advisorOrder.id,revision:1,actual_on:today}),/Pflichtfelder/);
  await actor(1);assert.equal((await rpc('list',{filter:'all'})).total,0,'Others cannot inspect personal drafts');await assert.rejects(()=>rpc('get',{id:advisorOrder.id}),/nicht verfügbar/);
 });
 await t.test('Advisor hands off with a date; only BO can forward and only CEO can approve',async()=>{
  await actor(3);advisorOrder=await rpc('draft_save',{id:advisorOrder.id,revision:1,answers:{f_bedarf:'Private material order'}});
  await assert.rejects(()=>rpc('submit',{id:advisorOrder.id,revision:2,actual_on:'2099-01-01'}),/Weitergabedatum/);
  advisorOrder=await rpc('submit',{id:advisorOrder.id,revision:2,actual_on:today});assert.equal(advisorOrder.state,'backoffice');assert.equal(advisorOrder.backoffice_on,today);assert.equal(advisorOrder.approved_by,null);
  await assert.rejects(()=>rpc('ordered',{id:advisorOrder.id,revision:3,actual_on:today,order_reference:'Supplier order'}),/Erst nach finaler Freigabe/);
  await actor(5);assert.equal((await rpc('list',{filter:'all'})).total,0);await assert.rejects(()=>rpc('get',{id:advisorOrder.id}),/nicht verfügbar/);
  await actor(1);await assert.rejects(()=>rpc('approve',{id:advisorOrder.id,revision:3}),/finale Freigabe/);
  await actor(2);assert.equal((await rpc('list')).total,1);await assert.rejects(()=>rpc('approve',{id:advisorOrder.id,revision:3}),/Geschäftsführer/);await assert.rejects(()=>rpc('ordered',{id:advisorOrder.id,revision:3,actual_on:today,order_reference:'Supplier order'}),/Erst nach finaler/);
  advisorOrder=await rpc('forward',{id:advisorOrder.id,revision:3,actual_on:today,note:'Vollständigkeit geprüft'});assert.equal(advisorOrder.state,'approval');
  await actor(1);assert.equal((await rpc('list')).total,1);advisorOrder=await rpc('approve',{id:advisorOrder.id,revision:4});assert.equal(advisorOrder.state,'approved');assert.equal(advisorOrder.approved_by,'00000000-0000-4000-8000-000000000001');
  await actor(2);await assert.rejects(()=>rpc('ordered',{id:advisorOrder.id,revision:4,actual_on:today,order_reference:'Supplier order'}),/geändert/);await assert.rejects(()=>rpc('ordered',{id:advisorOrder.id,revision:5,actual_on:'2000-01-01',order_reference:'Supplier order'}),/Bestelldatum/);
  advisorOrder=await rpc('ordered',{id:advisorOrder.id,revision:5,actual_on:today,order_reference:'Private supplier reference'});assert.equal(advisorOrder.state,'ordered');
  await actor(3);const d=await rpc('get',{id:advisorOrder.id});assert.deepEqual(d.events.map(e=>e.action),['submit','forward','approve','ordered']);assert.equal(d.events[0].answers.f_bedarf,'Private material order');
 });
 await t.test('CEO own orders self-approve; BO own orders require CEO approval',async()=>{
  await actor(1);ownOrder=await draft(802);ownOrder=await rpc('submit',{id:ownOrder.id,revision:1,actual_on:today});assert.equal(ownOrder.state,'approved');assert.equal(ownOrder.approved_by,ownOrder.requester_id);
  await actor(2);boOrder=await draft(803);boOrder=await rpc('submit',{id:boOrder.id,revision:1,actual_on:today});assert.equal(boOrder.state,'approval');assert.equal(boOrder.approved_by,null);await assert.rejects(()=>rpc('approve',{id:boOrder.id,revision:2}),/Geschäftsführer/);await assert.rejects(()=>rpc('ordered',{id:boOrder.id,revision:2,actual_on:today,order_reference:'Supplier order'}),/finaler Freigabe/);
 });
 await t.test('Return invalidates approval and requester edits require a new journey; old submission stays evidenced',async()=>{
  await actor(1);await assert.rejects(()=>rpc('return',{id:boOrder.id,revision:2,note:''}),/Rückgabe.*begründen/);boOrder=await rpc('return',{id:boOrder.id,revision:2,note:'Bitte Bestellbedarf genauer beschreiben'});assert.equal(boOrder.state,'returned');
  await actor(2);boOrder=await rpc('draft_save',{id:boOrder.id,revision:3,answers:{f_bedarf:'Corrected material details'}});assert.equal(boOrder.state,'draft');boOrder=await rpc('submit',{id:boOrder.id,revision:4,actual_on:today});assert.equal(boOrder.state,'approval');assert.equal(boOrder.approved_by,null);const full=await rpc('get',{id:boOrder.id});assert.equal(full.events.filter(e=>e.action==='submit').length,2);assert.equal(full.events.find(e=>e.action==='submit').answers.f_bedarf,'Private material order');
 });
 await t.test('Admin config versions preserve old forms and validate field definitions, choices and answers',async()=>{
  await actor(1);const form=await rpc('form_get');await assert.rejects(()=>rpc('form_save',{version:0,fields:[...form.fields,form.fields[0]]}),/eindeutige Felder/);
  const fields=[{id:'f_article',label:'Artikel',type:'select',required:true,options:['Visitenkarten','Flyer']},{id:'f_amount',label:'Menge',type:'number',required:true}];
  assert.equal((await rpc('form_save',{version:0,fields})).document_id,'SO-FO_Materialbestellung');await assert.rejects(()=>rpc('form_save',{version:0,fields}),/geändert/);assert.equal((await rpc('get',{id:ownOrder.id})).form_version,0);
  await actor(3);await assert.rejects(()=>draft(804),/Formular.*geändert/);await assert.rejects(()=>draft(804,{f_article:'Unknown',f_amount:'10'},{form_version:1}),/angebotene Auswahl/);await assert.rejects(()=>draft(804,{f_article:'Flyer',f_amount:'-1'},{form_version:1}),/gültige nicht negative Zahl/);await assert.rejects(()=>draft(804,{f_article:'Flyer',f_amount:'10',rogue:'x'},{form_version:1}),/unbekannte Felder/);
  const d=await draft(804,{f_article:'Flyer',f_amount:'100'},{form_version:1});assert.equal(d.form_version,1);assert.equal(d.form_fields[0].label,'Artikel');
 });
 await t.test('Only linked onboarding orders require a real partner-contract request; general orders remain independent',async()=>{
  await actor(1);const cid=id(810);await wf('create',{id:cid,kind:'onboarding',person_name:'Advisor',person_email:'advisor@example.invalid',title:'Onboarding'});
  await actor(3);let d=await draft(805,{f_article:'Visitenkarten',f_amount:'100'},{form_version:1,onboarding_case_id:cid});await assert.rejects(()=>rpc('submit',{id:d.id,revision:1,actual_on:today}),/Vertriebspartnervertrags/);
  await actor(1);await source('request_save',{case_id:cid,revision:0,contract_requested_on:today,contract_reference:'Actual partner contract request'});
  await actor(3);d=await rpc('submit',{id:d.id,revision:1,actual_on:today});assert.equal(d.state,'backoffice');const task=await source('get',{case_id:cid});assert.equal(task.order_status,'ordered');assert.equal(task.order_reference,'CRM-Bestellung:'+d.id);assert.equal(d.approved_by,null,'Onboarding handoff does not fake final procurement approval');
 });
 await t.test('Journal covers business mutations and actors without copying raw orders or supplier references',async()=>{
  for(const table of ['la_order_forms_v108','la_material_orders_v108'])assert((await audit(`select tgname from pg_trigger where tgrelid='private.${table}'::regclass and tgname='la_business_audit_v95'`)).rows.length);
  const logs=(await audit("select actor_id,changed_fields,details from la_operations_log_v35 where subject_type='la_material_orders_v108'")).rows;assert(logs.some(l=>l.changed_fields.includes('approved_by')&&l.actor_id==='00000000-0000-4000-8000-000000000001'));assert(!JSON.stringify(logs).includes('Private material order'));assert(!JSON.stringify(logs).includes('Private supplier reference'));
  await actor(3);await assert.rejects(()=>db.query('select * from private.la_material_orders_v108'),/permission/);await assert.rejects(()=>db.query('update private.la_material_order_events_v108 set note=\'overwrite\''),/permission/);
 });
});
