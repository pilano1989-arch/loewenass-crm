import test,{after} from 'node:test';import assert from 'node:assert/strict';import {fileURLToPath} from 'node:url';import React from 'react';import {renderToStaticMarkup} from 'react-dom/server';import {createServer} from 'vite';
const root=fileURLToPath(new URL('..',import.meta.url)),vite=await createServer({appType:'custom',configFile:false,root,resolve:{alias:{'@':root}},server:{middlewareMode:true,hmr:false}});after(()=>vite.close());
const {OnboardingFields}=await vite.ssrLoadModule('/app/onboarding-design.tsx');const {WorkflowFiles}=await vite.ssrLoadModule('/app/crm-workflow-files.tsx');
test('Custom field names and option labels render while option IDs remain stable and stored answers selected',()=>{
 const html=renderToStaticMarkup(React.createElement(OnboardingFields,{phase:{id:'custom',fields:[{id:'f1',label:'Meine Auswahl',type:'select',options:[{id:'one',label:'Eigener Wert'},{id:'two',label:'Anderer Wert'}]},{id:'f2',label:'Zwischenaufgabe',type:'textarea'},{id:'f3',label:'Bestätigung',type:'checkbox'}]},values:{f1:'two',f2:'Bereits vorbereitet',f3:true},disabled:false,onChange:()=>{}}));
 assert(html.includes('Meine Auswahl'));assert(html.includes('value="two" selected=""'));assert(html.includes('Anderer Wert'));assert(html.includes('Bereits vorbereitet'));assert(html.includes('checked=""'));
});
test('Only onboarding gets batch files and miniatures; customers keep the established PDF-only flow',()=>{
 const common={stepId:'kickoff',caseId:'case',files:[{id:'one',case_id:'case',kind:'onboarding',step_id:'kickoff',title:'Beratermappe',filename:'Guide.pdf',path:'cases/case/one.pdf',size:80,confirmed:true,created_at:'2026-11-13T12:00:00Z'}],editable:true,isAdmin:true,onSaved:()=>{}};
 const onboarding=renderToStaticMarkup(React.createElement(WorkflowFiles,{...common,kind:'onboarding'}));assert(onboarding.includes('multiple=""'));assert(onboarding.includes('Beratermappe'));assert(onboarding.includes('Dateien hinzufügen'));assert(onboarding.includes('.docx'));assert(!onboarding.includes('PDF auswählen'));
 const customer=renderToStaticMarkup(React.createElement(WorkflowFiles,{...common,kind:'customer',files:[]}));assert(customer.includes('PDF auswählen'));assert(!customer.includes('multiple=""'));assert(!customer.includes('.docx'));
});
