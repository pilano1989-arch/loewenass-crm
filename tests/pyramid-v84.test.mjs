import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import {PDFDocument,PDFName,PDFArray,PDFDict} from 'pdf-lib';
import {CONSULTING_ASSETS} from '../server/consulting-assets.mjs';
import {fillConsultingPdf,readConsultingValues,consultingPdfPreview} from '../lib/consulting-pdf.mjs';

test('the replacement pyramid preserves all 67 original comparison boxes as canonical editable fields',async()=>{
 const asset=CONSULTING_ASSETS.beduerfnispyramide,source=Buffer.from(asset.editable,'base64');
 const pdf=await PDFDocument.load(source),form=pdf.getForm();
 assert.equal(pdf.getPageCount(),3);assert.equal(form.getFields().length,67);
 const fields=pdf.catalog.lookup(PDFName.of('AcroForm'),PDFDict).lookup(PDFName.of('Fields'),PDFArray);
 assert.equal(fields.size(),67);
 const originalAnnotations=pdf.getPage(0).node.lookupMaybe(PDFName.of('Annots'),PDFArray)?.asArray()||[];
 assert.equal(originalAnnotations.filter(ref=>pdf.context.lookup(ref).get(PDFName.of('Subtype'))===PDFName.of('Widget')).length,0);
 for(const field of form.getFields()){
  assert.equal(field.acroField.getWidgets().length,1);
  for(const widget of field.acroField.getWidgets()){
   // Both split field/widget dictionaries and a single merged dictionary are
   // valid canonical forms. Never accept a disconnected duplicate widget.
   const parent=widget.dict.lookupMaybe(PDFName.of('Parent'),PDFDict);
   assert.equal(parent||widget.dict,field.acroField.dict);
   assert.ok(widget.dict.lookup(PDFName.of('AP'),PDFDict).get(PDFName.of('N')));
  }
 }
 const values=await readConsultingValues(source,asset.schema);
 assert.ok(Object.values(values).every(value=>value===''),'The owner-supplied sample amount must not become a customer default.');
 assert.ok(asset.schema.fields.every(f=>f.page===3));
 for(let stage=1;stage<=4;stage++){
  for(let row=1;row<=5;row++){
   values[`s${stage}_r${row}_heute`]='100,00';values[`s${stage}_r${row}_neu`]='80,00';values[`s${stage}_r${row}_diff`]='-20,00';
  }
  values[`s${stage}_saldo`]='-100,00';
 }
 Object.assign(values,{gesamt_monat:'-400,00',gesamt_jahr:'-4800,00',frei_zukunft:'400,00'});
 const font=await fs.readFile(new URL('../public/advice-fonts/LA-Sans.ttf',import.meta.url));
 const filled=await fillConsultingPdf(source,asset.schema,values,font);
 assert.deepEqual(await readConsultingValues(filled,asset.schema),values);
 const preview=await PDFDocument.load(await consultingPdfPreview(filled));
 assert.equal(preview.getPageCount(),3);assert.ok(preview.getForm().getFields().every(f=>f.isReadOnly()));
 assert.equal((await PDFDocument.load(filled)).getForm().getTextField('gesamt_monat').isReadOnly(),false);
 await assert.rejects(()=>fillConsultingPdf(source,asset.schema,{...values,s1_r1_heute:'9'.repeat(13)},font),/12 Zeichen/);
});
