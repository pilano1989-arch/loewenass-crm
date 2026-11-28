import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {pathToFileURL} from 'node:url';
const modulePath=process.env.LOEWENASS_PGLITE_MODULE;
const {PGlite}=modulePath?await import(pathToFileURL(modulePath).href):{};
const base=await readFile(new URL('../../supabase/LoewenAss_Neuaufbau_V15.sql',import.meta.url),'utf8');
const v31=await readFile(new URL('../../supabase/LoewenAss_V31_Investments_und_Identifikation.sql',import.meta.url),'utf8');
const migration=await readFile(new URL('../../public/updates/LoewenAss_V39_Investment_Speicherung.sql',import.meta.url),'utf8');
const customer='11111111-1111-4111-8111-111111111111',other='22222222-2222-4222-8222-222222222222',admin='33333333-3333-4333-8333-333333333333',staff='44444444-4444-4444-8444-444444444444';
const account='55555555-5555-4555-8555-555555555555';
async function actor(db,id,role='authenticated') {await db.exec('reset role');await db.query("select set_config('test.uid',$1,false)",[id]);await db.exec(`set role ${role}`);}
async function fixture({migrate=true,originalMonth=false}={}) {
 const db=new PGlite();
 await db.exec(`create role authenticated; create role anon; create schema auth; create schema private;
 create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('test.uid',true),'')::uuid $$;
 grant usage on schema auth,private,public to authenticated,anon;
 create table profiles(id uuid primary key,role text,is_active boolean);
 insert into profiles values ('${customer}','customer',true),('${other}','customer',true),('${admin}','admin',true),('${staff}','backoffice',true);`);
 for(const name of ['set_updated_at','is_staff','is_active_user']) {
  const fn=base.match(new RegExp(`create or replace function private\\.${name}\\([\\s\\S]*?\\n\\$\\$;`));assert.ok(fn,name);await db.exec(fn[0]);
 }
 await db.exec('grant execute on all functions in schema private to authenticated;');
 // Actual existing contract/investment table definitions, triggers, grants and RLS.
 await db.exec(base.slice(base.indexOf('create table if not exists public.contracts ('),base.indexOf('-- =============================================================================\n-- TEIL 3:')));
 for(const table of ['investment_funds','fund_values','investment_accounts','investment_allocations','investment_snapshots']) {
  const sql=base.match(new RegExp(`create table if not exists public\\.${table} \\([\\s\\S]*?\\n\\);`));assert.ok(sql,table);await db.exec(sql[0]);
 }
 await db.exec(base.slice(base.indexOf('drop trigger if exists investment_funds_set_updated_at'),base.indexOf('create or replace function public.close_investment_month')));
 // V31 history restrictions and monthly accounting, but intentionally no V31 tax column.
 await db.exec(v31.slice(v31.indexOf('create or replace function private.la_can_insert_initial_snapshot_v31'),v31.indexOf('\ncommit;')));
 if(originalMonth) await db.exec(base.match(/create or replace function public\.close_investment_month\([\s\S]*?\n\$\$;/)[0]);
 const ids=[];
 for(let i=0;i<4;i++) ids.push((await db.query("insert into investment_funds(name,short_name,isin,provider,share_class,currency,sort_order) values ('Test','Test',$1,'Fixture','A','EUR',$2) returning id",['TEST'+i,i])).rows[0].id);
 if(migrate) await db.exec(migration);
 return {db,ids};
}
function payload(kind='insurance') {return {title:'Test investment',tax_model:kind,current_value_cents:1000000,total_contributions_cents:1000000,monthly_contribution_cents:25000,agreed_contribution_sum_cents:6000000,contract_start_date:'2020-01-01',planned_payout_date:'2040-01-01',planned_payout_age:67,valuation_date:'2026-08-31',goal_type:'travel',goal_amount_cents:5000000,goal_target_date:null,product_details:{}};}
function newContract() {return {provider:'Fixture',product_name:'Fondsgebundene Rentenversicherung',contract_number:'TEST-ONLY',contribution_cents:25000,payment_frequency:'monthly'};}
async function save(db,ids,{owner=customer,id=account,contract=null,newData=newContract(),values=payload(),allocations}={}) {
 return (await db.query('select public.la_save_investment_v39($1,$2,$3,$4,$5,$6) as id',[owner,id,contract,newData,values,allocations??(values.tax_model==='insurance'?ids.map(fund_id=>({fund_id,allocation_pct:25})):[])])).rows[0].id;
}
async function counts(db){return (await db.query('select (select count(*)::int from contracts) as contracts,(select count(*)::int from investment_accounts) as accounts,(select count(*)::int from investment_allocations) as allocations,(select count(*)::int from investment_snapshots) as snapshots')).rows[0];}

export {fixture,actor,payload,newContract,save,counts,customer,other,admin,staff,account,modulePath};
