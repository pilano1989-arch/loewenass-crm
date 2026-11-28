import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile,readdir} from 'node:fs/promises';
import {dirname} from 'node:path';
import {pathToFileURL} from 'node:url';
const modulePath=process.env.LOEWENASS_PGLITE_MODULE;
const {PGlite}=modulePath?await import(pathToFileURL(modulePath).href):{};
const {pgcrypto}=modulePath?await import(pathToFileURL(dirname(modulePath)+'/contrib/pgcrypto.js').href):{};
const dir=new URL('../supabase/migrations/',import.meta.url),names=await readdir(dir);
const read=suffix=>readFile(new URL(names.find(name=>name.endsWith(suffix)),dir),'utf8');
const [restMigration,workdesk,pinMigration]=await Promise.all([read('_crm_personal_pin_rest_v80.sql'),read('_team_customer_access_and_workdesk_v132.sql'),read('_journal_admin_pin_v182.sql')]);
const audit=await readFile(new URL('../supabase/LoewenAss_V35_Betriebstagebuch.sql',import.meta.url),'utf8');
const uid={admin:'10000000-0000-4000-8000-000000000002',backoffice:'10000000-0000-4000-8000-000000000003'};
const sid={admin:'20000000-0000-4000-8000-000000000002',backoffice:'20000000-0000-4000-8000-000000000003'};

test('V182 source no longer contains a fixed journal password hash',async()=>{
 assert.doesNotMatch(pinMigration,/[a-f0-9]{64}/);
 const ui=await readFile(new URL('../app/operations-log.tsx',import.meta.url),'utf8');
 assert.match(ui,/Persönliche CRM-PIN/);assert.doesNotMatch(ui,/Das Passwort ist nicht korrekt/);
});

test('real PostgreSQL: journal only for an admin with an unlocked CRM session and the personal PIN, with shared lockout',{skip:!modulePath},async t=>{
 const db=new PGlite({extensions:{pgcrypto}});t.after(()=>db.close());
 await db.exec(`create role authenticated;create role anon;create schema private;create schema auth;create schema extensions;create extension pgcrypto with schema extensions;
 create table profiles(id uuid primary key,role text,is_active boolean,email text,full_name text);
 create table auth.sessions(id uuid primary key,user_id uuid,created_at timestamptz not null default clock_timestamp(),not_after timestamptz);
 create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('test.uid',true),'')::uuid$$;
 create function auth.jwt() returns jsonb language sql stable as $$select current_setting('test.claims',true)::jsonb$$;
 create function private.is_staff() returns boolean language sql security definer set search_path='' as $$select coalesce((select is_active and role in ('admin','backoffice') from public.profiles where id=auth.uid()),false)$$;
 grant usage on schema auth,private,public to authenticated,anon;`);
 for(const role of Object.keys(uid)){await db.query("insert into profiles values($1,$2,true,$3,'Synthetic Test')",[uid[role],role,role+'@example.test']);await db.query('insert into auth.sessions(id,user_id) values($1,$2)',[sid[role],uid[role]]);}
 await db.exec(audit.slice(audit.indexOf('create table if not exists public.la_operations_log_v35'),audit.indexOf('-- 2. Serverseitiger')));
 await db.exec(restMigration);
 await db.exec(workdesk.slice(0,workdesk.indexOf('CREATE FUNCTION private.la_team_advisor_access_v132')));
 await db.exec(pinMigration);
 const actor=async role=>{await db.exec('reset role');await db.query("select set_config('test.uid',$1,false),set_config('test.claims',$2,false)",[uid[role],JSON.stringify({session_id:sid[role],amr:[{method:'password',timestamp:Math.floor(Date.now()/1000)}]})]);await db.exec('set role authenticated');};
 const rest=async(action,pin=null)=>(await db.query('select public.la_crm_rest_v80($1,$2) as r',[action,pin])).rows[0].r;
 const verify=async pin=>(await db.query('select public.la_verify_operations_log_password_v35($1) as ok',[pin])).rows[0].ok;
 const list=async pin=>(await db.query('select * from public.la_get_operations_log_v35($1)',[pin])).rows;
 const add=async pin=>(await db.query("select public.la_add_operations_log_entry_v35($1,'technik','Synthetischer Eintrag') as id",[pin])).rows[0].id;

 await actor('backoffice');assert.equal((await rest('set_pin','2468')).ok,true);
 await assert.rejects(verify('2468'),/Administratoren/,'backoffice never gets the journal');
 await assert.rejects(list('2468'),/Administratoren/);

 await actor('admin');
 await assert.rejects(verify('8642'),/CRM zuerst/,'admin without an unlocked CRM session is refused');
 assert.equal((await rest('set_pin','8642')).ok,true);
 assert.equal(await verify('8642'),true);
 assert.equal(await verify('0000'),false);
 assert.deepEqual(await list('0000'),[],'wrong PIN returns no rows');
 assert.equal(await add('0000'),null,'wrong PIN writes nothing');
 assert.ok((await list('8642')).length>0);
 assert.ok(await add('8642'));
 assert.equal(await verify('8642'),true,'a correct PIN resets the failure counter');
 for(let i=0;i<5;i++)assert.equal(await verify('1111'),false);
 assert.equal(await verify('8642'),false,'five failures lock the correct PIN as well');
 assert.equal((await rest('verify_pin','8642')).reason,'rate_limited','the lockout is shared with the CRM PIN');
 await db.exec('reset role');await db.query("update private.la_crm_pin_v80 set blocked_until=clock_timestamp()-interval '1 second' where user_id=$1",[uid.admin]);
 await actor('admin');assert.equal(await verify('8642'),true,'access returns after the lockout');
 await rest('lock');await assert.rejects(verify('8642'),/CRM zuerst/,'CRM rest mode also closes the journal');

 await db.exec('reset role;set role anon');
 await assert.rejects(db.query("select public.la_verify_operations_log_password_v35('8642')"),/permission denied/);
 await assert.rejects(db.query("select private.la_journal_pin_ok_v182('8642')"),/permission denied/);
 await db.exec('reset role');
 const events=(await db.query('select event_type,details from la_operations_log_v35')).rows;
 assert.ok(events.some(e=>e.event_type==='crm_pin_rate_limited'));
 assert.doesNotMatch(JSON.stringify(events),/8642|2468|1111/);
});
