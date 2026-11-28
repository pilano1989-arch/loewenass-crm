import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import {pathToFileURL} from 'node:url';
import {loadQualityChecks,saveQualityCheck} from '../lib/crm-quality-access.mjs';
import {QM_CRITERIA,emptyCheck,buildQmRecord,parseQmEntry} from '../app/crm-quality-model.mjs';

const complete=()=>{const d={...emptyCheck(),reference:'TEST-VORGANG',scope:'Vollständigkeit',evidence:'Isolierter Testnachweis'};for(const [key]of QM_CRITERIA)d.criteria[key]='In Ordnung';return buildQmRecord(d);};
test('QM uses only its own scoped APIs, with no journal password, and preserves legacy proofs',async()=>{
 const record=complete(),calls=[];
 const client={rpc:async(name,args)=>{calls.push({name,args});return name==='la_get_quality_checks_v90'?{data:[{id:'proof-id',occurred_at:'2026-01-01T12:00:00Z',event_category:'compliance',event_type:'manual_entry',event_label:'QM · Stichprobe · TEST',details:JSON.stringify(record),actor_name:'Server actor',total_count:1}]}:{data:'proof-id'};}};
 const page=await loadQualityChecks(client);assert.equal(page.entries[0].clientId,record.clientId);assert.equal(page.entries[0].reviewer,'Server actor');assert.equal(page.total,1);
 assert.equal(await saveQualityCheck(client,record),'proof-id');assert.deepEqual(calls.map(c=>c.name),['la_get_quality_checks_v90','la_add_quality_check_v90']);assert.ok(calls.every(c=>!('p_password'in c.args)));
 for(const operation of [()=>loadQualityChecks({rpc:async()=>({error:{code:'42501'}})}),()=>saveQualityCheck({rpc:async()=>({data:null})},record)])await assert.rejects(operation);
 const ui=await fs.readFile(new URL('../app/crm-quality.tsx',import.meta.url),'utf8');assert.doesNotMatch(ui,/useJournalAccess|p_password|Passwort des Betriebstagebuchs|la_get_operations_log_v35/);
});

const modulePath=process.env.LOEWENASS_PGLITE_MODULE;
test('real PostgreSQL keeps QM available to active staff and the full journal exclusive to admins',{skip:!modulePath},async t=>{
 const {PGlite}=await import(pathToFileURL(modulePath).href),db=new PGlite();t.after(()=>db.close());
 await db.exec(`create role authenticated;create role anon;create schema auth;create schema private;
 create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
 create table profiles(id uuid primary key,role text,is_active boolean,full_name text,email text);
 create function private.is_staff() returns boolean language sql security definer set search_path='' as $$select coalesce((select is_active and role in ('admin','backoffice') from public.profiles where id=auth.uid()),false)$$;
 create table la_operations_log_v35(id uuid primary key default gen_random_uuid(),occurred_at timestamptz default clock_timestamp(),event_category text,event_type text,event_label text,actor_id uuid,actor_name text,actor_email text,actor_role text,customer_id uuid,subject_type text,subject_id text,changed_fields text[],details text);
 alter table la_operations_log_v35 enable row level security;
 create function public.la_verify_operations_log_password_v35(p_password text) returns boolean language sql as $$select p_password='SYNTHETIC-JOURNAL-ONLY'$$;
 create function private.la_v35_write_event(p_event_category text,p_event_type text,p_event_label text,p_actor_id uuid,p_customer_id uuid,p_subject_type text,p_subject_id text,p_changed_fields text[] default '{}',p_details text default null) returns uuid language plpgsql security definer set search_path='' as $$declare v_id uuid;begin insert into public.la_operations_log_v35(event_category,event_type,event_label,actor_id,actor_name,actor_email,actor_role,customer_id,subject_type,subject_id,changed_fields,details) select p_event_category,p_event_type,p_event_label,p_actor_id,p.full_name,p.email,p.role,p_customer_id,p_subject_type,p_subject_id,p_changed_fields,p_details from public.profiles p where p.id=p_actor_id returning id into v_id;return v_id;end$$;
 grant usage on schema private,auth to authenticated,anon;
 insert into profiles values('00000000-0000-4000-8000-000000000001','admin',true,'Admin','admin@example.invalid'),('00000000-0000-4000-8000-000000000002','backoffice',true,'Backoffice','backoffice@example.invalid'),('00000000-0000-4000-8000-000000000003','advisor',true,'Advisor','advisor@example.invalid'),('00000000-0000-4000-8000-000000000004','customer',true,'Customer','customer@example.invalid'),('00000000-0000-4000-8000-000000000005','backoffice',false,'Inactive','inactive@example.invalid');`);
 await db.exec(await fs.readFile(new URL('../supabase/LoewenAss_V90_QM_ohne_Journalfreigabe.sql',import.meta.url),'utf8'));
 await db.exec('grant execute on all functions in schema public to authenticated;');
 const actor=async(n,role='authenticated')=>{await db.exec('reset role');await db.query("select set_config('request.jwt.claim.sub',$1,false)",[n?'00000000-0000-4000-8000-'+String(n).padStart(12,'0'):'']);await db.exec('set role '+role);};
 const save=async record=>(await db.query('select la_add_quality_check_v90($1::jsonb) as id',[JSON.stringify(record)])).rows[0].id;
 const list=async()=>(await db.query('select * from la_get_quality_checks_v90()')).rows;
 await actor(1);await db.query('select la_add_operations_log_entry_v35($1,$2,$3,$4)',['SYNTHETIC-JOURNAL-ONLY','technik','Kein QM-Ereignis','Private journal details']);
 const original=complete(),id=await save({...original,actor_name:'Spoofed'});assert.equal(await save(original),id,'retry preserves one proof');
 await actor(2);let rows=await list();assert.equal(rows.length,1);assert.equal(rows[0].actor_name,'Admin');assert.equal(parseQmEntry(rows[0]).clientId,original.clientId);assert.doesNotMatch(JSON.stringify(rows),/Private journal details|Spoofed/);
 const follow=buildQmRecord({...complete(),clientId:crypto.randomUUID(),followUpOf:id,selection:'Nachprüfung'});const followId=await save(follow);rows=await list();assert.equal(rows.length,2);assert.equal(parseQmEntry(rows.find(r=>r.id===followId)).followUpOf,id);
 for(const query of [()=>db.query('select * from la_get_operations_log_v35($1)',['SYNTHETIC-JOURNAL-ONLY']),()=>db.query('select la_add_operations_log_entry_v35($1,$2,$3)',['SYNTHETIC-JOURNAL-ONLY','technik','Forbidden'])])await assert.rejects(query,/Administrator/);
 await assert.rejects(db.query('select * from la_operations_log_v35'),/permission denied/);
 for(const n of [3,4,5]){await actor(n);await assert.rejects(list,/Berechtigung/);await assert.rejects(()=>save(complete()),/Berechtigung/);}
 await actor(null,'anon');await assert.rejects(list,/permission denied/);await assert.rejects(()=>save(complete()),/permission denied/);
 await actor(1);assert.equal((await db.query('select * from la_get_operations_log_v35($1)',['SYNTHETIC-JOURNAL-ONLY'])).rows.length,3);
 await assert.rejects(()=>save({...complete(),checkedOn:'2099-01-01'}),/Pruefdatum/);
 await assert.rejects(()=>save({...complete(),criteria:{}}),/Pruefkriterien/);
 await assert.rejects(()=>save({...complete(),kind:'Nachprüfung',followUpOf:'00000000-0000-4000-8000-000000000099'}),/vorhandenen QM/);
});
