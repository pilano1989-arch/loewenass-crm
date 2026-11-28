import assert from 'node:assert/strict';
import test from 'node:test';
import {readFile,readdir} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {fixture,actor,customer,other,admin,staff,advisor,modulePath,extract} from './helpers/lifecycle-db.mjs';
const opts={skip:!modulePath};

test('chat threads, previews and unread totals remain scoped to customer/advisor assignment',opts,async t=>{
 const db=await fixture(t);await actor(db,staff);
 for(const id of [customer,other])await db.query('insert into la_chat_messages_v30(customer_id,body) values($1,$2)',[id,id===customer?'Visible QA':'Foreign QA']);
 await db.exec('reset role');await db.query("insert into la_system_notifications_v30(customer_id,event_key,event_label,entity_type) values($1,'qa','INTERNAL QA','qa')",[customer]);
 await actor(db,customer);const rows=(await db.query('select * from la_chat_threads_v30()')).rows;assert.equal(rows.length,1);assert.equal(rows[0].customer_id,customer);assert.equal(rows[0].last_preview,'Visible QA');assert.equal(Number(rows[0].unread_count),1);
 assert.equal(Number((await db.query('select la_chat_unread_total_v30() as n')).rows[0].n),1);
 await actor(db,advisor);assert.deepEqual((await db.query('select customer_id from la_chat_threads_v30()')).rows.map(r=>r.customer_id),[customer]);
 await db.exec('reset role');await db.exec('delete from la_customer_advisors_v28');await actor(db,advisor);assert.equal((await db.query('select * from la_chat_threads_v30()')).rows.length,0);
});
test('read marker rejects foreign IDs and counts only messages after reading',opts,async t=>{
 const db=await fixture(t);await actor(db,staff);await db.query("insert into la_chat_messages_v30(customer_id,body) values($1,'QA')",[customer]);
 await actor(db,customer);await assert.rejects(db.query('select la_mark_chat_read_v30($1)',[other]),/Keine Berechtigung/);await db.query('select la_mark_chat_read_v30($1)',[customer]);
 assert.equal(Number((await db.query('select la_chat_unread_total_v30() as n')).rows[0].n),0);
 await assert.rejects(db.exec('select * from la_chat_reads_v30'),/permission denied/);
 await actor(db,staff);await db.query("insert into la_chat_messages_v30(customer_id,body) values($1,'QA new')",[customer]);await actor(db,customer);
 assert.equal(Number((await db.query('select la_chat_unread_total_v30() as n')).rows[0].n),1);
});
test('inactive sessions and anonymous calls cannot use chat RPCs',opts,async t=>{
 const db=await fixture(t);await db.query('update profiles set is_active=false where id=$1',[customer]);await actor(db,customer);
 assert.equal((await db.query('select * from la_chat_threads_v30()')).rows.length,0);await assert.rejects(db.query('select la_mark_chat_read_v30($1)',[customer]),/Keine Berechtigung/);
 await actor(db,'','anon');await assert.rejects(db.exec('select * from la_chat_threads_v30()'),/permission denied/);
});
test('advisor lookup returns only own active assigned contact',opts,async t=>{
 const db=await fixture(t);await actor(db,customer);assert.equal((await db.query('select * from la_my_advisor_v28()')).rows[0].email,'advisor@example.test');
 await actor(db,other);assert.equal((await db.query('select * from la_my_advisor_v28()')).rows.length,0);
 await db.exec('reset role');await db.exec('update staff_access set is_active=false');await actor(db,customer);assert.equal((await db.query('select * from la_my_advisor_v28()')).rows.length,0);
});
test('auth status RPC protects authentication metadata and represents missing accounts',opts,async t=>{
 const db=await fixture(t);
 for(const id of [customer,other,advisor]){await actor(db,id);await assert.rejects(db.query('select * from la_admin_auth_status_v26($1)',[customer]),/Keine Berechtigung/);}
 await actor(db,staff);assert.equal((await db.query('select * from la_admin_auth_status_v26($1)',[customer])).rows[0].email_confirmed,true);assert.equal((await db.query('select * from la_admin_auth_status_v26($1)',[other])).rows[0].account_exists,false);
 await db.exec('reset role');await db.query('update profiles set is_active=false where id=$1',[staff]);await actor(db,staff);await assert.rejects(db.query('select * from la_admin_auth_status_v26($1)',[customer]),/Keine Berechtigung/);
});

