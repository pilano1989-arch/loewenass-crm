import test from 'node:test';import assert from 'node:assert/strict';
import {fixture} from './helpers/offboarding-mock.mjs';
import {customerMail,advisorMail,closureNoticeMail,downloadCodeMail,retentionInformation} from '../supabase/functions/customer-offboarding/mail-text.mjs';
import * as legacy from '../supabase/functions/customer-offboarding/legacy-mail-v57.mjs';
import {compatibleMail,mailPayloadHash} from '../supabase/functions/customer-offboarding/mail-compat.mjs';
import {sha} from '../supabase/functions/customer-offboarding/package.mjs';
import {createSmtpMailer} from '../supabase/functions/customer-offboarding/smtp.mjs';
const b={id:'synthetic',customer_name:'Testkunde',request_id:'test',request_type:'app_and_mandate',expires_at:'2026-10-21T10:00:00Z',retention_review_at:'2026-11-01T12:00:00Z',retention_note:'Wir bewahren die bezeichneten Unterlagen bis zum geprüften Fristende auf.',selection:{closureNoticeVersion:57,retentionNoticeVersion:58}};
test('all new lifecycle messages use Sie, distinguish scope and never promise completed data deletion',()=>{
 for(const m of [customerMail(b,'TOKEN'),advisorMail(b),advisorMail(b,true),closureNoticeMail(b),downloadCodeMail('123456')]){assert.doesNotMatch(m.subject+' '+m.text,/\b(du|dir|dich|dein\w*)\b/i);assert.match(m.text,/Löwen Assurance GmbH/);assert.match(m.text,/info@loewenass.de/);}
 for(const m of [customerMail(b,'TOKEN'),closureNoticeMail(b)]){assert.match(m.text,/nicht gekündigt/);assert.match(m.text,/keine vollständige Datenlöschung/);assert.ok(m.text.includes(b.retention_note));assert.match(m.text,/1\.11\.2026/);assert.match(m.text,/kein zugesagtes automatisches Löschdatum/);}
 assert.match(customerMail({...b,request_type:'app_only'},'TOKEN').text,/Maklermandat und unsere persönliche Betreuung bleiben bestehen/);
 assert.doesNotMatch(advisorMail(b).text,/TOKEN|Wir bewahren/);
});
test('historical internal retention notes are never disclosed by new customer templates',()=>{
 const old={...b,selection:{closureNoticeVersion:57},retention_note:'INTERNAL SECRET'};
 assert.doesNotMatch(customerMail(old,'TOKEN').text+closureNoticeMail(old).text,/INTERNAL SECRET/);assert.doesNotMatch(retentionInformation({...old,selection:null}),/INTERNAL SECRET/);
});
test('first release requires explicit customer-facing attestation and filled placeholders before mail',async()=>{
 const f=fixture(),bundle=await f.prepare();bundle.selection.archiveVersion=61;await f.call('review',{bundleId:bundle.id});
 const values={bundleId:bundle.id,confirmContents:true,confirmRecipient:true,retentionNote:'Ihre Vertragsunterlagen bleiben bis zum geprüften Fristende gespeichert.',retentionReviewAt:new Date(Date.now()+30*86400000).toISOString()};
 let r=await f.call('release',values);assert.equal((await r.json()).error,'customer_notice_confirmation_required');assert.equal(f.mails.length,0);
 r=await f.call('release',{...values,confirmCustomerNotice:true,retentionNote:'Wir bewahren [Daten und Unterlagen] bis [Datum] auf.'});assert.equal((await r.json()).error,'retention_placeholders_remaining');assert.equal(f.mails.length,0);
 r=await f.call('release',{...values,confirmCustomerNotice:true});assert.equal(r.status,200);assert.equal(bundle.selection.retentionNoticeVersion,58);assert.ok(f.mails[0].text.includes(values.retentionNote));
 const snapshot=structuredClone(bundle);await f.call('release',{...values,confirmCustomerNotice:true,retentionNote:'Attempt to change released notice.'});assert.equal(f.mails.length,2);assert.equal(bundle.retention_note,snapshot.retention_note);
});
test('compatibility preserves old or new claimed payloads for all lifecycle keys, and rejects unknown payloads',async()=>{
 const f=fixture();for(const [key,current,previous] of [['customer',customerMail(b,'T'),legacy.customerMail(b,'T')],['advisor',advisorMail(b),legacy.advisorMail(b)],['closed',advisorMail(b,true),legacy.advisorMail(b,true)],['closure-notice-v57',closureNoticeMail(b),legacy.closureNoticeMail(b)]]){
 const to='test@example.test',id='bundle/'+key;f.tables.la_mail_outbox_v48=[];assert.deepEqual(await compatibleMail(f.client,id,to,current,previous),current);
 for(const m of [previous,current]){f.tables.la_mail_outbox_v48=[{key_hash:await sha(id),payload_hash:await mailPayloadHash(to,m)}];assert.deepEqual(await compatibleMail(f.client,id,to,current,previous),m);}
 f.tables.la_mail_outbox_v48[0].payload_hash='0'.repeat(64);await assert.rejects(compatibleMail(f.client,id,to,current,previous),/mail_payload_changed/);
 }
});
test('a legacy accepted claim returns its receipt without any SMTP send through the new compatibility path',async()=>{
 const f=fixture(),key='bundle/customer',to='test@example.test',old=legacy.customerMail(b,'T'),id='<la-'+await sha(key)+'@loewenass.de>';let sent=0;
 f.tables.la_mail_outbox_v48=[{key_hash:await sha(key),payload_hash:await mailPayloadHash(to,old)}];
 f.client.rpc=async(name,args)=>{assert.equal(name,'la_mail_claim_v48');assert.equal(args.p_payload,f.tables.la_mail_outbox_v48[0].payload_hash);return {data:{state:'accepted',messageId:id}};};
 const mailer=createSmtpMailer({client:f.client,configured:true,transport:{sendMail:async()=>{sent++;}}});
 assert.equal(await mailer.send(to,await compatibleMail(f.client,key,to,customerMail(b,'T'),old),key),id);assert.equal(sent,0);
});
test('an existing partial release keeps its internal note private when unsent messages resume',async()=>{
 const f=fixture(),bundle=await f.prepare();bundle.selection.archiveVersion=61;await f.call('review',{bundleId:bundle.id});
 Object.assign(bundle,{state:'releasing',released_at:new Date().toISOString(),retention_note:'INTERNAL PRIVATE HISTORICAL NOTE',retention_review_at:new Date(Date.now()+30*86400000).toISOString()});
 const r=await f.release(bundle);assert.equal(r.status,200);assert.equal(bundle.selection.retentionNoticeVersion,undefined);assert.doesNotMatch(f.mails[0].text,/INTERNAL PRIVATE HISTORICAL NOTE/);assert.match(f.mails[0].subject,/Ihre/);
});
