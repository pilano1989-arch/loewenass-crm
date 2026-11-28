import test,{after} from 'node:test';
import assert from 'node:assert/strict';
import {fileURLToPath} from 'node:url';
import React from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {createServer} from 'vite';
const root=fileURLToPath(new URL('..',import.meta.url));
const vite=await createServer({appType:'custom',configFile:false,root,resolve:{alias:{'@':root}},server:{middlewareMode:true,ws:false}});after(()=>vite.close());
const {default:Workdesk}=await vite.ssrLoadModule('/app/crm-workdesk.tsx');
test('workdesk presents own/team as two explicit buttons instead of a team checkbox',()=>{
 for(const role of ['admin','backoffice']){
  const html=renderToStaticMarkup(React.createElement(Workdesk,{role,onOpen(){}}));
  assert.match(html,/aria-label="Aufgabenauswahl"/);assert.match(html,/Eigene Aufgaben/);assert.match(html,/Team-Aufgaben/);
  assert.match(html,/aria-pressed="true"/);assert.match(html,/aria-pressed="false"/);
  assert(!html.includes('Gesamtes freigegebenes Team anzeigen'));assert(!html.includes('type="checkbox"'));
 }
});
test('a VP receives no team control before the server confirms leadership scope',()=>{
 const html=renderToStaticMarkup(React.createElement(Workdesk,{role:'advisor',onOpen(){}}));
 assert(html.includes('Eigene Aufgaben'));assert(!html.includes('Team-Aufgaben'));assert(!html.includes('Asana-Aufgaben werden noch nicht automatisch übernommen'));
});
