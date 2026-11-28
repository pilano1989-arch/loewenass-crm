import test from 'node:test';import assert from 'node:assert/strict';
import {adminApi} from '../supabase/functions/user-management/admin-api.ts';
import {proxyAdminRequest} from '../worker/admin-proxy.mjs';
const actor='33333333-3333-4333-8333-333333333333',target='66666666-6666-4666-8666-666666666666';
const env={SUPABASE_URL:'https://qa-synthetic.invalid',SUPABASE_SECRET_KEY:'TEST-SECRET',SUPABASE_PUBLISHABLE_KEY:'TEST-PUBLIC'};
const mailer={configured:()=>false,send:async()=>{throw Error('No mail allowed');}};
const expected={email:'old@example.test',full_name:'Test Person',mobile:null,role:'advisor',is_active:true,is_customer_advisor:true};
const body={email:expected.email,expected,changes:{...expected,email:'new@example.test'},operationId:'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',emailConfirmed:true,actorId:'FORGED'};
const req=(data=body,token='TEST')=>new Request('https://pillig-koeln.de/api/admin/users/update-staff',{method:'POST',headers:{'content-type':'application/json',...(token?{authorization:'Bearer '+token}:{})},body:JSON.stringify(data)});
async function request(data=body,token='TEST'){const r=req(data,token);return adminApi(r,env,new URL(r.url),mailer);}
function mock(t,{role='admin',active=true,prepare={status:'pending',target_id:target,new_email:'new@example.test'},status='completed',authError=false,prepareError=false}={}){
 const calls=[];t.mock.method(globalThis,'fetch',async(input,opts={})=>{const u=new URL(typeof input==='string'?input:input.url);assert.equal(u.origin,env.SUPABASE_URL);if(u.pathname==='/rest/v1/rpc/la_crm_rest_v80')return Response.json({ok:true,expired:false,locked:false,pin_configured:true,session_id:'synthetic-session',pin_version:'synthetic-pin',remaining_ms:3600000});const method=opts.method||'GET';const data=opts.body?JSON.parse(opts.body):null;calls.push({path:u.pathname,method,data});
 if(u.pathname==='/auth/v1/user')return Response.json({id:actor,email:'admin@example.test'});
 if(u.pathname==='/rest/v1/profiles')return Response.json({id:actor,role,is_active:active});
 if(u.pathname==='/rest/v1/rpc/la_prepare_staff_edit_v55'){assert.equal(data.p_actor,actor);return Response.json(prepareError?{message:'staff_edit_stale'}:prepare,{status:prepareError?400:200});}
 if(u.pathname==='/auth/v1/admin/users/'+target){assert.equal(method,'PUT');assert.deepEqual(data,{email:'new@example.test',email_confirm:true});return Response.json(authError?{message:'update uncertain'}:{id:target,email:'new@example.test'},{status:authError?500:200});}
 if(u.pathname==='/rest/v1/rpc/la_staff_edit_status_v55'){assert.equal(data.p_actor,actor);return Response.json({status});}
 throw Error('Unexpected outbound '+method+' '+u.pathname);
 });return calls;
}
test('employee update is routed to the authenticated Frankfurt backend',async()=>{const response=await proxyAdminRequest(req(),env,async(url,opts)=>{assert.equal(url,env.SUPABASE_URL+'/functions/v1/user-management/update-staff');assert.equal(opts.headers['x-region'],'eu-central-1');return Response.json({ok:true});});assert.equal(response.status,200);});
for(const options of [{role:'backoffice'},{role:'advisor'},{role:'customer'},{active:false}])test('employee update refuses '+JSON.stringify(options),async t=>{const calls=mock(t,options);assert.equal((await request()).status,403);assert.ok(calls.every(c=>c.method==='GET'));});
test('anonymous edit performs no outbound requests',async t=>{const calls=mock(t);assert.equal((await request(body,'')).status,401);assert.equal(calls.length,0);});
test('email edit uses native Auth with prepared identity and only reports verified completion',async t=>{const calls=mock(t);const res=await request();assert.equal(res.status,200);assert.deepEqual(await res.json(),{ok:true});assert.deepEqual(calls.map(c=>c.method),['GET','GET','POST','PUT','POST']);});
test('contact-only/completed retry does not call Auth or send mail',async t=>{const calls=mock(t,{prepare:{status:'completed'}});assert.equal((await request()).status,200);assert.ok(!calls.some(c=>c.method==='PUT'));});
test('uncertain Auth response is success only when durable status proves completion',async t=>{mock(t,{authError:true});assert.equal((await request()).status,200);});
test('pending status is never falsely reported as saved',async t=>{mock(t,{status:'pending',authError:true});assert.equal((await request()).status,502);});
test('stale preparation blocks Auth mutation and returns actionable error',async t=>{const calls=mock(t,{prepareError:true});const r=await request();assert.equal(r.status,409);assert.match((await r.json()).error,/zwischenzeitlich/);assert.ok(!calls.some(c=>c.method==='PUT'));});
for(const data of [{...body,emailConfirmed:false},{...body,operationId:'bad'},{...body,changes:null},{...body,expected:[]}])test('malformed/unconfirmed edit cannot prepare mutation '+JSON.stringify(data).slice(0,50),async t=>{const calls=mock(t);assert.equal((await request(data)).status,400);assert.equal(calls.length,2);});
