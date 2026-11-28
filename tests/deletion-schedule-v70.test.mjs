import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {randomUUID} from 'node:crypto';
import {fixture,actor,customer,admin,staff,advisor,modulePath,requestDeletion} from './helpers/lifecycle-db.mjs';
import {deletionScheduleHint} from '../lib/deletion-schedule.mjs';
const migration=await readFile(new URL('../supabase/migrations/20261016092609_deletion_schedule_display_v70.sql',import.meta.url),'utf8');
test('schedule hint: German time, no guessed date, pending/blocked/overdue and read failures',()=>{
 assert.match(deletionScheduleHint({due_at:'2026-10-17T09:24:00Z',scheduled:true},{now:0}),/17\.10\.2026, 11:24 Uhr/);
 assert.match(deletionScheduleHint({due_at:'2026-12-17T09:24:00Z',scheduled:true},{now:0}),/17\.12\.2026, 10:24 Uhr/);
 assert.match(deletionScheduleHint({due_at:null,scheduled:true}),/beginnt mit Versand/);
 assert.match(deletionScheduleHint({due_at:null,scheduled:false}),/noch nicht beauftragt/);
 assert.match(deletionScheduleHint({due_at:'2026-10-17T09:24:00Z',close_state:'blocked'}),/angehalten/);
 assert.match(deletionScheduleHint({due_at:'2026-10-17T09:24:00Z'},{now:Date.parse('2026-10-18')}),/Bearbeitung noch ausstehend/);
 assert.match(deletionScheduleHint(null,{failed:true}),/nicht geladen/);
 assert.match(deletionScheduleHint(null,{loading:true}),/wird geladen/);
});
test('scheduling RPC: current staff only, safe fields, no deadline before notice, latest bundle, no closed requests',{skip:!modulePath},async t=>{
 const db=await fixture(t);
 await db.exec(`create table public.la_offboarding_v47(id uuid primary key,request_id uuid,created_at timestamptz,close_requested_at timestamptz,close_notice_mail_at timestamptz,close_due_at timestamptz,close_state text);revoke all on public.la_offboarding_v47 from public,anon,authenticated;`);
 await db.exec(migration);
 await actor(db,customer);const r=await requestDeletion(db);
 for(const id of [customer,advisor]){await actor(db,id);await assert.rejects(db.query('select * from la_deletion_schedules_v70()'),/actor_not_authorized/);}
 await db.exec('reset role;set role anon');await assert.rejects(db.query('select * from public.la_deletion_schedules_v70()'),/permission denied/);
 await db.exec('reset role');const bundle=randomUUID();await db.query("insert into la_offboarding_v47 values($1,$2,now(),now(),null,'2026-10-17T09:24:00Z','pending_notice')",[bundle,r.id]);
 for(const id of [admin,staff]){await actor(db,id);const row=(await db.query('select * from la_deletion_schedules_v70()')).rows[0];assert.equal(row.due_at,null);assert.equal(row.scheduled,true);assert.deepEqual(Object.keys(row).sort(),['close_state','due_at','request_id','scheduled']);await assert.rejects(db.query('select * from la_offboarding_v47'),/permission denied/);}
 await db.exec('reset role');await db.query('update la_offboarding_v47 set close_notice_mail_at=now() where id=$1',[bundle]);
 await actor(db,staff);assert.equal(new Date((await db.query('select * from la_deletion_schedules_v70()')).rows[0].due_at).toISOString(),'2026-10-17T09:24:00.000Z');
 await db.exec('reset role');await db.query("insert into la_offboarding_v47 values($1,$2,now()+interval '1 second',null,null,null,null)",[randomUUID(),r.id]);
 await actor(db,staff);assert.equal((await db.query('select * from la_deletion_schedules_v70()')).rows[0].scheduled,false);
 await db.exec('reset role');await db.query('update profiles set is_active=false where id=$1',[staff]);await actor(db,staff);await assert.rejects(db.query('select * from la_deletion_schedules_v70()'),/actor_not_authorized/);
 await db.exec('reset role');await db.query("update la_deletion_requests_v17 set status='cancelled' where id=$1",[r.id]);await actor(db,admin);assert.equal((await db.query('select * from la_deletion_schedules_v70()')).rows.length,0);
});
