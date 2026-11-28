import test from 'node:test';import assert from 'node:assert/strict';import {setupVpHandoverDb} from './helpers/vp-handover-db.mjs';
const uid=n=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0');
test('personal information after actual customer transfer is a guarded BO obligation',{skip:!process.env.LOEWENASS_PGLITE_MODULE},async t=>{
 const {db,actor,audit,today,hand,exit,management}=await setupVpHandoverDb(t,process.env.LOEWENASS_PGLITE_MODULE);await actor(1);
 await audit("insert into profiles(id,role,is_active,full_name,email) values('"+uid(15301)+"','customer',true,'Already reassigned','previous@example.invalid')");await audit("insert into la_customer_advisors_v28(customer_id,advisor_email) values('"+uid(15301)+"','advisor@example.invalid')");
 let h=await hand('begin',{member_id:uid(3),left_on:today,interim_id:uid(2),confirmed:true});let info;
 const save=async(extra={})=>{const x=extra.info||info;return h=await hand('customer_info_save',{id:h.id,info_id:x.id,revision:x.revision,status:'informed',contacted_on:today,channel:'phone',note:'Private actual customer conversation',advisor_email:x.current_advisor_email,confirmed:true,...extra});};
 await t.test('only actually moved customers enter the checklist; nothing is captured or sent before final assignment',async()=>{
  assert.equal(h.customer_info.total,0);await actor(2);await assert.rejects(()=>hand('customer_info_save',{id:h.id}),e=>e.code==='42501');await actor(1);
  await audit("update la_customer_advisors_v28 set advisor_email='other@example.invalid' where customer_id='"+uid(15301)+"'");h=await hand('get',{id:h.id});h=await hand('assign',{id:h.id,revision:h.revision,scope_hash:h.scope_hash,successor_id:uid(5),confirmed:true});assert.equal(h.customer_info.total,1);assert.equal(h.customer_info.pending_count,1);info=h.customer_info.rows[0];assert.equal(info.customer_id,uid(4));assert.equal(info.current_advisor_email,'other@example.invalid');assert.equal(info.status,'open');
  assert.equal((await hand('assign',{id:h.id,successor_id:uid(5)})).customer_info.total,1,'Idempotent assignment creates no duplicates');
  await actor(2);assert((await management('workdesk',{scope:'own'})).items.some(x=>(x.source==='handover_customer_info'&&x.id===h.id||x.source==='handover_customer_followup'&&x.id===info.id)));
 });
 await t.test('failed contact stays open, missing confirmation/date/note and stale writes are rejected',async()=>{
  await assert.rejects(()=>save({confirmed:false}),/bestätigen/);await assert.rejects(()=>save({note:''}),/bestätigen/);await assert.rejects(()=>save({contacted_on:'2099-01-01'}),/bestätigen/);await assert.rejects(()=>save({contacted_on:'2000-01-01'}),/bestätigen/);
  h=await save({status:'attempted',confirmed:false,note:'Private unsuccessful contact attempt'});assert.equal(h.customer_info.pending_count,1);assert.equal(h.customer_info.rows[0].status,'attempted');assert.equal(h.customer_info.rows[0].recorded_by_name,'BO');await assert.rejects(()=>save(),e=>e.code==='40001');info=h.customer_info.rows[0];
 });
 await t.test('the final exit is blocked until BO records actual personal information; task disappears only when complete',async()=>{
  let v=await exit('get',{id:h.id});for(const c of v.checks)v=await exit('save',{id:h.id,revision:v.revision,check_id:c.id,check_revision:c.revision,status:'na',completed_on:today,note:'Synthetic fixture, no actual return or access needed'});v=await exit('manual_notice',{id:h.id,revision:v.revision,notified_on:today,channel:'meeting',note:'Synthetic partner informed'});assert.equal(v.ready,false);await actor(1);await assert.rejects(()=>exit('close',{id:h.id,revision:v.revision,confirmed:true}),/Zuerst/);
  await actor(2);h=await save();assert.equal(h.customer_info.pending_count,0);assert.equal(h.customer_info.rows[0].status,'informed');assert.equal(h.customer_info.rows[0].recorded_by_name,'BO');assert(!(await management('workdesk',{scope:'own'})).items.some(x=>(x.source==='handover_customer_info'&&x.id===h.id||x.source==='handover_customer_followup'&&x.id===info.id)));v=await exit('get',{id:h.id});assert.equal(v.ready,true);info=h.customer_info.rows[0];
 });
 await t.test('a changed current advisor requires renewed correct information before closure, while completed history remains stable',async()=>{
  await audit("update la_customer_advisors_v28 set advisor_email='foreign@example.invalid' where customer_id='"+uid(4)+"'");h=await hand('get',{id:h.id});assert.equal(h.customer_info.pending_count,1);assert.equal((await exit('get',{id:h.id})).ready,false);await assert.rejects(()=>save(),e=>e.code==='40001');info=h.customer_info.rows[0];h=await save();assert.equal(h.customer_info.pending_count,0);await actor(1);let v=await exit('get',{id:h.id});v=await exit('close',{id:h.id,revision:v.revision,confirmed:true});assert.equal(v.closed,true);
  await audit("update la_customer_advisors_v28 set advisor_email='other@example.invalid' where customer_id='"+uid(4)+"'");assert.equal((await exit('get',{id:h.id})).closed,true,'Later unrelated advisor changes do not reopen a completed historical exit');await assert.rejects(()=>save(),/Gesamtabschluss/);
 });
 await t.test('customer proof is scoped to its exit, protected by real role/PIN, and audited without note contents',async()=>{
  const logs=(await audit("select * from la_operations_log_v35 where subject_type='la_handover_customer_info_v153'")).rows;assert(logs.some(x=>x.actor_id===uid(2)&&x.changed_fields.includes('note')));assert.doesNotMatch(JSON.stringify(logs),/Private actual|Private unsuccessful|customer@example.invalid/);
  assert.equal((await audit("select count(*)::int n from pg_trigger where tgrelid='private.la_handover_customer_info_v153'::regclass and tgname='la_business_audit_v95'")).rows[0].n,1);await actor(2);await assert.rejects(()=>db.query('select * from private.la_handover_customer_info_v153'),/permission denied/);
  for(const n of[4,5]){await actor(n);await assert.rejects(()=>hand('customer_info_save',{id:h.id,info_id:info.id}),e=>e.code==='42501');}await actor(0,'anon');await assert.rejects(()=>hand('customer_info_save',{id:h.id}),e=>e.code==='42501');
  await actor(2);await audit("update private.la_crm_rest_sessions_v80 set locked=true where user_id='"+uid(2)+"'");await assert.rejects(()=>hand('customer_info_save',{id:h.id}),e=>e.code==='42501');
 });
});
