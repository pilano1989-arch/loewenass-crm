import test,{after} from 'node:test';import assert from 'node:assert/strict';import {fileURLToPath} from 'node:url';
import React from 'react';import {renderToStaticMarkup} from 'react-dom/server';import {createServer} from 'vite';
import {CONSULTING_CATALOG} from '../server/consulting-assets.mjs';
const root=fileURLToPath(new URL('..',import.meta.url));
const vite=await createServer({appType:'custom',configFile:false,root,resolve:{alias:{'@':root}},server:{middlewareMode:true}});after(()=>vite.close());
const {DocumentRegisterView}=await vite.ssrLoadModule('/app/crm-document-register.tsx');
test('Acquisition and all four consultation areas render in order, with explicit missing-file placeholders and no invented approvals',()=>{
 const html=renderToStaticMarkup(React.createElement(DocumentRegisterView,{sources:CONSULTING_CATALOG,rows:[{id:'internal',document_id:'LA-HB-CRM',title:'Allgemeines Handbuch',version:'1',status:'draft'}],onCreate(){},onEdit(){}}));
 assert.equal((html.match(/<h4 /g)||[]).length,6);assert(html.indexOf('Kundenakquise')<html.indexOf('Strategiegespräch'));assert(html.indexOf('Strategiegespräch')<html.indexOf('Ausarbeitung'));assert(html.indexOf('Ausarbeitung')<html.indexOf('Konzeptgespräch'));assert(html.indexOf('Konzeptgespräch')<html.indexOf('Laufende Betreuung'));
 assert.equal((html.match(/Noch keine Dokumente hochgeladen/g)||[]).length,1);assert.equal((html.match(/noch nicht hochgeladen/g)||[]).length,2);assert.equal((html.match(/Neue Fassung erfassen/g)||[]).length,10);
 assert(html.includes('Sonstige'));assert(html.indexOf('Allgemeines Handbuch')>html.indexOf('Sonstige'));assert.equal((html.match(/LA-HB-CRM/g)||[]).length,1);assert(html.includes('Noch keine Akquiseunterlagen hinterlegt'));assert(html.includes('PowerPoint-Präsentationen'));assert(html.includes('02-FO_Vertragsbestandsaufnahme'));assert(html.includes('03-UP_Maklerunterlagen_komplett'));assert(!html.includes('Freigabe:'));assert(!html.includes('Freigegebene Fassung'));
});
