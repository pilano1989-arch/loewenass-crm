import test from 'node:test';import assert from 'node:assert/strict';import {setupVpHandoverDb} from './helpers/vp-handover-db.mjs';
const uid=n=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0');
test('Partner-Exit atomically transfers direct leadership to Admin until explicit final assignment',{skip:!process.env.LOEWENASS_PGLITE_MODULE},async t=>{
 const {db,actor,audit,today,hand,team,wf,exit,management}=await setupVpHandoverDb(t,process.env.LOEWENASS_PGLITE_MODULE);const candidate=uid(15201);
 await actor(1);await audit("insert into profiles(id,role,is_active,full_name,email) values('"+uid(9)+"','advisor',true,'Independent Lead','independent@example.invalid')");await audit("insert into staff_access(email,full_name,role,is_active) values('independent@example.invalid','Independent Lead','advisor',true)");
 await team('reporting_save',{id:uid(5),revision:0,lead_id:uid(3),level:2});await team('reporting_save',{id:uid(8),revision:0,lead_id:uid(5),level:4});await team('reporting_save',{id:uid(9),revision:0,lead_id:uid(1),level:3});
 await wf('create',{id:candidate,kind:'onboarding',title:'Synthetic onboarding',person_name:'Candidate without account',person_email:'candidate@example.invalid',onboarding_lead_id:uid(3)});
 const original=(await team('get',{id:candidate})).member;let h;
 await t.test('exit captures only direct active partners and onboarding candidates, retaining indirect teams and career levels',async()=>{
  h=await hand('begin',{member_id:uid(3),left_on:today,interim_id:uid(2),confirmed:true});assert.equal(h.leadership.captured_count,2);assert.equal(h.leadership.interim_id,uid(1));assert.equal(h.leadership.interim_name,'Admin');assert.equal(h.leadership.pending.length,2);
  const list=(await team('list')).members,child=list.find(m=>m.profile_id===uid(5)),grand=list.find(m=>m.profile_id===uid(8)),app=list.find(m=>m.id===candidate),foreign=list.find(m=>m.profile_id===uid(9));
  assert.equal(child.lead_id,uid(1));assert.equal(child.lead_provisional,true);assert.equal(child.level,2);assert.equal(grand.lead_id,uid(5));assert.equal(grand.lead_provisional,false);assert.equal(grand.level,4);assert.equal(app.lead_id,uid(1));assert.equal(app.lead_provisional,true);assert.equal(app.status,original.status);assert.equal(foreign.lead_id,uid(1));assert.equal(foreign.lead_provisional,false);
  assert((await management('workdesk',{scope:'own'})).items.some(x=>x.source==='partner_exit_lead'&&x.id===h.id));assert.equal((await hand('begin',{member_id:uid(3),left_on:today,interim_id:uid(2),confirmed:true})).leadership.captured_count,2);
 });
 await t.test('Backoffice can inspect the actual takeover, but only Admin may finalize provisional reporting',async()=>{
  await actor(2);const detail=await team('get',{id:uid(5)});assert.equal(detail.member.lead_provisional,true);assert.equal(detail.can_manage_reporting,false);await assert.rejects(()=>team('reporting_save',{id:uid(5),revision:detail.member.revision,lead_id:uid(9),level:2}),e=>e.code==='42501');
  await assert.rejects(()=>hand('lead_assign',{id:h.id,lead_id:uid(9),lead_scope_hash:h.leadership.scope_hash,confirmed:true}),e=>e.code==='42501');assert.equal((await hand('get',{id:h.id})).leadership.pending.length,2);
 });
 await t.test('stale previews and cycles fail atomically; independently finalized members are never reassigned again',async()=>{
  await actor(1);await assert.rejects(()=>hand('lead_assign',{id:h.id,lead_id:uid(5),lead_scope_hash:h.leadership.scope_hash,confirmed:true}),/Kreis/);assert.equal((await hand('get',{id:h.id})).leadership.pending.length,2);
  const c=(await team('get',{id:candidate})).member;await team('reporting_save',{id:candidate,revision:c.revision,lead_id:uid(9),level:c.level});assert.equal((await team('get',{id:candidate})).member.lead_provisional,false);
  await assert.rejects(()=>hand('lead_assign',{id:h.id,lead_id:uid(1),lead_scope_hash:h.leadership.scope_hash,confirmed:true}),e=>e.code==='40001');h=await hand('get',{id:h.id});assert.equal(h.leadership.pending.length,1);
 });
 await t.test('overall exit remains blocked until leadership is explicitly final, including keeping Admin permanently',async()=>{
  await audit("update private.la_vp_handovers_v143 set state='assigned',successor_id='"+uid(9)+"',successor_email='independent@example.invalid',assigned_at=now(),assigned_by='"+uid(1)+"' where id='"+h.id+"'");
  let v=await exit('get',{id:h.id});for(const c of v.checks)v=await exit('save',{id:h.id,revision:v.revision,check_id:c.id,check_revision:c.revision,status:'na',completed_on:today,note:'Synthetic fixture; no actual property or external access'});v=await exit('manual_notice',{id:h.id,revision:v.revision,notified_on:today,channel:'meeting',note:'Synthetic actual information'});assert.equal(v.ready,false);await assert.rejects(()=>exit('close',{id:h.id,revision:v.revision,confirmed:true}),/Zuerst/);
  h=await hand('lead_assign',{id:h.id,lead_id:uid(1),lead_scope_hash:h.leadership.scope_hash,confirmed:true});assert.equal(h.leadership.pending.length,0);assert.equal((await team('get',{id:uid(5)})).member.lead_id,uid(1));assert.equal((await team('get',{id:uid(5)})).member.lead_provisional,false);assert.equal((await team('get',{id:candidate})).member.lead_id,uid(9));assert(!(await management('workdesk',{scope:'own'})).items.some(x=>x.source==='partner_exit_lead'&&x.id===h.id));
  v=await exit('get',{id:h.id});assert.equal(v.ready,true);v=await exit('close',{id:h.id,revision:v.revision,confirmed:true});assert.equal(v.closed,true);
 });
 await t.test('real business audit covers interim/final reporting with actor and field metadata; unauthorized callers stay excluded',async()=>{
  const rows=(await audit("select * from la_operations_log_v35 where subject_type in('la_team_reporting_v119','la_workflow_cases_v91','la_vp_handovers_v143')")).rows;
  assert(rows.some(x=>x.actor_id===uid(1)&&x.changed_fields.includes('interim_handover_id')));assert(rows.some(x=>x.actor_id===uid(1)&&x.changed_fields.includes('onboarding_interim_handover_id')));assert.doesNotMatch(JSON.stringify(rows),/Synthetic actual information|candidate@example.invalid/);
  await audit("update private.la_crm_rest_sessions_v80 set locked=true where user_id='"+uid(1)+"'");await assert.rejects(()=>hand('lead_assign',{id:h.id,lead_id:uid(9),lead_scope_hash:h.leadership.scope_hash,confirmed:true}),e=>e.code==='42501');
  for(const n of[3,4,5]){await actor(n);await assert.rejects(()=>hand('get',{id:h.id}),e=>e.code==='42501');}await actor(0,'anon');await assert.rejects(()=>hand('get',{id:h.id}),e=>e.code==='42501');
 });
});
