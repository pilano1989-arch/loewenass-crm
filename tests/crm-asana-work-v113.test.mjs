import test from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs/promises';
import {bridgeAction} from '../supabase/functions/asana-bridge/bridge.mjs';import {setupManagementDb} from './helpers/management-db.mjs';
const id=n=>'10000000-0000-4000-8000-'+String(n).padStart(12,'0');
const context=()=>({role:'admin',actor:'admin',token:'test-private-credential',workspace_gid:'100',connected:true,revision:2,projects:[{area:'processing',project_gid:'200',section_gid:null,active:true}],members:[{profile_id:'admin',gid:'300'}],people:[{id:'admin',name:'Admin'}]});
const task=(gid='400',creator='300',assignee='999')=>({gid,name:'Case',notes:'Original',workspace:{gid:'100'},created_by:{gid:creator},assignee:{gid:assignee,name:'Backoffice'},memberships:[{project:{gid:'200'}}],completed:false,due_on:null,due_at:null,modified_at:'2026-11-13T10:00:00Z'});
test('One message creates one project task, leaves rules in charge and rejects client-supplied customer/body/project IDs',async()=>{
 const c=context(),calls=[];let transfer=null;
 const rpc=async(a,d)=>{if(a==='context')return c;if(a==='work_source')return {message_id:id(1),customer_id:id(2),customer_name:'Synthetic Customer',body:'Actual immutable app request',created_at:'2026-11-13',transfer};if(a==='work_reserve'){assert.equal(d.area,'processing');return transfer={id:id(3),message_id:id(1),attempt_id:id(4),state:'sending',project_gid:'200',creator_gid:'300',title:d.title,send:true};}if(a==='work_finish')return transfer={...transfer,task_gid:d.task_gid,state:'linked'};throw Error(a);};
 const asana=async(p,t,f,w)=>{calls.push({p,w});if(p.startsWith('projects/'))return {gid:'200',workspace:{gid:'100'}};if(p.startsWith('users/me'))return {gid:'300',workspaces:[{gid:'100'}]};if(w){assert.equal(w.method,'POST');assert.equal(w.data.workspace,'100');assert.deepEqual(w.data.projects,['200']);assert(!('assignee' in w.data));assert(!('due_on' in w.data));assert(w.data.notes.includes('Actual immutable app request'));assert(!w.data.notes.includes('FORGED'));return task();}throw Error(p);};
 const payload={action:'request_create',message_id:id(1),title:'Handle request',area:'processing',body:'FORGED',project_gid:'666',customer_id:'FORGED'};
 const one=await bridgeAction(payload,{rpc,asana});assert.equal(one.transfer.state,'linked');assert.equal(one.already_exists,false);
 const two=await bridgeAction(payload,{rpc,asana});assert.equal(two.already_exists,true);assert.equal(calls.filter(x=>x.w).length,1);
});
test('Ambiguous create response is recorded and never replayed; recovery needs exact provenance',async()=>{
 const c=context();let transfer=null,posts=0,uncertain=0;
 const rpc=async(a,d)=>{if(a==='context')return c;if(a==='work_source')return {message_id:id(1),customer_id:id(2),customer_name:'Customer',body:'Request',transfer};if(a==='work_reserve')return transfer={id:id(3),message_id:id(1),attempt_id:id(4),state:'sending',project_gid:'200',area:'processing',creator_gid:'300',title:'Request',send:true};if(a==='work_uncertain'){uncertain++;transfer.state='uncertain';return transfer;}if(a==='work_finish')return transfer={...transfer,state:'linked',task_gid:d.task_gid};throw Error(a);};
 const asana=async(p,t,f,w)=>{if(p.startsWith('projects/'))return {workspace:{gid:'100'}};if(p.startsWith('users/'))return {gid:'300',workspaces:[{gid:'100'}]};if(w){posts++;throw Error('response lost');}return {...task(),notes:'unrelated request'};};
 const input={action:'request_create',message_id:id(1),area:'processing',title:'Request'};
 await assert.rejects(()=>bridgeAction(input,{rpc,asana}),/nicht sicher bestätigt/);assert.equal(uncertain,1);
 assert.equal((await bridgeAction(input,{rpc,asana})).already_exists,true);assert.equal(posts,1);
 await assert.rejects(()=>bridgeAction({action:'request_recover',message_id:id(1),task_gid:'400'},{rpc,asana}),/CRM-Bezug fehlt/);
 const recovered=await bridgeAction({action:'request_recover',message_id:id(1),task_gid:'400'},{rpc,asana:async()=>({...task(),notes:'LA-CRM-ANLIEGEN:'+id(3)+':'+id(4)})});assert.equal(recovered.transfer.state,'linked');
});
test('Foreign task metadata blocks all detail and update access; own CRM handoff remains visible to its advisor',async()=>{
 const c=context(),calls=[];const rpc=async a=>a==='context'?c:null;
 await assert.rejects(()=>bridgeAction({action:'task_get',task_gid:'400'},{rpc,asana:async p=>{calls.push(p);return task('400','666','777');}}),/nicht freigegeben/);assert.equal(calls.length,1);assert(!calls[0].includes('notes'));
 const advisor={...c,role:'advisor',members:[{gid:'301',profile_id:'advisor'}]};const link={id:id(3),task_gid:'400',state:'linked',project_gid:'200',creator_gid:'300',can_edit:true};
 const r=await bridgeAction({action:'task_get',task_gid:'400'},{rpc:async a=>a==='context'?advisor:link,asana:async()=>task()});assert.equal(r.linked,true);assert.equal(r.can_edit,true);
});
test('Task edit patches only explicit fields; stale updates and forged fields never reach Asana',async()=>{
 const c=context();let updates=0,patch,finish=[];const rpc=async(a,d)=>{if(a==='context')return c;if(a==='work_link')return null;if(a==='work_edit_reserve')return {send:true,state:'sending'};if(a==='work_edit_finish'){finish.push(d.state);return {};}throw Error(a);};
 const asana=async(p,t,f,w)=>{if(w){updates++;patch=w.data;return {...task(),...w.data,modified_at:'new'};}return task();};
 const input={action:'task_update',task_gid:'400',operation_id:id(5),expected_modified_at:task().modified_at,patch:{name:'Changed'}};
 assert.equal((await bridgeAction(input,{rpc,asana})).confirmed,true);assert.deepEqual(patch,{name:'Changed'});assert.equal(updates,1);assert.deepEqual(finish,['confirmed']);
 await assert.rejects(()=>bridgeAction({...input,patch:{projects:['666']}},{rpc,asana}),/Unzulässige/);
 await assert.rejects(()=>bridgeAction({...input,expected_modified_at:'old'},{rpc,asana}),/inzwischen/);assert.equal(updates,1);
 await assert.rejects(()=>bridgeAction({...input,patch:{due_on:'2026-02-31'}},{rpc,asana}),/Unzulässige/);assert.equal(updates,1);
 await assert.rejects(()=>bridgeAction({...input,patch:{notes:'Changed'}},{rpc:async a=>a==='context'?c:{...task(),can_edit:false},asana:async()=>task()}),/Lesezugriff|nicht freigegeben/);
});
test('Database handoff enforces customer/role/write permission, provenance, deduplication and content-free audit',{skip:!process.env.LOEWENASS_PGLITE_MODULE},async t=>{
 const {db,actor,audit}=await setupManagementDb(t,process.env.LOEWENASS_PGLITE_MODULE);
 await db.exec(`create schema vault;create table vault.secrets(id uuid primary key default gen_random_uuid(),secret text);create view vault.decrypted_secrets as select id,secret decrypted_secret from vault.secrets;create function vault.create_secret(text) returns uuid language sql as $$insert into vault.secrets(secret) values($1) returning id$$;create function vault.update_secret(uuid,text) returns void language sql as $$update vault.secrets set secret=$2 where id=$1$$;
 create table public.la_chat_messages_v30(id uuid primary key,customer_id uuid references profiles(id),sender_role text,body text,created_at timestamptz default now());
 insert into public.la_customer_advisors_v28(customer_id,advisor_email) values('00000000-0000-4000-8000-000000000004','advisor@example.invalid');
 insert into public.la_chat_messages_v30(id,customer_id,sender_role,body) values('${id(1)}','00000000-0000-4000-8000-000000000004','customer','Private synthetic message');`);
 for(const f of ['LoewenAss_V111_Asana_scope.sql','LoewenAss_V112_Asana_sales_scope.sql','LoewenAss_V113_Asana_customer_handoff.sql'])await db.exec(await fs.readFile(new URL('../supabase/'+f,import.meta.url),'utf8'));
 const uid=n=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0'),sid=n=>'60000000-0000-4000-8000-'+String(n).padStart(12,'0');
 const base=async(a,d={})=>(await db.query('select public.la_asana_backend_v111($1,$2,$3,$4::jsonb) r',[a,uid(1),sid(1),JSON.stringify(d)])).rows[0].r;
 const work=async(a,n=1,d={})=>(await db.query('select public.la_asana_work_v113($1,$2,$3,$4::jsonb) r',[a,uid(n),sid(n),JSON.stringify(d)])).rows[0].r;
 for(const n of [0,1,3,4]){await actor(n,n===0?'anon':'authenticated');await assert.rejects(()=>work('source',n,{message_id:id(1)}),/permission/);}
 await actor(1,'service_role');await base('connect',{token:'test-private-credential-only',workspace_gid:'1205176550855992',gid:'300',email:'admin-asana@example.invalid',name:'Admin'});await base('member_save',{profile_id:uid(3),gid:'301',email:'advisor-asana@example.invalid',name:'Advisor'});
 assert.equal((await work('source',3,{message_id:id(1)})).body,'Private synthetic message');await assert.rejects(()=>work('source',5,{message_id:id(1)}),/Kein Zugriff/);await assert.rejects(()=>work('source',4,{message_id:id(1)}),/Aktives internes/);
 const rev=(await base('context')).revision;const input={message_id:id(1),area:'processing',title:'Customer request',creator_gid:'300',config_revision:rev};
 await assert.rejects(()=>work('reserve',3,{...input,creator_gid:'777'}),/Verbindungskonto/);await assert.rejects(()=>work('reserve',3,{...input,config_revision:999}),/Freigabe geändert/);
 const tr=await work('reserve',3,input);assert.equal(tr.send,true);assert.equal(tr.owner_profile_id,uid(3));assert.equal((await work('reserve',2,input)).send,false);
 await assert.rejects(()=>work('finish',3,{message_id:id(1),attempt_id:id(99),task_gid:'400'}),/Keine passende/);
 await work('uncertain',3,{message_id:id(1),attempt_id:tr.attempt_id});assert.equal((await work('source',3,{message_id:id(1)})).transfer.state,'uncertain');
 await work('finish',2,{message_id:id(1),attempt_id:tr.attempt_id,task_gid:'400'});assert.equal((await work('link',3,{task_gid:'400'})).can_edit,true);await assert.rejects(()=>work('link',5,{task_gid:'400'}),/Kein Zugriff/);
 assert.equal((await work('links',3,{task_gids:['400','999']})).length,1);assert.equal((await work('links',5,{task_gids:['400']})).length,0);
 const edit={task_gid:'400',operation_id:id(6),patch_hash:'a'.repeat(64),fields:['name'],config_revision:rev};assert.equal((await work('edit_reserve',3,edit)).send,true);assert.equal((await work('edit_reserve',3,edit)).send,false);await assert.rejects(()=>work('edit_reserve',3,{...edit,patch_hash:'b'.repeat(64)}),/anderweitig/);await work('edit_finish',3,{task_gid:'400',operation_id:id(6),state:'confirmed'});assert.equal((await work('edit_reserve',3,edit)).state,'confirmed');
 await audit(`insert into private.la_workspace_grants_v93(person_key,email,access,updated_by) values('${uid(4)}','other@example.invalid','read','${uid(1)}')`);assert.equal((await work('source',5,{message_id:id(1)})).can_edit,false);await assert.rejects(()=>work('reserve',5,input),/Lesezugriff/);
 const logs=(await audit("select actor_id,changed_fields,details,subject_type from la_operations_log_v35 where subject_type in('la_asana_transfers_v113','asana_task')")).rows;assert(logs.some(l=>l.actor_id===uid(3)&&l.subject_type==='asana_task'));assert(logs.some(l=>l.changed_fields.includes('task_gid')));assert(!JSON.stringify(logs).includes('Private synthetic message'));
 await assert.rejects(()=>db.query('select * from private.la_asana_transfers_v113'),/permission/);assert.equal((await audit("select count(*)::int n from pg_trigger where tgrelid='private.la_asana_transfers_v113'::regclass and tgname='la_business_audit_v95'")).rows[0].n,1);assert.equal((await audit("select count(*)::int n from pg_trigger where tgrelid='private.la_asana_edits_v113'::regclass and tgname='la_business_audit_v95'")).rows[0].n,0);
});
