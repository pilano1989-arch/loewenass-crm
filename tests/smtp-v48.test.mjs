import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {pathToFileURL} from 'node:url';
import nodemailer from 'nodemailer';
import {createSmtpMailer,smtpOptions,SENDER} from '../supabase/functions/customer-offboarding/smtp.mjs';
import {sha} from '../supabase/functions/customer-offboarding/package.mjs';
import {fixture as handlerFixture} from './helpers/offboarding-mock.mjs';
const modulePath=process.env.LOEWENASS_PGLITE_MODULE;
const sql=await readFile(new URL('../supabase/migrations/20261013082750_smtp_outbox_v48.sql',import.meta.url),'utf8');
const message={subject:'LöwenAss Test',text:'Nur synthetische Daten. Jörg Müller.'};
async function setup(t){
 const {PGlite}=await import(pathToFileURL(modulePath).href);const db=new PGlite();t.after(()=>db.close());
 await db.exec('create role anon;create role authenticated;create role service_role bypassrls;create table la_offboarding_job_v47(id integer primary key);');await db.exec(sql);await db.exec('set role service_role');
 const client={rpc:async(name,p)=>{try{
  const args=name==='la_mail_claim_v48'?[p.p_key,p.p_payload,p.p_attempt]:[p.p_key,p.p_attempt,p.p_state,p.p_message,p.p_error];
  const types=name==='la_mail_claim_v48'?['text','text','uuid']:['text','uuid','text','text','text'];
  const r=await db.query(`select ${name}(${types.map((v,i)=>'$'+(i+1)+'::'+v).join(',')}) as data`,args);return {data:r.rows[0].data,error:null};
 }catch(e){return {data:null,error:e};}}};
 let calls=0;const sent=[];const transport={verify:async()=>true,sendMail:async options=>{calls++;sent.push(options);return {accepted:[options.to[0].address],messageId:options.messageId};}};
 return {db,client,transport,sent,get calls(){return calls;},mailer:createSmtpMailer({client,transport,configured:true})};
}
test('SMTP transport enforces authenticated TLS, fixed sender and no content fetching',async()=>{
 const opts=smtpOptions('SYNTHETIC-NOT-A-REAL-PASSWORD');assert.equal(opts.port,465);assert.equal(opts.secure,true);assert.equal(opts.tls.rejectUnauthorized,true);assert.equal(opts.logger,false);assert.equal(opts.auth.user,'info@loewenass.de');assert.equal(opts.disableUrlAccess,true);assert.equal(opts.disableFileAccess,true);
 const output=await nodemailer.createTransport({streamTransport:true,buffer:true,newline:'unix'}).sendMail({from:SENDER,replyTo:SENDER.address,to:'recipient@example.test',...message});
 assert.match(output.message.toString(),/From: .*info@loewenass.de/);assert.match(output.message.toString(),/Reply-To: info@loewenass.de/);assert.doesNotMatch(output.message.toString(),/SYNTHETIC-NOT-A-REAL-PASSWORD/);
});
test('durable acceptance prevents duplicate sends, including simultaneous requests and changed content',{skip:!modulePath},async t=>{
 const f=await setup(t);const outcomes=await Promise.allSettled([f.mailer.send('a@example.test',message,'one'),f.mailer.send('a@example.test',message,'one')]);assert.equal(f.calls,1);assert.ok(outcomes.some(x=>x.status==='fulfilled'));
 const id=await f.mailer.send('a@example.test',message,'one');assert.match(id,/^<la-/);assert.equal(f.calls,1);await assert.rejects(f.mailer.send('b@example.test',message,'one'),/mail_payload_changed/);assert.equal(f.calls,1);
 const row=(await f.db.query('select * from la_mail_outbox_v48')).rows[0];assert.equal(row.state,'accepted');assert.ok(!JSON.stringify(row).includes('example.test'));assert.equal(f.sent[0].from.name,'LöwenAss Kundenservice');assert.deepEqual(f.sent[0].envelope,{from:'info@loewenass.de',to:['a@example.test']});
});
test('ambiguous SMTP disconnect remains blocked even after stale claim',{skip:!modulePath},async t=>{
 const f=await setup(t);let calls=0;f.transport.sendMail=async()=>{calls++;throw Object.assign(Error('private server details'),{code:'ETIMEDOUT',command:'DATA'});};
 await assert.rejects(f.mailer.send('a@example.test',message,'uncertain'),/^Error: mail_result_uncertain$/);
 await f.db.exec("update la_mail_outbox_v48 set claimed_at=now()-interval '3 days'");await assert.rejects(f.mailer.send('a@example.test',message,'uncertain'),/mail_result_uncertain/);assert.equal(calls,1);
});
test('explicit SMTP refusal permits at most three attempts and sanitizes details',{skip:!modulePath},async t=>{
 const f=await setup(t);let calls=0;f.transport.sendMail=async()=>{calls++;throw Object.assign(Error('private credentials'),{code:'EAUTH',responseCode:535});};
 for(let i=0;i<3;i++)await assert.rejects(f.mailer.send('a@example.test',message,'refused'),/^Error: smtp_auth_failed$/);
 await assert.rejects(f.mailer.send('a@example.test',message,'refused'),/mail_retry_exhausted/);assert.equal(calls,3);
});
test('database failure after SMTP acceptance cannot resend and a delayed attempt cannot overwrite state',{skip:!modulePath},async t=>{
 const f=await setup(t);const rpc=f.client.rpc;f.client.rpc=async(name,p)=>name==='la_mail_finish_v48'?{error:Error('lost connection')}:rpc(name,p);
 await assert.rejects(f.mailer.send('a@example.test',message,'db-failure'),/mail_result_uncertain/);f.client.rpc=rpc;
 await assert.rejects(f.mailer.send('a@example.test',message,'db-failure'),/mail_result_uncertain/);assert.equal(f.calls,1);
 assert.equal((await rpc('la_mail_finish_v48',{p_key:await sha('db-failure'),p_attempt:crypto.randomUUID(),p_state:'accepted',p_message:'<la-'+await sha('db-failure')+'@loewenass.de>',p_error:null})).data,false);
});
test('outbox table and functions reject anonymous and authenticated direct access',{skip:!modulePath},async t=>{
 const f=await setup(t);for(const role of ['anon','authenticated']){await f.db.exec('reset role;set role '+role);await assert.rejects(f.db.query('select * from la_mail_outbox_v48'),/permission denied/);await assert.rejects(f.db.query('select la_mail_claim_v48($1,$2,$3)',[await sha('a'),await sha('b'),crypto.randomUUID()]),/permission denied/);await assert.rejects(f.db.query("select la_mail_finish_v48($1,$2,'uncertain',null,null)",[await sha('a'),crypto.randomUUID()]),/permission denied/);}
});
test('verification sends no message; missing configuration and malformed recipient fail before claim',{skip:!modulePath},async t=>{
 const f=await setup(t);assert.equal(await f.mailer.verify(),true);assert.equal(f.calls,0);
 await assert.rejects(f.mailer.send('a@example.test\r\nBcc: other@example.test',message,'bad'),/invalid_mail_recipient/);assert.equal((await f.db.query('select count(*)::int as n from la_mail_outbox_v48')).rows[0].n,0);
 const off=createSmtpMailer({client:f.client,transport:f.transport,configured:false});await assert.rejects(off.verify(),/mail_not_configured/);assert.equal(f.calls,0);
});
test('operational SMTP check requires job secret and saves only sanitized result',async()=>{
 const f=handlerFixture();assert.equal((await f.call('smtp_verify',{},'')).status,401);assert.equal(f.calls.length,0);assert.equal((await f.call('smtp_verify',{jobSecret:'b'.repeat(64)},'')).status,401);
 const r=await f.call('smtp_verify',{jobSecret:'a'.repeat(64)},'');assert.equal(r.status,200);assert.equal((await r.json()).verified,true);assert.ok(f.tables.la_offboarding_job_v47[0].mail_verified_at);assert.equal(f.mails.length,0);
 const off=handlerFixture({configured:false});const denied=await off.call('smtp_verify',{jobSecret:'a'.repeat(64)},'');assert.equal(denied.status,503);assert.equal((await denied.json()).error,'mail_not_configured');
});
test('authorized one-off SMTP test denies anonymous requests and fixes recipient/content',async()=>{
 const f=handlerFixture();const action='authorized_smtp_test_20261013';
 assert.equal((await f.call(action,{},'')).status,401);assert.equal(f.mails.length,0);
 assert.equal((await f.call(action,{jobSecret:'a'.repeat(64),to:'other@example.test'},'')).status,400);assert.equal(f.mails.length,0);
 const response=await f.call(action,{jobSecret:'a'.repeat(64)},'');assert.equal(response.status,200);assert.equal((await response.json()).accepted,true);
 assert.deepEqual(f.mails[0].to,['info@loewenass.de']);assert.equal(f.mails[0].key,'loewenass/smtp-test/2026-10-13/user-authorized');assert.doesNotMatch(f.mails[0].text,/customer@example|unterlagen#/);assert.equal(f.tables.la_offboarding_v47.length,0);
});
