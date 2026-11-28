import test,{after} from 'node:test';import assert from 'node:assert/strict';import {fileURLToPath} from 'node:url';import React from 'react';import {renderToStaticMarkup} from 'react-dom/server';import {createServer} from 'vite';
const root=fileURLToPath(new URL('..',import.meta.url));const vite=await createServer({appType:'custom',configFile:false,root,resolve:{alias:{'@':root}},server:{middlewareMode:true,ws:false}});after(()=>vite.close());
const {default:VacationYear}=await vite.ssrLoadModule('/app/crm-vacation-year.tsx');
const {AbsenceFields,AbsenceEntry,default:Absence}=await vite.ssrLoadModule('/app/crm-absence.tsx');
test('self-reporting does not expose deputy assignment; vacation is a planning entry with no made-up remaining balance',()=>{
 const args={draft:{kind:'absence',starts_on:'2026-11-16',ends_on:'2026-11-20',deputy_id:'',note:''},onChange(){},people:[{id:'x',name:'Deputy'}]};
 const vp=renderToStaticMarkup(React.createElement(AbsenceFields,{...args,canManage:false}));assert(vp.includes('Admin oder Backoffice'));assert(!vp.includes('Vertriebsperson auswählen'));
 const bo=renderToStaticMarkup(React.createElement(AbsenceFields,{...args,canManage:true}));assert(bo.includes('Vertriebsperson auswählen'));assert(bo.includes('Bis einschließlich'));assert(bo.includes('Urlaubsplanung'));
 const page=renderToStaticMarkup(React.createElement(Absence,{embedded:true,onClose(){},onChanged(){}}));assert(page.includes('35 Tage pro Jahr'));assert(page.includes('Nur die Geschäftsführung genehmigt Urlaub'));assert(!page.includes('role="dialog"'));
 const leave=renderToStaticMarkup(React.createElement(AbsenceFields,{...args,draft:{...args.draft,kind:'vacation'},canManage:false}));assert(leave.includes('5 Urlaubstage (Mo–Fr, NRW)'));assert(leave.includes('Ausschließlich die Geschäftsführung genehmigt ihn'));
 const nrw=renderToStaticMarkup(React.createElement(AbsenceFields,{...args,draft:{...args.draft,kind:'vacation',starts_on:'2026-06-01',ends_on:'2026-06-05'},canManage:false}));assert(nrw.includes('4 Urlaubstage (Mo–Fr, NRW)'));assert(nrw.includes('gesetzliche NRW-Feiertage zählen nicht'));
});

test('only Admin sees final vacation approval, approved vacation cannot be edited and BO cannot cancel it',()=>{
 const row={id:'a',advisor_id:'vp',deputy_id:'deputy',deputy_name:'Vertretung',starts_on:'2026-11-17',ends_on:'2026-11-20',kind:'vacation',state:'pending',note:'',revision:2,vacation_days:4};
 const render=(canManage,canApprove,a=row)=>renderToStaticMarkup(React.createElement(AbsenceEntry,{a,canManage,canApprove,busy:false,onEdit(){},onAction(){}}));
 assert(render(true,true).includes('Urlaub genehmigen'));assert(!render(true,false).includes('Urlaub genehmigen'));assert(!render(false,false).includes('Urlaub genehmigen'));
 const approved={...row,state:'approved',approved_at:'2026-11-17T10:00:00Z'};
 assert(!render(true,false,approved).includes('Aufheben'));assert(render(true,true,approved).includes('Aufheben'));assert(!render(true,true,approved).includes('Planung bearbeiten'));assert(render(false,false,approved).includes('Urlaub genehmigt'));
 assert(!render(true,true,{...row,deputy_id:null}).includes('Urlaub genehmigen'));
});

test('annual planning shows deadlines, reserved days and provisional carry without inventing an opening balance',()=>{
 const base={items:[],people:[],can_manage:true,can_approve_vacation:true,self_id:'x',annual_vacation_days:35,vacation_policy_configured:true};
 const render=data=>renderToStaticMarkup(React.createElement(VacationYear,{data,busy:false,onAction:async()=>{}}));
 const unknown=render({...base,year_balance:{year:2027,needs_opening:true,submission_due:'2026-10-31',approval_target:'2026-11-15',approval_due:'2026-11-30'}});
 assert(unknown.includes('Startstand einmalig bestätigen'));assert(unknown.includes('31.10.2026'));assert(unknown.includes('15.11.2026'));assert(unknown.includes('30.11.2026'));assert(!unknown.includes('Noch verplanbar'));
 assert(!render({...base,can_approve_vacation:false,year_balance:{year:2027,needs_opening:true}}).includes('Startstand einmalig bestätigen'));
 const known=render({...base,opening:{starts_year:2026,carry_days:2,used_elsewhere:30,note:'Bestätigt',revision:1},year_balance:{year:2027,needs_opening:false,budget:40,carry_days:5,carry_provisional:true,approved_days:20,pending_days:15,external_used:0,taken_days:0,unplanned_days:5,must_plan_days:0,next_carry:5,next_carry_provisional:true,plan_state:'not_submitted',plan_revision:0}});
 assert(known.includes('Noch verplanbar'));assert(known.includes('Jahresplanung einreichen'));assert(known.includes('Prognose aus dem Vorjahr'));assert(known.includes('Genehmigte zukünftige Tage sind bereits reserviert'));
 const waiting=render({...base,year_balance:{year:2027,needs_opening:false,budget:35,unplanned_days:35,must_plan_days:30,plan_state:'not_submitted'}});assert(waiting.includes('30 Tage verplanen'));assert(/disabled[^>]*>Jahresplanung einreichen/.test(waiting));
});
