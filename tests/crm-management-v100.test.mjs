import test from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs/promises';
import {setupManagementDb} from './helpers/management-db.mjs';import {derivedStepStatus} from '../app/crm-process-status.mjs';
const modulePath=process.env.LOEWENASS_PGLITE_MODULE;
test('Process status follows actual measures, justified exceptions and real contact outcomes',()=>{
 const def={checks:[{id:'c1'},{id:'c2'}]},c={kind:'customer',case_type:'consultation',next_action:'Call',due_at:'2026-11-30'};
 assert.equal(derivedStepStatus(c,{checks:{c1:true,c2:true}},def,'strategy'), 'done');
 assert.equal(derivedStepStatus(c,{measures:{c1:{status:'done'},c2:{status:'na',reason:''}}},def,'strategy'),'working');
 assert.equal(derivedStepStatus(c,{measures:{c1:{status:'done'},c2:{status:'na',reason:'Not applicable'}}},def,'strategy'),'done');
 assert.equal(derivedStepStatus(c,{checks:{c1:true,c2:true}},def,'feedback',null),'working');
 assert.equal(derivedStepStatus(c,{checks:{c1:true,c2:true},outcome:'appointment'},def,'qualify'),'working');
 assert.equal(derivedStepStatus(c,{outcome:'no_appointment',reason_code:'Not reached',notes:'Outcome documented'},def,'qualify'),'done');
 assert.equal(derivedStepStatus(c,{status:'na',reason:'Justified'},def,'strategy'),'na');
 assert.equal(derivedStepStatus({...c,kind:'onboarding'},{status:'working',checks:{c1:true,c2:true}},def,'day3'),'working','Practical onboarding approval is never inferred from checkmarks');
});

