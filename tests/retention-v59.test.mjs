import test from 'node:test';import assert from 'node:assert/strict';
import {retentionMail,processRetention} from '../supabase/functions/customer-offboarding/retention.mjs';
import {fixture} from './helpers/offboarding-mock.mjs';
import {OffboardingError} from '../supabase/functions/customer-offboarding/package.mjs';
const notice={id:'notice',task_id:'task',template_version:59,to_email:'backoffice@loewenass.de',stage:'archive',attempts:1,lease_token:'lease',snapshot:{requestId:'request',dueOn:'2027-10-14',kind:'review',expiresAt:'2026-10-21T10:00:00Z'}};
test('Backoffice mail uses authenticated app link, explicit expiry, Sie and no customer download secret',()=>{
 const mail=retentionMail(notice);assert.match(mail.text,/page=deletions/);assert.match(mail.text,/Anmeldung als Backoffice oder Admin/);assert.match(mail.text,/21\.10\.2026/);assert.doesNotMatch(mail.text,/unterlagen#|token_hash|\bdu\b|\bdein/i);assert.match(mail.text,/nur die weiterhin erforderlichen/);
 const review=retentionMail({...notice,stage:'due-0'});assert.match(review.text,/kein automatischer Löschauftrag/);assert.throws(()=>retentionMail({...notice,template_version:99}),/retention_template_unknown/);
});
test('new job endpoint rejects missing credentials, even for staff',async()=>{const f=fixture();assert.equal((await f.call('process_retention',{})).status,401);assert.equal(f.mails.length,0);});
test('archive download requires active staff and a released, unexpired, intact package',async()=>{
 const f=fixture(),b=await f.prepare();assert.equal((await f.call('archive_download',{bundleId:b.id})).status,400);await f.release(b);assert.equal((await f.call('archive_download',{bundleId:b.id},'')).status,401);assert.equal((await f.call('archive_download',{bundleId:b.id})).status,200);b.expires_at='2000-01-01T00:00:00Z';assert.equal((await f.call('archive_download',{bundleId:b.id})).status,400);
});
test('retention worker uses stable idempotency key and records ambiguity without acknowledging success',async()=>{
 const f=fixture(),calls=[];f.tables.la_retention_settings_v59=[{id:1}];
 f.client.rpc=async(name,args)=>{calls.push({name,args});if((name.startsWith('la_archive_')||name.startsWith('la_annual_')))return {data:[]};if(name==='la_retention_tick_v59')return {data:1};if(name==='la_retention_claim_v59')return {data:[notice]};if(name==='la_retention_finish_v59')return {data:true};throw Error('unexpected');};
 const r=await processRetention({client:f.client,mailer:{configured:()=>true,send:async(to,msg,key)=>{assert.equal(to,'backoffice@loewenass.de');assert.equal(key,'retention-v59/notice');throw new OffboardingError('mail_result_uncertain');}}});assert.equal(r.accepted,0);assert.equal(r.needsAttention,1);assert.equal(calls.at(-1).args.p_error,'mail_result_uncertain');
});
