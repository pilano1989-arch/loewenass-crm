import test from 'node:test';import assert from 'node:assert/strict';
import {DOCUMENT_CATEGORIES,documentClassification,documentCategoryCode,documentTypeCode,isDocumentCodeComplete,documentRegisterGroups,sourceIdForDocumentCode} from '../lib/crm-document-catalog.mjs';
import {CONSULTING_CATALOG,CONSULTING_ASSETS} from '../server/consulting-assets.mjs';
import {crmLinksApi} from '../worker/crm-links-api.mjs';

test('Existing and new files use the requested four document areas and meaningful document types',()=>{
 assert.deepEqual(DOCUMENT_CATEGORIES.map(c=>[c.id,c.title]),[['AK','Kundenakquise'],['01','Strategiegespräch'],['02','Ausarbeitung'],['03','Konzeptgespräch'],['04','Laufende Betreuung'],['SO','Sonstige']]);
 const expected=[['vertragsbestandsaufnahme','02','FO'],['beduerfnispyramide','02','FO'],['core-satellite','02','IB'],['maklerunterlagen','03','UP'],['antragserfassung','03','FO'],['beitragserhoehung','04','FO'],['beitragsreduzierung','04','FO'],['einmalzahlung','04','FO'],['kapitalentnahme','04','FO']];
 assert.equal(CONSULTING_CATALOG.length,expected.length);
 for(const [id,area,type]of expected){const c=documentClassification(id),entry=CONSULTING_CATALOG.find(s=>s.id===id);assert.equal(c.categoryId,area);assert.equal(c.type,type);assert(entry.filename.startsWith(c.code));assert.match(entry.filename,/^[A-Za-z0-9_.-]+\.pdf$/);assert.equal(CONSULTING_ASSETS[id].metadata.filename,entry.filename);assert.equal(sourceIdForDocumentCode(c.code),id);}
 assert.equal(documentClassification('vertragsbestandsaufnahme').code,'02-FO_Vertragsbestandsaufnahme');
});
test('Categorization retains approval and version records and keeps missing PDFs separate from real documents',()=>{
 const rows=[{id:'old',document_id:'vertragsbestandsaufnahme',title:'Original title',version:'1.0',status:'retired'},{id:'current',document_id:'vertragsbestandsaufnahme',title:'Original title',version:'1.1',status:'approved'},{id:'care',document_id:'04-FO_Betreuungsgespraech',title:'Betreuung',version:'1',status:'draft'},{id:'legal',document_id:'LA-VERTRAG',title:'Kooperationsvertrag',version:'1',status:'draft'}];
 const before=JSON.stringify(rows),result=documentRegisterGroups(CONSULTING_CATALOG,rows),groups={...result,categories:result.categories.filter(c=>c.id!=='AK')};
 assert.equal(result.categories[0].id,'AK');assert.equal(result.categories[0].items.length,0);
 assert.equal(groups.categories[0].items.length,0);assert.deepEqual(groups.categories[1].items.map(i=>i.id),['vertragsbestandsaufnahme','beduerfnispyramide','core-satellite']);assert.deepEqual(groups.categories[2].items.map(i=>i.id),['maklerunterlagen','antragserfassung']);assert.deepEqual(groups.categories[3].items.map(i=>i.id),['beitragserhoehung','beitragsreduzierung','einmalzahlung','kapitalentnahme','04-FO_Betreuungsgespraech']);
 assert.equal(groups.categories[1].items[0].versions.length,2);assert.equal(groups.categories[1].items[0].versions[1],rows[1]);assert.equal(groups.other[0].id,'LA-VERTRAG');assert.equal(groups.categories[1].items[1].versions.length,0);
 assert(groups.categories[1].planned.includes('noch nicht hochgeladen'));assert(groups.categories[2].planned.includes('noch nicht hochgeladen'));assert.equal(JSON.stringify(rows),before);
});
test('New custom documents can change area without changing the type; source references remain stable',()=>{
 assert.equal(documentCategoryCode('','SO'),'SO-FO_');assert.equal(documentTypeCode('SO-FO_Leitfaden','SKR'),'SO-SKR_Leitfaden');assert.equal(documentCategoryCode('SO-SKR_Leitfaden','AK'),'AK-SKR_Leitfaden');assert.equal(documentClassification('SO-FO_Organisation').categoryId,'SO');assert(isDocumentCodeComplete('SO-FO_Organisation'));assert.equal(documentCategoryCode('','AK'),'AK-FO_');assert.equal(documentClassification('AK-PR_Unternehmensvorstellung').categoryId,'AK');assert.equal(documentClassification('AK-PR_Unternehmensvorstellung').type,'PR');assert.equal(documentCategoryCode('AK-PR_Unternehmensvorstellung','02'),'02-PR_Unternehmensvorstellung');assert.equal(documentCategoryCode('02-FO_Leitfaden','AK'),'AK-FO_Leitfaden');assert.equal(documentCategoryCode('AK-IB_Flyer',''),'Flyer');
 assert.equal(documentCategoryCode('','02'),'02-FO_');assert.equal(documentCategoryCode('02-IB_Hinweise','04'),'04-IB_Hinweise');assert.equal(documentCategoryCode('04-FO_Betreuung',''),'Betreuung');assert.equal(documentCategoryCode('LA-Vertrag','03'),'03-FO_LA-Vertrag');
 assert.equal(documentCategoryCode('vertragsbestandsaufnahme','01'),'vertragsbestandsaufnahme');assert.equal(documentClassification('LA-HB-CRM').categoryId,'');assert.equal(documentClassification(null).categoryId,'');assert.equal(documentClassification('__proto__').categoryId,'');assert.equal(sourceIdForDocumentCode('unknown'),null);
});
test('The authenticated catalog sends document codes without renaming release-control or workflow IDs',async()=>{
 const env={SUPABASE_URL:'https://test.invalid',SUPABASE_PUBLISHABLE_KEY:'test-public-key'},id='11111111-1111-4111-8111-111111111111';
 const fetcher=async(url,options)=>{if(url.endsWith('/auth/v1/user'))return Response.json({id});if(url.includes('/profiles?'))return Response.json([{id,role:'backoffice',is_active:true}]);const request=JSON.parse(options.body);assert.equal(request.p_action,'document_status_batch');assert.deepEqual(request.p_data.documents.map(d=>d.document_id).sort(),CONSULTING_CATALOG.map(d=>d.id).sort());return Response.json(request.p_data.documents.map(d=>({document_id:d.document_id,state:'draft',allowed:false})));};
 const r=await crmLinksApi(new Request('https://app.invalid/api/crm/links',{headers:{authorization:'Bearer synthetic-internal-session-token'}}),env,fetcher);assert.equal(r.status,200);
 for(const doc of (await r.json()).documents){const c=documentClassification(doc.id);assert.equal(doc.documentCode,c.code);assert.equal(doc.categoryId,c.categoryId);assert.equal(doc.documentType,c.type);assert.equal(doc.controlStatus,'draft');assert.equal(doc.available,false);assert(doc.fingerprint);}
});

