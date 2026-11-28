import assert from 'node:assert/strict';
import test,{after} from 'node:test';
import {fileURLToPath} from 'node:url';
import {createServer} from 'vite';
const root=fileURLToPath(new URL('..',import.meta.url));
const vite=await createServer({appType:'custom',configFile:false,root,resolve:{alias:{'@':root}},server:{middlewareMode:true,hmr:false}});
after(()=>vite.close());
const {contributionPlan,projectPaymentPlan}=await vite.ssrLoadModule('/app/investment-payment-plan.ts');
const {blankInvestment,applyContract,updateContributionPlan}=await vite.ssrLoadModule('/app/investment-contract.ts');
const base={startDate:'2026-01-01',endDate:'2028-01-01',amountCents:30000,frequency:'quarterly',oneOffCents:10000};
test('quarterly premiums plus an optional single payment are counted once; no payment at expiry',()=>{
 const p=contributionPlan(base);assert.equal(p.paymentCount,8);assert.equal(p.totalCents,250000);assert.equal(p.fullMonths,24);assert.equal(p.periods.at(-1).date,'2027-12-01');
 const single=contributionPlan({...base,frequency:'single'});assert.equal(single.totalCents,40000);assert.equal(single.recurringTotalCents,0);
});
test('invalid dates and malformed amounts cannot produce a plausible-looking valuation',()=>{
 for(const changes of [{startDate:'2026-02-30'},{endDate:'2026-01-01'},{endDate:''},{amountCents:null},{frequency:'unknown'},{oneOffCents:null},{amountCents:-1}])assert.equal(contributionPlan({...base,...changes}),null);
});
test('month-end schedules clamp dates and 12 years means the actual anniversary',()=>{
 const p=contributionPlan({...base,startDate:'2024-01-31',endDate:'2024-04-30',frequency:'monthly'});assert.deepEqual(p.periods.map(x=>x.date),['2024-01-31','2024-02-29','2024-03-31']);
 assert.equal(contributionPlan({...base,startDate:'2026-09-15',endDate:'2038-09-14'}).twelveYears,false);
 assert.equal(contributionPlan({...base,startDate:'2026-09-15',endDate:'2038-09-15'}).twelveYears,true);
});
test('without growth or costs all payment frequencies conserve the contributions',()=>{
 for(const frequency of ['monthly','quarterly','semiannual','annual','single']){
  const p=contributionPlan({...base,frequency});const r=projectPaymentPlan(p,{insurance:false,returnPct:0,fundCostPct:0,payoutAge:67});assert.equal(r.nominal,p.totalCents/100);assert.equal(r.tax,null);
 }
});
test('annual premiums are invested at their scheduled dates rather than spread over the year',()=>{
 const annual=contributionPlan({...base,endDate:'2027-01-01',amountCents:120000,frequency:'annual',oneOffCents:0});
 const monthly=contributionPlan({...base,endDate:'2027-01-01',amountCents:10000,frequency:'monthly',oneOffCents:0});
 const input={insurance:false,returnPct:6,fundCostPct:0,payoutAge:67};assert.equal(annual.totalCents,monthly.totalCents);assert.ok(projectPaymentPlan(annual,input).nominal>projectPaymentPlan(monthly,input).nominal);
});
test('insurance acquisition charges remain 2.5 percent over 60 months; age and real term gate tax treatment',()=>{
 const p=contributionPlan({...base,endDate:'2046-01-01',amountCents:25000,frequency:'monthly',oneOffCents:0});
 const input={insurance:true,returnPct:6,fundCostPct:.77,payoutAge:67};
 const r=projectPaymentPlan(p,input);assert.equal(r.acquisitionTotal,1500);assert.equal(r.acquisitionMonthly,25);assert.equal(r.costMonths,60);assert.equal(r.qualifiesFor1262,true);
 assert.equal(projectPaymentPlan(p,{...input,payoutAge:61}).qualifiesFor1262,false);assert.equal(projectPaymentPlan(p,{...input,payoutAge:null}).tax,null);
});
test('automatic planned sums do not fabricate or overwrite actual balances and paid contributions',()=>{
 const c={id:'a',provider:'One',product_name:'Fondsgebundene Rentenversicherung',status:'active',contract_number:null,start_date:'2026-01-01',end_date:'2028-01-01',contribution_cents:30000,payment_frequency:'quarterly',current_value_cents:12345,total_contributions_cents:10000};
 const imported=applyContract(blankInvestment([],true),c,null);assert.equal(imported.agreed_contribution_sum,'2400,00');
 const next=updateContributionPlan({...imported,one_off:'100'});assert.equal(next.agreed_contribution_sum,'2500,00');assert.equal(next.current_value,'123,45');assert.equal(next.contributions,'100,00');
 const actual=applyContract(blankInvestment([],true),{...c,agreed_contribution_sum_cents:222222},null);assert.equal(updateContributionPlan({...actual,one_off:'100'}).agreed_contribution_sum,'2222,22');
});
