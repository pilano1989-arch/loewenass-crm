import test from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs/promises';
import {setupManagementDb} from './helpers/management-db.mjs';
const uid=n=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0');
const migration=async suffix=>(await fs.readdir(new URL('../supabase/migrations/',import.meta.url))).find(x=>x.endsWith(suffix));
test('absence routing and backoffice intake preserve ownership and end temporary chat rights on completion',{skip:!process.env.LOEWENASS_PGLITE_MODULE},async t=>{
 const {db,actor,audit,management:m,rpc}=await setupManagementDb(t,process.env.LOEWENASS_PGLITE_MODULE);
 for(const f of ['LoewenAss_V105_Controlled_materials.sql','LoewenAss_V106_Document_types_orders.sql','LoewenAss_V108_Order_management.sql','LoewenAss_V114_Partner_forms.sql'])await db.exec(await fs.readFile(new URL('../supabase/'+f,import.meta.url),'utf8'));
 for(const suffix of ['_applicant_onboarding_builder_v116.sql','_onboarding_tasks_and_booking_v117.sql','_onboarding_process_template_lifecycle_v118.sql','_central_team_onboarding_structure_v119.sql','_team_customer_access_and_workdesk_v132.sql'])await db.exec(await fs.readFile(new URL('../supabase/migrations/'+await migration(suffix),import.meta.url),'utf8'));
 await db.exec(`alter table profiles add created_at timestamptz default now();create table public.la_customer_master_data_v25(customer_id uuid primary key);alter table storage.objects add unique(bucket_id,name);grant select,insert,update,delete on storage.objects to authenticated,anon;grant select on profiles to authenticated;
 insert into la_customer_advisors_v28(customer_id,advisor_email) values('${uid(4)}','advisor@example.invalid');
 insert into profiles(id,role,is_active,full_name,email) values('${uid(8)}','advisor',true,'Foreign','foreign@example.invalid');
 insert into staff_access(email,full_name,role,is_active) values('foreign@example.invalid','Foreign','advisor',true);
 insert into auth.sessions(id,user_id) values('60000000-0000-4000-8000-000000000008','${uid(8)}');
 insert into private.la_crm_pin_v80(user_id,pin_hash,pin_version) values('${uid(8)}',extensions.crypt('5678',extensions.gen_salt('bf',4)),'50000000-0000-4000-8000-000000000001');
 insert into private.la_crm_rest_sessions_v80(session_id,user_id,locked,verified_pin_version) values('60000000-0000-4000-8000-000000000008','${uid(8)}',false,'50000000-0000-4000-8000-000000000001');`);
 for(const suffix of ['_central_process_documents_v120.sql','_conditional_task_representation_v133.sql'])await db.exec(await fs.readFile(new URL('../supabase/migrations/'+await migration(suffix),import.meta.url),'utf8'));
 const chat=await fs.readFile(new URL('../supabase/LoewenAss_V30_Chat_und_Systemmeldungen.sql',import.meta.url),'utf8');
 await db.exec(chat.slice(chat.indexOf('create table if not exists public.la_chat_messages_v30'),chat.indexOf('create or replace function private.la_record_customer_event_v30')));
 await db.exec(chat.slice(chat.indexOf('create or replace function public.la_chat_threads_v30'),chat.indexOf('-- Realtime aktualisiert')));
 await db.exec(await fs.readFile(new URL('../supabase/migrations/'+await migration('_advisor_absence_incoming_routing_v134.sql'),import.meta.url),'utf8'));
 const a=async(action,data={})=>(await db.query('select public.la_absence_v134($1,$2::jsonb) r',[action,JSON.stringify(data)])).rows[0].r;
 const incoming=async(action,data={})=>(await db.query('select public.la_incoming_v134($1,$2::jsonb) r',[action,JSON.stringify(data)])).rows[0].r;
 const today=(await audit("select (now() at time zone 'Europe/Berlin')::date::text d")).rows[0].d;
 const tomorrow=(await audit("select ((now() at time zone 'Europe/Berlin')::date+1)::text d")).rows[0].d;
 const send=async(body)=>{await actor(4);return (await db.query('insert into la_chat_messages_v30(customer_id,body) values($1,$2) returning id',[uid(4),body])).rows[0].id;};
 let absenceId,requestId;
 await t.test('VP can declare only their own absence; only Admin/BO choose a valid deputy and intervals cannot overlap',async()=>{
  await actor(3);await assert.rejects(()=>a('options',{advisor_id:uid(5)}),e=>e.code==='42501');
  const saved=await a('save',{advisor_id:uid(3),revision:0,starts_on:today,ends_on:tomorrow,deputy_id:uid(5),note:'Operational absence'});absenceId=saved.id;
  let item=(await a('options')).items[0];assert.equal(item.state,'pending');assert.equal(item.deputy_id,null,'A supplied deputy is not accepted from a VP');
  await assert.rejects(()=>a('save',{advisor_id:uid(3),revision:0,starts_on:today,ends_on:tomorrow}),/überschneidet/);
  await actor(1);await assert.rejects(()=>a('save',{advisor_id:uid(3),id:absenceId,revision:1,starts_on:today,ends_on:tomorrow,deputy_id:uid(3)}),/andere aktive/);
  await a('save',{advisor_id:uid(3),id:absenceId,revision:1,starts_on:today,ends_on:tomorrow,deputy_id:uid(5)});
  await actor(3);await assert.rejects(()=>a('cancel',{advisor_id:uid(3),id:absenceId,revision:2}),/Bestätigte/);
  await actor(4);await assert.rejects(()=>a('options'),e=>e.code==='42501');
 });
 await t.test('new customer messages route to the deputy, combine follow-ups and do not move the permanent adviser',async()=>{
  const first=await send('Please check my existing contract.');await send('One additional detail for this open request.');
  const all=(await audit('select * from private.la_customer_requests_v134')).rows;assert.equal(all.length,1);requestId=all[0].id;assert.equal(all[0].message_id,first);assert.equal(all[0].message_count,2);assert.equal(all[0].assigned_id,uid(5));
  assert.equal((await audit(`select advisor_email from la_customer_advisors_v28 where customer_id='${uid(4)}'`)).rows[0].advisor_email,'advisor@example.invalid');
  await actor(5);let row=await incoming('get',{id:requestId});assert.equal(row.can_work,true);assert.equal(row.original_name,'Advisor');assert.equal(row.message_count,2);
  const desk=await m('workdesk',{scope:'own'});assert(desk.items.some(x=>x.id===requestId&&x.source==='request'&&x.absence_cover));
  assert((await db.query('select * from public.la_chat_threads_v30()')).rows.some(x=>x.customer_id===uid(4)));assert.equal((await db.query('select * from la_chat_messages_v30')).rows.length,2);
  await assert.rejects(()=>rpc('person',{person_key:uid(4)}),/Zugriff/,'Chat routing is not a broad customer-record grant');
  await actor(3);assert(!(await m('workdesk',{scope:'own'})).items.some(x=>x.id===requestId));assert((await m('workdesk',{scope:'team'})).items.some(x=>x.id===requestId));row=await incoming('get',{id:requestId});assert.equal(row.can_work,false);
  await assert.rejects(()=>incoming('complete',{id:requestId,revision:row.revision,result_note:'Attempt to close a deputy task'}),e=>e.code==='42501');
  await actor(8);await assert.rejects(()=>incoming('get',{id:requestId}),e=>e.code==='42501');assert.equal((await db.query('select * from la_chat_messages_v30')).rows.length,0);
 });
 await t.test('end/cancellation returns new intake to the original adviser while already assigned work remains until completion',async()=>{
  await actor(1);
  const afterPeriod=(await audit(`select private.la_customer_route_v134('${uid(4)}',(now()+interval '7 days')) r`)).rows[0].r;assert.equal(afterPeriod.assigned_id,uid(3),'Routing ends automatically after the calendar period');
  await a('save',{advisor_id:uid(3),id:absenceId,revision:2,starts_on:today,ends_on:tomorrow,deputy_id:uid(8)});
  assert.equal((await audit(`select assigned_id from private.la_customer_requests_v134 where id='${requestId}'`)).rows[0].assigned_id,uid(5),'Changing the future intake deputy does not steal already assigned work');
  await a('cancel',{advisor_id:uid(3),id:absenceId,revision:3});await send('A separate request after the absence has ended.');
  const rows=(await audit('select * from private.la_customer_requests_v134 order by created_at')).rows;assert.equal(rows.length,2);assert.equal(rows.find(x=>x.id===requestId).assigned_id,uid(5));assert.equal(rows.find(x=>x.id!==requestId).assigned_id,uid(3));
  await actor(5);const row=await incoming('get',{id:requestId});const reply=uid(13401);
  await incoming('reply',{id:row.id,revision:row.revision,reply_id:reply,body:'The requested information has been checked.'});await incoming('reply',{id:row.id,revision:row.revision,reply_id:reply,body:'The requested information has been checked.'});
  assert.equal((await audit(`select count(*)::int n from la_chat_messages_v30 where id='${reply}'`)).rows[0].n,1);
  await assert.rejects(()=>incoming('complete',{id:row.id,revision:row.revision,result_note:''}),/Ergebnis/);
  await incoming('complete',{id:row.id,revision:row.revision,result_note:'Checked the request and replied to the customer.'});
  assert.equal((await db.query('select * from la_chat_messages_v30')).rows.length,0);assert.equal((await db.query('select * from public.la_chat_threads_v30()')).rows.length,0);
  assert(!(await m('workdesk',{scope:'own'})).items.some(x=>x.id===requestId));
 });
 await t.test('unattributable/general intake belongs to Backoffice; foreign advisers cannot read or self-assign it',async()=>{
  await audit("delete from la_customer_advisors_v28");await send('Please tell me who my contact person is.');
  const orphan=(await audit("select * from private.la_customer_requests_v134 where original_advisor_id is null")).rows[0];assert.equal(orphan.intake_role,'backoffice');
  await actor(2);assert((await m('workdesk',{scope:'own'})).items.some(x=>x.id===orphan.id&&x.responsible_name==='Backoffice'));
  const manual=await incoming('create',{id:uid(13402),title:'Unknown contact',contact_name:'Caller',body:'A caller with no known customer record needs a response.'});
  await actor(8);for(const id of [orphan.id,manual.id]){await assert.rejects(()=>incoming('get',{id}),e=>e.code==='42501');await assert.rejects(()=>incoming('assign',{id,revision:1,assigned_id:uid(8)}),e=>e.code==='42501');}
  await actor(2);await incoming('assign',{id:manual.id,revision:1,assigned_id:uid(5),customer_id:uid(4)});
  await actor(5);assert.equal((await incoming('get',{id:manual.id})).can_work,true);assert((await m('workdesk',{scope:'own'})).items.some(x=>x.id===manual.id));
 });
 await t.test('unconfirmed absence falls back to Backoffice and appears for assignment; future approved absence has no early effect',async()=>{
  await audit(`insert into la_customer_advisors_v28(customer_id,advisor_email) values('${uid(4)}','advisor@example.invalid')`);
  await actor(3);const pending=await a('save',{advisor_id:uid(3),revision:0,starts_on:today,ends_on:tomorrow});
  await send('Request during reported absence with no deputy yet.');const r=(await audit(`select * from private.la_customer_requests_v134 where absence_id='${pending.id}'`)).rows[0];assert.equal(r.intake_role,'backoffice');
  await actor(2);assert((await m('workdesk',{scope:'own'})).items.some(x=>x.source==='absence'&&x.id===pending.id));
  await a('save',{advisor_id:uid(3),id:pending.id,revision:1,starts_on:today,ends_on:tomorrow,deputy_id:uid(5)});assert.equal((await audit(`select assigned_id from private.la_customer_requests_v134 where id='${r.id}'`)).rows[0].assigned_id,uid(5));
  await a('cancel',{advisor_id:uid(3),id:pending.id,revision:2});
  const future=await a('save',{advisor_id:uid(3),revision:0,starts_on:tomorrow,ends_on:tomorrow,deputy_id:uid(5)});
  const route=(await audit(`select private.la_customer_route_v134('${uid(4)}',now()) r`)).rows[0].r;assert.equal(route.assigned_id,uid(3));
  const futureRoute=(await audit(`select private.la_customer_route_v134('${uid(4)}',('${tomorrow}'::date::timestamp at time zone 'Europe/Berlin')) r`)).rows[0].r;assert.equal(futureRoute.assigned_id,uid(5));
  await a('cancel',{advisor_id:uid(3),id:future.id,revision:1});
 });
 await t.test('vacation records the 36-day annual planning allowance without inventing approval or day-counting rules',async()=>{
  await actor(3);const leave=await a('save',{advisor_id:uid(3),revision:0,kind:'vacation',starts_on:today,ends_on:tomorrow});const opts=await a('options');assert.equal(opts.annual_vacation_days,36);assert.equal(opts.vacation_policy_configured,false);assert.equal(opts.items.find(x=>x.id===leave.id).kind,'vacation');
  const route=(await audit(`select private.la_customer_route_v134('${uid(4)}',now()) r`)).rows[0].r;assert.equal(route.assigned_id,uid(3),'A vacation plan is not a confirmed absence');
  await actor(1);await a('save',{advisor_id:uid(3),id:leave.id,revision:1,kind:'vacation',starts_on:today,ends_on:tomorrow,deputy_id:uid(5)});assert.equal((await a('options',{advisor_id:uid(3)})).items.find(x=>x.id===leave.id).state,'pending');
 });
 await t.test('locked sessions, deactivated deputies and direct table reads fail closed; business changes journal field names only',async()=>{
  await actor(5);await audit(`update private.la_crm_rest_sessions_v80 set locked=true where user_id='${uid(5)}'`);await assert.rejects(()=>incoming('get',{id:uid(13402)}),e=>e.code==='42501');assert.equal((await db.query('select * from la_chat_messages_v30')).rows.length,0);
  await audit(`update private.la_crm_rest_sessions_v80 set locked=false where user_id='${uid(5)}'`);await audit(`update profiles set is_active=false where id='${uid(5)}'`);
  await actor(2);assert((await m('workdesk',{scope:'own'})).items.some(x=>x.id===uid(13402)&&x.responsible_name==='Backoffice'));
  await audit(`update profiles set is_active=true where id='${uid(5)}'`);await actor(8);await assert.rejects(()=>db.query('select * from private.la_customer_requests_v134'),/permission/);
  const triggers=(await audit("select tgrelid::regclass::text tab from pg_trigger where tgname='la_business_audit_v95' and tgrelid in('private.la_customer_requests_v134'::regclass,'private.la_advisor_absences_v134'::regclass)")).rows;assert.equal(triggers.length,2);
  const logs=(await audit("select changed_fields,details from la_operations_log_v35 where subject_type in('la_customer_requests_v134','la_advisor_absences_v134')")).rows;assert(logs.some(x=>x.changed_fields.includes('assigned_id')));assert(logs.some(x=>x.changed_fields.includes('state')));assert(!JSON.stringify(logs).includes('Operational absence'));assert(!JSON.stringify(logs).includes('Please check my existing contract.'));
 });
 await t.test('latest confirmed rule uses 35 days and identical Monday-Friday/year-split results on the server',async()=>{
  await db.exec('reset role');await db.exec(await fs.readFile(new URL('../supabase/migrations/'+await migration('_leave_monday_friday_35_days_v135.sql'),import.meta.url),'utf8'));
  await actor(3);const opts=await a('options');assert.equal(opts.annual_vacation_days,35);assert.equal(opts.vacation_counting,'mon_fri');assert.equal(opts.holidays_configured,false);assert.equal(opts.vacation_policy_configured,false);
  assert(opts.items.filter(x=>x.kind==='vacation').every(x=>typeof x.weekday_days==='number'));
  const counts=(await audit("select private.la_leave_weekdays_v135('2026-11-16','2026-11-20') full_week,private.la_leave_weekdays_v135('2026-11-21','2026-11-22') weekend,private.la_leave_weekdays_v135('2028-02-28','2028-03-01') leap,private.la_leave_weekdays_v135('2026-11-20','2026-11-19') reversed,private.la_leave_weekdays_v135(null,null) missing,private.la_leave_years_v135('2026-12-31','2027-01-01') years")).rows[0];
  assert.equal(counts.full_week,5);assert.equal(counts.weekend,0);assert.equal(counts.leap,3);assert.equal(counts.reversed,null);assert.equal(counts.missing,null);assert.deepEqual(counts.years,{'2026':1,'2027':1});
  await actor(8);await assert.rejects(()=>db.query("select private.la_leave_weekdays_v135('2026-11-16','2026-11-20')"),/permission/);
 });

 await t.test('NRW holiday rule is uniform, excludes statutory weekdays only and preserves the 35-day allowance and access guards',async()=>{
  await db.exec('reset role');await db.exec(await fs.readFile(new URL('../supabase/migrations/'+await migration('_nrw_vacation_holidays_v136.sql'),import.meta.url),'utf8'));
  await actor(3);const opts=await a('options');assert.equal(opts.annual_vacation_days,35);assert.equal(opts.holiday_region,'DE-NW');assert.equal(opts.holidays_configured,true);assert.equal(opts.vacation_policy_configured,false);assert(opts.items.filter(x=>x.kind==='vacation').every(x=>typeof x.vacation_days==='number'));
  const counts=(await audit("select private.la_leave_nrw_days_v136('2026-04-01','2026-04-10') easter,private.la_leave_nrw_days_v136('2026-12-21','2026-12-27') christmas,private.la_leave_nrw_days_v136('2026-12-24','2026-12-24') ordinary,private.la_leave_nrw_days_v136('2008-05-01','2008-05-01') coincident,private.la_leave_nrw_days_v136(null,null) missing,private.la_leave_nrw_years_v136('2026-12-31','2027-01-01') years")).rows[0];
  assert.equal(counts.easter,6);assert.equal(counts.christmas,4);assert.equal(counts.ordinary,1);assert.equal(counts.coincident,0);assert.equal(counts.missing,null);assert.deepEqual(counts.years,{'2026':1,'2027':0});
  const official=['2026-01-01','2026-04-03','2026-04-06','2026-05-01','2026-05-14','2026-05-25','2026-06-04','2026-10-03','2026-11-01','2026-12-25','2026-12-26'];
  assert.deepEqual((await audit("select holiday::text as holiday_date from private.la_nrw_holidays_v136(2026) order by holiday")).rows.map(x=>x.holiday_date),official);
  await actor(8);await assert.rejects(()=>a('options',{advisor_id:uid(3)}),e=>e.code==='42501');await assert.rejects(()=>db.query("select * from private.la_nrw_holidays_v136(2026)"),/permission/);
 });

 await t.test('only Admin can grant vacation; preparation, revision guards, approved immutability, routing and journal work together',async()=>{
  await db.exec('reset role');await db.exec(await fs.readFile(new URL('../supabase/migrations/'+await migration('_vacation_admin_approval_v137.sql'),import.meta.url),'utf8'));
  await actor(1);let opts=await a('options',{advisor_id:uid(3)});assert.equal(opts.can_approve_vacation,true);assert.equal(opts.vacation_policy_configured,true);
  const old=opts.items.find(x=>x.kind==='vacation'&&x.state==='pending');await a('cancel',{advisor_id:uid(3),id:old.id,revision:old.revision});
  await actor(3);const leave=await a('save',{revision:0,kind:'vacation',starts_on:today,ends_on:tomorrow,state:'approved',approved_by:uid(3)});
  opts=await a('options');assert.equal(opts.can_approve_vacation,false);assert.equal(opts.items.find(x=>x.id===leave.id).state,'pending');
  await assert.rejects(()=>a('approve',{id:leave.id,revision:1}),e=>e.code==='42501');
  await actor(1);await assert.rejects(()=>a('approve',{advisor_id:uid(3),id:leave.id,revision:1}),/aktive Vertretung/);
  await actor(2);assert((await m('workdesk',{scope:'own'})).items.some(x=>x.id===leave.id&&x.title==='Urlaubsvertretung vorbereiten'));
  await a('save',{advisor_id:uid(3),id:leave.id,revision:1,kind:'vacation',starts_on:today,ends_on:tomorrow,deputy_id:uid(5),note:'Private planning note',state:'approved'});
  assert.equal((await a('options',{advisor_id:uid(3)})).items.find(x=>x.id===leave.id).state,'pending');
  assert(!(await m('workdesk',{scope:'own'})).items.some(x=>x.id===leave.id));assert((await m('workdesk',{scope:'team'})).items.some(x=>x.id===leave.id));
  await assert.rejects(()=>a('approve',{advisor_id:uid(3),id:leave.id,revision:2}),e=>e.code==='42501');
  await assert.rejects(()=>a('save',{advisor_id:uid(3),id:leave.id,revision:2,kind:'absence',starts_on:today,ends_on:tomorrow,deputy_id:uid(5)}),/Art einer gespeicherten/);
  assert.equal((await audit(`select private.la_customer_route_v134('${uid(4)}',now()) r`)).rows[0].r.assigned_id,uid(3));
  await actor(5);const conflict=await a('save',{revision:0,kind:'absence',starts_on:today,ends_on:tomorrow});
  await actor(1);assert((await m('workdesk',{scope:'team'})).items.some(x=>x.id===leave.id));await assert.rejects(()=>a('approve',{advisor_id:uid(3),id:leave.id,revision:2}),/aktive Vertretung/);
  await actor(5);await a('cancel',{id:conflict.id,revision:1});
  await send('New request while vacation approval is pending.');
  const pendingRequest=(await audit(`select * from private.la_customer_requests_v134 where status='open' and original_advisor_id='${uid(3)}' and assigned_id='${uid(3)}' order by created_at desc limit 1`)).rows[0];
  await actor(1);const desk=await m('workdesk',{scope:'own'});assert(desk.items.some(x=>x.id===leave.id&&x.title==='Urlaub genehmigen'));assert(!(await m('workdesk',{scope:'team'})).items.some(x=>x.id===leave.id));
  await audit(`update private.la_crm_rest_sessions_v80 set locked=true where user_id='${uid(1)}'`);await assert.rejects(()=>a('approve',{advisor_id:uid(3),id:leave.id,revision:2}),e=>e.code==='42501');
  await audit(`update private.la_crm_rest_sessions_v80 set locked=false where user_id='${uid(1)}'`);
  await assert.rejects(()=>a('approve',{advisor_id:uid(3),id:leave.id,revision:1}),e=>e.code==='40001');
  await a('approve',{advisor_id:uid(3),id:leave.id,revision:2,deputy_id:uid(8),starts_on:'2027-01-01'});
  const approved=(await a('options',{advisor_id:uid(3)})).items.find(x=>x.id===leave.id);assert.equal(approved.state,'approved');assert.equal(approved.approved_by,uid(1));assert(approved.approved_at);assert.equal(approved.deputy_id,uid(5));assert.equal(approved.starts_on,today);
  assert(!(await m('workdesk',{scope:'own'})).items.some(x=>x.id===leave.id));
  assert.equal((await audit(`select private.la_customer_route_v134('${uid(4)}',now()) r`)).rows[0].r.assigned_id,uid(5));
  assert.equal((await audit(`select assigned_id from private.la_customer_requests_v134 where id='${pendingRequest.id}'`)).rows[0].assigned_id,uid(5));
  for(const who of [2,3]){await actor(who);await assert.rejects(()=>a('cancel',{advisor_id:uid(3),id:leave.id,revision:3}),e=>e.code==='42501');await assert.rejects(()=>a('save',{advisor_id:uid(3),id:leave.id,revision:3,kind:'vacation',starts_on:today,ends_on:tomorrow,deputy_id:uid(8)}),e=>e.code==='42501');}
  await actor(1);await assert.rejects(()=>a('save',{advisor_id:uid(3),id:leave.id,revision:3,kind:'vacation',starts_on:today,ends_on:tomorrow,deputy_id:uid(8)}),e=>e.code==='42501');
  await assert.rejects(()=>a('approve',{advisor_id:uid(3),id:leave.id,revision:3}),/offene Urlaubsplanung/);
  await a('cancel',{advisor_id:uid(3),id:leave.id,revision:3});
  assert.equal((await audit(`select private.la_customer_route_v134('${uid(4)}',now()) r`)).rows[0].r.assigned_id,uid(3));assert.equal((await audit(`select assigned_id from private.la_customer_requests_v134 where id='${pendingRequest.id}'`)).rows[0].assigned_id,uid(5));
  const logs=(await audit("select changed_fields,details from la_operations_log_v35 where subject_type='la_advisor_absences_v134'")).rows;assert(logs.some(x=>x.changed_fields.includes('approved_by')&&x.changed_fields.includes('approved_at')));assert(!JSON.stringify(logs).includes('Private planning note'));
  await actor(2);await assert.rejects(()=>db.query(`update private.la_advisor_absences_v134 set state='approved' where id='${leave.id}'`),/permission/);
 });

 await t.test('35 plus at most 5 carry days, verified opening, annual submission and budget changes are enforced atomically',async()=>{
  await db.exec('reset role');const before=(await audit('select count(*)::int n from la_operations_log_v35')).rows[0].n;
  await db.exec(await fs.readFile(new URL('../supabase/migrations/'+await migration('_leave_budget_and_planning_v138.sql'),import.meta.url),'utf8'));
  assert.equal((await audit('select count(*)::int n from la_operations_log_v35')).rows[0].n,before,'Installing budget rules must not write a release entry');
  const year=Number(today.slice(0,4)),next=year+1;
  await actor(3);let opts=await a('options',{year:next});assert.equal(opts.year_balance.needs_opening,true);assert.equal(opts.year_balance.max_days,40);assert.equal(opts.year_balance.submission_due,year+'-10-31');
  await assert.rejects(()=>a('year_setup',{starts_year:year,carry_days:2,used_elsewhere:30,note:'Verified outside CRM',revision:0}),e=>e.code==='42501');
  await actor(2);await assert.rejects(()=>a('year_setup',{advisor_id:uid(3),starts_year:year,carry_days:2,used_elsewhere:30,note:'Verified outside CRM',revision:0}),e=>e.code==='42501');
  await actor(1);await assert.rejects(()=>a('year_setup',{advisor_id:uid(3),starts_year:year,carry_days:6,used_elsewhere:30,note:'Verified outside CRM',revision:0}),/Übertrag/);
  await a('year_setup',{advisor_id:uid(3),starts_year:year,carry_days:2,used_elsewhere:30,note:'Verified outside CRM',revision:0});
  opts=await a('options',{advisor_id:uid(3),year});assert.equal(opts.year_balance.budget,37);assert.equal(opts.year_balance.unplanned_days,7);assert.equal(opts.year_balance.must_plan_days,2);
  opts=await a('options',{advisor_id:uid(3),year:next});assert.equal(opts.year_balance.budget,40);assert.equal(opts.year_balance.carry_days,5);assert.equal(opts.year_balance.carry_provisional,true);
  await actor(3);const first=await a('save',{revision:0,kind:'vacation',starts_on:next+'-01-11',ends_on:next+'-02-19'});
  await assert.rejects(()=>a('year_submit',{year:next,revision:0}),/Noch 5 Urlaubstage/);
  const second=await a('save',{revision:0,kind:'vacation',starts_on:next+'-03-01',ends_on:next+'-03-05'});
  await a('year_submit',{year:next,revision:0});opts=await a('options',{year:next});assert.equal(opts.year_balance.plan_state,'awaiting_approval');assert(opts.year_balance.submitted_at);assert.equal(opts.year_balance.pending_days,35);
  const countBefore=(await audit(`select count(*)::int n from private.la_advisor_absences_v134 where advisor_id='${uid(3)}'`)).rows[0].n;
  await assert.rejects(()=>a('save',{revision:0,kind:'vacation',starts_on:next+'-03-08',ends_on:next+'-03-15'}),/überschreitet das Budget/);
  assert.equal((await audit(`select count(*)::int n from private.la_advisor_absences_v134 where advisor_id='${uid(3)}'`)).rows[0].n,countBefore,'Rejected request and journal insert are rolled back');
  await actor(1);const extra=await a('save',{advisor_id:uid(3),revision:0,kind:'vacation',starts_on:next+'-04-05',ends_on:next+'-04-09',deputy_id:uid(5)});
  await assert.rejects(()=>a('year_setup',{advisor_id:uid(3),starts_year:year,carry_days:2,used_elsewhere:37,note:'Would reduce future credit',revision:1}),/überschreitet das Budget/);
  assert.equal((await a('options',{advisor_id:uid(3),year:next})).opening.used_elsewhere,30,'Opening correction cannot silently invalidate a future plan');
  await a('cancel',{advisor_id:uid(3),id:extra.id,revision:1});
  await actor(3);opts=await a('options',{year:next});assert.equal(opts.year_balance.plan_state,'not_submitted','Changed plans must be submitted again');await a('year_submit',{year:next,revision:opts.year_balance.plan_revision});
  await actor(2);for(const id of [first.id,second.id])await a('save',{advisor_id:uid(3),id,revision:1,kind:'vacation',starts_on:id===first.id?next+'-01-11':next+'-03-01',ends_on:id===first.id?next+'-02-19':next+'-03-05',deputy_id:uid(5)});
  await actor(3);opts=await a('options',{year:next});await a('year_submit',{year:next,revision:opts.year_balance.plan_revision});
  await actor(1);for(const id of [first.id,second.id])await a('approve',{advisor_id:uid(3),id,revision:2});
  opts=await a('options',{advisor_id:uid(3),year:next});assert.equal(opts.year_balance.plan_state,'approved');assert.equal(opts.year_balance.approved_days,35);assert.equal(opts.year_balance.pending_days,0);assert.equal(opts.year_balance.unplanned_days,5);
  await a('year_setup',{advisor_id:uid(3),starts_year:year,carry_days:2,used_elsewhere:34,note:'Confirmed updated external days',revision:1});opts=await a('options',{advisor_id:uid(3),year:next});assert.equal(opts.year_balance.carry_days,3);assert.equal(opts.year_balance.budget,38);
  await assert.rejects(()=>a('year_setup',{advisor_id:uid(3),starts_year:year,carry_days:2,used_elsewhere:34,note:'Stale change',revision:1}),e=>e.code==='40001');
  const logs=(await audit("select changed_fields,details from la_operations_log_v35 where subject_type in('la_leave_opening_v138','la_leave_plans_v138')")).rows;assert(logs.some(x=>x.changed_fields.includes('carry_days')));assert(logs.some(x=>x.changed_fields.includes('submitted_at')));assert(!JSON.stringify(logs).includes('Verified outside CRM'));
  assert.equal((await audit("select count(*)::int n from pg_trigger where tgname='la_business_audit_v95' and tgrelid in('private.la_leave_opening_v138'::regclass,'private.la_leave_plans_v138'::regclass)")).rows[0].n,2);
  await actor(8);await assert.rejects(()=>a('save',{revision:0,kind:'vacation',starts_on:next+'-01-04',ends_on:next+'-03-01'}),/höchstens 40/);
  await actor(1);await assert.rejects(()=>a('year_setup',{advisor_id:uid(8),starts_year:next,carry_days:1,used_elsewhere:1,note:'Future opening',revision:0}),/zukünftigen Startjahr/);await a('year_setup',{advisor_id:uid(8),starts_year:next,carry_days:1,used_elsewhere:0,note:'Future opening',revision:0});assert.equal((await a('options',{advisor_id:uid(8),year:next})).year_balance.carry_provisional,true);
  await actor(8);await assert.rejects(()=>a('options',{advisor_id:uid(3),year:next}),e=>e.code==='42501');await assert.rejects(()=>db.query('select * from private.la_leave_opening_v138'),/permission/);await assert.rejects(()=>db.query("select private.la_absence_base_v138('options','{}')"),/permission/);
 });
 await t.test('seasonal reminders use 31 October / 15 and 30 November and never expose a foreign adviser',async()=>{
  const year=Number(today.slice(0,4));await actor(3);
  const deadlines=(await audit(`select private.la_leave_deadlines_v138(${year+1},'${year}-11-16') r`)).rows[0].r;assert.equal(deadlines.submission_due,year+'-10-31');assert.equal(deadlines.approval_target,year+'-11-15');assert.equal(deadlines.approval_due,year+'-11-30');assert.equal(deadlines.approval_target_missed,true);assert.equal(deadlines.approval_overdue,false);
  for(const [suffix,submission,target,late] of [['10-31',false,false,false],['11-01',true,false,false],['11-15',true,false,false],['11-30',true,true,false],['12-01',true,true,true]]){const d=(await audit(`select private.la_leave_deadlines_v138(${year+1},'${year}-${suffix}') r`)).rows[0].r;assert.equal(d.submission_overdue,submission);assert.equal(d.approval_target_missed,target);assert.equal(d.approval_overdue,late);}
  const aug=(await audit(`select private.la_leave_reminders_v138('${year}-08-31') r`)).rows[0].r;assert.equal(aug.length,0);
  const sep=(await audit(`select private.la_leave_reminders_v138('${year}-09-01') r`)).rows[0].r;assert(sep.some(x=>x.title.includes('Urlaubsplanung')&&new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Berlin'}).format(new Date(x.due_at))===year+'-10-31'));assert(sep.every(x=>x.person_key===uid(3)));
  await actor(8);const foreign=(await audit(`select private.la_leave_reminders_v138('${year}-11-16') r`)).rows[0].r;assert(foreign.every(x=>x.person_key===uid(8)));
  await actor(1);const desk=await m('workdesk',{scope:'own'});assert(desk.items.some(x=>x.source==='leave_plan'));assert(desk.items.filter(x=>x.source==='leave_plan').every(x=>!('is_own' in x)));
  await audit(`update private.la_crm_rest_sessions_v80 set locked=true where user_id='${uid(1)}'`);await assert.rejects(()=>a('year_submit',{advisor_id:uid(3),year:year+1,revision:0}),e=>e.code==='42501');await audit(`update private.la_crm_rest_sessions_v80 set locked=false where user_id='${uid(1)}'`);
 });

 await t.test('leave reminders match absence access even when the VP leads a team',async()=>{
  await actor(1);
  for(const [id,lead,level] of [[uid(3),uid(1),4],[uid(8),uid(3),1]])await db.query('select public.la_team_v119($1,$2::jsonb)', ['reporting_save',JSON.stringify({id,revision:0,lead_id:lead,level})]);
  await actor(3);assert.equal((await audit("select private.la_team_advisor_access_v132('foreign@example.invalid') permitted")).rows[0].permitted,true);
  await db.exec('reset role');await db.exec(await fs.readFile(new URL('../supabase/migrations/'+await migration('_leave_reminder_access_v138.sql'),import.meta.url),'utf8'));
  await actor(3);const items=(await audit(`select private.la_leave_reminders_v138('${today.slice(0,4)}-11-17') r`)).rows[0].r;assert(items.length>0);assert(items.every(x=>x.person_key===uid(3)));await assert.rejects(()=>a('options',{advisor_id:uid(8)}),e=>e.code==='42501');
  await actor(2);assert((await audit(`select private.la_leave_reminders_v138('${today.slice(0,4)}-11-17') r`)).rows[0].r.some(x=>x.person_key===uid(8)));
 });

});
