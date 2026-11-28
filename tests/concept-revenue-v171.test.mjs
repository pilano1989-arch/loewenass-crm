import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import {setupVpHandoverDb} from './helpers/vp-handover-db.mjs';
import {displayPoints,parseRevenue,revenuePair,shiftRevenuePeriod} from '../app/crm-concept-revenue-model.mjs';

test('German decimal input converts in both directions without changing the entered AE',()=>{
 assert.deepEqual(revenuePair('0.000000'),{ae:'0',ep:'0',approximate:false});
 assert.equal(parseRevenue('ep','1.234,50').ae,'34566');
 assert.equal(parseRevenue('ae','2.800,00').ep,'100');
 const single=parseRevenue('ae','1');assert.deepEqual([single.ep,single.ae,single.approximate],['0,035714','1',true]);
 assert.equal(parseRevenue('ep','0,000001').ae,'0,000028');
 assert.equal(displayPoints(revenuePair('28000000000000.000028').ep),'1.000.000.000.000,000001');
 for(const raw of ['','-1','1,0000001','1.23,00','10abc','1e8'])assert.equal(parseRevenue('ep',raw),null);
 assert.equal(shiftRevenuePeriod('2026-12-31','week',1),'2027-01-07');assert.equal(shiftRevenuePeriod('2026-03-31','month',-1),'2026-02-01');
});

test('confirmed concept revenue, internal inbox and admin period totals',{skip:!process.env.LOEWENASS_PGLITE_MODULE},async t=>{
 const {db,actor,audit,wf}=await setupVpHandoverDb(t,process.env.LOEWENASS_PGLITE_MODULE);
 await db.exec('reset role');
 const dir=new URL('../supabase/migrations/',import.meta.url),files=await fs.readdir(dir);
 await db.exec(await fs.readFile(new URL(files.find(f=>f.endsWith('_concept_revenue_v171.sql')),dir),'utf8'));
 const request=async(action,data={})=>(await db.query('select public.la_concept_revenue_v171($1,$2::jsonb) as value',[action,JSON.stringify(data)])).rows[0].value;
 const a='11110000-0000-4000-8000-000000000001',b='11110000-0000-4000-8000-000000000002',c='11110000-0000-4000-8000-000000000003';
 const confirm=(id,rev,unit,value)=>request('confirm',{case_id:id,unit,value,revision:rev});
 const report=(period,day)=>request('report',{period,day});
 await actor(1);
 for(const [id,email] of [[a,'advisor@example.invalid'],[b,'other@example.invalid'],[c,'advisor@example.invalid']]){
  await wf('create',{id,kind:'customer',title:'Synthetic consultation',person_name:'Synthetic customer',owner_email:email});
 }
 assert.equal((await wf('get',{id:a})).case.template.steps.find(s=>s.id==='concept').checks[2].label,'Kundenentscheidung und nächste Schritte dokumentiert');
 assert.deepEqual(await request('inbox'),[]);
 await actor(3);
 assert.deepEqual(await request('get',{case_id:a}),{ae:'0',revision:0,editable:true,confirmed_at:null});
 await assert.rejects(()=>request('inbox'),/Geschäftsführung/);
 await assert.rejects(()=>report('week','2026-12-31'),/Geschäftsführung/);
 for(const value of ['-1','0.0000001','NaN','1e9'])await assert.rejects(()=>confirm(a,0,'ep',value),/gültigen Umsatz/);
 await confirm(a,0,'ae','0');
 const first=await confirm(a,1,'ep','12.5');
 assert.equal(first.ae,'350.000000');
 assert.deepEqual(await confirm(a,1,'ae','350'),first);
 await assert.rejects(()=>confirm(a,1,'ae','351'),/inzwischen geändert/);
 await audit("update private.la_concept_revenue_v171 set sale_day='2026-12-31' where sale_day is not null");
 await actor(2);const bo=await request('inbox');assert.equal(bo.length,2);
 await request('seen',{id:bo[0].id});assert.ok((await request('inbox')).find(n=>n.id===bo[0].id).seen_at);
 await assert.rejects(()=>report('month','2026-12-15'),/Geschäftsführung/);
 await actor(1);assert.equal((await request('inbox')).find(n=>n.id===bo[0].id).seen_at,null);
 await audit("update private.la_workflow_cases_v91 set owner_email='other@example.invalid' where id='"+a+"'");
 await confirm(a,2,'ae','700');await confirm(b,0,'ep','5');await confirm(c,0,'ae','1');
 await audit("update private.la_concept_revenue_v171 set sale_day='2027-01-01' where case_id='"+b+"'");
 await audit("update private.la_concept_revenue_v171 set sale_day='2027-01-04' where case_id='"+c+"'");
 const week=await report('week','2027-01-01');
 assert.equal(week.start,'2026-12-28');assert.equal(week.end,'2027-01-03');
 assert.equal(week.total_ae,'840.000000');
 assert.equal(week.rows.find(r=>r.key==='00000000-0000-4000-8000-000000000003').ae,'700.000000');
 assert.equal(week.rows.find(r=>r.key==='00000000-0000-4000-8000-000000000005').ae,'140.000000');
 assert.equal((await report('month','2026-12-01')).total_ae,'700.000000');
 assert.equal((await report('month','2027-01-01')).total_ae,'141.000000');
 assert.equal((await report('week','2027-01-04')).total_ae,'1.000000');
 await confirm(a,3,'ep','0');assert.equal(Number((await report('month','2026-12-01')).total_ae),0);
 assert.equal((await request('inbox')).length,6);
 const audited=await audit("select changed_fields,details from public.la_operations_log_v35 where subject_type='la_concept_revenue_v171' and event_type='business_insert'");
 assert.equal(audited.rows.length,6);assert.ok(audited.rows.every(r=>r.changed_fields.includes('ae')&&r.details===null));
 await audit("update private.la_workflow_cases_v91 set lifecycle='closed' where id='"+a+"'");
 await assert.rejects(()=>confirm(a,4,'ep','1'),/Keine Umsatzänderung/);
 await actor(4);await assert.rejects(()=>request('get',{case_id:a}));await assert.rejects(()=>report('week','2026-12-31'));
 await actor(1,'anon');await assert.rejects(()=>request('inbox'),/permission/);
});
