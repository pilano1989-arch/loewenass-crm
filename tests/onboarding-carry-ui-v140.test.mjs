import test,{after} from 'node:test';import assert from 'node:assert/strict';import {fileURLToPath} from 'node:url';import React from 'react';import {renderToStaticMarkup} from 'react-dom/server';import {createServer} from 'vite';
const root=fileURLToPath(new URL('..',import.meta.url)),vite=await createServer({appType:'custom',configFile:false,root,resolve:{alias:{'@':root}},server:{middlewareMode:true,hmr:false}});after(()=>vite.close());
const {TodoRow}=await vite.ssrLoadModule('/app/onboarding-todos.tsx'),{default:Applicant}=await vite.ssrLoadModule('/app/onboarding-case.tsx');
test('a strict carried task keeps its editable result and original attachments but visibly locks the date',()=>{
 const row={id:'one',case_id:'case',step_id:'day1',todo_id:'exercise',label_snapshot:'Leitfaden üben',target_title:'Tag 4',status:'open',notes:'Vorbereitung läuft',due_on:'2026-11-20',revision:3,strict_deferred:true,deferral_history:[{from_title:'Tag 3',to_title:'Tag 4',by_name:'Führungskraft',at:'2026-11-18T12:00:00Z',reason:'Dringender betrieblicher Einsatz'}]};
 const files=[{id:'file',kind:'onboarding',case_id:'case',step_id:'day1',todo_id:'exercise',title:'Übungsunterlage',filename:'Uebung.pdf',path:'cases/one.pdf',size:20,confirmed:true}];
 const html=renderToStaticMarkup(React.createElement(TodoRow,{definition:{id:'exercise',label:row.label_snapshot},initial:row,files,editable:true,isAdmin:true,onState:()=>{},onFilesSaved:()=>{}}));
 assert(html.includes('kein weiteres Aufschieben'));assert.match(html,/<input[^>]*type="date"[^>]*disabled=""/);assert(!/<textarea[^>]*\sdisabled=/.test(html));assert(html.includes('Übungsunterlage'));assert(html.includes('Tag 3 → Tag 4'));assert(html.includes('Führungskraft'));assert(html.includes('Dringender betrieblicher Einsatz'));
});
test('completed step counters do not falsely label an unaccepted onboarding as completed',()=>{
 const phase={id:'day5',title:'Premium-Systeme',checks:[],features:{keys:false,forms:false,order:false,approval:false,booking:false}},item={id:'case',kind:'onboarding',person_name:'Testperson',lifecycle:'active',can_edit:true,revision:1,template:{version:1,steps:[phase]},steps:{day5:{status:'done',checks:{}}}};
 const html=renderToStaticMarkup(React.createElement(Applicant,{detail:{case:item,files:[],events:[]},profile:{role:'admin'},owners:[],calendlyUrl:'',onBack:()=>{},onReload:async()=>{},provider:async()=>{throw Error('No SSR network');}}));
 assert(html.includes('Schritte abgeschlossen · Zwischenaufgaben prüfen'));assert(html.includes('Onboarding abschließen &amp; ins aktive Team übernehmen'));assert(!html.includes('Als Vertriebspartner übernommen'));
});
