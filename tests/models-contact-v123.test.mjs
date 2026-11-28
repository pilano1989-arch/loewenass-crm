import test from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs/promises';
import {FREEDOM_DEFAULTS,financialFreedom} from '../lib/customer-budget.mjs';
import {MODEL_ASSUMPTIONS,annualReturnBreakdown} from '../lib/model-assumptions.mjs';
import {setupManagementDb} from './helpers/management-db.mjs';
test('gross return, cost, tax on positive returns and inflation are separate; legacy net models remain unchanged',()=>{
 assert.equal(FREEDOM_DEFAULTS.return_pct,MODEL_ASSUMPTIONS.gross_return_pct);assert.equal(FREEDOM_DEFAULTS.annual_cost_pct,MODEL_ASSUMPTIONS.fund_cost_pct);
 const rates=annualReturnBreakdown(6,.77,26.375);assert(Math.abs(rates.net_pct-3.8505875)<1e-9);assert.equal(annualReturnBreakdown(0,1,26.375).tax_drag_pct,0);
 const current=financialFreedom(FREEDOM_DEFAULTS);assert(!current.error);assert.equal(current.legacy,false);assert(Math.abs(current.monthly_rate-(Math.pow((1+rates.net_pct/100)/1.02,1/12)-1))<1e-12);
 const legacy=Object.fromEntries(Object.entries(FREEDOM_DEFAULTS).filter(([k])=>!['annual_cost_pct','tax_pct','model_version'].includes(k)));const old=financialFreedom(legacy);assert.equal(old.legacy,true);assert(Math.abs(old.monthly_rate-(Math.pow(1.06/1.02,1/12)-1))<1e-12);assert.notEqual(old.target_cents,current.target_cents);
 assert(financialFreedom({...FREEDOM_DEFAULTS,model_version:9}).error);assert(financialFreedom({...FREEDOM_DEFAULTS,tax_pct:61}).error);
});
test('new assumptions and portraits preserve role boundaries, optimistic revisions and audit confidentiality',{skip:!process.env.LOEWENASS_PGLITE_MODULE},async t=>{
 const {db,actor,audit}=await setupManagementDb(t,process.env.LOEWENASS_PGLITE_MODULE);
 await db.exec("alter table contracts add column contribution_cents bigint default 0,add column payment_frequency text default 'monthly',add column status text default 'active',add column end_date date;alter table staff_access add column if not exists mobile text;insert into la_customer_advisors_v28(customer_id,advisor_email) values('00000000-0000-4000-8000-000000000004','advisor@example.invalid');");
 await db.exec(await fs.readFile(new URL('../supabase/migrations/20261114181011_customer_budget_navigation_v121.sql',import.meta.url),'utf8'));
 await db.exec(await fs.readFile(new URL('../supabase/migrations/20261114210347_unified_models_advisor_contact_v123.sql',import.meta.url),'utf8'));
 const rpc=async(action,data={})=>(await db.query('select public.la_advisor_contact_v123($1,$2::jsonb) r',[action,JSON.stringify(data)])).rows[0].r;
 await actor(3);assert.equal((await rpc('own_get')).revision,0);const photo='data:image/jpeg;base64,/9j/2Q==';let saved=await rpc('own_save',{photo,revision:0});assert.equal(saved.revision,1);assert.equal(saved.photo,photo);
 await assert.rejects(()=>rpc('own_save',{photo,revision:0}),/geändert/);await assert.rejects(()=>rpc('own_save',{photo:'data:image/svg+xml;base64,AAAA',revision:1}),/gültiges/);await assert.rejects(()=>rpc('own_save',{photo,revision:1,user_id:'00000000-0000-4000-8000-000000000005'}),/geändert/);
 await actor(4);assert.equal((await rpc('customer_contact')).photo,photo);await assert.rejects(()=>rpc('own_get'),/Kein Zugriff/);await assert.rejects(()=>rpc('own_save',{photo,revision:0}),/Kein Zugriff/);
 const budget=async(values,revision)=>(await db.query("select public.la_budget_v121('freedom_save',$1::jsonb) r",[JSON.stringify({customer_id:'00000000-0000-4000-8000-000000000004',values,revision})])).rows[0].r;
 assert.equal((await budget(FREEDOM_DEFAULTS,0)).settings.model_version,2);await assert.rejects(()=>budget({...FREEDOM_DEFAULTS,tax_pct:90},1),/Kosten und Steuer/);
 const legacy=Object.fromEntries(Object.entries(FREEDOM_DEFAULTS).filter(([k])=>!['annual_cost_pct','tax_pct','model_version'].includes(k)));assert.deepEqual((await budget(legacy,1)).settings,legacy);
 await actor(5);assert.equal((await rpc('own_get')).photo,null);await actor(3);await audit("update private.la_crm_rest_sessions_v80 set locked=true where user_id='00000000-0000-4000-8000-000000000003'");await assert.rejects(()=>rpc('own_get'),/gesperrt/);
 await actor(0,'anon');await assert.rejects(()=>rpc('customer_contact'),/permission denied/);await assert.rejects(()=>db.query('select * from private.la_advisor_portraits_v123'),/permission denied/);
 const rows=await audit("select changed_fields,details from public.la_operations_log_v35 where subject_type='la_advisor_portraits_v123'");assert(rows.rows.length>0);assert(!JSON.stringify(rows.rows).includes(photo));
});