const source=await readFile(new URL('../supabase/LoewenAss_V35_Betriebstagebuch.sql',import.meta.url),'utf8');
const password='QA-ONLY-SYNTHETIC-PASSWORD';
const digest=createHash('sha256').update(password).digest('hex');
const signatures=['la_verify_operations_log_password_v35(text)','la_get_operations_log_v35(text,integer,integer)','la_add_operations_log_entry_v35(text,text,text,text)','la_record_client_activity_v35(text,text)'];
async function journal(t){
 const db=await fixture(t);
 // PGlite lacks pgcrypto; use PostgreSQL's native SHA256 for this algorithm only.
 // Production verifier is otherwise unchanged; replace its stored digest with a synthetic one.
 await db.exec("create schema extensions;create function extensions.digest(bytea,text) returns bytea language sql immutable as $$select case when $2='sha256' then sha256($1) else null end$$;");
 await db.exec(source.slice(source.indexOf('create table if not exists public.la_operations_log_v35'),source.indexOf('-- --------------------------------------------------------------------------\n-- 3. Sichere')).replace(/'[a-f0-9]{64}'/g,`'${digest}'`));
 await db.exec(extract(source,'public.la_record_client_activity_v35'));
 for(const sig of signatures)await db.exec(`revoke all on function public.${sig} from public,anon;grant execute on function public.${sig} to authenticated;`);
 return db;
}
test('journal denies anon/customer/advisor and requires correct extra password for staff',opts,async t=>{
 const db=await journal(t);
 for(const id of [customer,advisor]){await actor(db,id);await assert.rejects(db.query('select * from la_get_operations_log_v35($1)',[password]),/Keine Berechtigung/);}
 await actor(db,admin);for(const p of [null,'wrong'])await assert.rejects(db.query('select * from la_get_operations_log_v35($1)',[p]),/nicht korrekt/);
 assert.equal((await db.query('select * from la_get_operations_log_v35($1)',[password])).rows.length,0);
 await actor(db,'','anon');await assert.rejects(db.query('select la_verify_operations_log_password_v35($1)',[password]),/permission denied/);
});
test('journal manual writes validate input, record true actor and remain immutable',opts,async t=>{
 const db=await journal(t);await actor(db,admin);
 await db.query("select la_add_operations_log_entry_v35($1,'technik','QA entry','Synthetic only')",[password]);
 const rows=(await db.query('select * from la_get_operations_log_v35($1)',[password])).rows;assert.equal(rows.length,1);assert.equal(rows[0].actor_id,admin);assert.equal(rows[0].actor_role,'admin');
 await assert.rejects(db.query("select la_add_operations_log_entry_v35($1,'bad','QA entry',null)",[password]),/Ungueltiger Bereich/);
 await assert.rejects(db.query("select la_add_operations_log_entry_v35($1,'technik','X',null)",[password]),/Ueberschrift/);
 await assert.rejects(db.exec('select * from la_operations_log_v35'),/permission denied/);
 await db.exec('reset role');await assert.rejects(db.exec("update la_operations_log_v35 set event_label='Changed'"),/unveraenderbar/);await assert.rejects(db.exec('delete from la_operations_log_v35'),/unveraenderbar/);
});
test('client activity derives actor, rejects arbitrary event names and inactive users',opts,async t=>{
 const db=await journal(t);await actor(db,customer);await db.exec("select la_record_client_activity_v35('app_installed','FORGED')");
 await assert.rejects(db.exec("select la_record_client_activity_v35('made_up','x')"),/Nicht erlaubter/);
 await db.exec('reset role');const row=(await db.query('select actor_id,customer_id,subject_id from la_operations_log_v35')).rows[0];assert.deepEqual(row,{actor_id:customer,customer_id:customer,subject_id:null});
 await db.query('update profiles set is_active=false where id=$1',[customer]);await actor(db,customer);await assert.rejects(db.exec("select la_record_client_activity_v35('app_installed',null)"),/Aktiver Zugang/);
});

test('V46 migration is repeatable and removes explicit anonymous journal grants',opts,async t=>{
 const db=await journal(t);
 const dir=new URL('../supabase/migrations/',import.meta.url);
 const file=(await readdir(dir)).find(name=>name.endsWith('_validate_lifecycle_consent_v46.sql'));
 assert.ok(file);const migration=await readFile(new URL(file,dir),'utf8');
 for(const sig of signatures)await db.exec(`grant execute on function public.${sig} to anon;`);
 await db.exec(migration);await db.exec(migration);
 for(const sig of signatures){const row=(await db.query("select has_function_privilege('anon',$1,'execute') as anonymous,has_function_privilege('authenticated',$1,'execute') as signed_in",['public.'+sig])).rows[0];assert.deepEqual(row,{anonymous:false,signed_in:true});}
 await actor(db,customer);await assert.rejects(db.exec("select la_request_deletion_v17('app_only',null,false)"),/confirmation_required/);
});
