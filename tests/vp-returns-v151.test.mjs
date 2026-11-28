import test from 'node:test';import assert from 'node:assert/strict';
import {setupVpHandoverDb} from './helpers/vp-handover-db.mjs';
import {createReturnReminderHandler} from '../supabase/functions/vp-exit-reminders/handler.mjs';import {createSmtpMailer} from '../supabase/functions/_shared/smtp-core.mjs';
const uid=n=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0');
test('agreed return deadline, guarded scheduler, two VP reminders and human day-14 review',{skip:!process.env.LOEWENASS_PGLITE_MODULE},async t=>{
 const {db,actor,audit,today,hand,management}=await setupVpHandoverDb(t,process.env.LOEWENASS_PGLITE_MODULE);
 const api=async(action,data={})=>(await db.query('select public.la_vp_exit_v151($1,$2::jsonb) r',[action,JSON.stringify(data)])).rows[0].r;
 const secret=(await audit("select encode(sha256(convert_to('vp-return-v151/synthetic-scheduler-secret-151','UTF8')),'hex') s")).rows[0].s;
 const worker=async(action,data={})=>{await actor(0,'service_role');return (await db.query('select public.la_vp_return_worker_v151($1,$2::jsonb) r',[action,JSON.stringify({job_secret:secret,...data})])).rows[0].r;};
 const clock=async day=>await audit("create or replace function private.la_vp_return_clock_v151() returns timestamp language sql stable set search_path='' as $$select timestamp '"+day+" 10:00:00'$$");
 await clock('2026-11-20');await actor(1);
 const key=async(action,data)=>(await db.query('select public.la_team_keys_v96($1,$2::jsonb) r',[action,JSON.stringify(data)])).rows[0].r;
 await key('save',{id:uid(15101),key_number:'KEY-151',kind:'transponder',label:'Synthetic return test',state:'active'});
 await key('issue',{id:uid(15102),key_id:uid(15101),revision:1,recipient_email:'advisor@example.invalid',issued_on:today,note:'Synthetic issue'});
 let h=await hand('begin',{member_id:uid(3),left_on:today,interim_id:uid(2),confirmed:true});let v=await api('get',{id:h.id});
 const get=async()=>{await actor(2);return v=await api('get',{id:h.id});};
 const config=async(extra={})=>{await get();return v=await api('return_save',{id:h.id,revision:v.revision,due_on:'2026-11-20',place:'Büro Köln, Testübergabe',email:'reachable@example.invalid',material:'Beratermappe und Ringbuch',basis:'Private Vereinbarung TEST-151',confirmed:true,...extra});};
 await t.test('no mail without an explicit agreed date, property list, return location and reachable address',async()=>{
  assert.equal(v.return_plan.enabled,false);assert.equal(v.return_plan.due_on,today);assert.deepEqual(await worker('claim'),[]);
  await actor(2);await assert.rejects(()=>config({confirmed:false}),/bestätigen/);await assert.rejects(()=>config({email:'bad\r\nBcc: bad@example.invalid'}),/bestätigen/);
  v=await config();assert.equal(v.return_plan.enabled,true);assert.equal(v.return_plan.mode,'active');assert.equal(v.return_plan.final_on,'2026-12-04');
  await assert.rejects(()=>api('return_save',{id:h.id,revision:1}),e=>e.code==='40001');
  assert.deepEqual(await worker('claim'),[]);
 });
 let sends=0,failure=null;const messages=[];
 const client={rpc:async(name,p)=>{try{await actor(0,'service_role');let data;if(name==='la_vp_return_worker_v151')data=await worker(p.p_action,p.p_data);else{const claim=name==='la_mail_claim_v48',args=claim?[p.p_key,p.p_payload,p.p_attempt]:[p.p_key,p.p_attempt,p.p_state,p.p_message,p.p_error],types=claim?['text','text','uuid']:['text','uuid','text','text','text'];data=(await db.query('select public.'+name+'('+types.map((x,i)=>'$'+(i+1)+'::'+x).join(',')+') r',args)).rows[0].r;}return {data};}catch(error){return {error};}}};
 const mailer=createSmtpMailer({client,configured:true,transport:{sendMail:async options=>{sends++;if(failure)throw failure;messages.push(options);return {accepted:[options.to[0].address]};}}});
 const handler=createReturnReminderHandler({client,mailer,region:'eu-central-1'});
 const run=async(body={jobSecret:secret},headers={})=>{const r=await handler(new Request('https://example.invalid/returns',{method:'POST',headers:{'content-type':'application/json',...headers},body:JSON.stringify(body)}));return {status:r.status,body:await r.json()};};
 await t.test('scheduler rejects unknown credentials and caller-supplied targets; first mail is unique and a real two-liner',async()=>{
  await clock('2026-11-21');assert.equal((await run({jobSecret:'a'.repeat(64)})).status,401);assert.equal((await run({jobSecret:secret,to:'attacker@example.invalid'})).status,401);assert.equal((await run(undefined,{origin:'https://evil.invalid'})).status,403);assert.equal(sends,0);
  assert.equal((await run()).body.accepted,1);assert.equal(sends,1);assert.equal(messages[0].to[0].address,'reachable@example.invalid');assert.equal(messages[0].text.split('\n').length,2);assert.match(messages[0].text,/Beratermappe und Ringbuch/);assert.match(messages[0].text,/KEY-151/);assert.match(messages[0].text,/04.12.2026/);assert.doesNotMatch(messages[0].text,/Private Vereinbarung|Anwaltskosten|Strafanzeige/);
  const cycle=(await get()).return_plan.cycle;await config();assert.equal(v.return_plan.cycle,cycle);await run();await clock('2026-11-26');await run();assert.equal(sends,1,'No daily reminder or duplicate');await get();assert.equal(v.return_plan.deliveries[0].state,'accepted');
 });
 await t.test('day seven sends one last reminder, day fourteen alerts the original active Admin and creates a persistent own task',async()=>{
  await clock('2026-11-27');await run();assert.equal(sends,2);assert.match(messages[1].subject,/Letzte Erinnerung/);assert.equal(messages[1].to[0].address,'reachable@example.invalid');await run();assert.equal(sends,2);
  await clock('2026-12-04');await run();assert.equal(sends,3);assert.equal(messages[2].to[0].address,'admin@example.invalid');assert.match(messages[2].text,/Anwalt/);assert.match(messages[2].text,/beauftragt keinen Anwalt/);
  await actor(1);assert((await management('workdesk',{scope:'own'})).items.some(x=>x.source==='vp_return_legal'&&x.id===h.id));
  await actor(2);assert(!(await management('workdesk',{scope:'own'})).items.some(x=>x.source==='vp_return_legal'));v=await api('get',{id:h.id});assert.equal(v.return_plan.review_due,true);await assert.rejects(()=>api('return_review',{id:h.id,revision:v.revision,note:'BO must not close legal review'}),e=>e.code==='42501');
  await run();assert.equal(sends,3);
  await actor(1);v=await api('return_review',{id:h.id,revision:v.revision,note:'Private legal review outcome; attorney contacted separately'});assert.equal(v.return_plan.review_due,false);assert.equal(v.return_plan.reviewed_by,'Admin');assert(!(await management('workdesk',{scope:'own'})).items.some(x=>x.source==='vp_return_legal'));await run();assert.equal(sends,3);
 });
 await t.test('extension or objection stops already claimed sends; resuming requires renewed explicit confirmation and preserves earlier mail receipts',async()=>{
  await clock('2026-11-21');await get();await api('return_pause',{id:h.id,revision:v.revision,mode:'objection',reason:'Reset fixture after legal review'});v=await config();let jobs=await worker('claim');assert.equal(jobs.length,1);
  await get();v=await api('return_pause',{id:h.id,revision:v.revision,mode:'extension',due_on:'2026-12-01',reason:'Private documented extension'});assert.equal(v.return_plan.enabled,false);assert.equal(v.return_plan.mode,'extension');assert.equal(await worker('authorize',jobs[0]),null);await run();assert.equal(sends,3);
  v=await config({due_on:'2026-11-20'});jobs=await worker('claim');await get();v=await api('return_pause',{id:h.id,revision:v.revision,mode:'objection',reason:'Private legal retention objection'});assert.equal(await worker('authorize',jobs[0]),null);await run();assert.equal(sends,3);
  assert((await audit('select count(*)::int n from private.la_vp_return_delivery_v151')).rows[0].n>=5,'Earlier cycles remain as technical proof');
 });
 await t.test('actual documented returns stop reminders even before the overall exit has closed',async()=>{
  v=await config();const jobs=await worker('claim');await get();await key('return',{id:uid(15102),revision:1,returned_on:today,note:'Actual synthetic transponder returned'});assert.equal(await worker('authorize',jobs[0]),null,'Partial return invalidates the frozen property list before SMTP');await get();for(const c of v.checks.filter(x=>['keys','material'].includes(x.kind))){v=await api('save',{id:h.id,revision:v.revision,check_id:c.id,check_revision:c.revision,status:'done',completed_on:today,note:'Actual synthetic return proof'});}
  assert.equal(v.return_plan.outstanding,false);assert.equal(v.closed,false);assert.equal(await worker('authorize',jobs[0]),null);await run();assert.equal(sends,3);
 });
 await t.test('uncertain SMTP acceptance never causes an automatic resend',async()=>{
  await actor(1);const second=await hand('begin',{member_id:uid(8),left_on:today,interim_id:uid(2),confirmed:true});await actor(2);let x=await api('get',{id:second.id});x=await api('return_save',{id:second.id,revision:x.revision,due_on:'2026-11-20',place:'Synthetic return office',email:'second@example.invalid',material:'Synthetic company folder',basis:'Agreement TEST-SECOND',confirmed:true});
  failure=Object.assign(Error('Private provider timeout'),{code:'ETIMEDOUT',command:'DATA'});const before=sends;assert.equal((await run()).status,503);assert.equal(sends,before+1);await run();assert.equal(sends,before+1);await actor(2);x=await api('get',{id:second.id});assert.equal(x.return_plan.deliveries[0].state,'uncertain');failure=null;
 });
 await t.test('weekends and NRW holidays normalize actual deadlines, while role/PIN gates and business audit remain intact',async()=>{
  assert.equal((await audit("select private.la_vp_return_next_workday_v151(date '2026-12-25')::text d")).rows[0].d,'2026-12-28');
  assert.equal((await audit("select private.la_vp_return_next_workday_v151(date '2026-11-21')::text d")).rows[0].d,'2026-11-23');
  const logs=(await audit("select * from la_operations_log_v35 where subject_type='la_vp_handovers_v143'")).rows;assert(logs.some(x=>x.actor_id===uid(2)&&x.changed_fields.includes('return_basis')));assert(logs.some(x=>x.actor_id===uid(1)&&x.changed_fields.includes('return_review_note')));assert.doesNotMatch(JSON.stringify(logs),/Private Vereinbarung|Private legal|reachable@example.invalid/);
  assert.equal((await audit("select count(*)::int n from pg_trigger where tgrelid='private.la_vp_return_delivery_v151'::regclass and tgname='la_business_audit_v95'")).rows[0].n,0);
  await actor(2);await assert.rejects(()=>db.query('select * from private.la_vp_return_delivery_v151'),/permission denied/);await assert.rejects(()=>worker('claim',{job_secret:'b'.repeat(64)}),e=>e.code==='42501');
  for(const n of[3,4,5]){await actor(n);await assert.rejects(()=>api('get',{id:h.id}),e=>e.code==='42501');await assert.rejects(()=>db.query("select public.la_vp_return_worker_v151('claim','{}')"),e=>e.code==='42501');}
  await actor(2);await audit("update private.la_crm_rest_sessions_v80 set locked=true where user_id='"+uid(2)+"'");await assert.rejects(()=>api('get',{id:h.id}),e=>e.code==='42501');
 });
});
