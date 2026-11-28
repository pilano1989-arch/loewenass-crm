import test from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs/promises';
import {bridgeAction,inScope} from '../supabase/functions/asana-bridge/bridge.mjs';
import {asanaApi} from '../worker/asana-api.mjs';
import {setupManagementDb} from './helpers/management-db.mjs';
const fixture=()=>({role:'admin',actor:'admin',token:'private-test-token-only',workspace_gid:'100',connected:true,revision:1,projects:[{area:'applications',project_gid:'200',active:true}],members:[{profile_id:'admin',gid:'300'}],people:[{id:'admin'}]});
const task=(gid,creator='300',assignee='999')=>({gid,workspace:{gid:'100'},created_by:{gid:creator},assignee:{gid:assignee,name:'Staff'},memberships:[{project:{gid:'200'},section:{gid:'500'}}],name:'Own synthetic case',completed:false});
test('Asana scope requires workspace, configured project/section AND an explicit creator/assignee identity',()=>{
 const c=fixture(),p=c.projects[0];assert(inScope(task('400'),c,p));assert(inScope(task('401','999','300'),c,p));assert(!inScope(task('402','999','999'),c,p));assert(!inScope({...task('403'),workspace:{gid:'101'}},c,p));assert(!inScope({...task('403'),memberships:[{project:{gid:'201'}}]},c,p));assert(!inScope(task('404'),{...c,members:[]},p));assert(!inScope(task('405'),c,{...p,active:false}));assert(!inScope(task('406'),c,{...p,section_gid:'501'}));assert(inScope(task('407'),c,{...p,section_gid:'500'}));
});
test('Shared project filtering never requests foreign titles, comments, attachments; details recheck current scope',async()=>{
 const c=fixture(),calls=[];const external=task('402','999','998');external.name='FOREIGN TITLE';
 const out=await bridgeAction({action:'tasks',area:'applications'},{rpc:async()=>c,asana:async(path)=>{calls.push(path);if(path.startsWith('projects/')){assert(!/(^|,)name(,|$)/.test(new URL('https://x/?'+path.split('?')[1]).searchParams.get('opt_fields')));return {data:[task('400'),external,task('401')],next_page:{offset:'next-page'}};}if(path.startsWith('tasks/401?'))return task('401','999','998');return task('400');}});
 assert.deepEqual(out.items.map(x=>x.gid),['400']);assert.equal(out.next_offset,'next-page');assert(!calls.some(x=>x.startsWith('tasks/402')));assert(!calls.some(x=>/attachments|stories/.test(x)));assert(!JSON.stringify(out).includes('FOREIGN'));assert(!JSON.stringify(out).includes(c.token));
});
test('No token, no roster, unknown area and in-flight revocation fail closed',async()=>{
 let c=fixture(),n=0;const never=async()=>{throw Error('must not call provider');};
 assert.deepEqual((await bridgeAction({action:'tasks',area:'applications'},{rpc:async()=>({...c,members:[]}),asana:never})).items,[]);
 await assert.rejects(()=>bridgeAction({action:'tasks',area:'other'},{rpc:async()=>c,asana:never}),/Unbekannter/);
 await assert.rejects(()=>bridgeAction({action:'tasks',area:'applications'},{rpc:async()=>({...c,connected:false}),asana:never}),/noch nicht verbunden/);
 await assert.rejects(()=>bridgeAction({action:'tasks',area:'applications'},{rpc:async()=>({...c,revision:++n}),asana:async path=>path.startsWith('projects/')?{data:[task('400')]}:task('400')}),/Freigabe wurde geändert/);
});
test('Only Admin configures; verified identity email and workspace must agree; tokens never leave the backend',async()=>{
 const c=fixture();assert(!('token' in await bridgeAction({action:'status'},{rpc:async()=>c})));
 await assert.rejects(()=>bridgeAction({action:'member_save'},{rpc:async()=>({...c,role:'advisor'}),asana:async()=>{throw Error('provider untouched');}}),/nur der Admin/);
 await assert.rejects(()=>bridgeAction({action:'member_save',profile_id:'admin',email:'team@example.invalid'},{rpc:async()=>c,asana:async()=>({gid:'301',email:'someone@example.invalid',workspaces:[{gid:'100'}]})}),/nicht eindeutig/);
 await assert.rejects(()=>bridgeAction({action:'connect',token:'safe-test-token-only-123'},{rpc:async()=>c,asana:async()=>({gid:'301',email:'team@example.invalid',workspaces:[{gid:'101'}]})}),/nicht eindeutig/);
 let saved;const out=await bridgeAction({action:'connect',token:'safe-test-token-only-123'},{rpc:async(a,d)=>{if(a==='connect')saved=d;return c;},asana:async()=>({gid:'301',email:'team@example.invalid',workspaces:[{gid:'100'}]})});assert.equal(saved.gid,'301');assert.equal(saved.token,'safe-test-token-only-123');assert(!('token' in out));
});
test('Same-origin bridge rejects cross-origin/anonymous and never follows upstream redirects',async()=>{
 const env={SUPABASE_URL:'https://db.example.invalid',SUPABASE_PUBLISHABLE_KEY:'public'},url='https://crm.example.invalid/api/crm/asana';
 const nofetch=()=>{throw Error('unexpected fetch');};assert.equal((await asanaApi(new Request(url,{method:'POST',headers:{origin:'https://foreign.invalid'}}),env,nofetch)).status,403);assert.equal((await asanaApi(new Request(url,{method:'POST',headers:{origin:'https://crm.example.invalid'}}),env,nofetch)).status,401);
 const r=await asanaApi(new Request(url,{method:'POST',headers:{origin:'https://crm.example.invalid',authorization:'Bearer synthetic-token-1234567890'},body:'{"action":"status"}'}),env,async(u,o)=>{assert.equal(u,'https://db.example.invalid/functions/v1/asana-bridge');assert.equal(o.redirect,'error');return Response.json({connected:false});});assert.match(r.headers.get('cache-control'),/no-store/);assert.equal((await r.json()).connected,false);
});
test('Database bridge protects credentials, active identities, sessions, roles and business audit',{skip:!process.env.LOEWENASS_PGLITE_MODULE},async t=>{
 const {db,actor,audit}=await setupManagementDb(t,process.env.LOEWENASS_PGLITE_MODULE);
 // Vault double verifies access paths without handling production secrets.
 await db.exec(`create schema vault;create table vault.secrets(id uuid primary key default gen_random_uuid(),secret text);create view vault.decrypted_secrets as select id,secret decrypted_secret from vault.secrets;create function vault.create_secret(text) returns uuid language sql as $$insert into vault.secrets(secret) values($1) returning id$$;create function vault.update_secret(uuid,text) returns void language sql as $$update vault.secrets set secret=$2 where id=$1$$;`);
 const baseline=(await audit('select count(*)::int n from la_operations_log_v35')).rows[0].n;
 await db.exec(await fs.readFile(new URL('../supabase/LoewenAss_V111_Asana_scope.sql',import.meta.url),'utf8'));
 await db.exec(await fs.readFile(new URL('../supabase/LoewenAss_V112_Asana_sales_scope.sql',import.meta.url),'utf8'));
 assert.equal((await audit('select count(*)::int n from la_operations_log_v35')).rows[0].n,baseline);
 const uid=n=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0'),sid=n=>'60000000-0000-4000-8000-'+String(n).padStart(12,'0');
 const rpc=async(action,n=1,data={},session=sid(n))=>(await db.query('select public.la_asana_backend_v111($1,$2,$3,$4::jsonb) r',[action,uid(n),session,JSON.stringify(data)])).rows[0].r;
 for(const n of[0,1,2,3,4]){await actor(n,n===0?'anon':'authenticated');await assert.rejects(()=>rpc('context'),/permission/);}
 await actor(1,'service_role');let s=await rpc('status');assert.equal(s.connected,false);assert.equal(s.members.length,0);
 await assert.rejects(()=>rpc('context',4),/Aktives internes/);await assert.rejects(()=>rpc('context',1,{},sid(3)),/Aktives internes/);await assert.rejects(()=>rpc('connect',3),/nur der Admin/);
 s=await rpc('connect',1,{token:'synthetic-secret-no-live-access',workspace_gid:'1205176550855992',gid:'300',email:'admin-asana@example.invalid',name:'Admin'});assert.equal(s.connected,true);assert(!('token' in s));assert.equal((await rpc('context')).token,'synthetic-secret-no-live-access');
 s=await rpc('member_save',1,{profile_id:uid(3),gid:'301',email:'advisor-asana@example.invalid',name:'Advisor'});assert.equal(s.members.length,2);
 await assert.rejects(()=>rpc('member_save',1,{profile_id:uid(2),gid:'302',email:'shared-bo@example.invalid',name:'BO'}),/Aktiven internen/);assert(!(await rpc('status')).people.some(p=>p.id===uid(2)));
 assert.deepEqual((await rpc('context',3)).members.map(m=>m.gid),['301']);assert.equal((await rpc('context',2)).members.length,2);
 await assert.rejects(()=>db.query('select * from private.la_asana_credentials_v111'),/permission/);
 await assert.rejects(()=>rpc('member_save',1,{profile_id:uid(4),gid:'302',email:'customer@example.invalid'}),/Aktiven internen/);
 await assert.rejects(()=>rpc('member_save',1,{profile_id:uid(3),gid:'300',email:'advisor@example.invalid'}),/unique/);
 await audit("update profiles set is_active=false where id='"+uid(3)+"'");assert.equal((await rpc('context')).members.length,1);await assert.rejects(()=>rpc('context',3),/Aktives internes/);
 await rpc('member_remove',1,{profile_id:uid(1)});assert.equal((await rpc('context')).members.length,0);
 const journal=(await audit("select actor_id,changed_fields,details from la_operations_log_v35 where subject_type='la_asana_members_v111'")).rows;assert(journal.length>0);assert(journal.every(x=>x.actor_id===uid(1)));assert(!JSON.stringify(journal).includes('synthetic-secret'));assert.equal((await audit("select count(*)::int n from pg_trigger where tgrelid='private.la_asana_credentials_v111'::regclass and tgname='la_business_audit_v95'")).rows[0].n,0);
 await rpc('disconnect');assert.equal((await rpc('context')).token,null);assert.equal((await audit('select count(*)::int n from vault.secrets')).rows[0].n,0);
});
