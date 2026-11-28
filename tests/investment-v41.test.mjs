import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import test from 'node:test';
import {fixture,actor,payload,save,customer,other,admin,staff,account,modulePath} from './helpers/investment-db.mjs';
const pgTest=modulePath?test:test.skip;
const migration=(await readFile(new URL('../public/updates/LoewenAss_V41_Fondsautomatik_Beitraege.sql',import.meta.url),'utf8'))
 .replace(/-- BEGIN HOSTED EXTENSIONS[\s\S]*?-- END HOSTED EXTENSIONS/,'')
 .replace(/-- BEGIN HOSTED SCHEDULE[\s\S]*?-- END HOSTED SCHEDULE/,'');
const isins=['LU0099574567','LU0122379950','LU0172157280','IE00BGV5VN51'];
const end='2025-09-30';
const manifest=()=>({schema_version:1,status:'ready',month_end:end,quotes:isins.map((isin,i)=>({isin,currency:i===1||i===3?'USD':'EUR',unit_price:i===1||i===3?137.5:110,quote_date:end,source_url:'https://www.fondsweb.com/de/'+isin,corporate_actions_checked:true,corporate_actions:'none',...i===1||i===3?{fx:{usd_per_eur:1.25,date:end,source_url:'https://www.ecb.europa.eu/stats/exchange/eurofxref/html/eurofxref-graph-usd.en.html'}}:{}}))});
async function setup({frequency='monthly',date='2025-08-31',start='2020-01-01'}={}) {
 const {db,ids}=await fixture();
 await db.exec(`create schema cron; create schema net;
 create table cron.job(jobname text,active boolean);insert into cron.job values('loewenass-funds-v41',true);
 create table net._http_response(id bigint,status_code int,timed_out boolean,content text);
 create table net.requests(url text);
 create function net.http_get(url text,headers jsonb,timeout_milliseconds integer) returns bigint language plpgsql as $$ begin insert into net.requests values(url); return 987::bigint; end $$;`);
 for(const [i,id] of ids.entries())await db.query('update investment_funds set isin=$1,currency=$2 where id=$3',[isins[i],i===1||i===3?'USD':'EUR',id]);
 await actor(db,admin);
 await save(db,ids,{values:{...payload(),contract_start_date:start,valuation_date:date,product_details:{planned_payment_frequency:frequency,planned_payment_cents:25000}}});
 try{await db.exec(migration);}catch(e){await db.close();throw new Error(`Migration ${e.code}: ${e.message} at ${e.position??e.where??''}`);}
 for(const id of ids)await db.query('insert into fund_values(fund_id,value_date,unit_price) values($1,$2,100)',[id,date]);
 return {db,ids};
}
async function apply(db,p=manifest()) {await actor(db,'','postgres');return (await db.query('select private.la_apply_fund_manifest_v41($1,$2) as r',[p,end])).rows[0].r;}
const rows=(db)=>db.query('select current_value_cents,total_contributions_cents,monthly_contribution_cents from investment_accounts where id=$1',[account]);
pgTest('V41 is additive and repeatable; normal monthly schedule is applied exactly once',async()=>{
 const {db}=await setup();try{
  await db.exec(migration);const first=await apply(db);assert.equal(first.processed,1);
  let value=(await rows(db)).rows[0];assert.equal(Number(value.total_contributions_cents),1025000);
  assert.ok(Number(value.current_value_cents)>1124000&&Number(value.current_value_cents)<1125000);
  const repeat=await apply(db);assert.equal(repeat.already_applied,true);assert.deepEqual((await rows(db)).rows[0],value);
  assert.equal((await db.query('select count(*)::int as n from private.la_investment_closures_v41')).rows[0].n,1);
 }finally{await db.close();}
});
pgTest('annual payment is not falsely added every month; costs are still deducted',async()=>{
 const {db}=await setup({frequency:'annual'});try{await apply(db);const r=(await rows(db)).rows[0];assert.equal(Number(r.total_contributions_cents),1000000);assert.equal(Number(r.current_value_cents),1099875);assert.equal(Number(r.monthly_contribution_cents),2083);}finally{await db.close();}
});
pgTest('backoffice dated change replaces the old due date; retries do not create duplicate changes',async()=>{
 const {db}=await setup();try{await actor(db,staff);const request='88888888-8888-4888-8888-888888888888';const args=[account,request,'2025-09-01',40000,'monthly'];
  await db.query('select la_change_contribution_v41($1,$2,$3,$4,$5)',args);await db.query('select la_change_contribution_v41($1,$2,$3,$4,$5)',args);
  const history=(await db.query('select la_contribution_history_v41($1) as r',[account])).rows[0].r;assert.equal(history.changes.length,1);assert.equal(history.changes[0].created_by,staff);
  await apply(db);const r=(await rows(db)).rows[0];assert.equal(Number(r.total_contributions_cents),1040000);assert.equal(Number(r.monthly_contribution_cents),40000);
  await actor(db,staff);await assert.rejects(db.query('select la_change_contribution_v41($1,$2,$3,$4,$5)',[account,'99999999-9999-4999-8999-999999999999','2025-09-15',50000,'monthly']),/LA41_CLOSED/);
 }finally{await db.close();}
});
pgTest('customers may change only their own goal; cannot edit contributions, read private history or invoke imports',async()=>{
 const {db}=await setup();try{await actor(db,customer);await db.query("select la_set_investment_goal_v41($1,'home',9000000)",[account]);
  assert.equal(Number((await db.query('select goal_amount_cents from investment_accounts')).rows[0].goal_amount_cents),9000000);
  await assert.rejects(db.query("update investment_accounts set monthly_contribution_cents=999999 where id=$1",[account]),/LA41_ACCESS/);
  await assert.rejects(db.query('select la_contribution_history_v41($1)',[account]),/LA41_ACCESS/);
  await assert.rejects(db.query('select * from private.la_payment_changes_v41'),/permission denied/);
  await assert.rejects(db.query('select private.la_apply_fund_manifest_v41($1,$2)',[manifest(),end]),/permission denied/);
  await actor(db,other);await assert.rejects(db.query("select la_set_investment_goal_v41($1,'car',9000000)",[account]),/LA41_ACCESS/);
  await actor(db,'','anon');await assert.rejects(db.query("select la_set_investment_goal_v41($1,'car',9000000)",[account]),/permission denied/);
 }finally{await db.close();}
});
pgTest('incomplete/wrong currencies/stale prices/dividends/bad FX cannot partially update the four prices',async()=>{
 const {db}=await setup();try{
  const mutations=[p=>p.quotes.pop(),p=>p.quotes[1].currency='EUR',p=>p.quotes[0].quote_date='2025-09-01',p=>p.quotes[0].corporate_actions='distribution',p=>p.quotes[1].fx.usd_per_eur=0,p=>p.quotes[0].source_url='https://example.com/fake',p=>p.quotes[0].unit_price=900];
  for(const mutate of mutations){const p=manifest();mutate(p);await assert.rejects(apply(db,p),/LA41_/);assert.equal((await db.query('select count(*)::int as n from fund_values where value_date=$1',[end])).rows[0].n,0);}
  assert.equal(Number((await rows(db)).rows[0].total_contributions_cents),1000000);
 }finally{await db.close();}
});
pgTest('initial valuation inside the month is preserved and does not double-count earlier payments',async()=>{
 const {db}=await setup({date:'2025-09-11'});try{assert.equal((await apply(db)).processed,1);assert.equal(Number((await rows(db)).rows[0].total_contributions_cents),1000000);const s=(await db.query('select value_date from investment_snapshots order by value_date')).rows;assert.equal(s.length,2);}finally{await db.close();}
});
pgTest('payment pause, end of contract and calendar-month boundary are respected',async()=>{
 const {db}=await setup();try{await actor(db,staff);await db.query('select la_change_contribution_v41($1,$2,$3,$4,$5)',[account,'88888888-8888-4888-8888-888888888888','2025-09-01',0,'monthly']);await apply(db);assert.equal(Number((await rows(db)).rows[0].total_contributions_cents),1000000);assert.equal(Number((await rows(db)).rows[0].monthly_contribution_cents),0);
  await db.query("update private.la_payment_bases_v41 set effective_from='2025-01-31',end_date='2025-04-30',payment_frequency='monthly' where investment_id=$1",[account]);
  const dates=(await db.query("select due_date from private.la_payments_v41($1,'2025-01-01','2025-05-31')",[account])).rows.map(r=>new Date(r.due_date).toISOString().slice(0,10));assert.deepEqual(dates,['2025-01-31','2025-02-28','2025-03-31']);
 }finally{await db.close();}
});
pgTest('last partial acquisition-cost month is deducted even with no contribution',async()=>{
 const {db}=await setup({frequency:'annual',start:'2020-09-15'});try{
  await actor(db,staff);await db.query('select la_change_contribution_v41($1,$2,$3,$4,$5)',[account,'88888888-8888-4888-8888-888888888888','2025-09-01',0,'annual']);
  // This final acquisition period ends 2025-09-14 inclusive (14/31 of the contract month).
  await apply(db);const closure=(await db.query('select costs_cents from private.la_investment_closures_v41')).rows[0];
  assert.equal(Number(closure.costs_cents),125+Math.round(2500*14/31));
 }finally{await db.close();}
});
pgTest('private polling job consumes only its own completed HTTPS response and reports missing account baselines',async()=>{
 const {db}=await setup();try{
  const target=(await db.query("select (date_trunc('month',now() at time zone 'Europe/Berlin')-interval '1 day')::date as d")).rows[0].d;
  const month=new Date(target).toISOString().slice(0,10);
  await actor(db,'','postgres');await db.query('update private.la_fund_job_v41 set first_month=$1',[month]);
  await db.query('select private.la_fund_automation_tick_v41()');assert.equal(Number((await db.query('select request_id from private.la_fund_job_v41')).rows[0].request_id),987);
  const p=manifest();p.month_end=month;p.quotes.forEach(q=>{q.quote_date=month;if(q.fx)q.fx.date=month;});
  await db.query('insert into net._http_response values(987,200,false,$1)',[JSON.stringify(p)]);
  await db.query('select private.la_fund_automation_tick_v41()');
  const job=(await db.query('select * from private.la_fund_job_v41')).rows[0];assert.equal(job.state,'completed');assert.equal(job.request_id,null);assert.equal(job.skipped,1);
  await db.query('select private.la_fund_automation_tick_v41()');assert.equal((await db.query('select request_id from private.la_fund_job_v41')).rows[0].request_id,null);
 }finally{await db.close();}
});
pgTest('a delayed job requests the oldest missing month from the immutable archive',async()=>{
 const {db}=await setup();try{
  await actor(db,'','postgres');
  await db.exec("update private.la_fund_job_v41 set first_month='2025-07-01',last_completed_month='2025-07-31'");
  await db.query('select private.la_fund_automation_tick_v41()');
  assert.equal((await db.query('select url from net.requests')).rows[0].url,'https://pillig-koeln.de/fund-import/history/2025-08.json');
 }finally{await db.close();}
});
