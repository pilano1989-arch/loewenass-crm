import test from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs/promises';
import {AVD_DEFAULTS,AVD_VERSION,calculateAvd,normalizeAvd,avdFormText,avdChartBars} from '../lib/avd-model.mjs';
import {retirementGrant} from '../lib/retirement-depot-rules.mjs';
import {createAvdHandler} from '../supabase/functions/avd-enquiry/handler.mjs';
import {createSmtpMailer} from '../supabase/functions/_shared/smtp-core.mjs';
import {setupManagementDb} from './helpers/management-db.mjs';
const uid=n=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0');
const sample=()=>({...AVD_DEFAULTS,birth_year:1990,employment:'civil_servant',income:'25to50',children:[],full_name:'Private AVD Testname',phone:'+49 170 1234567'});
test('AVD shares grant thresholds, and minimum, cap and eligibility are respected',()=>{
 const grant=n=>retirementGrant({year:2027,annualOwn:n,children:2,eligibility:'direct',bonusEligible:false,bonusReceived:false});
 assert.deepEqual(grant(119),{basic:0,children:0,bonus:0,total:0});assert.equal(grant(120).basic,60);assert.equal(grant(300).children,600);assert.equal(grant(360).basic,180);assert.equal(grant(1800).basic,540);assert.equal(grant(6840).basic,540);assert.equal(grant(6841),null);
 assert.equal(calculateAvd({...sample(),employment:'other'},{year:2026}).grants,0);
 assert.throws(()=>normalizeAvd({...sample(),monthly:571},{year:2026}));assert.throws(()=>normalizeAvd({...sample(),full_name:'Name\r\nBcc: x'},{year:2026,contact:true}));
});
test('AVD separates costs, annual grants, finite payout tax and inflation without fabricated tax refunds',()=>{
 const r=calculateAvd({...sample(),birth_year:1961,retirement_age:67,monthly:150,gross_pct:0,cost_pct:0,inflation_pct:0,payout_tax_pct:30},{year:2026});
 assert.equal(r.years,1);assert.equal(r.capital,2340);assert.equal(r.own,1800);assert.equal(r.grants,540);assert.equal(r.real_capital,2340);assert.equal(r.monthly_gross,11);assert.equal(r.monthly_after_model_tax,8);assert.equal(r.tax_refund_included,false);assert.equal(r.bonus_included,false);
 const modern=calculateAvd(sample(),{year:2026});assert.ok(Math.abs(modern.net_pct-5.23)<1e-9);assert.ok(modern.low<modern.capital&&modern.capital<modern.high);assert.ok(modern.real_capital<modern.capital);
 const future=calculateAvd(sample(),{year:2028});assert.equal(future.start_year,2028);assert.ok(future.years<modern.years);
});
test('child grants stop at the entered age instead of being projected for the whole career',()=>{
 const base={...sample(),gross_pct:0,cost_pct:0,children:[{birth_year:2010,until_age:18}]};
 const r=calculateAvd(base,{year:2026}),without=calculateAvd({...base,children:[]},{year:2026});assert.equal(r.grants-without.grants,300);
 const education=calculateAvd({...base,children:[{birth_year:2010,until_age:25}]},{year:2026});assert.equal(education.grants-without.grants,8*300);
 const text=avdFormText(sample(),without,{email:'customer@example.invalid',id:uid(40),created_at:'2026-11-20T12:00:00Z'});assert.ok(text.length<4000);assert.match(text,/Jahresbrutto/);assert.match(text,/Steuererstattung/);assert.match(text,/RÜCKMELDEWUNSCH/);
});
test('live bars and terminal marker change on the same scale when saving rate changes',()=>{
 const base=sample(),ceiling=calculateAvd({...base,monthly:570},{year:2026}).capital;
 const small=avdChartBars(calculateAvd({...base,monthly:30},{year:2026}).points,ceiling),large=avdChartBars(calculateAvd({...base,monthly:300},{year:2026}).points,ceiling);
 assert.equal(small.length,large.length);assert.equal(small[0].height,0);assert.ok(large.at(-1).height>small.at(-1).height*3);assert.ok(large.at(-1).y<small.at(-1).y);assert.equal(large.at(-1).height,149-large.at(-1).y);assert.equal(avdChartBars(calculateAvd({...base,monthly:570},{year:2026}).points,ceiling).at(-1).height,128);
});
test('AVD request persists once, uses the real mail outbox and never sends from a preview or unauthorized identity',{skip:!process.env.LOEWENASS_PGLITE_MODULE},async t=>{
 const {db,actor,audit}=await setupManagementDb(t,process.env.LOEWENASS_PGLITE_MODULE);
 await db.exec(`create table auth.users(id uuid primary key,email text,email_confirmed_at timestamptz);insert into auth.users select id,email,now() from profiles;grant usage on schema private,auth to service_role;
 create table la_customer_master_data_v25(customer_id uuid primary key,first_name text,last_name text,phone text,mobile text,birth_date date,street text,house_number text,postal_code text,city text);insert into la_customer_master_data_v25 values('${uid(4)}','Stored','Customer',null,'+49 170 7654321','1990-04-01','Teststraße','1','00000','Teststadt');
 create table la_offboarding_job_v47(id int primary key);
 insert into profiles values('${uid(7)}','customer',true,'Other customer','other-customer@example.invalid',null,null);insert into auth.users values('${uid(7)}','other-customer@example.invalid',now());`);
 await db.exec(await fs.readFile(new URL('../supabase/migrations/20261013082750_smtp_outbox_v48.sql',import.meta.url),'utf8'));
 const chat=await fs.readFile(new URL('../supabase/LoewenAss_V30_Chat_und_Systemmeldungen.sql',import.meta.url),'utf8');
 await db.exec(chat.slice(chat.indexOf('create table if not exists public.la_chat_messages_v30'),chat.indexOf('create or replace function private.la_record_customer_event_v30')));
 const filename=(await fs.readdir(new URL('../supabase/migrations/',import.meta.url))).find(x=>x.endsWith('_avd_calculator_enquiry_v144.sql'));
 const before=(await audit('select count(*)::int n from la_operations_log_v35')).rows[0].n;
 await db.exec(await fs.readFile(new URL('../supabase/migrations/'+filename,import.meta.url),'utf8'));
 assert.equal((await audit('select count(*)::int n from la_operations_log_v35')).rows[0].n,before);
 let current=4,confirmed=true,deliveries=0,failure=null;const sent=[];
 const client={auth:{getUser:async token=>token==='valid'?{data:{user:{id:uid(current),email:current===4?'customer@example.invalid':current===7?'other-customer@example.invalid':'advisor@example.invalid',email_confirmed_at:confirmed?'2026-11-01':null}},error:null}:{data:{},error:{}}},
  from:table=>({select:()=>({eq:(_k,id)=>({maybeSingle:async()=>({data:(await audit("select * from "+table+" where "+(table==='profiles'?'id':'customer_id')+"='"+id+"'")).rows[0],error:null})})})}),
  rpc:async(name,p)=>{try{await actor(0,'service_role');const avd=name==='la_avd_enquiry_v144',claim=name==='la_mail_claim_v48',args=avd?[p.p_customer,p.p_action,JSON.stringify(p.p_data)]:claim?[p.p_key,p.p_payload,p.p_attempt]:[p.p_key,p.p_attempt,p.p_state,p.p_message,p.p_error],types=avd?['uuid','text','jsonb']:claim?['text','text','uuid']:['text','uuid','text','text','text'];return {data:(await db.query('select public.'+name+'('+types.map((s,i)=>'$'+(i+1)+'::'+s).join(',')+') data',args)).rows[0].data,error:null};}catch(error){return {error,data:null};}}
 };
 const mailer=createSmtpMailer({client,configured:true,transport:{sendMail:async options=>{deliveries++;if(failure)throw failure;sent.push(options);return {accepted:['info@loewenass.de']};}}});
 const handler=createAvdHandler({client,mailer,region:'eu-central-1',now:()=>new Date('2026-11-20T12:00:00Z')});
 const call=async(data,token='valid')=>{const r=await handler(new Request('https://example.invalid/avd',{method:'POST',headers:{'content-type':'application/json',authorization:'Bearer '+token},body:JSON.stringify(data)}));return {status:r.status,body:await r.json()};};
 const submit=id=>({action:'submit',id,input:sample(),year:2026,model_version:AVD_VERSION,consent:true,to:'attacker@example.invalid',result:{capital:999999999}});
 await t.test('authentication, confirmation, consent and active customer role precede persistence',async()=>{assert.equal((await call(submit(uid(40)),'bad')).status,401);confirmed=false;assert.equal((await call(submit(uid(40)))).status,401);confirmed=true;current=3;assert.equal((await call(submit(uid(40)))).status,403);current=4;assert.equal((await call({...submit(uid(40)),consent:false})).status,400);assert.equal(deliveries,0);assert.equal((await audit('select count(*)::int n from private.la_avd_enquiries_v144')).rows[0].n,0);});
 await t.test('customer inputs and recalculated result are frozen, and one structured mail goes only to the configured recipient',async()=>{const r=await call(submit(uid(40)));assert.equal(r.status,200);assert.equal(r.body.state,'accepted');assert.equal(deliveries,1);assert.equal(sent[0].to[0].address,'info@loewenass.de');assert.match(sent[0].text,/Name: Stored Customer/);assert.match(sent[0].text,/7654321/);assert.match(sent[0].text,/Teststraße 1 00000 Teststadt/);assert.match(sent[0].text,/1990-04-01/);assert.doesNotMatch(sent[0].text,/Private AVD Testname|1234567/);assert.doesNotMatch(sent[0].text,/attacker|999999999/);const row=(await audit('select * from private.la_avd_enquiries_v144')).rows[0];assert.equal(row.payload.input.monthly,150);assert.equal(row.payload.input.full_name,'Stored Customer');assert.equal(row.payload.consent_method,'Zum Depot · Bestandskundendaten');assert.equal(r.body.input.full_name,'');assert.equal(r.body.input.phone,'');assert.equal(r.body.input.monthly,150);assert.equal(row.payload.result.capital,calculateAvd(sample(),{year:2026}).capital);const msg=(await audit('select * from la_chat_messages_v30')).rows[0];assert.equal(msg.sender_id,uid(4));assert.equal(msg.sender_role,'customer');assert.equal(msg.body,row.form_text);});
 await t.test('a lost frontend reply or another click only reads the accepted receipt, without a second message',async()=>{assert.equal((await call(submit(uid(40)))).body.state,'accepted');assert.equal((await call({action:'status',id:uid(40)})).body.state,'accepted');assert.equal(deliveries,1);assert.equal((await audit('select count(*)::int n from la_chat_messages_v30')).rows[0].n,1);current=7;assert.equal((await call({action:'status',id:uid(40)})).body.state,'missing');current=7;const own=await call({...submit(uid(44)),input:{...sample(),full_name:undefined,phone:undefined}});assert.equal(own.body.state,'accepted');assert.match(sent.at(-1).text,/Name: Other customer/);current=4;});
 await t.test('ambiguous SMTP outcome cannot be blindly resent, while a definite refusal permits only bounded retries',async()=>{failure=Object.assign(Error('private transport detail'),{code:'ETIMEDOUT',command:'DATA'});let r=await call(submit(uid(41)));assert.equal(r.body.state,'uncertain');assert.equal(r.body.retryable,false);const count=deliveries;await call(submit(uid(41)));assert.equal(deliveries,count);failure=Object.assign(Error('private credentials'),{code:'EAUTH',responseCode:535});for(let i=0;i<3;i++)r=await call(submit(uid(42)));assert.equal(r.body.state,'rejected');assert.equal(r.body.retryable,false);assert.doesNotMatch(JSON.stringify(r),/private credentials|private transport detail/);failure=null;assert.equal((await call(submit(uid(43)))).status,429);});
 await t.test('business audit covers the request using the customer identity, without copying the form or financial values',async()=>{const rows=(await audit("select * from la_operations_log_v35 where subject_type='private.la_avd_enquiries_v144' or subject_type='la_avd_enquiries_v144'")).rows;assert.ok(rows.length>=3);assert.ok(rows.every(r=>r.actor_id===(r.subject_id===uid(44)?uid(7):uid(4))));assert.ok(rows.some(r=>r.changed_fields.includes('payload')));assert.doesNotMatch(JSON.stringify(rows),/Private AVD Testname|Jahresbrutto|Geburtsjahr/);});
 await t.test('app and anonymous roles cannot call server-only persistence or query another customer table',async()=>{for(const role of ['authenticated','anon']){await actor(4,role);await assert.rejects(db.query('select * from private.la_avd_enquiries_v144'),/permission denied/);await assert.rejects(db.query("select public.la_avd_enquiry_v144($1,'get',$2)",[uid(4),JSON.stringify({id:uid(40)})]),/permission denied/);}});
});
