import assert from 'node:assert/strict';
import test,{after} from 'node:test';
import {fileURLToPath} from 'node:url';
import {createServer} from 'vite';
const root=fileURLToPath(new URL('..',import.meta.url));
const vite=await createServer({appType:'custom',configFile:false,root,resolve:{alias:{'@':root}},server:{middlewareMode:true}});
after(()=>vite.close());
const helpers=await vite.ssrLoadModule('/app/investment-contract.ts');
const {retirementGrant}=await vite.ssrLoadModule('/app/retirement-depot.ts');
test('contract changes replace stale data, copy known zero values and derive completed payout age',()=>{
 const draft=helpers.blankInvestment([],true);
 const first={id:'a',provider:'One',product_name:'Wertpapierdepot',contract_number:'1',start_date:'2020-01-01',end_date:'2050-05-01',contribution_cents:30000,payment_frequency:'quarterly',current_value_cents:0,total_contributions_cents:0,valuation_date:'2026-08-31'};
 const d=helpers.applyContract(draft,first,'1983-06-01');assert.equal(d.monthly,'100,00');assert.equal(d.current_value,'0,00');assert.equal(d.contributions,'0,00');assert.equal(d.planned_payout_age,'66');assert.equal(d.kind,'depot');
 const next=helpers.applyContract(d,{...first,id:'b',start_date:null,end_date:null,total_contributions_cents:null,current_value_cents:null,contribution_cents:null},null);assert.equal(next.monthly,'');assert.equal(next.contributions,'');assert.equal(next.contract_start_date,'');assert.equal(next.current_value,'');
});
test('actual paid amounts are never estimated from monthly amount and elapsed years',()=>{
 const contract={id:'a',provider:'One',product_name:'Fondsgebundene Rentenversicherung',contract_number:null,start_date:'2020-01-01',end_date:'2040-01-01',contribution_cents:25000,payment_frequency:'monthly'};
 const d=helpers.applyContract(helpers.blankInvestment([],true),contract,null);assert.equal(d.contributions,'');assert.equal(d.agreed_contribution_sum,'60000,00');assert.match(d.import_note,/vorgeschlagen/);
});
test('empty, malformed and negative amounts are not silently converted to zero',()=>{
 for(const input of ['', 'abc','-5','12,34,56','Infinity']) assert.equal(helpers.readMoney(input),null);
 assert.equal(helpers.readMoney('0'),0);assert.equal(helpers.readMoney('10.000'),1000000);assert.equal(helpers.readMoney('10.000,50'),1000050);assert.equal(helpers.readMoney('12.50'),1250);
});
test('2027 grant bands, minimum, children and once-only bonus; no invented eligibility',()=>{
 const base={year:2027,annualOwn:1800,children:2,eligibility:'direct',bonusEligible:true,bonusReceived:false};
 assert.deepEqual(retirementGrant(base),{basic:540,children:600,bonus:200,total:1340});
 assert.equal(retirementGrant({...base,annualOwn:119}).total,0);
 assert.equal(retirementGrant({...base,annualOwn:120,children:0,bonusEligible:false}).total,60);
 assert.equal(retirementGrant({...base,annualOwn:360,children:0,bonusEligible:false}).total,180);
 assert.equal(retirementGrant({...base,bonusReceived:true}).bonus,0);
 for(const eligibility of ['unchecked','indirect'])assert.equal(retirementGrant({...base,eligibility}),null);
 assert.equal(retirementGrant({...base,year:2026}),null);assert.equal(retirementGrant({...base,annualOwn:6841}),null);
});
test('non-insurance investments cannot enter the insurance tax helper',async()=>{
 const {currentTaxModel,qualifiesFor1262}=await vite.ssrLoadModule('/app/investments.tsx');
 for(const tax_model of ['depot','building_savings','retirement_depot','other']) {assert.equal(qualifiesFor1262({tax_model}),false);assert.throws(()=>currentTaxModel({tax_model}),/Insurance/);}
});
