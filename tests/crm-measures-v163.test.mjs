import test,{after} from 'node:test';import assert from 'node:assert/strict';import React from 'react';import {renderToStaticMarkup} from 'react-dom/server';import {createServer} from 'vite';import {fileURLToPath} from 'node:url';import {measureGroups,measureResolved,measureStepDirty} from '../app/crm-measures-model.mjs';import {derivedStepStatus} from '../app/crm-process-status.mjs';
const root=fileURLToPath(new URL('..',import.meta.url)),vite=await createServer({appType:'custom',configFile:false,root,resolve:{alias:{'@':root}},server:{middlewareMode:true,ws:false}});after(()=>vite.close());const {CustomerMeasureList,MeasureRow}=await vite.ssrLoadModule('/app/crm-customer-documents.tsx');
const checks=[{id:'c1',label:'Bedarf besprechen'},{id:'c2',label:'Pflichtunterlage ablegen',document_required:true},{id:'c3',label:'Rückfrage klären'}],saved={measures:{c1:{status:'done',reason:''},c2:{status:'done',reason:''},c3:{status:'na',reason:'Kein Klärungsbedarf'}}},files=[{id:'f',step_id:'strategy',measure_id:'c2',confirmed:false}],props={caseId:'synthetic',stage:'strategy',checks,savedStep:saved,step:saved,files,editable:true,onChange(){},onSaved(){}};
test('completed grouping requires a confirmed document in the right step and measure, or a justified exemption',()=>{assert.deepEqual(measureGroups(checks,saved,files,'strategy').open.map(x=>x.id),['c2']);for(const file of [{...files[0],confirmed:true,step_id:'concept'},{...files[0],confirmed:true,measure_id:'c3'}])assert.equal(measureResolved(checks[1],saved,[file],'strategy'),false);assert.equal(measureResolved(checks[1],saved,[{...files[0],confirmed:true}],'strategy'),true);assert.equal(measureResolved(checks[1],{measures:{c2:{status:'na',reason:''}}},[],'strategy'),false);assert.equal(measureResolved(checks[1],{measures:{c2:{status:'na',reason:'Not needed'}}},[],'strategy'),true);});
test('a local change stays in its saved group until the step is confirmed and a missing document keeps the step working',()=>{const draft={measures:{c1:{status:'done',reason:''}}};assert.equal(measureGroups([checks[0]],{},[],'strategy').open.length,1);assert.equal(measureStepDirty(draft,{}),true);assert.equal(measureStepDirty({status:'open',checks:{}},undefined),false);assert.equal(derivedStepStatus({kind:'customer',case_type:'consultation'},saved,{checks},'strategy',null,files),'working');assert.equal(derivedStepStatus({kind:'customer',case_type:'consultation'},saved,{checks},'strategy',null,[{...files[0],confirmed:true}]),'done');});
test('the initial measure list hides upload forms and keeps completed rows in a disclosure with an accessible count',()=>{const html=renderToStaticMarkup(React.createElement(CustomerMeasureList,props));assert(html.includes('2 von 3 Maßnahmen erledigt'));assert(html.includes('Erledigte Maßnahmen (2)'));assert(html.includes('Pflichtunterlage fehlt'));assert(!html.includes('type="file"'));assert(!html.includes('PDF-Unterlagen'));assert(!html.includes('Dokument öffnen'));assert.equal((html.match(/aria-expanded="false"/g)||[]).length,3);});
test('read-only rows cannot change a status or exemption and retain file viewing without an upload',()=>{const html=renderToStaticMarkup(React.createElement(MeasureRow,{...props,measure:checks[2],editable:false,expanded:true}));assert(html.includes('aria-label="Status: Rückfrage klären" disabled=""'));assert(html.includes('aria-label="Begründung: Rückfrage klären"'));assert(html.includes('PDF-Unterlagen'));assert(!html.includes('type="file"'));});

test('appointment actions use the configured Calendly address beside their measure',()=>{
 const calendlyUrl='https://calendly.com/synthetic';
 for(const [stage,label] of [['strategy','Folgetermin vereinbart'],['preparation','Termin fürs Konzeptgespräch vereinbart']]){
  const render=(url,caption)=>renderToStaticMarkup(React.createElement(MeasureRow,{...props,stage,calendlyUrl:url,measure:{id:'c3',label:caption},step:{}}));
  const row=render(calendlyUrl,label);
  assert.match(row,/href="https:\/\/calendly\.com\/synthetic" target="_blank"/);
  assert.match(row,/Termin vereinbaren/);
  assert.doesNotMatch(render('',label),/Termin vereinbaren/);
  assert.doesNotMatch(render('https://example.invalid',label),/Termin vereinbaren/);
  assert.doesNotMatch(render(calendlyUrl,'Eigene Maßnahme'),/Termin vereinbaren/);
 }
});

test('the preparation destination lists category 02 documents and keeps their existing availability',async()=>{
 const {CrmLinksView}=await vite.ssrLoadModule('/app/crm-links.tsx');
 const docs=[{id:'first',title:'Vorlage Ausarbeitung',categoryId:'02',available:false,controlMessage:'Freigabe ausstehend'},
             {id:'other',title:'Andere Phase',categoryId:'03'}];
 const page=mode=>renderToStaticMarkup(React.createElement(CrmLinksView,{
  groups:[{id:'collections',title:'Alle Vorlagen',links:[]}],documents:docs,preparationOnly:mode
 }));
 const filtered=page(true);
 assert.match(filtered,/Vorlage Ausarbeitung/);
 assert.match(filtered,/Freigabe ausstehend/);
 assert.doesNotMatch(filtered,/Andere Phase|Alle Vorlagen/);
 assert.match(page(false),/Andere Phase/);
});
