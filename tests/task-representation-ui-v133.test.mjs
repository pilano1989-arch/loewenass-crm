import test,{after} from 'node:test';
import assert from 'node:assert/strict';
import {fileURLToPath} from 'node:url';
import React from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {createServer} from 'vite';
const root=fileURLToPath(new URL('..',import.meta.url));
const vite=await createServer({appType:'custom',configFile:false,root,resolve:{alias:{'@':root}},server:{middlewareMode:true,ws:false}});after(()=>vite.close());
const {RepresentationFields}=await vite.ssrLoadModule('/app/task-representation.tsx');
test('representation form requires a concrete task, reason, deadline and explicit urgency attestation',()=>{
 const html=renderToStaticMarkup(React.createElement(RepresentationFields,{value:{deputy_profile_id:'vp',assignment_text:'Handle the actual request',reason_code:'absence',deadline_reason:'Deadline cannot otherwise be met',required_by:'2026-12-01T12:00:00Z',deadline_at_risk:true},people:[{id:'vp',name:'Eligible Deputy',email:'vp@example.invalid'}],onChange(){}}));
 assert(html.includes('Eligible Deputy'));assert(html.includes('Vertretungsgrund'));assert(html.includes('Erforderlich erledigt bis'));assert(html.includes('rechtzeitige Erledigung'));assert(html.includes('type="datetime-local"'));assert(html.includes('checked=""'));assert(!html.includes('PIN'));assert(!html.includes('Passwort'));
 assert((html.match(/required=""/g)||[]).length>=6);
});
