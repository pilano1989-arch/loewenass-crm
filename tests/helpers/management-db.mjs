import assert from 'node:assert/strict';
import fs from 'node:fs/promises';import {pathToFileURL} from 'node:url';
export async function setupManagementDb(t,modulePath){
 const {PGlite}=await import(pathToFileURL(modulePath).href),{pgcrypto}=await import(pathToFileURL(modulePath.replace(/index\.js$/,'contrib/pgcrypto.js')).href),db=new PGlite({extensions:{pgcrypto}});t.after(()=>db.close());
 await db.exec(`create role authenticated;create role anon;create role service_role;create schema auth;create schema private;create schema storage;create schema extensions;create extension pgcrypto with schema extensions;
 create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
 create table profiles(id uuid primary key,role text,is_active boolean,full_name text,email text,phone text,archived_at timestamptz);
 create table staff_access(email text primary key,full_name text,role text,is_active boolean);create table la_customer_advisors_v28(customer_id uuid,advisor_email text);
 create table storage.buckets(id text primary key,name text,public boolean,file_size_limit bigint,allowed_mime_types text[]);create table storage.objects(bucket_id text,name text,metadata jsonb);alter table storage.objects enable row level security;
 create function private.is_staff() returns boolean language sql security definer set search_path='' as $$select coalesce((select is_active and role in ('admin','backoffice') from public.profiles where id=auth.uid()),false)$$;
 create table la_operations_log_v35(id uuid primary key default gen_random_uuid(),occurred_at timestamptz default clock_timestamp(),event_category text,event_type text,event_label text,actor_id uuid,actor_name text,actor_email text,actor_role text,customer_id uuid,subject_type text,subject_id text,changed_fields text[],details text);
 create function public.la_verify_operations_log_password_v35(p_password text) returns boolean language sql as $$select false$$;
 create function private.la_v35_write_event(p_event_category text,p_event_type text,p_event_label text,p_actor_id uuid,p_customer_id uuid,p_subject_type text,p_subject_id text,p_changed_fields text[] default '{}',p_details text default null) returns uuid language plpgsql security definer set search_path='' as $$declare v_id uuid;begin insert into public.la_operations_log_v35(event_category,event_type,event_label,actor_id,actor_name,actor_email,actor_role,customer_id,subject_type,subject_id,changed_fields,details) select p_event_category,p_event_type,p_event_label,p_actor_id,p.full_name,p.email,p.role,p_customer_id,p_subject_type,p_subject_id,p_changed_fields,p_details from public.profiles p where p.id=p_actor_id returning id into v_id;return v_id;end$$;
 grant usage on schema private,auth,storage to authenticated,anon;
 insert into profiles values('00000000-0000-4000-8000-000000000001','admin',true,'Admin','admin@example.invalid',null,null),('00000000-0000-4000-8000-000000000002','backoffice',true,'BO','bo@example.invalid',null,null),('00000000-0000-4000-8000-000000000003','advisor',true,'Advisor','advisor@example.invalid',null,null),('00000000-0000-4000-8000-000000000004','customer',true,'Customer','customer@example.invalid',null,null),('00000000-0000-4000-8000-000000000005','advisor',true,'Other','other@example.invalid',null,null),('00000000-0000-4000-8000-000000000006','admin',false,'Inactive','inactive@example.invalid',null,null);
 insert into staff_access select email,full_name,role,is_active from profiles where role<>'customer';`);
 for(const file of ['LoewenAss_V90_QM_ohne_Journalfreigabe.sql','LoewenAss_V91_Workflows.sql'])await db.exec(await fs.readFile(new URL('../../supabase/'+file,import.meta.url),'utf8'));

 await db.exec(`create function auth.jwt() returns jsonb language sql stable as $$select coalesce(nullif(current_setting('test.claims',true),''),'{}')::jsonb$$;create table auth.sessions(id uuid primary key,user_id uuid,created_at timestamptz default now(),not_after timestamptz);create table public.la_deleted_customers_v61(customer_id uuid,state text);create table contracts(id uuid primary key,customer_id uuid,provider text,product_name text,contract_number text);alter table staff_access add column is_customer_advisor boolean default true;alter table la_customer_advisors_v28 add column updated_by uuid;alter table la_customer_advisors_v28 add unique(customer_id);insert into auth.sessions(id,user_id) select ('60000000-0000-4000-8000-'||right(id::text,12))::uuid,id from profiles where role in('admin','backoffice','advisor');`);
 await db.exec(await fs.readFile(new URL('../../supabase/migrations/20261104103245_crm_personal_pin_rest_v80.sql',import.meta.url),'utf8'));
 await db.exec(`insert into private.la_crm_pin_v80(user_id,pin_hash,pin_version) select id,extensions.crypt(case when role='admin' then '1234' else '5678' end,extensions.gen_salt('bf',4)),'50000000-0000-4000-8000-000000000001' from profiles where role in('admin','backoffice','advisor');insert into private.la_crm_rest_sessions_v80(session_id,user_id,locked,verified_pin_version) select id,user_id,false,'50000000-0000-4000-8000-000000000001' from auth.sessions;`);
 for(const file of ['LoewenAss_V93_Customer_workspace.sql','LoewenAss_V93_Workflow_core.sql'])await db.exec(await fs.readFile(new URL('../../supabase/'+file,import.meta.url),'utf8'));
 const actor=async(n,role='authenticated')=>{await db.exec('reset role');await db.query("select set_config('request.jwt.claim.sub',$1,false),set_config('test.claims',$2,false)",[n?`00000000-0000-4000-8000-${String(n).padStart(12,'0')}`:'',JSON.stringify({session_id:`60000000-0000-4000-8000-${String(n).padStart(12,'0')}`})]);await db.exec('set role '+role);};
 const rpc=async(action,data={})=>(await db.query('select public.la_workspace_v93($1,$2::jsonb) data',[action,JSON.stringify(data)])).rows[0].data;
 const wf=async(action,data={})=>(await db.query('select public.la_workflow_v91($1,$2::jsonb) data',[action,JSON.stringify(data)])).rows[0].data;
 await db.exec(await fs.readFile(new URL('../../supabase/LoewenAss_V94_Family.sql',import.meta.url),'utf8'));

 const fam=async(action,data={})=>(await db.query('select public.la_family_v94($1,$2::jsonb) data',[action,JSON.stringify(data)])).rows[0].data;

 const v35=await fs.readFile(new URL('../../supabase/LoewenAss_V35_Betriebstagebuch.sql',import.meta.url),'utf8');
 await db.exec(v35.slice(v35.indexOf('create or replace function private.la_v35_write_event('),v35.indexOf('-- --------------------------------------------------------------------------',v35.indexOf('revoke all on function private.la_v35_write_event'))));
 const audit=async sql=>{const role=(await db.query('select current_user')).rows[0].current_user;await db.exec('reset role');try{return await db.query(sql);}finally{if(role!=='postgres')await db.exec('set role '+role);}};

 for(const file of ['LoewenAss_V95_Companies.sql','LoewenAss_V95_Automatic_business_journal.sql','LoewenAss_V96_Team_keys.sql','LoewenAss_V96_Onboarding_keys.sql','LoewenAss_V96_Key_journal.sql'])await db.exec(await fs.readFile(new URL('../../supabase/'+file,import.meta.url),'utf8'));
 const before=(await audit('select count(*)::integer n from la_operations_log_v35')).rows[0].n;
 for(const file of ['LoewenAss_V97_Headquarter.sql','LoewenAss_V97_Headquarter_journal.sql'])await db.exec(await fs.readFile(new URL('../../supabase/'+file,import.meta.url),'utf8'));
 assert.equal((await audit('select count(*)::integer n from la_operations_log_v35')).rows[0].n,before,'Schema installation produces no release journal entries');
 const hq=async(action,data={})=>(await db.query('select public.la_headquarter_v97($1,$2::jsonb) data',[action,JSON.stringify(data)])).rows[0].data;
 const categories=async()=>(await hq('bootstrap')).categories;
 const cat=async id=>(await categories()).find(c=>c.id===id);
 const id=n=>`a0000000-0000-4000-8000-${String(n).padStart(12,'0')}`;
 const itemId=n=>`b0000000-0000-4000-8000-${String(n).padStart(12,'0')}`;

 for(const file of ['LoewenAss_V98_Shared_key_inventory.sql','LoewenAss_V99_CRM_learning.sql','LoewenAss_V100_Management.sql'])await db.exec(await fs.readFile(new URL('../../supabase/'+file,import.meta.url),'utf8'));
 const management=async(action,data={})=>(await db.query('select public.la_management_v100($1,$2::jsonb) data',[action,JSON.stringify(data)])).rows[0].data;
 return {db,actor,rpc,wf,hq,audit,id,itemId,management};
}
