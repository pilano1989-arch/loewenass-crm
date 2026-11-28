import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {pathToFileURL} from 'node:url';
import test from 'node:test';
const modulePath=process.env.LOEWENASS_PGLITE_MODULE;
const pgTest=modulePath?test:test.skip;
const {PGlite}=modulePath?await import(pathToFileURL(modulePath).href):{};
const base=await readFile(new URL('../supabase/LoewenAss_Neuaufbau_V15.sql',import.meta.url),'utf8');
const v31=await readFile(new URL('../supabase/LoewenAss_V31_Investments_und_Identifikation.sql',import.meta.url),'utf8');
const migration=await readFile(new URL('../public/updates/LoewenAss_V39_Investment_Speicherung.sql',import.meta.url),'utf8');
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

pgTest('reproduces the V15 missing-column failure and saves all four related records after V39',async()=>{
 const {db,ids}=await fixture({migrate:false});try{
  await assert.rejects(db.query('insert into investment_accounts(model_tax_rate_pct) values (30)'),e=>e.code==='42703');
  await db.exec(migration);await actor(db,admin);assert.equal(await save(db,ids),account);
  assert.deepEqual(await counts(db),{contracts:1,accounts:1,allocations:4,snapshots:1});
  const row=(await db.query('select * from investment_accounts')).rows[0];assert.equal(row.created_by,admin);assert.equal(new Date(row.last_valuation_date).toISOString().slice(0,10),'2026-08-31');assert.equal(Number(row.model_tax_rate_pct),30);
  assert.equal(Number((await db.query('select total_contributions_cents from contracts')).rows[0].total_contributions_cents),1000000);
 }finally{await db.close();}
});
pgTest('retry after lost response does not duplicate contract or investment; migration is repeatable',async()=>{
 const {db,ids}=await fixture();try{await actor(db,admin);await save(db,ids);await save(db,ids);const before=await counts(db);assert.equal(before.contracts,1);await db.exec('reset role');await db.exec(migration);assert.deepEqual(await counts(db),before);}finally{await db.close();}
});
pgTest('migration also accepts the original V15 monthly function',async()=>{
 const {db,ids}=await fixture({originalMonth:true});try{await actor(db,admin);await save(db,ids,{values:payload('depot')});const result=(await db.query("select close_investment_month('2026-09-11') as result")).rows[0].result;assert.equal(result.processed,0);}finally{await db.close();}
});
pgTest('snapshot failure rolls back contract, account and allocations',async()=>{
 const {db,ids}=await fixture();try{
  await db.exec("create function private.test_snapshot_failure() returns trigger language plpgsql as $$ begin raise exception 'simulated snapshot failure'; end $$; create trigger test_fail before insert on investment_snapshots for each row execute function private.test_snapshot_failure();");
  await actor(db,admin);await assert.rejects(save(db,ids),/simulated snapshot failure/);assert.deepEqual(await counts(db),{contracts:0,accounts:0,allocations:0,snapshots:0});
 }finally{await db.close();}
});
pgTest('customer can create own investment; foreign customer, disabled and anonymous cannot',async()=>{
 const {db,ids}=await fixture();try{
  await actor(db,customer);await assert.rejects(save(db,ids,{owner:other}),/LA39_ACCESS/);await save(db,ids);
  await actor(db,other);assert.equal((await counts(db)).accounts,0);await assert.rejects(save(db,ids),/LA39_ACCESS/);
  await actor(db,'','anon');await assert.rejects(save(db,ids),/permission denied/);
  await db.exec('reset role');await db.query('update profiles set is_active=false where id=$1',[customer]);await actor(db,customer);await assert.rejects(save(db,ids),/LA39_ACCESS/);
 }finally{await db.close();}
});
pgTest('backoffice can edit and record another date; customers cannot rewrite saved balances',async()=>{
 const {db,ids}=await fixture();try{
  await actor(db,customer);await save(db,ids);const c=(await db.query('select contract_id from investment_accounts')).rows[0].contract_id;
  await assert.rejects(save(db,ids,{newData:null,contract:c,values:{...payload(),current_value_cents:900000}}),/LA39_ACCESS/);
  await actor(db,staff);await save(db,ids,{newData:null,contract:c,values:{...payload(),valuation_date:'2026-09-11',current_value_cents:1100000}});
  const row=(await db.query('select * from investment_accounts')).rows[0];assert.equal(row.created_by,customer);assert.equal(row.updated_by,staff);assert.equal((await counts(db)).snapshots,2);
 }finally{await db.close();}
});
pgTest('foreign contracts and duplicate investments are rejected without partial writes',async()=>{
 const {db,ids}=await fixture();try{
  const foreign=(await db.query("insert into contracts(customer_id,category,provider,product_name) values ($1,'Investment','Fixture','Depot') returning id",[other])).rows[0].id;
  await actor(db,admin);await assert.rejects(save(db,ids,{newData:null,contract:foreign}),/LA39_CONTRACT/);
  await save(db,ids);const c=(await db.query('select contract_id from investment_accounts')).rows[0].contract_id;
  await assert.rejects(save(db,ids,{id:'66666666-6666-4666-8666-666666666666',newData:null,contract:c}),/LA39_LINKED/);assert.equal((await counts(db)).accounts,1);
 }finally{await db.close();}
});
pgTest('depot, building savings, retirement depot and other never get insurance costs or monthly changes',async()=>{
 const {db,ids}=await fixture();try{await actor(db,admin);
  for(const [i,kind] of ['depot','building_savings','retirement_depot','other'].entries()){
   const values={...payload(kind),contract_start_date:kind==='retirement_depot'?'2027-01-01':null,planned_payout_date:null,planned_payout_age:null,product_details:kind==='retirement_depot'?{funding_year:2027,annual_own:1800}: {}};
   await save(db,ids,{id:`77777777-7777-4777-8777-77777777777${i}`,values});
  }
  const rows=(await db.query('select * from investment_accounts')).rows;assert.equal(rows.length,4);assert.ok(rows.every(r=>Number(r.acquisition_cost_pct)===0&&Number(r.model_tax_rate_pct)===0&&r.valuation_mode==='manual'));
  const closed=(await db.query("select close_investment_month('2026-09-11') as result")).rows[0].result;assert.equal(closed.processed,0);assert.equal((await counts(db)).snapshots,4);
 }finally{await db.close();}
});
pgTest('invalid allocations and retirement parameters fail before any contract is saved',async()=>{
 const {db,ids}=await fixture();try{await actor(db,admin);
  await assert.rejects(save(db,ids,{allocations:[{fund_id:ids[0],allocation_pct:25}]}),/LA39_ALLOCATION/);
  await assert.rejects(save(db,ids,{allocations:[{fund_id:ids[0],allocation_pct:50},{fund_id:ids[0],allocation_pct:50}]}),/LA39_ALLOCATION/);
  await assert.rejects(save(db,ids,{values:payload('retirement_depot')}),/LA39_RETIREMENT/);
  assert.equal((await counts(db)).contracts,0);
 }finally{await db.close();}
});
pgTest('legacy start snapshot permits a goal edit without rewriting the balance',async()=>{
 const {db,ids}=await fixture();try{
  await actor(db,customer);await save(db,ids);const c=(await db.query('select contract_id from investment_accounts')).rows[0].contract_id;
  await db.exec('reset role');await db.exec('update investment_accounts set last_valuation_date=null');await actor(db,customer);
  await save(db,ids,{newData:null,contract:c,values:{...payload(),goal_amount_cents:6000000}});
  assert.equal((await counts(db)).snapshots,1);
 }finally{await db.close();}
});
pgTest('closed months and a backward valuation cannot overwrite saved history',async()=>{
 const {db,ids}=await fixture();try{
  await actor(db,admin);await save(db,ids);const c=(await db.query('select contract_id from investment_accounts')).rows[0].contract_id;
  await db.query("update investment_snapshots set note='Monatsfortschreibung anhand der Fondsaufteilung'");
  await assert.rejects(save(db,ids,{newData:null,contract:c,values:{...payload(),current_value_cents:900000}}),/LA39_HISTORY/);
  await assert.rejects(save(db,ids,{newData:null,contract:c,values:{...payload(),valuation_date:'2026-07-31'}}),/LA39_STALE/);
  assert.equal(Number((await db.query('select current_value_cents from investment_accounts')).rows[0].current_value_cents),1000000);
 }finally{await db.close();}
});
