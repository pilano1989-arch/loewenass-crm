import assert from 'node:assert/strict';
import test from 'node:test';
import {fixture,actor,customer,other,admin,staff,advisor,template,mandate,modulePath,signedMandate,requestDeletion,referral} from './helpers/lifecycle-db.mjs';
const opts={skip:!modulePath};

test('deletion requires explicit consent, request type and mandate confirmation',opts,async t=>{
 const db=await fixture(t);await actor(db,customer);
 for(const args of [['app_only',false,false],['app_only',null,false],['app_and_mandate',true,null],['app_and_mandate',true,false],[null,true,false],['invalid',true,false]])await assert.rejects(requestDeletion(db,...args),/confirmation_required|invalid_request_type/);
 assert.equal((await db.query('select count(*)::int as n from la_deletion_requests_v17')).rows[0].n,0);
});
test('deletion supports cancellation and resubmission but rejects duplicate and foreign requests',opts,async t=>{
 const db=await fixture(t);await actor(db,customer);const r=await requestDeletion(db);
 await assert.rejects(requestDeletion(db),/open_request_exists/);
 await actor(db,other);assert.equal((await db.query('select id from la_deletion_requests_v17')).rows.length,0);
 await assert.rejects(db.query('select la_cancel_deletion_v17($1)',[r.id]),/request_not_cancellable/);
 await actor(db,customer);await db.query('select la_cancel_deletion_v17($1)',[r.id]);assert.notEqual((await requestDeletion(db)).id,r.id);
});
test('inactive customer cannot withdraw an existing deletion request',opts,async t=>{
 const db=await fixture(t);await actor(db,customer);const r=await requestDeletion(db);await db.exec('reset role');await db.query('update profiles set is_active=false where id=$1',[customer]);await actor(db,customer);
 await assert.rejects(db.query('select la_cancel_deletion_v17($1)',[r.id]),/customer_not_authorized/);
});
test('deletion review rejects null, invalid decisions and customer/advisor callers',opts,async t=>{
 const db=await fixture(t);await actor(db,customer);const r=await requestDeletion(db);
 for(const id of [customer,other,advisor]){await actor(db,id);await assert.rejects(db.query('select la_review_deletion_v17($1,$2,null)',[r.id,'approve']),/actor_not_authorized/);}
 await actor(db,admin);for(const decision of [null,'invalid'])await assert.rejects(db.query('select la_review_deletion_v17($1,$2,null)',[r.id,decision]),/invalid_decision/);
 assert.equal((await db.query('select status from la_deletion_requests_v17')).rows[0].status,'requested');
});
test('approval starts 24 hours, app-only preserves mandate, second decision rejected',opts,async t=>{
 const db=await fixture(t);await signedMandate(db);await actor(db,customer);const r=await requestDeletion(db);await actor(db,staff);
 await db.query("select la_review_deletion_v17($1,'approve',null)",[r.id]);
 const row=(await db.query('select extract(epoch from (deletion_due_at-reviewed_at))::int as seconds from la_deletion_requests_v17')).rows[0];assert.equal(row.seconds,86400);
 assert.equal((await db.query('select status from mandates')).rows[0].status,'signed');
 await assert.rejects(db.query("select la_review_deletion_v17($1,'decline',null)",[r.id]),/request_not_reviewable/);
 assert.equal((await db.query('select la_run_due_deletions_v17() as r')).rows[0].r.processed,0);
});
test('combined cancellation revokes signed mandate and writes one audit event',opts,async t=>{
 const db=await fixture(t);await signedMandate(db);await actor(db,customer);const r=await requestDeletion(db,'app_and_mandate',true,true);await actor(db,admin);
 await db.query("select la_review_deletion_v17($1,'approve',null)",[r.id]);
 assert.equal((await db.query('select status from mandates')).rows[0].status,'revoked');assert.equal((await db.query('select count(*)::int as n from mandate_audit_events')).rows[0].n,1);
});
test('decline keeps account active and permits a new request',opts,async t=>{
 const db=await fixture(t);await actor(db,customer);const r=await requestDeletion(db);await actor(db,admin);await db.query("select la_review_deletion_v17($1,'decline','Test only')",[r.id]);
 await actor(db,customer);assert.notEqual((await requestDeletion(db)).id,r.id);
});
test('due processing archives and deactivates once; does not erase profile or auth account',opts,async t=>{
 const db=await fixture(t);await actor(db,customer);const r=await requestDeletion(db);await actor(db,admin);await db.query("select la_review_deletion_v17($1,'approve',null)",[r.id]);
 await db.exec('reset role');await db.query("update la_deletion_requests_v17 set deletion_due_at=now()-interval '1 second' where id=$1",[r.id]);await actor(db,staff);
 assert.equal((await db.query('select la_run_due_deletions_v17() as r')).rows[0].r.processed,1);
 assert.equal((await db.query('select la_run_due_deletions_v17() as r')).rows[0].r.processed,0);
 assert.equal((await db.query('select count(*)::int as n from la_deletion_archives_v17')).rows[0].n,1);
 assert.equal((await db.query('select is_active from profiles where id=$1',[customer])).rows[0].is_active,false);
 await db.exec('reset role');assert.equal((await db.query('select id from auth.users where id=$1',[customer])).rows.length,1);
 await actor(db,other);assert.equal((await db.query('select id from la_deletion_archives_v17')).rows.length,0);
});
test('deletion processor is denied to browser roles; wrapper checks active staff',opts,async t=>{
 const db=await fixture(t);for(const id of [customer,advisor]){await actor(db,id);await assert.rejects(db.query('select la_process_due_deletions_v17()'),/permission denied/);await assert.rejects(db.query('select la_run_due_deletions_v17()'),/actor_not_authorized/);}
 await actor(db,'','anon');await assert.rejects(db.query("select la_request_deletion_v17('app_only',true,false)"),/permission denied/);
});
test('failed processing rolls back archive and preserves profile, recording failure',opts,async t=>{
 const db=await fixture(t);await actor(db,customer);const r=await requestDeletion(db);await actor(db,admin);await db.query("select la_review_deletion_v17($1,'approve',null)",[r.id]);
 await db.exec('reset role');await db.query("update la_deletion_requests_v17 set deletion_due_at=now()-interval '1 second' where id=$1",[r.id]);
 await db.exec("create function private.qa_fail() returns trigger language plpgsql as $$begin raise exception 'QA synthetic failure';end;$$; create trigger qa_fail before update on profiles for each row execute function private.qa_fail();");
 await actor(db,admin);assert.equal((await db.query('select la_run_due_deletions_v17() as r')).rows[0].r.processed,0);
 assert.equal((await db.query('select status from la_deletion_requests_v17')).rows[0].status,'failed');assert.equal((await db.query('select id from la_deletion_archives_v17')).rows.length,0);assert.equal((await db.query('select is_active from profiles where id=$1',[customer])).rows[0].is_active,true);
});
test('mandate rejects incomplete signature and customer writes; signed proof is immutable',opts,async t=>{
 const db=await fixture(t);await actor(db,admin);
 await assert.rejects(db.query("insert into mandates(customer_id,template_id,status,customer_name_snapshot,customer_email_snapshot) values($1,$2,'signed','QA','qa@example.test')",[customer,template]),/signed_mandate_is_complete/);
 await signedMandate(db);await assert.rejects(db.query("update mandates set customer_name_snapshot='Changed' where id=$1",[mandate]),/nicht mehr/);
 await actor(db,customer);assert.equal((await db.query('select id from mandates')).rows.length,1);
 await assert.rejects(db.query("insert into mandates(customer_id,template_id,customer_name_snapshot,customer_email_snapshot) values($1,$2,'QA','qa@example.test')",[customer,template]),/row-level security/);
 await actor(db,other);assert.equal((await db.query('select id from mandates')).rows.length,0);
 await actor(db,advisor);assert.equal((await db.query('select id from mandates')).rows.length,0);
});
test('mandate allows only revocation without changing evidence; revoked record stays immutable',opts,async t=>{
 const db=await fixture(t);await signedMandate(db);await actor(db,admin);
 await assert.rejects(db.exec("update mandates set status='revoked',revoked_at=now(),evidence_sha256=repeat('c',64)"),/nicht mehr/);
 await db.exec("update mandates set status='revoked',revoked_at=now()");await assert.rejects(db.exec("update mandates set status='signed'"),/nicht mehr/);
 await assert.rejects(db.exec('delete from mandates'),/permission denied/);
});
test('public referral requires explicit consent and a valid reachable contact',opts,async t=>{
 const db=await fixture(t);await actor(db,'','anon');
 for(const args of [{consent:false},{consent:null},{code:'INVALID'},{first:'X'},{email:'',phone:''},{method:null},{method:'bad'},{email:'not-an-email'},{email:'',phone:'123',method:'email'}])await assert.rejects(referral(db,args),/consent_required|invalid_referral_code|invalid_first_name|contact_required|invalid_contact_method|invalid_email/);
 await db.exec('reset role');assert.equal((await db.query('select count(*)::int as n from referrals')).rows[0].n,0);
});
test('public referral writes atomically but never exposes contacts to customers or anonymous callers',opts,async t=>{
 const db=await fixture(t);await actor(db,'','anon');await referral(db);
 await assert.rejects(db.query('select * from referral_contacts'),/permission denied/);
 await actor(db,customer);assert.equal((await db.query('select id from referrals')).rows.length,1);assert.equal((await db.query('select referral_id from referral_contacts')).rows.length,0);
 await actor(db,other);assert.equal((await db.query('select id from referrals')).rows.length,0);
 await actor(db,staff);assert.equal((await db.query('select referral_id from referral_contacts')).rows.length,1);
});
test('referral repeat does not create another lead; daily limit prevents a sixth distinct contact',opts,async t=>{
 const db=await fixture(t);await actor(db,'','anon');const first=await referral(db);assert.equal(await referral(db),first);
 for(let i=1;i<5;i++)await referral(db,{email:`lead${i}@example.test`});await assert.rejects(referral(db,{email:'six@example.test'}),/rate_limit/);
});
test('reward milestone is earned once only after staff confirmation',opts,async t=>{
 const db=await fixture(t);await actor(db,'','anon');const id=await referral(db);await actor(db,customer);
 assert.equal((await db.query('select id from referral_reward_claims')).rows.length,0);assert.equal((await db.query("update referrals set status='customer' returning id")).rows.length,0);
 await actor(db,admin);await db.query("update referrals set status='customer' where id=$1",[id]);await db.query("update referrals set status='customer' where id=$1",[id]);assert.equal((await db.query('select id from referral_reward_claims')).rows.length,1);
});
