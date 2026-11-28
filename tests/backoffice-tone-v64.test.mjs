import test from 'node:test';
import assert from 'node:assert/strict';
import {archiveMail} from '../supabase/functions/customer-offboarding/archive-v62.mjs';
import {retentionMail} from '../supabase/functions/customer-offboarding/retention.mjs';
import {advisorMail,customerMail} from '../supabase/functions/customer-offboarding/mail-text.mjs';
import {teamTemplate} from '../supabase/functions/customer-offboarding/backoffice-tone.mjs';
import {compatibleMail,mailPayloadHash} from '../supabase/functions/customer-offboarding/mail-compat.mjs';
import {sendAuthLink} from '../supabase/functions/user-management/auth-mail.mjs';
import {fixture} from './helpers/offboarding-mock.mjs';
const to='backoffice@loewenass.de';
const n={to_email:to,stage:'handover',payload:{name:'Testkunde',customerId:'customer',dueOn:'2027-10-15',policyVersion:'2026-10-15'}};
const team=m=>{assert.match(m.text,/^Liebes Backoffice-Team,/);assert.doesNotMatch(m.text.replaceAll('Sie ist keine Feststellung','Die Übersicht ist keine Feststellung'),/\b(?:Sie|Ihnen|Ihren|Ihrem|Ihre|Ihres)\b/);assert.match(m.text,/Viele Grüße/);};
test('all Backoffice handover/reminder stages use informal team language; admin remains formal',()=>{
 team(archiveMail(n));
 for(const template_version of [59,61])for(const stage of ['archive','archive-expiry','app-archived','upcoming','due'])for(const kind of ['review','delete']){
  const job={to_email:to,template_version,stage,task_id:'task',snapshot:{requestId:'request',dueOn:'2027-10-15',expiresAt:'2026-10-22T12:00:00Z',kind}};
  team(retentionMail(job));assert.deepEqual(retentionMail({...job,to_email:'info@loewenass.de'}),retentionMail({...job,to_email:'info@loewenass.de'},false));
 }
 const b={advisor_email:to,customer_name:'Test',request_id:'id',request_type:'app_only',expires_at:'2026-10-22T12:00:00Z'};
 team(advisorMail(b));team(advisorMail(b,true));assert.match(customerMail(b,'TOKEN').text,/^Guten Tag,/);
 assert.deepEqual(advisorMail({...b,advisor_email:'advisor@example.test'}),advisorMail({...b,advisor_email:'advisor@example.test'},false,false));
});
test('names, notes and URLs are never rewritten; previous SMTP payloads retain their idempotency key',async()=>{
 const value='Öffnen Sie – https://example.test/Ihren';assert.equal(teamTemplate(to)`Guten Tag, ${value}`,`Liebes Backoffice-Team, ${value}`);
 const f=fixture(),old=archiveMail(n,false),current=archiveMail(n);f.tables.la_mail_outbox_v48=[];
 assert.deepEqual(await compatibleMail(f.client,'archive/key',to,current,old),current);
 const {sha}=await import('../supabase/functions/customer-offboarding/package.mjs');
 f.tables.la_mail_outbox_v48=[{key_hash:await sha('archive/key'),payload_hash:await mailPayloadHash(to,old)}];
 assert.deepEqual(await compatibleMail(f.client,'archive/key',to,current,old),old);
});
test('Backoffice invitation and access links use team language; customer links stay formal',async()=>{
 for(const type of ['invite','recovery'])for(const email of [to,'customer@example.test']){
  let sent;const client={auth:{admin:{generateLink:async()=>({data:{properties:{hashed_token:'SYNTHETIC'},user:{id:'user',email}}})}}};
  const result=await sendAuthLink(client,{send:async(_,message)=>{sent=message;}},{type,email});assert.equal(result.error,null);
  if(email===to){team(sent);assert.match(sent.subject,/^Euer/);}else{assert.match(sent.text,/^Guten Tag,/);assert.match(sent.subject,/^Ihr/);}
 }
});
