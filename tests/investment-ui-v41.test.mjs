import assert from 'node:assert/strict';
import {readFile,access} from 'node:fs/promises';
import test,{after} from 'node:test';
import {fileURLToPath} from 'node:url';
import {createServer} from 'vite';
import React from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {validateFundManifest} from '../scripts/validate-fund-manifest.mjs';
const root=fileURLToPath(new URL('..',import.meta.url));
const vite=await createServer({appType:'custom',configFile:false,root,resolve:{alias:{'@':root}},server:{middlewareMode:true,hmr:false}});
after(()=>vite.close());
const {GoalPicturePicker}=await vite.ssrLoadModule('/app/investment-goals.tsx');
const {InvestmentCalculator}=await vite.ssrLoadModule('/app/investment-calculator.tsx');
const {applyContract,blankInvestment}=await vite.ssrLoadModule('/app/investment-contract.ts');
test('goal selection uses all four existing images and accessible selected radios',async()=>{
 const html=renderToStaticMarkup(React.createElement(GoalPicturePicker,{value:'home',onChange:()=>{}}));
 assert.equal((html.match(/type="radio"/g)||[]).length,4);assert.match(html.match(/<input[^>]*value="home"[^>]*>/)?.[0]||'',/checked/);
 for(const file of ['goal-retirement.webp','goal-car.jpeg','goal-home.webp','goal-travel.webp']){assert.ok(html.includes('/'+file));await access(root+'/public/'+file);}
});
test('customer calculator omits fund prices but keeps tax details and goal image; staff retains control data',()=>{
 const props={funds:[{id:'f',short_name:'Global Technology',isin:'LU0099574567',share_class:'A (EUR)'}],fundValues:[{fund_id:'f',value_date:'2026-09-11',unit_price:94.08}]};
 const customer=renderToStaticMarkup(React.createElement(InvestmentCalculator,props));const staff=renderToStaticMarkup(React.createElement(InvestmentCalculator,{...props,staff:true}));
 assert.doesNotMatch(customer,/Gespeicherter Anteilspreis|94,08/);assert.match(customer,/Steuerliche Bewertung/);assert.match(customer,/goal-retirement.webp/);assert.match(staff,/94,08/);
});
test('missing contributions may be assumed through the valuation date; known amounts and unknown account value are preserved',()=>{
 const c={id:'x',provider:'Fixture',product_name:'Fondsgebundene Rentenversicherung',contract_number:null,start_date:'2026-01-01',end_date:'2028-01-01',payment_frequency:'quarterly',contribution_cents:30000,current_value_cents:null,total_contributions_cents:null,valuation_date:'2026-09-11'};
 const r=applyContract(blankInvestment([],true),c,null);assert.equal(r.contributions,'900,00');assert.equal(r.details.contributions_assumed,true);assert.equal(r.current_value,'');
 const known=applyContract(blankInvestment([],true),{...c,total_contributions_cents:12345},null);assert.equal(known.contributions,'123,45');assert.equal(known.details.contributions_assumed,false);
});
test('pending packages require explicit permission and may never contain prices',()=>{
 const pending={schema_version:1,status:'pending',month_end:null,quotes:[]};
 assert.doesNotThrow(()=>validateFundManifest(pending,{allowPending:true}));
 assert.throws(()=>validateFundManifest(pending),/No complete, verified month package/);
 assert.throws(()=>validateFundManifest({...pending,quotes:[{}]},{allowPending:true}),/Pending manifest must not contain prices/);
 assert.throws(()=>validateFundManifest({schema_version:1,status:'ready',month_end:'2099-09-30',quotes:[]},{now:new Date('2026-10-12T00:00:00Z')}),/Cannot close the current\/future valuation date/);
});
test('the published ready package validates and matches its immutable monthly archive',async()=>{
 const contents=await readFile(root+'/public/fund-import/latest.json','utf8');
 const manifest=JSON.parse(contents);
 assert.doesNotThrow(()=>validateFundManifest(manifest));
 assert.equal(contents,await readFile(root+'/public/fund-import/history/'+manifest.month_end.slice(0,7)+'.json','utf8'));
});
