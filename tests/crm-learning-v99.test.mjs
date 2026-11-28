import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import {pathToFileURL} from 'node:url';
import {crmCourse,learningProgress,CRM_COURSE_VERSION} from '../app/crm-learning-model.mjs';

test('CRM learning covers each actual role without granting advisors administration or newsletter composer rights',()=>{
 const admin=crmCourse('admin'),bo=crmCourse('backoffice'),advisor=crmCourse('advisor');
 assert.equal(CRM_COURSE_VERSION,6);assert.equal(admin.length,23);assert.equal(bo.length,22);assert.equal(advisor.length,16);assert.deepEqual(crmCourse('customer'),[]);assert.deepEqual(crmCourse('forged'),[]);
 for(const role of ['admin','backoffice','advisor']){
  const course=crmCourse(role);assert.equal(new Set(course.map(m=>m.id)).size,course.length);assert.equal(course.filter(m=>m.group==='Schnellstart').length,6);
  for(const m of course){assert(m.steps.length>=3);assert(m.practice.length>50);assert(!m.page||['workdesk','integrations','customers','messages','links','onboarding','team-keys','team','quality','headquarter','deletions','investment','referrals','operations'].includes(m.page));}
 }
 assert(!bo.some(m=>m.page==='operations'));assert(!advisor.some(m=>['quality','headquarter','deletions','investment','referrals','operations'].includes(m.page)));
 const messages=advisor.find(m=>m.id==='team-demo').steps.join(' ');assert(messages.includes('VP lesen nur eigene Teamnachrichten'));assert(messages.includes('für Admin und Backoffice'));assert(messages.includes('nächsten Kalendermontag um 10 Uhr'));assert(!messages.includes('nicht an echte Vertriebspartner'));
 assert(advisor.find(m=>m.id==='communication').steps.join(' ').includes('nicht automatisch importiert'));
 assert.equal(learningProgress('advisor',['orientation','orientation','journal','invented']).done,1);
 const a=crmCourse('advisor');a[0].steps.push('mutated');assert(!crmCourse('advisor')[0].steps.includes('mutated'));
});

