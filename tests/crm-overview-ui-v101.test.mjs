import test from 'node:test';import assert from 'node:assert/strict';import {after} from 'node:test';import {fileURLToPath} from 'node:url';
import React from 'react';import {renderToStaticMarkup} from 'react-dom/server';import {createServer} from 'vite';
const root=fileURLToPath(new URL('..',import.meta.url));
const vite=await createServer({appType:'custom',configFile:false,root,resolve:{alias:{'@':root}},server:{middlewareMode:true}});after(()=>vite.close());
const {default:CustomerOverview}=await vite.ssrLoadModule('/app/crm-customer-overview.tsx');
const contact={person_key:'lead',customer_id:null,name:'Test Contact',email:'test@example.invalid',phone:'123',is_active:true,status:'lead'};
const c={id:'case',title:'Beratung',owner_email:'advisor@example.invalid',next_action:'',due_at:null,lifecycle:'active',can_edit:true};
const render=(overrides={})=>renderToStaticMarkup(React.createElement(CustomerOverview,{contact,staff:false,company:false,consultation:c,cases:[c],caseId:'case',owners:[],version:0,onCase(){},onCreate(){},onDetails(){},onSaved(){},...overrides}));
test('Overview puts missing planning directly beside its fields without duplicate navigation',()=>{
 const html=render();assert(html.includes('Stammdaten'));assert(html.includes('Aktuelle Beratung'));assert(html.includes('Bitte nächsten Schritt festlegen'));assert(html.includes('Bitte Termin festlegen'));assert(html.includes('Planung bearbeiten'));assert(!html.includes('Zugang nicht aktiv'));assert(!html.includes('Angehörige'));assert(!html.includes('offene Schadenfälle'));assert(!html.includes('Offen:'));
});
test('Closed and nonexistent consultations have no false missing-plan warning',()=>{
 const closed=render({consultation:{...c,lifecycle:'closed'}});assert(!closed.includes('bg-amber-50'));assert(closed.includes('Vorgang beendet'));
 const empty=render({consultation:undefined,cases:[]});assert(!empty.includes('Bitte Termin festlegen'));assert(!empty.includes('Bitte nächsten Schritt festlegen'));assert(empty.includes('Noch kein Beratungsvorgang'));
});
test('Administrative master-data editing is hidden for advisors; readonly cases have no planning editor',()=>{
 const advisor=render({contact:{...contact,customer_id:'customer',status:'customer'},consultation:{...c,can_edit:false}});assert(!advisor.includes('Planung bearbeiten'));assert(!advisor.includes('Weitere Kundenangaben'));assert(advisor.includes('mit Admin oder Backoffice klären'));
 const admin=render({staff:true});assert(admin.includes('Bearbeiten'));assert(admin.includes('Zugang nicht aktiv')===false,'No inactive warning until the owner directory is available');
});
