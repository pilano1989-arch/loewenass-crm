import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import ts from 'typescript';
import {fixture,actor,customer,other,admin,staff,modulePath,extract} from './helpers/lifecycle-db.mjs';
const read=name=>readFile(new URL('../'+name,import.meta.url),'utf8');
const source=await read('app/account-credentials.ts');
const js=ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}}).outputText;
const {changeCustomerCredentials}=await import('data:text/javascript;base64,'+Buffer.from(js).toString('base64'));
const change={kind:'password',password:'New-long-QA-password',confirmation:'New-long-QA-password',currentPassword:'Old-long-QA-password'};
function client(options={}){
 const calls=[];const user={id:customer,email:'old@example.test'};
 return {calls,api:{from:table=>{assert.equal(table,'profiles');return {select:()=>({eq:(_k,id)=>{assert.equal(id,customer);return {single:async()=>({data:{id,role:options.role||'customer',is_active:options.active!==false},error:null})};}})};},auth:{
  getUser:async()=>({data:{user:options.currentUser||user},error:null}),
  signInWithPassword:async values=>{calls.push(['reauth',values]);return {data:{user:options.signedUser||user,session:{}},error:options.authError||null};},
  updateUser:async(...values)=>{calls.push(['update',...values]);return {data:{user:{...user,new_email:'new@example.test'}},error:options.updateError||null};},
 }}};
}
test('password is checked against the actual authenticated identity before native password update',async()=>{const c=client();await changeCustomerCredentials(c.api,customer,change);assert.deepEqual(c.calls,[['reauth',{email:'old@example.test',password:change.currentPassword}],['update',{password:change.password,current_password:change.currentPassword}]]);});
test('email change only calls Auth, normalizes input and uses the existing allowed confirmation path',async()=>{const c=client();const u=await changeCustomerCredentials(c.api,customer,{kind:'email',email:' NEW@EXAMPLE.TEST ',currentPassword:'QA-current'});assert.equal(u.email,'old@example.test');assert.deepEqual(c.calls[1],['update',{email:'new@example.test'},{emailRedirectTo:'https://loewenass.pillig-koeln.de/auth/bestaetigen'}]);});
test('wrong password, inactive/noncustomer identities and identity mismatch never update credentials',async()=>{
 for(const options of [{authError:{code:'invalid_credentials'}},{active:false},{role:'advisor'},{role:'admin'},{currentUser:{id:other,email:'other@example.test'}},{signedUser:{id:other,email:'other@example.test'}}]){const c=client(options);await assert.rejects(changeCustomerCredentials(c.api,customer,change));assert.equal(c.calls.filter(x=>x[0]==='update').length,0);}
});
test('weak/mismatched/same passwords and unchanged/invalid emails are rejected before mutation',async()=>{
 for(const input of [{...change,password:'short'},{...change,confirmation:'different'},{...change,password:change.currentPassword,confirmation:change.currentPassword},{...change,currentPassword:''},{kind:'email',email:'bad',currentPassword:'QA'},{kind:'email',email:'OLD@example.test',currentPassword:'QA'}]){const c=client();await assert.rejects(changeCustomerCredentials(c.api,customer,input));assert.equal(c.calls.filter(x=>x[0]==='update').length,0);}
});
test('mail/backend failure is not success; nonce is forwarded when reauthentication is required',async()=>{
 const c=client({updateError:{code:'over_email_send_rate_limit'}});await assert.rejects(changeCustomerCredentials(c.api,customer,{kind:'email',email:'new@example.test',currentPassword:'QA'}));
 const d=client();await changeCustomerCredentials(d.api,customer,{...change,nonce:'QA-code'});assert.equal(d.calls[1][1].nonce,'QA-code');
});
const base=await read('supabase/LoewenAss_Neuaufbau_V15.sql');
const audit=await read('supabase/LoewenAss_V35_Betriebstagebuch.sql');
const migration=await read('supabase/migrations/20261014070357_account_credentials_v53.sql');
async function setup(t){const db=await fixture(t);
 await db.exec(`alter table auth.users add column email text,add column raw_user_meta_data jsonb default '{}',add column encrypted_password text,add column email_change text;
 insert into auth.users(id) select id from profiles where id not in(select id from auth.users);
 update auth.users u set email=p.email from profiles p where p.id=u.id;`);
 await db.exec(extract(base,'private.referral_code_for'));
 await db.exec(audit.slice(audit.indexOf('create table if not exists public.la_operations_log_v35'),audit.indexOf('-- Einzige interne Schreibfunktion.')));
 await db.exec(extract(audit,'private.la_v35_write_event'));
 await db.exec(migration);
 await db.exec('create trigger on_auth_user_created after insert or update of email on auth.users for each row execute function public.handle_new_user();');
 return db;
}
const run=(name,fn)=>test(name,{skip:!modulePath},fn);
run('pending email does not change profile; confirmed email keeps customer identity, name, role and assignment',async t=>{
 const db=await setup(t);await db.query("update auth.users set email_change='new@example.test' where id=$1",[customer]);assert.equal((await db.query('select email from profiles where id=$1',[customer])).rows[0].email,customer+'@example.test');
 await db.query("update auth.users set email='new@example.test',raw_user_meta_data='{\"role\":\"admin\",\"full_name\":\"Spoofed\"}' where id=$1",[customer]);
 const p=(await db.query('select email,full_name,role,is_active from profiles where id=$1',[customer])).rows[0];assert.deepEqual(p,{email:'new@example.test',full_name:'Synthetic Test',role:'customer',is_active:true});
 assert.equal((await db.query('select count(*)::int n from la_customer_advisors_v28 where customer_id=$1',[customer])).rows[0].n,1);
 assert.equal((await db.query("select count(*)::int n from la_operations_log_v35 where event_type='account_email_changed_v53'")).rows[0].n,1);
});
run('email cannot promote a customer via staff allowlist, reactivate an inactive account, or silently change staff identity',async t=>{
 const db=await setup(t);await db.query("insert into staff_access(email,role,is_active) values('reserved@example.test','admin',true)");
 await assert.rejects(db.query("update auth.users set email='reserved@example.test' where id=$1",[customer]),/reserved_staff_email/);
 await db.query('update profiles set is_active=false,deactivated_at=now() where id=$1',[customer]);await assert.rejects(db.query("update auth.users set email='new@example.test' where id=$1",[customer]),/account_inactive/);
 await assert.rejects(db.query("update auth.users set email='staff-new@example.test' where id=$1",[staff]),/staff_email_change_requires_management/);
 assert.equal((await db.query('select role,is_active from profiles where id=$1',[customer])).rows[0].is_active,false);
});
run('new registration and explicit staff provisioning remain supported; password journal never contains hashes',async t=>{
 const db=await setup(t);const id='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
 await db.query("insert into auth.users(id,email,raw_user_meta_data) values($1,'fresh@example.test','{\"full_name\":\"Fresh QA\",\"role\":\"admin\"}')",[id]);assert.equal((await db.query('select role from profiles where id=$1',[id])).rows[0].role,'customer');
 const sid='bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';await db.exec("insert into staff_access(email,role,is_active) values('newstaff@example.test','backoffice',true)");await db.query("insert into auth.users(id,email) values($1,'newstaff@example.test')",[sid]);assert.equal((await db.query('select role from profiles where id=$1',[sid])).rows[0].role,'backoffice');
 await db.query("update auth.users set encrypted_password='SECRET_HASH_SHOULD_NOT_BE_LOGGED' where id=$1",[customer]);const rows=(await db.query("select * from la_operations_log_v35 where event_type='account_password_changed_v53'")).rows;assert.equal(rows.length,1);assert.ok(!JSON.stringify(rows).includes('SECRET_HASH'));
});
run('audit failure rolls back credential mutation and profile synchronization; trigger functions are not client RPCs',async t=>{
 const db=await setup(t);await db.exec("create function private.qa_fail_audit() returns trigger language plpgsql as $$begin raise exception 'audit_unavailable';end;$$;create trigger qa_fail before insert on la_operations_log_v35 for each row execute function private.qa_fail_audit();");
 await assert.rejects(db.query("update auth.users set email='new@example.test' where id=$1",[customer]),/audit_unavailable/);
 await assert.rejects(db.query("update auth.users set encrypted_password='SECRET_HASH' where id=$1",[customer]),/audit_unavailable/);
 assert.equal((await db.query('select email,encrypted_password from auth.users where id=$1',[customer])).rows[0].email,customer+'@example.test');
 await actor(db,customer);await assert.rejects(db.query('select public.handle_new_user()'),/permission denied/);await assert.rejects(db.query('select private.la_password_changed_v53()'),/permission denied/);
});
