import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import {setupManagementDb} from './helpers/management-db.mjs';
import {templateFor} from '../app/crm-workflow-model.mjs';

const modulePath=process.env.LOEWENASS_PGLITE_MODULE;
const changes=[
 {stage:'strategy',filename:'20261123102857_strategy_followup_check_v169.sql',newLabel:'Folgetermin vereinbart'},
 {stage:'preparation',filename:'20261123111120_preparation_measures_v170.sql',newLabel:'Termin fürs Konzeptgespräch vereinbart'},
];

for(const {stage,filename,newLabel} of changes){
 const sql=await fs.readFile(new URL('../supabase/migrations/'+filename,import.meta.url),'utf8');
 const label=t=>t.steps.find(s=>s.id===stage).checks.find(c=>c.id==='c3').label;

 test(stage+' appointment correction preserves recorded work',{skip:!modulePath},async t=>{
 const {db,actor,wf}=await setupManagementDb(t,modulePath);
 const ids=Array.from({length:8},(_,i)=>'a1000000-0000-4000-8000-'+String(i+1).padStart(12,'0'));
 await actor(1);
 for(const id of ids)await wf('create',{id,kind:'customer',title:'Synthetic consultation',person_name:'Synthetic contact'});
 await db.exec('reset role');
 const patch=async(id,step)=>db.query('update private.la_workflow_cases_v91 set steps=$2::jsonb where id=$1',[id,JSON.stringify({[stage]:step})]);
 await patch(ids[0],{status:'open',checks:{c1:true,c2:true,c3:false},notes:'Existing result'});
 await patch(ids[1],{status:'done',checks:{c3:true},completed_at:'2026-01-01T10:00:00Z'});
 await patch(ids[2],{status:'working',checks:{c3:true}});
 await patch(ids[3],{status:'working',measures:{c3:{status:'na',reason:'Recorded exception'}}});
 await db.query("update private.la_workflow_cases_v91 set lifecycle='closed' where id=$1",[ids[4]]);
 const custom=structuredClone((await db.query('select template from private.la_workflow_cases_v91 where id=$1',[ids[5]])).rows[0].template);
 custom.steps.find(s=>s.id===stage).checks.find(c=>c.id==='c3').label='Custom measure';
 await db.query('update private.la_workflow_cases_v91 set template=$2::jsonb where id=$1',[ids[5],JSON.stringify(custom)]);
 await db.query("update private.la_workflow_cases_v91 set case_type='claim' where id=$1",[ids[6]]);
 await patch(ids[7],{status:'working',completed_at:'2026-01-01T10:00:00Z',checks:{c3:false}});
 const rows=async()=>(await db.query('select * from private.la_workflow_cases_v91 order by id')).rows;
 const before=await rows(),settings=(await db.query('select * from private.la_workflow_settings_v91')).rows[0];
 await db.query("select set_config('request.jwt.claim.sub','',false)");
 await db.exec(sql);
 const after=await rows(),changed=(await db.query('select * from private.la_workflow_settings_v91')).rows[0];
 await t.test('central template and client fallback agree; links and unrelated modules remain intact',()=>{
  assert.equal(label(changed.templates.customer),newLabel);
  assert.equal(label(templateFor('customer')),newLabel);
  assert.equal(changed.revision,settings.revision+1);
  assert.equal(changed.calendly_url,settings.calendly_url);
  assert.equal(changed.provenexpert_url,settings.provenexpert_url);
  assert.deepEqual(changed.templates.onboarding,settings.templates.onboarding);
  const expected=structuredClone(settings.templates.customer);expected.version=changed.revision;
  expected.steps.find(s=>s.id===stage).checks.find(c=>c.id==='c3').label=newLabel;
  assert.deepEqual(changed.templates.customer,expected);
 });
 await t.test('an open unmarked case keeps answers and identity while invalidating stale edits',()=>{
  assert.equal(label(after[0].template),newLabel);
  assert.equal(after[0].revision,before[0].revision+1);
  assert.deepEqual(after[0].steps,before[0].steps);
  assert.equal(after[0].owner_email,before[0].owner_email);
  assert.equal(after[0].template.version,before[0].template.version+1);
 });
 await t.test('completed, checked, waived, closed, custom, claim and previously completed records are unchanged',()=>{
  for(let i=1;i<after.length;i++)assert.deepEqual(after[i],before[i]);
 });
 await t.test('reapplying the correction does not revise records again',async()=>{
  await db.exec(sql);assert.deepEqual(await rows(),after);
  assert.deepEqual((await db.query('select * from private.la_workflow_settings_v91')).rows[0],changed);
 });
 await t.test('new cases receive the corrected central template',async()=>{
  await actor(1);const id='a1000000-0000-4000-8000-000000000009';
  await wf('create',{id,kind:'customer',title:'New consultation',person_name:'New synthetic contact'});
  assert.equal(label((await wf('get',{id})).case.template),newLabel);
 });
});
}
