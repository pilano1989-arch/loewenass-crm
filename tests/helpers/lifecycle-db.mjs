import {readFile} from 'node:fs/promises';
import {fixture as investmentFixture,actor,customer,other,admin,staff,modulePath} from './investment-db.mjs';
const read=name=>readFile(new URL('../../supabase/'+name,import.meta.url),'utf8');
const base=await read('LoewenAss_Neuaufbau_V15.sql');
const deletion=await read('LoewenAss_V17_OWNER_SAFE.sql');
const chat=await read('LoewenAss_V30_Chat_und_Systemmeldungen.sql');
const advisorSql=await read('LoewenAss_V28_Notizen_Berater.sql');
const authSql=await read('LoewenAss_V26_Anmeldestatus.sql');
const advisor='66666666-6666-4666-8666-666666666666';
const template='77777777-7777-4777-8777-777777777777';
const mandate='88888888-8888-4888-8888-888888888888';
const extract=(source,name)=>source.match(new RegExp(`create or replace function ${name.replaceAll('.','\\.')}\\([\\s\\S]*?\\n\\$\\$;`))[0];
async function fixture(t) {
 const {db}=await investmentFixture();t.after(()=>db.close());
 await db.exec(`create role service_role;
 alter table profiles add column email text,add column full_name text,add column phone text,add column advisor_id uuid,add column deactivated_at timestamptz,add column referral_code text,add column created_at timestamptz default now();
 update profiles set email=id::text||'@example.test',full_name='Synthetic Test',referral_code='QA-'||id::text;
 insert into profiles(id,role,is_active,email,full_name) values('${advisor}','advisor',true,'advisor@example.test','QA Advisor');
 create table staff_access(email text primary key,full_name text,mobile text,role text,is_active boolean,is_customer_advisor boolean);
 insert into staff_access values ('advisor@example.test','QA Advisor','000','advisor',true,true);
 create table la_customer_advisors_v28(customer_id uuid,advisor_email text);
 insert into la_customer_advisors_v28 values('${customer}','advisor@example.test');
 create table auth.users(id uuid primary key,email_confirmed_at timestamptz,invited_at timestamptz,last_sign_in_at timestamptz,created_at timestamptz default now());
 insert into auth.users(id,email_confirmed_at) values('${customer}',now());`);
 await db.exec(base.slice(base.indexOf('create table if not exists public.mandate_templates'),base.indexOf('-- -----------------------------------------------------------------------------\n-- 4. Privater PDF-Speicher')));
 await db.exec(deletion);
 await db.exec(chat.slice(chat.indexOf('create table if not exists public.la_chat_messages_v30'),chat.indexOf('-- Der Trigger akzeptiert')));
 await db.exec(chat.slice(chat.indexOf('create or replace function public.la_chat_threads_v30'),chat.indexOf('-- Realtime aktualisiert')));
 await db.exec(extract(advisorSql,'public.la_my_advisor_v28')+' revoke all on function public.la_my_advisor_v28() from public,anon; grant execute on function public.la_my_advisor_v28() to authenticated;');
 await db.exec(authSql);
 await db.exec(`insert into mandate_templates(id,version_label,title,storage_path,document_sha256,is_active,activated_at) values('${template}','QA-ONLY','Synthetic template','templates/qa.pdf',repeat('a',64),true,now());`);
 return db;
}
async function signedMandate(db){await db.query(`insert into mandates(id,customer_id,template_id,status,customer_name_snapshot,customer_email_snapshot,confirms_maklerauftrag,confirms_maklervollmacht,confirms_datenschutz,signature_method,signed_at,signed_pdf_path,document_sha256,evidence_sha256) values($1,$2,$3,'signed','QA','qa@example.test',true,true,true,'external',now(),'signed/qa.pdf',repeat('a',64),repeat('b',64))`,[mandate,customer,template]);}
async function requestDeletion(db,type='app_only',app=true,cancel=false){return (await db.query('select la_request_deletion_v17($1,$2,$3) as result',[type,app,cancel])).rows[0].result;}
async function referral(db,{code='QA-'+customer,consent=true,email='lead@example.test',phone='',method='email',first='QA Lead'}={}){return (await db.query('select submit_referral($1,$2,$3,$4,$5,$6,$7) as id',[code,first,'Synthetic',email,phone,method,consent])).rows[0].id;}
export {fixture,actor,customer,other,admin,staff,advisor,template,mandate,modulePath,signedMandate,requestDeletion,referral,extract};
