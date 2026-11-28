import assert from 'node:assert/strict';
import test from 'node:test';
import {adminApi} from '../supabase/functions/user-management/admin-api.ts';
const mailer={configured:()=>true,send:async()=> 'synthetic-message'};
const worker={fetch:async(req,env)=>{if(new URL(req.url).pathname==='/api/supabase-config'){const {default:site}=await import('../dist/server/index.js');return site.fetch(req,env,{});}return adminApi(req,env,new URL(req.url),mailer);}};
const actor='33333333-3333-4333-8333-333333333333',target='44444444-4444-4444-8444-444444444444';
const env={SUPABASE_URL:'https://qa-synthetic.invalid',SUPABASE_PUBLISHABLE_KEY:'TEST-PUBLIC',SUPABASE_SECRET_KEY:'TEST-SECRET'};
const ctx={waitUntil(){},passThroughOnException(){}};
function mock(t,{role='admin',active=true,invalid=false,handlers={}}={}) {
 const calls=[];
 t.mock.method(globalThis,'fetch',async(input,options={})=>{
  const url=new URL(typeof input==='string'?input:input.url);assert.equal(url.origin,env.SUPABASE_URL);
  if(url.pathname==='/rest/v1/rpc/la_crm_rest_v80')return Response.json({ok:true,expired:false,locked:false,pin_configured:true,session_id:'synthetic-session',pin_version:'synthetic-pin',remaining_ms:3600000});
  const method=options.method??'GET';calls.push({path:url.pathname,method,body:options.body});
  if(url.pathname==='/auth/v1/user')return Response.json(invalid?{message:'Invalid token'}:{id:actor,email:'actor@example.test'},{status:invalid?401:200});
  if(url.pathname==='/rest/v1/profiles'&&url.searchParams.get('id')===`eq.${actor}`)return Response.json({id:actor,role,is_active:active});
  if(url.pathname==='/rest/v1/rpc/la_auth_mail_claim_v50')return Response.json(true);
  if((url.pathname==='/rest/v1/profiles'||url.pathname==='/rest/v1/staff_access')&&method==='GET'&&!handlers[method+' '+url.pathname])return Response.json(null);
  const handler=handlers[method+' '+url.pathname];assert.ok(handler,'Unexpected outbound request: '+method+' '+url.pathname);return handler(url,options);
 });
 return calls;
}
async function request(path,body={},token='TEST-TOKEN',config=env) {
 return worker.fetch(new Request('https://example.test/api/admin/users/'+path,{method:'POST',headers:{'content-type':'application/json',...(token?{authorization:'Bearer '+token}:{})},body:JSON.stringify(body)}),config,ctx);
}
test('public configuration contains only public values and is never cached',async()=>{
 const res=await worker.fetch(new Request('https://example.test/api/supabase-config'),env,ctx);assert.equal(res.headers.get('cache-control'),'no-store');assert.deepEqual(await res.json(),{url:env.SUPABASE_URL,publishableKey:env.SUPABASE_PUBLISHABLE_KEY});
 assert.equal((await worker.fetch(new Request('https://example.test/api/supabase-config'),{},ctx)).status,503);
});
test('missing server config fails closed',async()=>assert.equal((await request('invite',{},'',{})).status,503));
for(const path of ['invite','status','send-access-link','delete-staff'])test('anonymous request blocked: '+path,async t=>{
 const calls=mock(t);assert.equal((await request(path,{},'')).status,401);assert.equal(calls.length,0);
});
for(const options of [{invalid:true},{role:'customer'},{role:'advisor'},{role:'admin',active:false},{role:'backoffice',active:false}])test('server checks actual active role '+JSON.stringify(options),async t=>{
 const calls=mock(t,options);const res=await request('invite',{email:'test@example.test',fullName:'Test',role:'admin'});assert.equal(res.status,options.invalid?401:403);assert.ok(calls.every(c=>c.method==='GET'));
});
for(const path of ['invite','delete-staff'])test('backoffice cannot manage privileged accounts: '+path,async t=>{
 const calls=mock(t,{role:'backoffice'});assert.equal((await request(path,{email:'test@example.test',fullName:'Test',role:'admin',confirmation:'LÖSCHEN'})).status,403);assert.equal(calls.length,2);
});
test('backoffice can invite a customer; actor and redirect are set by the server',async t=>{
 const calls=mock(t,{role:'backoffice',handlers:{
  'POST /auth/v1/admin/generate_link':(url,opts)=>{assert.match(opts.body,/Test Customer/);assert.equal(url.searchParams.get('redirect_to'),'https://loewenass.pillig-koeln.de/aktivieren');return Response.json({id:target,email:'customer@example.test',hashed_token:'SYNTHETIC',verification_type:'invite',action_link:'https://example.test'});},
  'POST /rest/v1/rpc/la_record_staff_action_v35':(_url,opts)=>{assert.equal(JSON.parse(opts.body).p_actor_id,actor);return Response.json(null);},
 }});
 assert.equal((await request('invite',{email:'CUSTOMER@example.test',fullName:'Test Customer',role:'customer',actorId:'FORGED'})).status,200);
 assert.equal(calls.filter(c=>c.method==='POST').length,3);
});
for(const body of [null,[],{email:123,fullName:{}},{email:'wrong',fullName:'T'}])test('malformed request is rejected without writes '+JSON.stringify(body),async t=>{
 const calls=mock(t);assert.equal((await request('invite',body)).status,400);assert.equal(calls.length,2);
});
test('staff deletion refuses a customer account',async t=>{
 const calls=mock(t,{handlers:{'GET /rest/v1/profiles':()=>Response.json({id:target,email:'customer@example.test',role:'customer'})}});
 assert.equal((await request('delete-staff',{email:'customer@example.test',confirmation:'LÖSCHEN'})).status,400);assert.ok(calls.every(c=>c.method==='GET'));
});
test('backoffice cannot send staff recovery links',async t=>{
 const calls=mock(t,{role:'backoffice',handlers:{'GET /rest/v1/profiles':()=>Response.json({id:target,role:'admin'}),'GET /rest/v1/staff_access':()=>Response.json({email:'staff@example.test'})}});
 assert.equal((await request('send-access-link',{email:'staff@example.test'})).status,403);assert.ok(calls.every(c=>c.method==='GET'));
});
test('unknown admin endpoint performs no mutations',async t=>{const calls=mock(t);assert.equal((await request('nonexistent')).status,404);assert.ok(calls.every(c=>c.method==='GET'));});

