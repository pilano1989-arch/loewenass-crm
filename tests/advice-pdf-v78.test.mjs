import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {PDFDocument} from 'pdf-lib';
import {emptyAdvice,normalizeAdvice,adviceToText,parseAdviceText,adviceFromContext} from '../lib/advice-model.mjs';
import {createAdvicePdf} from '../lib/advice-pdf.mjs';
const [regular,bold,logo]=await Promise.all(['advice-fonts/LA-Sans.ttf','advice-fonts/LA-Sans-Bold.ttf','loewenass-icon.png'].map(file=>readFile(new URL('../public/'+file,import.meta.url))));
const assets={regular,bold,logo};

test('editable advice survives readable note storage, including empty final fields and multiline paragraphs',()=>{
  const draft={...emptyAdvice(),name:'Łukasz Özdemir',notes:'Zeile eins\n\nZeile zwei'};
  const normalized=normalizeAdvice(draft),text=adviceToText(draft);
  assert.deepEqual(parseAdviceText(text),normalized);assert.match(text,/Name:\nŁukasz Özdemir/);assert.equal(parseAdviceText('Historische private Beratungsnotiz'),null);
  assert.throws(()=>normalizeAdvice({...draft,birthDate:'2026-02-30'}));assert.throws(()=>normalizeAdvice({...draft,documentDate:'2099-01-01'}));
});
test('customer import exposes the intended brief fields, without importing bank or identity data',()=>{
  const context={customer:{full_name:'QA Kunde',email:'qa@example.test'},master:{first_name:'QA',last_name:'Kunde',iban:'SECRET',identity_document_number:'SECRET-ID',goals:['Altersvorsorge']},contracts:[],contractCount:0};
  const draft=adviceFromContext(context);assert.equal(draft.name,'QA Kunde');assert.equal(draft.goals,'Altersvorsorge');assert.doesNotMatch(JSON.stringify(draft),/SECRET/);assert.equal(draft.income,'');
});
test('blank and filled PDF exports use at most two A4 pages with embedded fonts',async()=>{
  const draft={...emptyAdvice(),name:'Łukasz Özdemir',notes:'Prüfung mit synthetischen Daten.'};
  for(const blank of [false,true]){
    const result=await createAdvicePdf(draft,assets,{blank,preparedBy:'Test-Beratung'});
    const loaded=await PDFDocument.load(result.bytes);assert.ok(loaded.getPageCount()>=1&&loaded.getPageCount()<=2);assert.equal(loaded.getPageCount(),result.pageCount);
    for(const page of loaded.getPages()){assert.ok(Math.abs(page.getWidth()-595.28)<1);assert.ok(Math.abs(page.getHeight()-841.89)<1);}
  }
});
test('PDF refuses excess text rather than silently omitting content or producing extra pages',async()=>{
  await assert.rejects(createAdvicePdf({...emptyAdvice(),name:'QA',notes:'Zeile\n'.repeat(200)},assets),/zwei PDF-Seiten/);
});
