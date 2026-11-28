import test from 'node:test';
import assert from 'node:assert/strict';
import {checkCrmSession} from '../supabase/functions/customer-offboarding/crm-session.mjs';
import {adminApi} from '../supabase/functions/user-management/admin-api.ts';
import {createHandler} from '../supabase/functions/customer-offboarding/handler.mjs';
import {fixture} from './helpers/offboarding-mock.mjs';

const valid={ok:true,expired:false,locked:false,pin_configured:true,session_id:'verified-session',pin_version:'verified-pin',remaining_ms:3600000};
const config={url:'https://database.example.invalid',publicKey:'PUBLIC-ONLY',token:'CALLER-TOKEN'};
test('privileged session check uses caller identity and a public key; it only reads existing status',async()=>{
 const result=await checkCrmSession({...config,fetchImpl:async(url,options)=>{
  assert.equal(url,config.url+'/rest/v1/rpc/la_crm_rest_v80');
  assert.equal(options.headers.authorization,'Bearer CALLER-TOKEN');
  assert.equal(options.headers.apikey,'PUBLIC-ONLY');
  assert.equal(options.redirect,'error');assert(options.signal);
  assert.deepEqual(JSON.parse(options.body),{p_action:'status'});
  return Response.json(valid);
 }});
 assert.deepEqual(result,{ok:true});
});
test('missing, locked, expired, PIN-changed and malformed session evidence never authorizes a privileged action',async()=>{
 for(const status of [null,{}, {...valid,locked:true},{...valid,ok:false},{...valid,expired:true},
  {...valid,pin_configured:false},{...valid,pin_version:null},{...valid,session_id:''},
  {...valid,remaining_ms:0},{...valid,remaining_ms:43200001},{...valid,remaining_ms:'3600000'}]){
  const result=await checkCrmSession({...config,fetchImpl:async()=>Response.json(status)});
  assert.equal(result.ok,false);assert.equal(result.status,403);
 }
});
test('failed status requests and absent public configuration fail closed without token disclosure',async()=>{
 for(const fetchImpl of [async()=>{throw Error('network');},async()=>Response.json({error:'unavailable'},{status:500}),async()=>new Response('not-json')]){
  assert.deepEqual(await checkCrmSession({...config,fetchImpl}),{ok:false,status:503,code:'crm_session_unavailable'});
 }
 let calls=0;assert.equal((await checkCrmSession({...config,publicKey:'',fetchImpl:async()=>{calls++;}})).ok,false);assert.equal(calls,0);
});
test('all user-management actions reject a locked or expired session before any privileged mutation',async t=>{
 const calls=[],env={SUPABASE_URL:config.url,SUPABASE_SECRET_KEY:'SERVER-ONLY',SUPABASE_PUBLISHABLE_KEY:config.publicKey};
 let state={...valid,locked:true},role='admin';
 t.mock.method(globalThis,'fetch',async(input,options={})=>{
  const url=new URL(typeof input==='string'?input:input.url);calls.push({path:url.pathname,method:options.method||'GET'});
  if(url.pathname==='/auth/v1/user')return Response.json({id:'actor',user_metadata:{role:'admin'}});
  if(url.pathname==='/rest/v1/profiles')return Response.json({id:'actor',role,is_active:true});
  if(url.pathname==='/rest/v1/rpc/la_crm_rest_v80'){
   assert.equal(options.headers.authorization,'Bearer CALLER-TOKEN');assert.equal(options.headers.apikey,'PUBLIC-ONLY');
   return Response.json(state);
  }
  throw Error('Privileged operation reached before session authorization: '+url.pathname);
 });
 for(role of ['admin','backoffice'])for(state of [{...valid,locked:true},{...valid,expired:true},{ok:false,reason:'session_unavailable'}]){
  for(const action of ['invite','status','send-access-link','update-staff','delete-staff']){
   const request=new Request('https://crm.example.invalid/api/admin/users/'+action,{method:'POST',headers:{authorization:'Bearer CALLER-TOKEN','content-type':'application/json'},body:'{}'});
   const response=await adminApi(request,env,new URL(request.url),{configured:()=>true,send:()=>{throw Error('Unexpected mail');}});
   assert.equal(response.status,403);
  }
 }
 assert(calls.every(c=>['/auth/v1/user','/rest/v1/profiles','/rest/v1/rpc/la_crm_rest_v80'].includes(c.path)));
});
test('offboarding staff actions require an unlocked CRM session before reading customer records or files',async()=>{
 for(const role of ['admin','backoffice'])for(const crmSession of [{ok:false,status:403,code:'crm_session_required'},{ok:false,status:403,code:'crm_session_expired'},{ok:false,status:503,code:'crm_session_unavailable'}]){
  const f=fixture({role,crmSession});
  for(const action of ['survey','prepare','preview','release','archive_view','archive_download']){
   const response=await f.call(action);assert.equal(response.status,crmSession.status);
  }
  assert(f.calls.every(name=>name==='profiles'));assert.equal(f.mails.length,0);assert.equal(f.storage.size,0);
 }
});
test('offboarding with a missing session checker stays closed; public download credentials retain their own gate',async()=>{
 const f=fixture();const handler=createHandler({client:f.client,secret:'TEST',region:'eu-central-1'});
 const response=await handler(new Request('https://qa.invalid',{method:'POST',headers:{authorization:'Bearer TEST'},body:JSON.stringify({action:'survey'})}));
 assert.equal(response.status,503);
 const publicResponse=await f.call('code',{token:'a'.repeat(64)},'');
 assert.equal(publicResponse.status,404);
});
