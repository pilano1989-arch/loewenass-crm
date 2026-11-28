import test from 'node:test';import assert from 'node:assert/strict';
import {fixture,admin} from './helpers/offboarding-mock.mjs';
import {closureNoticeMail} from '../supabase/functions/customer-offboarding/closure.mjs';
import {customerMail} from '../supabase/functions/customer-offboarding/package.mjs';
async function queued(options={}){
 const f=fixture(options),b=await f.prepare();await f.release(b);
 Object.assign(b,{close_requested_by:admin,close_requested_at:new Date().toISOString(),close_bundle_hash:b.bundle_hash,close_attempts:1,close_state:'running'});
 const base=f.client.rpc;f.rpcCalls=[];f.executed=false;
 f.client.rpc=async(name,p)=>{f.rpcCalls.push({name,p});
  if(name==='la_claim_offboarding_v57')return {data:[{bundle_id:b.id,lease_token:'fake-lease'}]};
  if(name==='la_notice_offboarding_v57'){b.close_notice_mail_at=new Date().toISOString();return {data:new Date(Date.now()+86400000).toISOString()};}
  if(name==='la_execute_offboarding_v57'){f.executed=true;f.tables.la_deletion_requests_v17[0].status='completed';return {data:true};}
  if(name==='la_finish_offboarding_v57')return {data:true};
  if(name==='la_schedule_offboarding_v57')return {data:new Date(Date.now()+86400000).toISOString()};
  return base(name,p);
 };
 f.run=()=>f.call('process_closures',{jobSecret:'a'.repeat(64)},null);return {...f,b};
}
test('customer notice explains full 24h, independent download expiry, scope and separate retention',()=>{
 const b={request_type:'app_only',expires_at:'2026-10-21T10:00:00Z'};const m=closureNoticeMail(b);
 assert.match(m.text,/frühestens 24 Stunden/);assert.match(m.text,/nach dem erfolgreichen Versand/);assert.match(m.text,/21\.10\.2026/);assert.match(m.text,/auch nach der Zugangssperre/);assert.match(m.text,/Maklermandat und unsere persönliche Betreuung bleiben bestehen/);assert.match(m.text,/keine vollständige Datenlöschung/);
 assert.match(customerMail({...b,selection:{closureNoticeVersion:57}},'test').text,/Erst nach deren Versand beginnt die Frist/);
 assert.doesNotMatch(customerMail(b,'test').text,/Erst nach deren Versand/); // Preserve already claimed legacy mail payloads.
});
test('worker rejects missing or wrong job credential and staff cannot trigger it with their bearer',async()=>{
 const f=fixture();for(const body of [{},{jobSecret:'b'.repeat(64)}]){assert.equal((await f.call('process_closures',body)).status,401);}assert.equal(f.mails.length,0);
});
test('schedule endpoint registers instruction without sending mail or deactivating the customer',async()=>{
 const f=await queued();f.tables.la_offboarding_job_v47[0].close_last_success_at=new Date().toISOString();const count=f.mails.length;
 const r=await f.call('schedule_close',{bundleId:f.b.id,confirmClosure:true});assert.equal(r.status,200);assert.equal((await r.json()).scheduled,true);assert.equal(f.mails.length,count);assert.ok(!f.rpcCalls.some(x=>x.name==='la_execute_offboarding_v57'));
});
test('first background pass only sends customer notice; second phase closes before advisor mail',async()=>{
 const f=await queued();const r=await f.run();assert.equal(r.status,200);assert.ok(f.rpcCalls.some(x=>x.name==='la_notice_offboarding_v57'));assert.ok(!f.rpcCalls.some(x=>x.name==='la_execute_offboarding_v57'));assert.equal(f.mails.at(-1).to[0],'customer@example.test');assert.match(f.mails.at(-1).subject,/24 Stunden/);
 await f.run();assert.ok(f.rpcCalls.some(x=>x.name==='la_execute_offboarding_v57'));assert.equal(f.mails.at(-1).to[0],'advisor@example.test');assert.match(f.mails.at(-1).subject,/deaktiviert/);assert.ok(f.tables.la_offboarding_job_v47[0].close_last_success_at);
});
test('changed recipient or inactive approver blocks job without sending mail or closing access',async()=>{
 for(const change of [f=>{f.tables.la_customer_advisors_v28[0].advisor_email='someone-else@example.test';},f=>{f.tables.profiles[0].is_active=false;}]){const f=await queued();const n=f.mails.length;change(f);await f.run();assert.equal(f.mails.length,n);assert.ok(!f.rpcCalls.some(x=>x.name==='la_execute_offboarding_v57'));const end=f.rpcCalls.find(x=>x.name==='la_finish_offboarding_v57');assert.equal(end.p.p_retry,false);assert.ok(end.p.p_error);}
});
test('mail failure leaves notice unconfirmed and access open; ambiguous SMTP is not retried',async()=>{
 for(const failure of ['mail_provider_rejected','mail_result_uncertain']){
 const fail=await queued({mailFailure:failure});
 Object.assign(fail.b,{state:'released',customer_mail_at:new Date().toISOString(),advisor_mail_at:new Date().toISOString()});
 await fail.run();assert.ok(!fail.rpcCalls.some(x=>x.name==='la_notice_offboarding_v57'));assert.ok(!fail.rpcCalls.some(x=>x.name==='la_execute_offboarding_v57'));
 const end=fail.rpcCalls.find(x=>x.name==='la_finish_offboarding_v57');assert.equal(end.p.p_error,failure);assert.equal(end.p.p_retry,failure==='mail_provider_rejected');
 }
});
