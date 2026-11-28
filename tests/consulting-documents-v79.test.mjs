import assert from 'node:assert/strict';
import test from 'node:test';
import fs from 'node:fs/promises';
import {PDFDocument,PDFTextField,PDFDropdown} from 'pdf-lib';
import {CONSULTING_ASSETS,CONSULTING_CATALOG} from '../server/consulting-assets.mjs';
import {consultingDocumentsApi} from '../worker/consulting-documents-api.mjs';
import {crmLinksApi} from '../worker/crm-links-api.mjs';
import {fillConsultingPdf,readConsultingValues,consultingPdfPreview,uniqueConsultingFields} from '../lib/consulting-pdf.mjs';

const id='11111111-1111-4111-8111-111111111111';
const env={SUPABASE_URL:'https://synthetic.supabase.test',SUPABASE_PUBLISHABLE_KEY:'synthetic-publishable'};
const auth={authorization:'Bearer synthetic-existing-internal-session'};
const request=(name='vertragsbestandsaufnahme',format='blank',headers=auth,method='GET')=>new Request('https://pillig-koeln.de/api/crm/consulting-documents/'+name+'?format='+format,{headers,method});
function upstream(role='advisor',active=true){const calls=[];return {calls,fetch:async(url,options)=>{calls.push(url);if(url.endsWith('/rpc/la_partner_forms_v114'))return Response.json({broker_email:'partner@example.invalid',broker_number:'0173/9999'});if(url.endsWith('/rpc/la_management_v100'))return Response.json(JSON.parse(options.body).p_data.documents.map(d=>({...d,state:'unreviewed',allowed:true})));return url.endsWith('/auth/v1/user')?Response.json({id,user_metadata:{role:'admin'}}):Response.json([{id,role,is_active:active}]);}};}
const bytes=asset=>new Uint8Array(Buffer.from(asset,'base64'));

test('templates are authenticated, role-scoped and never available through cross-site, anonymous or mutation requests',async()=>{
 const source=upstream();
 for(const [req,status] of [[request(undefined,undefined,{}),401],[request(undefined,undefined,{...auth,origin:'https://other.test'}),403],[request(undefined,undefined,auth,'POST'),405]]){
  const response=await consultingDocumentsApi(req,env,source.fetch);assert.equal(response.status,status);assert.match(response.headers.get('cache-control'),/no-store/);
 }
 assert.equal(source.calls.length,0);
 for(const [role,active] of [['customer',true],['advisor',false],['unexpected',true]])assert.equal((await consultingDocumentsApi(request(),env,upstream(role,active).fetch)).status,403);
 for(const role of ['advisor','backoffice','admin']){
  const source=upstream(role);const response=await consultingDocumentsApi(request(),env,source.fetch);assert.equal(response.status,200);assert.equal(source.calls.length,3);assert.equal(response.headers.get('content-type'),'application/pdf');assert.match(response.headers.get('content-disposition'),/02-FO_Vertragsbestandsaufnahme/);assert.equal(Buffer.from(await response.arrayBuffer()).subarray(0,5).toString(),'%PDF-');
 }
});

test('catalog has exactly the nine supplied documents and known routes cannot expose arbitrary source files',async()=>{
 assert.equal(CONSULTING_CATALOG.length,9);assert.equal(CONSULTING_CATALOG.filter(item=>item.editable).length,8);
 const response=await crmLinksApi(new Request('https://pillig-koeln.de/api/crm/links',{headers:auth}),env,upstream().fetch),body=await response.json();
 assert.equal(body.groups.find(group=>group.id==='collections').title,'Ausarbeitung & Beratung');assert.equal(body.documents.length,9);
 for(const item of CONSULTING_CATALOG){const response=await consultingDocumentsApi(request(item.id,'blank'),env,upstream().fetch);const pdf=await PDFDocument.load(await response.arrayBuffer());assert.equal(pdf.getPageCount(),item.pages);assert.ok(!JSON.stringify(item).includes('base64'));}
 assert.equal((await consultingDocumentsApi(request('not-a-template'),env,upstream().fetch)).status,404);
 assert.equal((await consultingDocumentsApi(request('core-satellite','editable'),env,upstream().fetch)).status,400);
 assert.equal((await consultingDocumentsApi(request('core-satellite','unexpected'),env,upstream().fetch)).status,400);
});

test('all editable forms round-trip real canonical values; download stays editable while the preview is read-only',async()=>{
 const font=await fs.readFile(new URL('../public/advice-fonts/LA-Sans.ttf',import.meta.url));
 for(const item of CONSULTING_CATALOG.filter(item=>item.editable)){
  const asset=CONSULTING_ASSETS[item.id],source=bytes(asset.editable),values=await readConsultingValues(source,asset.schema),fields=uniqueConsultingFields(asset.schema);
  const textField=fields.find(field=>field.type==='text');values[textField.key]='Özdemir';
  const choice=fields.find(field=>field.type==='choice');if(choice)values[choice.key]=choice.options.at(-1);
  const result=await fillConsultingPdf(source,asset.schema,values,font),restored=await readConsultingValues(result,asset.schema);
  assert.deepEqual(restored,values);const pdf=await PDFDocument.load(result);assert.equal(pdf.getPageCount(),item.pages);
  for(const field of pdf.getForm().getFields().filter(field=>field instanceof PDFTextField||field instanceof PDFDropdown))assert.equal(field.isReadOnly(),['broker_number','broker_email'].includes(field.getName()));
  const preview=await PDFDocument.load(await consultingPdfPreview(result));assert.ok(preview.getForm().getFields().every(field=>field.isReadOnly()));
  assert.equal((await readConsultingValues(result,asset.schema))[textField.key],'Özdemir');
 }
 const schema=CONSULTING_ASSETS.vertragsbestandsaufnahme.schema;
 assert.equal(new Set(schema.fields.filter(field=>field.key.endsWith('_insurer')).map(field=>field.key)).size,22);
 assert.equal(schema.fields.filter(field=>field.key==='customer_name').length,3);
});

test('wrong documents, long text, unsupported choices and overflowing lines are rejected instead of silently changing the result',async()=>{
 const asset=CONSULTING_ASSETS.vertragsbestandsaufnahme,source=bytes(asset.editable),font=await fs.readFile(new URL('../public/advice-fonts/LA-Sans.ttf',import.meta.url)),values=await readConsultingValues(source,asset.schema);
 await assert.rejects(()=>readConsultingValues(bytes(CONSULTING_ASSETS['core-satellite'].blank),asset.schema),/derselben Vorlage/);
 await assert.rejects(()=>fillConsultingPdf(source,asset.schema,{...values,customer_name:'x'.repeat(101)},font),/100 Zeichen/);
 await assert.rejects(()=>fillConsultingPdf(source,asset.schema,{...values,contract_01_status:'arbitrary'},font),/gültige Auswahl/);
 await assert.rejects(()=>fillConsultingPdf(source,asset.schema,{...values,customer_email:'W'.repeat(80)},font),/nicht vollständig/);
});

test('the postponed customer brief entry points are removed from live UI while historical notes remain normal staff notes',async()=>{
 for(const file of ['../app/page.tsx','../app/customer-data.tsx','../app/consultation-notes.tsx','../app/crm-links.tsx'])assert.doesNotMatch(await fs.readFile(new URL(file,import.meta.url),'utf8'),/advice=new|AdviceWorkspace|Kundenkurzakte erstellen|links&advice=/);
 const source=await fs.readFile(new URL('../app/consulting-documents.tsx',import.meta.url),'utf8');assert.doesNotMatch(source,/localStorage|\.rpc\(|p_customer_id/);
});
