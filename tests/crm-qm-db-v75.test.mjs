import assert from 'node:assert/strict';import test from 'node:test';import {readFile} from 'node:fs/promises';import {createHash} from 'node:crypto';
import {fixture,actor,admin,customer,staff,modulePath,extract} from './helpers/lifecycle-db.mjs';
import {QM_CRITERIA,emptyCheck,checkFromJournal,buildQmRecord,qmJournalPayload,parseQmEntry} from '../app/crm-quality-model.mjs';
import {eventWorkspace} from '../app/operations-model.mjs';
const source=await readFile(new URL('../supabase/LoewenAss_V35_Betriebstagebuch.sql',import.meta.url),'utf8');
const password='QA-SYNTHETIC-ONLY',digest=createHash('sha256').update(password).digest('hex');
test('QM writes and linked follow-ups persist through existing protected journal with real actor and immutable evidence',{skip:!modulePath},async t=>{
 const db=await fixture(t);
 await db.exec("create schema extensions;create function extensions.digest(bytea,text) returns bytea language sql immutable as $$select case when $2='sha256' then sha256($1) else null end$$;");
 await db.exec(source.slice(source.indexOf('create table if not exists public.la_operations_log_v35'),source.indexOf('-- --------------------------------------------------------------------------\n-- 3. Sichere')).replace(/'[a-f0-9]{64}'/g,`'${digest}'`));
 await actor(db,admin);
 const draft=emptyCheck();Object.assign(draft,{reference:'QA-ONLY',scope:'Synthetic',evidence:'Testnachweis'});for(const [key]of QM_CRITERIA)draft.criteria[key]='In Ordnung';
 const first=buildQmRecord(draft),payload=qmJournalPayload(first,password);
 const insert=async data=>(await db.query('select la_add_operations_log_entry_v35($1,$2,$3,$4) as id',[data.p_password,data.p_category,data.p_title,data.p_details])).rows[0].id;
 const id=await insert(payload);
 const rows=(await db.query('select * from la_get_operations_log_v35($1)',[password])).rows;
 assert.equal(rows.length,1);const stored=parseQmEntry(rows[0]);assert.equal(stored.id,id);assert.equal(stored.clientId,first.clientId);assert.equal(rows[0].actor_id,admin);
 const follow=buildQmRecord({...draft,clientId:crypto.randomUUID(),followUpOf:id});await actor(db,staff);await insert(qmJournalPayload(follow,password));
 const final=(await db.query('select * from la_get_operations_log_v35($1)',[password])).rows;
 assert.equal(final.length,2);assert.equal(final.find(row=>row.actor_id===staff).actor_role,'backoffice');assert.ok(final.map(parseQmEntry).some(entry=>entry.followUpOf===id));
 await actor(db,customer);await assert.rejects(insert(payload),/Keine Berechtigung/);
 await db.exec('reset role');await assert.rejects(db.query('update la_operations_log_v35 set details=$1 where id=$2',['Changed',id]),/unveraenderbar/);
});
test('customer-app and CRM changes enter one journal, with linked manual review and no copied message contents',{skip:!modulePath},async t=>{
 const db=await fixture(t);
 await db.exec("create schema extensions;create function extensions.digest(bytea,text) returns bytea language sql immutable as $$select sha256($1)$$;create function auth.role() returns text language sql stable as $$select 'authenticated'::text$$;");
 await db.exec(source.slice(source.indexOf('create table if not exists public.la_operations_log_v35'),source.indexOf('-- --------------------------------------------------------------------------\n-- 3. Sichere')).replace(/'[a-f0-9]{64}'/g,`'${digest}'`));
 await db.exec(extract(source,'private.la_v35_capture_change')+' create trigger la_v35_audit_change after insert or update or delete on public.la_chat_messages_v30 for each row execute function private.la_v35_capture_change();');
 for(const [id,body]of [[customer,'Private synthetic customer text'],[staff,'Private synthetic CRM reply']]){
  await actor(db,id);await db.query('insert into la_chat_messages_v30(customer_id,body) values($1,$2)',[customer,body]);
 }
 await actor(db,admin);const rows=(await db.query('select * from la_get_operations_log_v35($1)',[password])).rows;
 assert.equal(rows.length,2);assert.deepEqual(new Set(rows.map(row=>eventWorkspace(row).key)),new Set(['customer','crm']));assert.ok(rows.every(row=>row.customer_id===customer&&row.details===null));assert.doesNotMatch(JSON.stringify(rows),/Private synthetic/);
 const draft=checkFromJournal(rows[0]);assert.throws(()=>buildQmRecord(draft));draft.evidence='Manuelle Prüfung im isolierten Test.';for(const [key]of QM_CRITERIA)draft.criteria[key]='In Ordnung';
 const payload=qmJournalPayload(buildQmRecord(draft),password);await db.query('select la_add_operations_log_entry_v35($1,$2,$3,$4)',[payload.p_password,payload.p_category,payload.p_title,payload.p_details]);
 const final=(await db.query('select * from la_get_operations_log_v35($1)',[password])).rows;const check=final.map(parseQmEntry).find(Boolean);assert.equal(final.length,3);assert.equal(check.sourceEvent.id,rows[0].id);assert.equal(check.reviewer,'Synthetic Test');
});
