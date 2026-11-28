import test from 'node:test';import assert from 'node:assert/strict';import {setupVpHandoverDb} from './helpers/vp-handover-db.mjs';
import {createExitNoticeHandler} from '../supabase/functions/vp-exit-notice/handler.mjs';import {createSmtpMailer} from '../supabase/functions/_shared/smtp-core.mjs';
const uid=n=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0');
test('shared VP exit documentation, central returns, immutable notice and Admin close',{skip:!process.env.LOEWENASS_PGLITE_MODULE},async t=>{
 const {db,actor,audit,today,hand,management,exit}=await setupVpHandoverDb(t,process.env.LOEWENASS_PGLITE_MODULE);
 const key=async(action,data)=>(await db.query('select public.la_team_keys_v96($1,$2::jsonb) r',[action,JSON.stringify(data)])).rows[0].r;
 await actor(1);await key('save',{id:uid(14801),key_number:'TEST-148',kind:'transponder',label:'Synthetic access',state:'active'});
 await key('issue',{id:uid(14802),key_id:uid(14801),revision:1,recipient_email:'advisor@example.invalid',issued_on:today,note:'Synthetic issue'});
 let h=await hand('begin',{member_id:uid(3),left_on:today,interim_id:uid(2),confirmed:true}),v=await exit('get',{id:h.id});
 const get=async()=>v=await exit('get',{id:h.id});
 const save=async(c,status='done',note='Actual external confirmation TEST',day=today)=>v=await exit('save',{id:h.id,revision:v.revision,check_id:c.id,check_revision:c.revision,status,completed_on:day,note});
 await t.test('departure creates open tasks and an immutable own-property notice, without pretending external access is already disabled',async()=>{
  assert.equal(v.checks.length,6);assert(v.checks.every(c=>c.status==='open'));assert.equal(v.crm_blocked,true);assert.equal(v.closed,false);assert.equal(v.mail_state,'pending');assert.equal(v.keys[0].key_number,'TEST-148');assert.match(v.notice_text,/TEST-148/);assert.match(v.notice_text,/alle Schlüssel, Transponder, Unternehmensunterlagen/);assert.match(v.notice_text,/Zugänge werden beendet/);assert.match(v.notice_text,/bo@example.invalid/);
  const task=(await management('workdesk',{scope:'team'})).items.find(x=>x.source==='vp_exit'&&x.id===h.id);assert(task);assert.equal(task.responsible_email,'bo@example.invalid');
 });
 await t.test('BO and Admin can record actual steps; stale, future, unexplained NA and unreturned keys are rejected',async()=>{
  await actor(2);await get();const material=v.checks.find(c=>c.kind==='material');await save(material,'done','Private material proof');assert.equal(v.checks.find(c=>c.id===material.id).recorded_by_name,'BO');
  await assert.rejects(()=>exit('save',{id:h.id,revision:1,check_id:material.id,check_revision:material.revision,status:'done',completed_on:today,note:'Old copy'}),e=>e.code==='40001');
  const access=v.checks.find(c=>c.kind==='access');await assert.rejects(()=>save(access,'done',''),e=>e.code==='22023');await assert.rejects(()=>save(access,'na','x'),e=>e.code==='22023');await assert.rejects(()=>save(access,'done','Actual proof','2099-01-01'),e=>e.code==='22023');
  const keys=v.checks.find(c=>c.kind==='keys');await assert.rejects(()=>save(keys,'na','No physical key'),/zurücknehmen/);assert.equal((await get()).keys.filter(x=>!x.returned_at).length,1);
  await actor(1);await assert.rejects(()=>exit('close',{id:h.id,revision:v.revision,confirmed:true}),/Zuerst/);
 });
 await t.test('central key return and its actor are shared with the exit; no duplicate return list or new issue to a departed VP',async()=>{
  await actor(2);await key('return',{id:uid(14802),revision:1,returned_on:today,note:'Actual returned transponder'});await get();assert(v.keys[0].returned_at);assert.equal(v.keys[0].returned_by_name,'BO');
  const central=(await key('list',{search:'TEST-148'})).keys[0];assert.equal(central.display_state,'available');
  await save(v.checks.find(c=>c.kind==='keys'),'done','Inventory and physical handover checked');
  await audit("insert into private.la_team_keys_v96(id,key_number,kind,label,created_by,updated_by) values('"+uid(14803)+"','OTHER-148','key','Spare','"+uid(1)+"','"+uid(1)+"')");
  await assert.rejects(()=>audit("insert into private.la_team_key_assignments_v96(id,key_id,recipient_user_id,recipient_name,recipient_email,issued_on,issued_by,issued_by_name) values('"+uid(14804)+"','"+uid(14803)+"','"+uid(3)+"','Advisor','advisor@example.invalid',current_date,'"+uid(1)+"','Admin')"),/keine neuen Schlüssel/);
 });
 await t.test('additional real systems are tracked and require a concrete proof or justified exception',async()=>{
  v=await exit('add_access',{id:h.id,revision:v.revision,label:'Additional partner system'});await assert.rejects(()=>exit('add_access',{id:h.id,revision:v.revision,label:'Additional partner system'}),/bereits/);
  for(const c of v.checks.filter(c=>c.kind==='access'))await save(c,c.label==='Geschäftliche E-Mail'?'na':'done',c.label==='Geschäftliche E-Mail'?'Kein solches Konto vorhanden':'Private access proof 148');
  assert.equal(v.ready,false);await actor(1);h=await hand('get',{id:h.id});await hand('assign',{id:h.id,revision:h.revision,scope_hash:h.scope_hash,successor_id:uid(5),confirmed:true});await get();assert.equal(v.assigned,true);assert.equal(v.ready,false);
  await assert.rejects(()=>exit('close',{id:h.id,revision:v.revision,confirmed:true}),/Information/);
 });
 let deliveries=0,failure=null;const sent=[];
 const service={rpc:async(name,p)=>{try{await actor(0,'service_role');const claim=name==='la_mail_claim_v48',args=claim?[p.p_key,p.p_payload,p.p_attempt]:[p.p_key,p.p_attempt,p.p_state,p.p_message,p.p_error],types=claim?['text','text','uuid']:['text','uuid','text','text','text'];return {data:(await db.query('select public.'+name+'('+types.map((x,i)=>'$'+(i+1)+'::'+x).join(',')+') r',args)).rows[0].r};}catch(error){return {error};}}};
 const mailer=createSmtpMailer({client:service,configured:true,transport:{sendMail:async options=>{deliveries++;if(failure)throw failure;sent.push(options);return {accepted:[options.to[0].address]};}}});
 const clients=token=>({rpc:async(name,p)=>{try{await actor(token==='BO'?2:token==='CUSTOMER'?4:1);return {data:await exit(p.p_action,p.p_data)};}catch(error){return {error};}}});
 const handler=createExitNoticeHandler({auth:{getUser:async token=>token==='BAD'?{error:{}}:{data:{user:{id:uid(token==='BO'?2:1)}}}},clientForToken:clients,mailer,region:'eu-central-1'});
 const call=async(action='send',token='BO',id=h.id)=>{const r=await handler(new Request('https://example.invalid/notice',{method:'POST',headers:{authorization:'Bearer '+token,'content-type':'application/json'},body:JSON.stringify({id,action,to:'attacker@example.invalid',text:'Attacker content'})}));return {status:r.status,body:await r.json()};};
 await t.test('notice authenticates a live staff session and uses only the frozen VP recipient and content',async()=>{
  assert.equal((await call('send','BAD')).status,401);assert.equal((await call('send','CUSTOMER')).status,403);assert.equal(deliveries,0);
  const r=await call();assert.equal(r.body.state,'accepted');assert.equal(deliveries,1);assert.equal(sent[0].to[0].address,'advisor@example.invalid');assert.equal(sent[0].text,v.notice_text);assert.doesNotMatch(sent[0].text,/Attacker|Private access proof|Private material proof/);
  await call();await call('status');assert.equal(deliveries,1);await actor(2);const transferred=await hand('get',{id:h.id});for(const row of transferred.customer_info.rows)await hand('customer_info_save',{id:h.id,info_id:row.id,revision:row.revision,status:'informed',contacted_on:today,channel:'phone',note:'Synthetic actual personal customer information',advisor_email:row.current_advisor_email,confirmed:true});await actor(1);await get();assert.equal(v.ready,true);
 });
 await t.test('only Admin confirms the overall exit; the BO task persists after reassignment and disappears after close',async()=>{
  await actor(2);assert((await management('workdesk',{scope:'own'})).items.some(x=>x.source==='vp_exit'&&x.id===h.id));await assert.rejects(()=>exit('close',{id:h.id,revision:v.revision,confirmed:true}),e=>e.code==='42501');await actor(1);
  v=await exit('close',{id:h.id,revision:v.revision,confirmed:true});assert.equal(v.closed,true);assert.equal(v.closed_by,'Admin');await actor(2);assert(!(await management('workdesk',{scope:'own'})).items.some(x=>x.source==='vp_exit'&&x.id===h.id));await assert.rejects(()=>save(v.checks[0]),/abgeschlossen/);
  await actor(1);v=await exit('reopen',{id:h.id,revision:v.revision});assert.equal(v.closed,false);
 });
 await t.test('unconfirmed mail never claims success or permits blind resend; documented actual alternative communication can complete the notice step',async()=>{
  await actor(1);const second=await hand('begin',{member_id:uid(8),left_on:today,interim_id:uid(2),confirmed:true});failure=Object.assign(Error('Private SMTP detail'),{code:'ETIMEDOUT',command:'DATA'});const r=await call('send','BO',second.id);assert.equal(r.body.state,'uncertain');assert.equal(r.body.retryable,false);const n=deliveries;await call('send','BO',second.id);assert.equal(deliveries,n);
  await actor(2);let x=await exit('get',{id:second.id});x=await exit('manual_notice',{id:second.id,revision:x.revision,notified_on:today,channel:'phone',note:'Private actual call proof'});assert.equal(x.manual_notice_by,'BO');assert.equal(x.manual_notice_channel,'phone');assert.equal(x.manual_notice_on,today);assert.equal(x.mail_state,'uncertain');
 });
 await t.test('private proof contents stay outside the business journal; roles and personal CRM lock are enforced server-side',async()=>{
  await actor(2);const logs=(await audit("select * from la_operations_log_v35 where subject_type='la_vp_exit_checks_v148'")).rows;assert(logs.some(x=>x.actor_id===uid(2)));assert(logs.some(x=>x.changed_fields.includes('note')));assert.doesNotMatch(JSON.stringify(logs),/Private access proof|Private material proof/);
  await assert.rejects(()=>db.query('select * from private.la_vp_exit_checks_v148'),/permission denied/);
  await audit("update private.la_crm_rest_sessions_v80 set locked=true where user_id='"+uid(2)+"'");await assert.rejects(()=>exit('get',{id:h.id}),e=>e.code==='42501');await audit("update private.la_crm_rest_sessions_v80 set locked=false where user_id='"+uid(2)+"'");
  for(const n of[3,4,5]){await actor(n);await assert.rejects(()=>exit('get',{id:h.id}),e=>e.code==='42501');}await actor(0,'anon');await assert.rejects(()=>exit('get',{id:h.id}),e=>e.code==='42501');
 });
});
