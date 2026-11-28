import test,{after} from 'node:test';import assert from 'node:assert/strict';import {fileURLToPath} from 'node:url';import React from 'react';import {renderToStaticMarkup} from 'react-dom/server';import {createServer} from 'vite';
const root=fileURLToPath(new URL('..',import.meta.url)),vite=await createServer({appType:'custom',configFile:false,root,resolve:{alias:{'@':root}},server:{middlewareMode:true,hmr:false}});after(()=>vite.close());
const {CaseDeadlineEditor,DeadlineNotice}=await vite.ssrLoadModule('/app/crm-case-deadline.tsx');
const state={due_at:'2026-11-23T16:00:00Z',warning:'critical',escalated:true,vp_warn_on:'2026-11-16',management_warn_on:'2026-11-19'};
test('actual deadline entry has its own required date/source and makes no write to internal follow-up',()=>{
 const html=renderToStaticMarkup(React.createElement(CaseDeadlineEditor,{initial:null,busy:false,onSave:async()=>{}}));assert(html.includes('Tatsächliche Frist'));assert(html.includes('Quelle / Fundstelle'));assert.match(html,/<input(?=[^>]*required="")(?=[^>]*type="datetime-local")/);assert(html.includes('Frist gewahrt'));assert(html.includes('Frist entfallen'));assert(!html.includes('Interne Wiedervorlage'));assert.equal((html.match(/<button/g)||[]).length,1);
});
test('fulfilment requires its own evidence and explicit confirmation; busy saves cannot be resubmitted',()=>{
 const initial={...state,case_id:'case',source:'Schreiben in Asana',status:'met',proof:'Eingangsbestätigung der Gesellschaft',revision:2,resolved_at:'2026-11-19T09:00:00Z',history:[]};
 const html=renderToStaticMarkup(React.createElement(CaseDeadlineEditor,{initial,busy:true,onSave:async()=>{}}));assert(html.includes('Nachweis der Fristwahrung'));assert(html.includes('Eingangsbestätigung'));assert.match(html,/<input[^>]*required=""[^>]*type="checkbox"/);assert.match(html,/<fieldset disabled=""/);assert(html.includes('Wird gespeichert'));
});
test('escalations identify the real deadline and retain the VP as the person performing the work',()=>{
 const html=renderToStaticMarkup(React.createElement(DeadlineNotice,{state,escalation:true}));assert(html.includes('dringender Handlungsbedarf'));assert(html.includes('23.11.2026'));assert(html.includes('Backoffice und Geschäftsführung'));assert(html.includes('Bearbeitung durch den VP'));assert(html.includes('bg-red-50'));
 const overdue=renderToStaticMarkup(React.createElement(DeadlineNotice,{state:{...state,warning:'overdue'}}));assert(overdue.includes('Frist überschritten'));
});
