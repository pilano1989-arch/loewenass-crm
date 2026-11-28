import test from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs/promises';import {setupVpHandoverDb} from './helpers/vp-handover-db.mjs';
const uid=n=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0');const migration=async suffix=>(await fs.readdir(new URL('../supabase/migrations/',import.meta.url))).find(x=>x.endsWith(suffix));
test('VP departure preserves work and plans an Admin assignment one week later',{skip:!process.env.LOEWENASS_PGLITE_MODULE},async t=>{
 const {db,actor,audit,management:m,rpc,today,hand,team,incoming,contact,build,api,wf}=await setupVpHandoverDb(t,process.env.LOEWENASS_PGLITE_MODULE);
 const cid=uid(14301),historic=uid(14302),protectedId=uid(14303),requestId=uid(14304),delegateId=uid(14305);let h,action,originalDue,newRequest;
 await actor(3);for(const [id,title]of[[cid,'Open customer case'],[historic,'Historical case'],[protectedId,'Protected customer case']])await rpc('create',{id,case_type:'consultation',person_key:uid(4),person_name:'Synthetic client',title});
 let c=(await wf('get',{id:historic})).case;await wf('case_save',{id:historic,revision:c.revision,case:{...c,lifecycle:'closed'},reason:'Actual historical completion'});
 await audit("update private.la_workflow_cases_v91 set restricted=true where id='"+protectedId+"'");
 originalDue=new Date(Date.now()+3*86400000).toISOString();await api('save',{case_id:cid,revision:0,due_at:originalDue,source:'Private actual deadline document',status:'open'});
 await actor(1);action=await m('action_save',{id:uid(14306),title:'Existing assigned internal task',kind:'improvement',responsible_email:'advisor@example.invalid',case_id:cid,status:'open',due_on:today});
 await actor(2);for(const id of[requestId,delegateId])await incoming('create',{id,title:'Synthetic inbound',body:'Private original request contents'});
 let r=await incoming('get',{id:requestId});await incoming('assign',{id:requestId,revision:r.revision,assigned_id:uid(3),customer_id:uid(4)});r=await incoming('get',{id:delegateId});await incoming('assign',{id:delegateId,revision:r.revision,assigned_id:uid(5),customer_id:uid(4)});
 await t.test('recording departure is an explicit Admin action with a real date and confirmed interim owner',async()=>{
  await assert.rejects(()=>hand('begin',{member_id:uid(3),left_on:today,interim_id:uid(2),confirmed:true}),e=>e.code==='42501');await actor(1);
  await assert.rejects(()=>hand('begin',{member_id:uid(3),left_on:today,interim_id:uid(2)}),/bestätigen/);
  await assert.rejects(()=>hand('begin',{member_id:uid(3),left_on:'2099-01-01',interim_id:uid(2),confirmed:true}),/Ausscheidedatum/);
  h=await hand('begin',{member_id:uid(3),left_on:today,interim_id:uid(2),confirmed:true,note:'Private departure note'});assert.equal(h.state,'backoffice');assert.equal(h.interim_email,'bo@example.invalid');const expected=new Date(today+'T12:00:00Z');expected.setUTCDate(expected.getUTCDate()+7);assert.equal(h.target_on,expected.toISOString().slice(0,10));
  assert.equal(h.counts.customers,1);assert.equal(h.counts.cases,2);assert.equal(h.counts.actions,1);assert.equal(h.counts.requests,1);assert.equal((await hand('begin',{member_id:uid(3),left_on:today,interim_id:uid(2),confirmed:true})).id,h.id);
 });
 await t.test('CRM access ends immediately while open work and its actual deadlines continue with BO',async()=>{
  const profile=(await audit("select is_active from profiles where id='"+uid(3)+"'")).rows[0];assert.equal(profile.is_active,false);assert.equal((await audit("select count(*)::int n from auth.sessions where user_id='"+uid(3)+"'")).rows[0].n,0);
  await actor(3);await assert.rejects(()=>wf('get',{id:cid}),e=>e.code==='42501');await actor(2);c=(await wf('get',{id:cid})).case;assert.equal(c.owner_email,'bo@example.invalid');assert.equal(new Date((await api('get',{case_id:cid})).deadline.due_at).getTime(),new Date(originalDue).getTime());
  assert.equal((await wf('get',{id:historic})).case.owner_email,'advisor@example.invalid');assert.equal((await incoming('get',{id:requestId})).assigned_id,null);assert.equal((await incoming('get',{id:delegateId})).assigned_id,uid(5));
  assert.equal((await m('action_get',{id:action.id})).responsible_email,'bo@example.invalid');assert((await m('workdesk',{scope:'own'})).items.some(x=>x.source==='case'&&x.id===cid));
  await actor(4);const interim=await contact();assert.equal(interim.email,'bo@example.invalid');assert.equal(interim.full_name,'Backoffice Löwen Assurance');
 });
 await t.test('team history retains the departed VP, and Admin receives the one-week assignment task',async()=>{
  await actor(1);assert(!(await team('list')).members.some(x=>x.profile_id===uid(3)));assert((await team('list',{status:'ended'})).members.some(x=>x.profile_id===uid(3)));assert.equal((await team('get',{id:uid(3)})).member.status,'ended');
  const tasks=await m('workdesk',{scope:'own'}),row=tasks.items.find(x=>x.source==='handover'&&x.id===h.id);assert(row);assert.equal(tasks.own_count,tasks.items.length);assert.equal(new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Berlin'}).format(new Date(row.due_at)),h.target_on);
 });
 await t.test('new customer-app requests continue in the BO queue throughout the interim period',async()=>{
  await actor(4);const msg=(await db.query('insert into la_chat_messages_v30(customer_id,body) values($1,$2) returning id',[uid(4),'New customer message during interim ownership'])).rows[0].id;
  newRequest=(await audit("select id,assigned_id,intake_role from private.la_customer_requests_v134 where message_id='"+msg+"'")).rows[0];assert.equal(newRequest.assigned_id,null);assert.equal(newRequest.intake_role,'backoffice');await actor(2);assert.equal((await incoming('get',{id:newRequest.id})).can_work,true);
 });
 await t.test('only Admin can confirm a successor, changed previews and protected-case gaps block transfer',async()=>{
  await actor(2);await assert.rejects(()=>hand('assign',{id:h.id,revision:h.revision,scope_hash:h.scope_hash,successor_id:uid(5),confirmed:true}),e=>e.code==='42501');
  await actor(1);await assert.rejects(()=>hand('assign',{id:h.id,revision:h.revision,scope_hash:'old',successor_id:uid(5),confirmed:true}),e=>e.code==='40001');
  h=await hand('get',{id:h.id});await assert.rejects(()=>hand('assign',{id:h.id,revision:h.revision,scope_hash:h.scope_hash,successor_id:uid(5),confirmed:true}),/geschützte Vorgänge/);
  await audit("insert into private.la_workspace_grants_v93(person_key,case_id,email,access,updated_by) values('"+uid(4)+"','"+protectedId+"','other@example.invalid','write','"+uid(1)+"')");
  await actor(2);r=await incoming('get',{id:requestId});await incoming('complete',{id:requestId,revision:r.revision,result_note:'Actually handled by interim Backoffice'});await actor(1);await assert.rejects(()=>hand('assign',{id:h.id,revision:h.revision,scope_hash:h.scope_hash,successor_id:uid(5),confirmed:true}),e=>e.code==='40001');
 });
 await t.test('confirmed reassignment transfers only still-relevant work and preserves completed or independently delegated tasks',async()=>{
  h=await hand('get',{id:h.id});h=await hand('assign',{id:h.id,revision:h.revision,scope_hash:h.scope_hash,successor_id:uid(5),confirmed:true});assert.equal(h.state,'assigned');assert.equal(h.successor_id,uid(5));assert.equal(h.assignment_counts.customers,1);assert.equal(h.assignment_counts.cases,2);assert.equal(h.assignment_counts.requests,1);assert.equal((await incoming('get',{id:newRequest.id})).assigned_id,uid(5));
  assert(!(await m('workdesk',{scope:'own'})).items.some(x=>x.source==='handover'&&x.id===h.id));assert.equal((await incoming('get',{id:requestId})).status,'done');assert.equal((await incoming('get',{id:delegateId})).assigned_id,uid(5));
  assert.equal((await hand('assign',{id:h.id,successor_id:uid(5)})).id,h.id);await actor(5);assert.equal((await wf('get',{id:cid})).case.owner_email,'other@example.invalid');assert.equal((await wf('get',{id:protectedId})).case.owner_email,'other@example.invalid');assert.equal((await m('action_get',{id:action.id})).responsible_email,'other@example.invalid');await actor(4);assert.equal((await contact()).email,'other@example.invalid');
 });
 await t.test('the week is a target, not an automatic assignment; overdue handovers remain open',async()=>{
  await actor(1);const date=new Date(today+'T12:00:00Z');date.setUTCDate(date.getUTCDate()-8);const late=await hand('begin',{member_id:uid(8),left_on:date.toISOString().slice(0,10),interim_id:uid(2),confirmed:true});assert.equal(late.overdue,true);assert.equal(late.state,'backoffice');assert.equal(late.successor_id,null);assert((await m('workdesk',{scope:'own'})).items.some(x=>x.source==='handover'&&x.id===late.id));
  await audit("update private.la_crm_rest_sessions_v80 set locked=true where user_id='"+uid(1)+"'");await assert.rejects(()=>hand('list'),e=>e.code==='42501');await audit("update private.la_crm_rest_sessions_v80 set locked=false where user_id='"+uid(1)+"'");
 });
 await t.test('the active Admin can explicitly cover the interim period when BO needs support',async()=>{
  await actor(1);const fallback=await hand('begin',{member_id:uid(5),left_on:today,interim_id:uid(1),confirmed:true});assert.equal(fallback.interim_id,uid(1));assert.equal(fallback.interim_email,'admin@example.invalid');await actor(4);assert.equal((await contact()).email,'admin@example.invalid');await actor(1);
 });
 await t.test('business logging includes the new scope without copying private departure notes or client contents',async()=>{
  const logs=(await audit("select changed_fields,details from la_operations_log_v35 where subject_type='la_vp_handovers_v143'")).rows;assert(logs.some(x=>x.changed_fields.includes('successor_id')));assert(!JSON.stringify(logs).includes('Private departure note'));assert(!JSON.stringify(logs).includes('Private original request contents'));await assert.rejects(()=>db.query('select * from private.la_vp_handovers_v143'),/permission/);await actor(4);await assert.rejects(()=>hand('list'),e=>e.code==='42501');await actor(0,'anon');await assert.rejects(()=>hand('list'),e=>e.code==='42501');
 });
});