test('active administrator can invite staff using the verified actor',async t=>{
 const calls=mock(t,{handlers:{
  'POST /rest/v1/staff_access':(_u,o)=>{assert.equal(JSON.parse(o.body).role,'backoffice');return Response.json(null);},
  'POST /auth/v1/admin/generate_link':()=>Response.json({id:target,email:'staff@example.test',hashed_token:'SYNTHETIC',verification_type:'invite',action_link:'https://example.test'}),
  'POST /rest/v1/rpc/la_record_staff_action_v35':(_u,o)=>{assert.equal(JSON.parse(o.body).p_actor_id,actor);return Response.json(null);},
 }});
 assert.equal((await request('invite',{email:'staff@example.test',fullName:'Test Staff',role:'backoffice'})).status,200);
 assert.equal(calls.filter(c=>c.path==='/auth/v1/admin/generate_link').length,1);
});
test('main administrator and self-deletion are protected',async t=>{
 const calls=mock(t,{handlers:{'GET /rest/v1/profiles':()=>Response.json({id:actor,role:'admin'})}});
 assert.equal((await request('delete-staff',{email:'info@loewenass.de',confirmation:'LÖSCHEN'})).status,400);
 assert.equal((await request('delete-staff',{email:'actor@example.test',confirmation:'LÖSCHEN'})).status,400);
 assert.ok(calls.every(c=>c.method==='GET'));
});
test('staff deletion requires confirmation before any destructive call',async t=>{
 const calls=mock(t);assert.equal((await request('delete-staff',{email:'staff@example.test',confirmation:'no'})).status,400);assert.equal(calls.length,2);
});
test('customer invitation cannot re-invite an existing privileged account',async t=>{
 const calls=mock(t,{role:'backoffice',handlers:{'GET /rest/v1/profiles':()=>Response.json({id:target,role:'admin',is_active:true}),'GET /rest/v1/staff_access':()=>Response.json({email:'staff@example.test',role:'admin'})}});
 assert.equal((await request('invite',{email:'staff@example.test',fullName:'Test',role:'customer'})).status,403);assert.ok(calls.every(c=>c.method==='GET'));
});
test('existing customer gets an explicit recovery path without a second account',async t=>{
 const calls=mock(t,{handlers:{'GET /rest/v1/profiles':()=>Response.json({id:target,role:'customer',is_active:true})}});
 const response=await request('invite',{email:'customer@example.test',fullName:'Test'});assert.equal(response.status,409);assert.match((await response.json()).error,/Zugangslink senden/);assert.ok(calls.every(c=>c.method==='GET'));
});
test('backoffice can send a recovery link to an active customer without exposing the token',async t=>{
 const calls=mock(t,{role:'backoffice',handlers:{'GET /rest/v1/profiles':()=>Response.json({id:target,role:'customer',is_active:true}),'POST /auth/v1/admin/generate_link':(_u,o)=>{assert.equal(JSON.parse(o.body).type,'recovery');return Response.json({id:target,email:'customer@example.test',hashed_token:'PRIVATE-RECOVERY'});},'POST /rest/v1/rpc/la_record_staff_action_v35':()=>Response.json(null)}});
 const response=await request('send-access-link',{email:'customer@example.test'});assert.equal(response.status,200);assert.ok(!(await response.text()).includes('PRIVATE-RECOVERY'));assert.equal(calls.filter(c=>c.path==='/auth/v1/admin/generate_link').length,1);
});