const modulePath=process.env.LOEWENASS_PGLITE_MODULE;
test('CRM learning keeps central progress private, role-scoped, revision-safe and automatically audited',{skip:!modulePath},async t=>{
 const {PGlite}=await import(pathToFileURL(modulePath).href);const db=new PGlite();t.after(()=>db.close());
 await db.exec(`create role authenticated;create role anon;create role service_role;create schema auth;create schema private;
 create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
 create table profiles(id uuid primary key,role text,is_active boolean,archived_at timestamptz,email text,full_name text);
 create table staff_access(email text primary key,role text,is_active boolean);
 create table la_operations_log_v35(id uuid primary key default gen_random_uuid(),event_category text,event_type text,event_label text,actor_id uuid,customer_id uuid,subject_type text,subject_id text,changed_fields text[],details text);
 create function private.la_v35_write_event(p_event_category text,p_event_type text,p_event_label text,p_actor_id uuid,p_customer_id uuid,p_subject_type text,p_subject_id text,p_changed_fields text[] default '{}',p_details text default null) returns uuid language plpgsql security definer set search_path='' as $$declare id uuid;begin insert into public.la_operations_log_v35(event_category,event_type,event_label,actor_id,customer_id,subject_type,subject_id,changed_fields,details) values(p_event_category,p_event_type,p_event_label,p_actor_id,p_customer_id,p_subject_type,p_subject_id,p_changed_fields,p_details) returning la_operations_log_v35.id into id;return id;end$$;
 grant usage on schema auth,private to authenticated,anon,service_role;
 insert into profiles values ('00000000-0000-4000-8000-000000000001','admin',true,null,'a@example.invalid','Admin'),('00000000-0000-4000-8000-000000000002','backoffice',true,null,'b@example.invalid','BO'),('00000000-0000-4000-8000-000000000003','advisor',true,null,'c@example.invalid','Advisor'),('00000000-0000-4000-8000-000000000004','customer',true,null,'d@example.invalid','Customer'),('00000000-0000-4000-8000-000000000005','admin',false,null,'e@example.invalid','Inactive');
 insert into staff_access select email,role,is_active from profiles where role<>'customer';`);
 await db.exec(await fs.readFile(new URL('../supabase/LoewenAss_V95_Automatic_business_journal.sql',import.meta.url),'utf8'));
 await db.exec(await fs.readFile(new URL('../supabase/LoewenAss_V99_CRM_learning.sql',import.meta.url),'utf8'));
 await db.exec(await fs.readFile(new URL('../supabase/migrations/20261120145530_crm_learning_current_course_v149.sql',import.meta.url),'utf8'));
 const id=n=>`00000000-0000-4000-8000-${String(n).padStart(12,'0')}`;
 const actor=async(n,role='authenticated')=>{await db.exec('reset role');await db.query("select set_config('request.jwt.claim.sub',$1,false)",[n?id(n):'']);await db.exec('set role '+role);};
 const rpc=async(action,data={})=>(await db.query('select public.la_crm_learning_v99($1,$2::jsonb) r',[action,JSON.stringify(data)])).rows[0].r;
 const audit=async sql=>{await db.exec('reset role');return db.query(sql);};
 assert.equal((await audit('select count(*)::integer n from la_operations_log_v35')).rows[0].n,0,'DDL creates no journal entries');
 for(const [n,role]of[[0,'anon'],[4,'authenticated'],[5,'authenticated'],[1,'service_role']]){await actor(n,role);await assert.rejects(()=>rpc('get'),/permission|aktive interne/);}
 await actor(1);let p=await rpc('get');assert.equal(p.revision,0);assert.deepEqual(p.completed,[]);
 await assert.rejects(()=>db.query('select * from private.la_crm_learning_v99'),/permission/);
 await assert.rejects(()=>db.query('select private.la_crm_learning_audit_v99()'),/permission/);
 p=await rpc('save',{course_version:1,revision:0,completed:['orientation'],welcome_dismissed:true,user_id:id(3),course_role:'advisor'});assert.equal(p.role,'admin');assert.equal(p.revision,1);assert.equal(p.welcome_dismissed,true);
 await assert.rejects(()=>rpc('save',{course_version:1,revision:0,completed:['process'],welcome_dismissed:true}),/anderen Ansicht/);
 await assert.rejects(()=>rpc('save',{course_version:99,revision:1,completed:['orientation'],welcome_dismissed:true}),/Kursstand|Kursfassung/);
 await assert.rejects(()=>rpc('save',{course_version:1,revision:1,completed:['fake'],welcome_dismissed:true}),/unbekanntes/);
 await assert.rejects(()=>rpc('save',{course_version:1,revision:1,completed:[{}],welcome_dismissed:true}),/unbekanntes/);
 await assert.rejects(()=>rpc('save',{course_version:1,revision:1,completed:[],welcome_dismissed:'true'}),/Kursstand|Kursfassung/);
 const same=await rpc('save',{course_version:1,revision:1,completed:['orientation'],welcome_dismissed:true});assert.equal(same.revision,1,'No-op writes do not create duplicate journal events');
 for(const [n,role]of[[1,'admin'],[2,'backoffice'],[3,'advisor']]){await actor(n);p=await rpc('get',{course_version:CRM_COURSE_VERSION});if(n!==1)assert.equal(p.revision,0,'Each user sees own progress');const completed=crmCourse(role).map(m=>m.id);p=await rpc('save',{course_version:CRM_COURSE_VERSION,revision:p.revision,completed,welcome_dismissed:true});assert.equal(p.completed.length,completed.length);assert.deepEqual((await rpc('get',{course_version:CRM_COURSE_VERSION})).completed,p.completed,'New session/device reads stored progress');}
 await actor(3);p=await rpc('get',{course_version:CRM_COURSE_VERSION});await assert.rejects(()=>rpc('save',{course_version:CRM_COURSE_VERSION,revision:p.revision,completed:['journal'],welcome_dismissed:false}),/nicht vorgesehenes/);
 p=await rpc('save',{course_version:CRM_COURSE_VERSION,revision:p.revision,completed:[],welcome_dismissed:false});assert.deepEqual(p.completed,[],'Own completion can be reopened');
 await audit("update profiles set role='backoffice' where id='00000000-0000-4000-8000-000000000003'");await audit("update staff_access set role='backoffice' where email='c@example.invalid'");await actor(3);assert.equal((await rpc('get',{course_version:CRM_COURSE_VERSION})).revision,0,'Role change opens a separate course');
 await audit("update staff_access set is_active=false where email='c@example.invalid'");await actor(3);await assert.rejects(()=>rpc('get',{course_version:CRM_COURSE_VERSION}),/aktive interne/);
 const logs=(await audit('select * from la_operations_log_v35')).rows;assert(logs.length>=5);assert(logs.every(x=>x.event_category==='staff'&&x.details===null&&x.actor_id&&x.event_label.startsWith('Persönlicher CRM-Lernstand')));assert(logs.some(x=>x.changed_fields.includes('completed')));
 await db.exec('alter table private.la_crm_learning_v99 add column practice_note text');await actor(1);await db.exec('reset role');await db.exec("update private.la_crm_learning_v99 set practice_note='private training detail' where user_id='00000000-0000-4000-8000-000000000001'");const last=(await db.query('select * from la_operations_log_v35')).rows.at(-1);assert(last.changed_fields.includes('practice_note'));assert(!JSON.stringify(last).includes('private training detail'),'Future fields log field names only');
});