test('Acquisition files retain their approval histories while type selection produces valid, complete codes',()=>{
 const rows=[{id:'old-ak',document_id:'AK-PR_Unternehmensvorstellung',version:'1',status:'retired'},{id:'current-ak',document_id:'AK-PR_Unternehmensvorstellung',version:'2',status:'approved'},{id:'flyer-ak',document_id:'AK-IB_Erstkontaktflyer',version:'1',status:'draft'}];
 const group=documentRegisterGroups(CONSULTING_CATALOG,rows).categories.find(c=>c.id==='AK');
 assert.equal(group.items.length,2);assert.deepEqual(group.items.find(i=>i.type==='PR').versions.map(v=>v.status),['retired','approved']);
 assert.equal(documentTypeCode('AK-FO_Unternehmensvorstellung','PR'),'AK-PR_Unternehmensvorstellung');assert.equal(documentTypeCode('02-FO_Bogen','IB'),'02-IB_Bogen');assert.equal(documentTypeCode('vertragsbestandsaufnahme','PR'),'vertragsbestandsaufnahme');
 assert(isDocumentCodeComplete('AK-PR_Unternehmensvorstellung'));assert(isDocumentCodeComplete('AK-IB_Erstkontaktflyer'));assert(isDocumentCodeComplete('02-FO_Bestand'));assert(!isDocumentCodeComplete('AK-PR_'));assert(!isDocumentCodeComplete('AK-PR_Titel mit Leerzeichen'));assert(!isDocumentCodeComplete('AK-PR_'+ 'x'.repeat(100)));assert(!isDocumentCodeComplete(null));
});
