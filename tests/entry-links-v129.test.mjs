import test from 'node:test';
import assert from 'node:assert/strict';
import {isCrmPath,workspaceDestination} from '../app/crm-routing.mjs';
import {verifiedPasswordLinkUser,currentPasswordLinkUser} from '../app/password-link-access.mjs';
import {proxyCustomerOffboarding} from '../worker/customer-offboarding-proxy.mjs';
import {proxyAdminRequest} from '../worker/admin-proxy.mjs';
import {sendAuthLink} from '../supabase/functions/user-management/auth-mail.mjs';

test('new CRM path is role-gated and preserves internal deep links',()=>{
 for(const role of ['admin','backoffice','advisor']){
  assert.equal(workspaceDestination(role,'/app/login','?page=customers&customer=example&workspace=crm'),'/crm/partner?page=customers&customer=example');
  assert.equal(workspaceDestination(role,'/crm/partner/'),null);
 }
 assert.equal(workspaceDestination('customer','/crm/partner','?page=operations'),'/app/login');
 assert.equal(workspaceDestination('customer','/app/login'),null);
 for(const path of ['/crm/partner/registrierung','/crm/partner-unsafe','/crm/partners'])assert.equal(isCrmPath(path),false);
 assert.equal(workspaceDestination('forged','/app/login'),null);
});

const link={linkPresent:true,session:{user:{id:'invited'}},error:null};
function client({userId='invited',role='advisor',active=true,authError=null,profileError=null}={}){
 return {auth:{getUser:async()=>({data:{user:{id:userId,user_metadata:{role:'admin'}}},error:authError})},from:()=>({select:()=>({eq:()=>({single:async()=>({data:{id:'invited',role,is_active:active},error:profileError})})})})};
}
test('a bare partner URL and a stored session cannot stand in for an invitation',async()=>{
 assert.equal(await verifiedPasswordLinkUser(client(),{...link,linkPresent:false},{partner:true}),null);
 assert.equal(await verifiedPasswordLinkUser(client(),{...link,session:null},{partner:true}),null);
 assert.equal(await verifiedPasswordLinkUser(client(),{...link,error:'expired'},{partner:true}),null);
});
test('partner activation requires the verified account and an active staff profile',async()=>{
 for(const role of ['admin','backoffice','advisor'])assert.equal(await verifiedPasswordLinkUser(client({role}),link,{partner:true}),'invited');
 for(const values of [{role:'customer'},{role:'forged'},{active:false},{userId:'other'},{authError:{}},{profileError:{}}])assert.equal(await verifiedPasswordLinkUser(client(values),link,{partner:true}),null);
 assert.equal(await verifiedPasswordLinkUser(client({role:'customer'}),link),'invited');
 assert.equal(await currentPasswordLinkUser(client({userId:'changed'}),'invited',{partner:true}),null);
});

const origin='https://loewenass.pillig-koeln.de';
const env={SUPABASE_URL:'https://database.example.invalid',SUPABASE_PUBLISHABLE_KEY:'public-test-key'};
const req=(headers={},body='{"action":"status"}')=>new Request(origin+'/api/customer-offboarding',{method:'POST',headers:{origin,'content-type':'application/json',authorization:'Bearer synthetic-existing-session',...headers},body});
test('same-origin service route rejects foreign origins and missing credentials before forwarding',async()=>{
 let calls=0;const stub=async()=>{calls++;return Response.json({});};
 assert.equal((await proxyCustomerOffboarding(req({origin:'https://foreign.invalid'}),env,stub)).status,403);
 assert.equal((await proxyCustomerOffboarding(req({'sec-fetch-site':'cross-site'}),env,stub)).status,403);
 assert.equal((await proxyCustomerOffboarding(req({authorization:''}),env,stub)).status,401);
 assert.equal((await proxyCustomerOffboarding(req({},'x'.repeat(262145)),env,stub)).status,413);
 assert.equal(calls,0);
});
test('same-origin route forwards only the caller identity and public configuration to the existing service',async()=>{
 const result=await proxyCustomerOffboarding(req(),env,async(url,options)=>{
  assert.equal(url,env.SUPABASE_URL+'/functions/v1/customer-offboarding');
  assert.equal(options.headers.authorization,'Bearer synthetic-existing-session');
  assert.equal(options.headers.apikey,'public-test-key');
  assert.equal(options.headers.origin,undefined);
  assert.equal(options.headers['x-region'],'eu-central-1');
  assert.equal(options.redirect,'error');
  return new Response(new Uint8Array([1,2,3]),{headers:{'content-type':'application/zip','content-disposition':'attachment; filename="synthetic.zip"','set-cookie':'ignored=true'}});
 });
 assert.equal(result.status,200);assert.equal(result.headers.get('set-cookie'),null);assert.match(result.headers.get('cache-control'),/no-store/);
 assert.equal(result.headers.get('content-disposition'),'attachment; filename="synthetic.zip"');assert.deepEqual(new Uint8Array(await result.arrayBuffer()),new Uint8Array([1,2,3]));
});
test('admin route permits the exact new origin while retaining its bearer requirement',async()=>{
 const result=await proxyAdminRequest(new Request(origin+'/api/admin/users/status',{method:'POST',headers:{origin,authorization:'Bearer synthetic-existing-session'},body:'{}'}),env,async()=>Response.json({ok:true}));
 assert.equal(result.status,200);
});

test('staff invitation uses the new activation path and never returns the personal token to its caller',async()=>{
 let sent;
 const c={auth:{admin:{generateLink:async()=>({data:{user:{id:'invited',email:'synthetic@example.test'},properties:{hashed_token:'SYNTHETIC-PRIVATE-HASH'}},error:null})}}};
 const result=await sendAuthLink(c,{send:async(_email,message)=>{sent=message;}},{type:'invite',email:'synthetic@example.test',audience:'partner'});
 assert.equal(result.error,null);
 assert.match(sent.text,/https:\/\/loewenass\.pillig-koeln\.de\/crm\/partner\/registrierung#token_hash=SYNTHETIC-PRIVATE-HASH&type=invite/);
 assert(!JSON.stringify(result).includes('SYNTHETIC-PRIVATE-HASH'));
 assert(!sent.text.includes('chatgpt.site'));
});
