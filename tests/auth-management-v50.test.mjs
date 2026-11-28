import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {pathToFileURL} from 'node:url';
import {proxyAdminRequest} from '../worker/admin-proxy.mjs';
import {sendAuthLink} from '../supabase/functions/user-management/auth-mail.mjs';
const env={SUPABASE_URL:'https://qa.invalid',SUPABASE_PUBLISHABLE_KEY:'PUBLIC-TEST'};
const req=(path='invite',body={},token='TEST',origin='https://pillig-koeln.de')=>new Request('https://pillig-koeln.de/api/admin/users/'+path,{method:'POST',headers:{'content-type':'application/json',origin,...(token?{authorization:'Bearer '+token}:{})},body:JSON.stringify(body)});
test('Sites proxy uses only public configuration and forwards to Frankfurt with caller identity',async()=>{
 const r=await proxyAdminRequest(req(),env,async(url,options)=>{assert.equal(url,'https://qa.invalid/functions/v1/user-management/invite');assert.equal(options.headers['x-region'],'eu-central-1');assert.equal(options.headers.authorization,'Bearer TEST');assert.equal(options.headers.apikey,'PUBLIC-TEST');assert.ok(!JSON.stringify(options).includes('SECRET'));return Response.json({ok:true});});assert.equal(r.status,200);assert.equal(r.headers.get('cache-control'),'no-store');
});
test('proxy blocks anonymous, hostile-origin, unknown-action and oversized requests before forwarding',async()=>{
 const never=async()=>{throw Error('must not call');};for(const [request,status] of [[req('invite',{},''),401],[req('invite',{},'TEST','https://evil.invalid'),403],[req('unknown'),404],[req('invite',{large:'x'.repeat(17000)}),413]])assert.equal((await proxyAdminRequest(request,env,never)).status,status);
});
test('proxy preserves backend refusal and does not turn transport uncertainty into success',async()=>{
 assert.equal((await proxyAdminRequest(req(),env,async()=>Response.json({error:'no'},{status:403}))).status,403);assert.equal((await proxyAdminRequest(req(),env,async()=>{throw Error('timeout');})).status,503);
});
test('invitation and recovery go through configured mailer; link secrets never returned to staff',async()=>{
 for(const type of ['invite','recovery']){const sent=[];const client={auth:{admin:{generateLink:async input=>{assert.equal(input.type,type);assert.equal(input.email,'test@example.test');return {data:{user:{id:'synthetic',email:'test@example.test'},properties:{hashed_token:'PRIVATE-TOKEN',action_link:'unused'}},error:null};}}}};
 const result=await sendAuthLink(client,{send:async(...args)=>{sent.push(args);}},{type,email:'test@example.test'});assert.equal(result.error,null);assert.ok(!JSON.stringify(result).includes('PRIVATE-TOKEN'));assert.equal(sent[0][0],'test@example.test');assert.doesNotMatch(sent[0][1].text,/\b(du|dir|dich|dein\w*)\b/i);assert.match(sent[0][1].subject,/Ihr/);assert.match(sent[0][1].text,/#token_hash=PRIVATE-TOKEN&type=/);assert.ok(!sent[0][1].text.includes('?token_hash='));}
});
test('mail rejection stays failure even if Auth already created a user',async()=>{
 const client={auth:{admin:{generateLink:async()=>({data:{user:{id:'synthetic',email:'test@example.test'},properties:{hashed_token:'PRIVATE'}},error:null})}}};
 const result=await sendAuthLink(client,{send:async()=>{throw Error('private SMTP response');}},{type:'invite',email:'test@example.test'});assert.equal(result.error.code,'mail_failed');assert.ok(!JSON.stringify(result).includes('private SMTP response'));assert.ok(result.data.user);
});
test('missing token or mismatched recipient prevents mail dispatch',async()=>{
 let sent=0;const client={auth:{admin:{generateLink:async()=>({data:{user:{id:'x',email:'wrong@example.test'},properties:{hashed_token:'PRIVATE'}},error:null})}}};assert.equal((await sendAuthLink(client,{send:async()=>{sent++;}},{type:'invite',email:'test@example.test'})).error.code,'link_invalid');assert.equal(sent,0);
});
const modulePath=process.env.LOEWENASS_PGLITE_MODULE;
test('Auth-mail throttling is atomic, limits recipient retries and actor volume, and denies browser roles',{skip:!modulePath},async t=>{
 const {PGlite}=await import(pathToFileURL(modulePath).href);const db=new PGlite();t.after(()=>db.close());await db.exec('create role anon;create role authenticated;create role service_role bypassrls;');await db.exec(await readFile(new URL('../supabase/migrations/20261013191134_auth_mail_gate_v50.sql',import.meta.url),'utf8'));
 for(const role of ['anon','authenticated']){await db.exec('reset role;set role '+role);await assert.rejects(db.query('select * from la_auth_mail_gate_v50'),/permission denied/);await assert.rejects(db.query('select la_auth_mail_claim_v50($1,$2)',['a'.repeat(64),'b'.repeat(64)]),/permission denied/);}
 await db.exec('reset role;set role service_role');const claim=async(target)=>(await db.query('select la_auth_mail_claim_v50($1,$2) as ok',['a'.repeat(64),target])).rows[0].ok;
 assert.equal(await claim('b'.repeat(64)),true);assert.equal(await claim('b'.repeat(64)),false);
 for(let i=1;i<20;i++)assert.equal(await claim(i.toString(16).padStart(64,'0')),true);assert.equal(await claim('c'.repeat(64)),false);
 await db.exec("update la_auth_mail_gate_v50 set window_start=now()-interval '61 minutes',last_sent_at=now()-interval '61 minutes'");assert.equal(await claim('b'.repeat(64)),true);
});