test('Management controls enforce evidence, responsibility, document releases and case boundaries',{skip:!modulePath},async t=>{
 const {db,actor,rpc,wf,audit,id,itemId,management:m}=await setupManagementDb(t,modulePath);
 const today=(await db.query("select (now() at time zone 'Europe/Berlin')::date::text d")).rows[0].d;
 const uid=n=>`00000000-0000-4000-8000-${String(n).padStart(12,'0')}`;
 const count=async table=>(await audit('select count(*)::integer n from '+table)).rows[0].n;
 const catalog=JSON.parse(await fs.readFile(new URL('../data/iso9001-register-v100.json',import.meta.url),'utf8'));
 await t.test('All 52 historic points start open and reads create no release or review evidence',async()=>{
  await actor(1);const points=await m('iso_list');assert.equal(points.length,52);assert.deepEqual(points.map(p=>p.id),catalog.points.map(p=>p.id));assert(points.every(p=>p.review.status==='open'&&p.review.revision===0));assert.equal(await count('private.la_iso_reviews_v100'),0);assert.equal(await count('public.la_operations_log_v35'),0);
  for(const [n,role]of[[0,'anon'],[4,'authenticated'],[6,'authenticated']]){await actor(n,role);await assert.rejects(()=>m('iso_list'),/permission|Kein Zugriff/);}
  await actor(3);await assert.rejects(()=>m('iso_list'),/vorbehalten/);await assert.rejects(()=>db.query('select private.la_iso_catalog_v100()'),/permission/);await assert.rejects(()=>db.query('select * from private.la_iso_reviews_v100'),/permission/);
 });
 let action;
 await t.test('A checkbox needs evidence; new work reopens a previously verified point',async()=>{
  await actor(1);await assert.rejects(()=>m('iso_save',{point_id:'A03',revision:0,status:'verified'}),/Nachweis/);
  await assert.rejects(()=>m('iso_save',{point_id:'A03',revision:0,status:'working'}),/Verantwortung/);
  const reviewed=await m('iso_save',{point_id:'A03',revision:0,status:'verified',responsible_email:'admin@example.invalid',evidence:'Evidence controlled by reviewer',checked_on:today,checked_by:uid(5)});assert.equal(reviewed.checked_by,uid(1));
  await assert.rejects(()=>m('iso_save',{...reviewed,revision:0,status:'open'}),/geändert/);
  const seed={id:id(100),title:'Define quality objectives',kind:'control',description:'RAW-PRIVATE-CONTENT',reference:'A03',iso_point:'A03',responsible_email:'advisor@example.invalid',due_on:today,status:'open'};
  await assert.rejects(()=>m('action_save',{...seed,responsible_email:'missing@example.invalid'}),/aktive Verantwortung/);
  action=await m('action_save',seed);assert.equal((await m('iso_list')).find(p=>p.id==='A03').review.status,'working');
  const point=(await m('iso_list')).find(p=>p.id==='A03');await assert.rejects(()=>m('iso_save',{...point.review,status:'verified',checked_on:today,evidence:'New actual evidence'}),/offene Maßnahmen/);
  assert.equal((await m('iso_list')).find(p=>p.id==='A03').baseline,catalog.points.find(p=>p.id==='A03').baseline);
 });
 await t.test('Assigned advisors work on their own action; only management confirms a demonstrated effect',async()=>{
  await actor(5);assert.equal((await m('actions_list')).length,0);await assert.rejects(()=>m('action_get',{id:action.id}),/nicht verfügbar/);
  await actor(3);assert.equal((await m('actions_list')).length,1);action=await m('action_save',{...action,status:'working'});
  await assert.rejects(()=>m('action_save',{...action,responsible_email:'other@example.invalid'}),/Zuordnung/);await assert.rejects(()=>m('action_save',{...action,status:'closed'}),/Abschluss/);
  await actor(2);await assert.rejects(()=>m('action_save',{...action,status:'closed'}),/Umsetzung|Prüfdatum/);
  action=await m('action_save',{...action,status:'verification',correction:'Objectives documented and introduced',success_criterion:'A measured outcome is available'});
  await assert.rejects(()=>m('action_save',{...action,status:'closed',effect_evidence:'Actual measured outcome',checked_on:'2099-01-01'}),/Prüfdatum/);
  action=await m('action_save',{...action,status:'closed',effect_evidence:'Actual measured outcome verified',checked_on:today,checked_by:uid(5)});assert.equal(action.checked_by,uid(2));
  const point=(await m('iso_list')).find(p=>p.id==='A03');const done=await m('iso_save',{...point.review,status:'verified',responsible_email:'bo@example.invalid',checked_on:today,evidence:'Measurement and approved objectives'});assert.equal(done.status,'verified');assert.equal(done.checked_by,uid(2));
  await assert.rejects(()=>m('iso_save',{point_id:'A01',revision:0,status:'na',reason:'x'}),/begründet/);assert.equal((await m('iso_save',{point_id:'A01',revision:0,status:'na',reason:'Documented scope exception for this test'})).status,'na');
 });
 await t.test('Deviation proof and planned action save together, retry once, and retain follow-up lineage',async()=>{
  await actor(1);const record={schema:'LA-QM-1',clientId:id(110),checkedOn:today,kind:'Stichprobe',reference:'Synthetic record 100',scope:'Synthetic controls',selection:'Fachlich ausgewählt',criteria:{complete:'Abweichung',traceable:'In Ordnung',accurate:'In Ordnung',versions:'In Ordnung',privacy:'In Ordnung'},evidence:'Actual finding from a local synthetic fixture',action:'Clarify cause and correct',responsible:'advisor@example.invalid'};
  const before=await count('public.la_operations_log_v35');await assert.rejects(()=>m('proof_save',{record}),/fälligkeit/i);assert.equal(await count('public.la_operations_log_v35'),before,'No half-saved proof');
  const p=await m('proof_save',{record,due_on:today});await m('proof_save',{record,due_on:today});let rows=await m('actions_list');assert.equal(rows.filter(a=>a.proof_id===p.id).length,1);
  const follow={...record,clientId:id(111),kind:'Nachprüfung',selection:'Nachprüfung',followUpOf:p.id,criteria:{...record.criteria,complete:'In Ordnung'}};const next=await m('proof_save',{record:follow});rows=await m('actions_list');assert.equal(rows.filter(a=>a.proof_id===p.id).length,1);assert.equal(rows.find(a=>a.proof_id===p.id).last_proof_id,next.id);assert.equal(rows.find(a=>a.proof_id===p.id).status,'open','A proof alone never pretends that a separate action was completed');
 });
 await t.test('Critical-rating reviews create a corrective action and cannot close before its effect is demonstrated',async()=>{
  await actor(1);const cid=id(115);await rpc('create',{id:cid,case_type:'consultation',person_name:'Synthetic rating customer',title:'Rating case'});let c=(await wf('get',{id:cid})).case;await wf('rating_save',{id:cid,revision:c.revision,score:3,rated_on:today,feedback:'Synthetic criticism',source:'Synthetic ProvenExpert source'});let task=(await wf('quality_list')).find(q=>q.case_id===cid);
  const record={schema:'LA-QM-1',clientId:id(116),checkedOn:today,kind:'Stichprobe',reference:task.reference,scope:'Review criticism',selection:'Anlassbezogen',criteria:{complete:'Abweichung',traceable:'In Ordnung',accurate:'In Ordnung',versions:'In Ordnung',privacy:'In Ordnung'},evidence:'Actual synthetic finding',action:'Correct the identified issue',responsible:'advisor@example.invalid'};
  await m('proof_save',{record,rating_task_id:task.id,rating_revision:task.revision,due_on:today});task=(await wf('quality_list')).find(q=>q.id===task.id);let a=(await m('actions_list')).find(a=>a.case_id===cid);assert(a);assert.equal(a.proof_id,task.proof_id);assert.equal(task.status,'followup');
  const follow={...record,clientId:id(117),kind:'Nachprüfung',selection:'Nachprüfung',followUpOf:task.proof_id,criteria:{...record.criteria,complete:'In Ordnung'}};
  await assert.rejects(()=>m('proof_save',{record:follow,rating_task_id:task.id,rating_revision:task.revision}),/Wirksamkeitsprüfung/);await assert.rejects(()=>wf('quality_check_save',{id:task.id,revision:task.revision,record:follow}),/Wirksamkeitsprüfung/);assert.equal((await wf('quality_list')).find(q=>q.id===task.id).proof_id,task.proof_id);
  await m('action_save',{...a,status:'closed',cause:'Actual identified cause',correction:'Corrected and communicated',success_criterion:'Evidence shows the issue resolved',effect_evidence:'Actual successful follow-up evidence',checked_on:today});await m('proof_save',{record:follow,rating_task_id:task.id,rating_revision:task.revision});assert.equal((await wf('quality_list')).find(q=>q.id===task.id).status,'closed');
 });
 await t.test('Customer tab hints flag actual current duties, explicit required files, and no empty optional area',async()=>{
  await actor(1);const lead=id(120);await rpc('create',{id:lead,case_type:'consultation',person_name:'Synthetic customer',title:'PRIVATE-CONSULTATION'});
  let alerts=await m('person_alerts',{person_key:lead});assert(alerts.measures.length);assert(alerts.overview.length);assert.equal(alerts.family,undefined);assert.equal(alerts.contracts,undefined);assert.equal(alerts.documents,undefined);
  await audit(`update private.la_workflow_cases_v91 set template=jsonb_set(template,'{steps,0,checks,0,document_required}','true') where id='${lead}'`);
  alerts=await m('person_alerts',{person_key:lead});assert(alerts.documents.some(r=>r.includes('Pflichtunterlage')));
  let c=(await wf('get',{id:lead})).case;const step={status:'done',checks:{c1:true,c2:true,c3:true},outcome:'appointment',appointment_at:new Date().toISOString(),notes:'Synthetic appointment'};
  await assert.rejects(()=>wf('step_save',{id:lead,revision:c.revision,step_id:'qualify',step}),/vorgeschriebene Unterlage/);
  const f=await wf('file_reserve',{case_id:lead,step_id:'qualify',title:'Required document',filename:'Proof.pdf',size:100});await rpc('file_link',{id:lead,file_id:f.id,measure_id:'c1'});await audit(`insert into storage.objects(bucket_id,name,metadata) values('loewenass-workflow-files','${f.path}','{"size":100,"mimetype":"application/pdf"}')`);await wf('file_confirm',{id:f.id});
  c=(await wf('get',{id:lead})).case;await wf('step_save',{id:lead,revision:c.revision,step_id:'qualify',step});alerts=await m('person_alerts',{person_key:lead});assert.equal(alerts.documents,undefined,'Actual confirmed evidence clears the document tab duty');
  await actor(5);await assert.rejects(()=>m('person_alerts',{person_key:lead}),/Kein Zugriff/);await actor(1);
  const claim=id(121);await rpc('create',{id:claim,person_key:lead,case_type:'claim',person_name:'Synthetic customer',title:'Visible synthetic claim'});const unlock=await rpc('permissions_unlock',{person_key:lead,pin:'1234'});await rpc('permissions_save',{person_key:lead,token:unlock.token,id:claim,restricted:true,grants:[{email:'other@example.invalid',access:'read'}]});await actor(5);alerts=await m('person_alerts',{person_key:lead});assert(alerts.claims.length);assert.equal(alerts.measures,undefined);assert(!JSON.stringify(alerts).includes('PRIVATE-CONSULTATION'));
  const desk=await m('workdesk',{all:true});assert.equal(desk.all,false,'Advisor cannot broaden to team scope');assert(!JSON.stringify(desk).includes('PRIVATE-CONSULTATION'));
 });
 await t.test('Document approvals bind content, require the right authority, preserve old releases and retire atomically',async()=>{
  const hash='a'.repeat(64),changed='b'.repeat(64),idDoc=id(130);await actor(3);assert.equal((await m('document_status',{document_id:'test-document',fingerprint:hash})).state,'unreviewed');await assert.rejects(()=>m('documents_list'),/vorbehalten/);
  await actor(2);const seed={id:idDoc,document_id:'test-document',title:'Synthetic controlled document',version:'1.0',fingerprint:hash,source_reference:'Controlled synthetic source',responsible_email:'bo@example.invalid',authority:'loewen',status:'draft',approval_evidence:'',valid_from:today};let d=await m('document_save',seed);
  await assert.rejects(()=>m('document_save',{...d,status:'approved',approval_evidence:'Confirmed actual approval'}),/Geschäftsführung/);
  await actor(3);assert.equal((await m('document_status',{document_id:'test-document',fingerprint:hash})).allowed,false);
  await actor(1);await assert.rejects(()=>m('document_save',{...d,status:'approved'}),/Nachweis/);d=await m('document_save',{...d,status:'approved',approval_evidence:'Confirmed actual approval',approved_by:uid(5)});assert.equal(d.approved_by,uid(1));
  await actor(3);assert.equal((await m('document_status',{document_id:'test-document',fingerprint:hash})).allowed,true);assert.equal((await m('document_status',{document_id:'test-document',fingerprint:changed})).allowed,false);
  await actor(1);assert.equal((await m('document_status',{document_id:'test-document',fingerprint:changed})).admin_preview,true);await assert.rejects(()=>m('document_save',{...d,title:'Silent changed title',status:'retired'}),/unverändert/);
  await assert.rejects(()=>m('document_save',{...d,id:id(131),revision:undefined,fingerprint:changed,status:'approved'}),/bereits erfasst/);assert.equal((await m('documents_list')).find(x=>x.id===d.id).status,'approved','Failed new release cannot withdraw current release');
  const newer=await m('document_save',{...d,id:id(131),revision:undefined,version:'2.0',fingerprint:changed,status:'approved'});const versions=await m('documents_list');assert.equal(versions.find(x=>x.id===d.id).status,'retired');assert.equal(versions.find(x=>x.id===newer.id).status,'approved');
  await assert.rejects(()=>m('document_save',{...seed,id:id(132),document_id:'maklerunterlagen',status:'approved',approval_evidence:'Internal only'}),/externen Freigabestelle/);
 });
 await t.test('Course V2 preserves V1 learning and case exports retain linked actions before the normal purge',async()=>{
  await actor(3);await db.exec('reset role');await db.query("insert into private.la_crm_learning_v99(user_id,course_role,course_version,completed,created_by,updated_by) values($1,'advisor',1,array['orientation'],$1,$1)",[uid(3)]);await actor(3);
  let progress=(await db.query("select public.la_crm_learning_v99('get','{\"course_version\":2}'::jsonb) r")).rows[0].r;assert.equal(progress.course_version,2);assert.equal(progress.revision,0);await db.query("select public.la_crm_learning_v99('save',$1::jsonb)",[JSON.stringify({course_version:2,revision:0,completed:['orientation'],welcome_dismissed:true})]);assert.equal((await audit("select count(*)::integer n from private.la_crm_learning_v99 where course_version=1 and completed=array['orientation']")).rows[0].n,1);
  await actor(1);const c=id(145);await rpc('create',{id:c,person_key:uid(4),case_type:'consultation',person_name:'Synthetic customer',title:'Export case'});const a=await m('action_save',{id:id(146),title:'Customer-linked action',kind:'control',description:'Exported synthetic description',reference:'Synthetic',case_id:c,responsible_email:'advisor@example.invalid',due_on:today,status:'open'});
  await actor(0,'service_role');const exported=(await db.query('select public.la_workflow_export_v91($1) data',[uid(4)])).rows[0].data;assert.equal(exported.cases.find(x=>x.id===c).quality_actions[0].id,a.id);
  await db.exec('reset role');await db.query('delete from private.la_workflow_cases_v91 where id=$1',[c]);assert.equal((await db.query('select count(*)::integer n from private.la_qm_actions_v100 where id=$1',[a.id])).rows[0].n,0,'Existing case clearing is not blocked and does not expose orphaned customer data');
 });
 await t.test('Business journals cover new fields without leaking business contents or writing software releases',async()=>{
  await actor(1);const logs=(await audit("select * from la_operations_log_v35 where subject_type in('la_iso_reviews_v100','la_qm_actions_v100','la_document_controls_v100')")).rows;assert(logs.length>0);assert(logs.every(l=>l.details===null&&(l.actor_id||l.actor_role==='system')));assert(logs.some(l=>l.changed_fields.includes('effect_evidence')));assert(!JSON.stringify(logs).includes('RAW-PRIVATE-CONTENT'));
  const before=await count('public.la_operations_log_v35');await db.exec('reset role');await db.exec('alter table private.la_qm_actions_v100 add column future_field text');assert.equal(await count('public.la_operations_log_v35'),before);await db.query('update private.la_qm_actions_v100 set future_field=$1 where id=$2',['RAW-FUTURE-SECRET',action.id]);const latest=(await audit('select * from la_operations_log_v35 order by occurred_at desc limit 1')).rows[0];assert(latest.changed_fields.includes('future_field'));assert(!JSON.stringify(latest).includes('RAW-FUTURE-SECRET'));
  await db.exec("update staff_access set is_active=false where email='admin@example.invalid'");await actor(1);await assert.rejects(()=>m('workdesk'),/Kein Zugriff/);
 });
});
