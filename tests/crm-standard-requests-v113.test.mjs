import test from 'node:test';import assert from 'node:assert/strict';import {PDFDocument,PDFTextField,PDFDropdown} from 'pdf-lib';import fontkit from '@pdf-lib/fontkit';import fs from 'node:fs/promises';
import {CONSULTING_ASSETS} from '../server/consulting-assets.mjs';
test('Customer-facing request PDFs and online schemas remove all three internal fields while retaining editable customer fields',async()=>{
 const fontBytes=await fs.readFile('/usr/share/fonts/truetype/liberation/LiberationSans-Regular.ttf');
 for(const id of ['beitragserhoehung','beitragsreduzierung','einmalzahlung','kapitalentnahme']){
  const a=CONSULTING_ASSETS[id];assert(a.metadata.filename.endsWith('_v1.2.pdf'));assert.match(a.metadata.version,/^1\.2/);const pdf=await PDFDocument.load(Buffer.from(a.editable,'base64'));pdf.registerFontkit(fontkit);const font=await pdf.embedFont(fontBytes);const form=pdf.getForm(),names=form.getFields().map(f=>f.getName()).filter(n=>!n.startsWith('broker_')).sort();
  assert.equal(form.getTextField('broker_email').getText(),'loewen-assurance@pro-fina.de');assert.equal(form.getTextField('broker_number').getText(),'0173/3708');assert(form.getTextField('broker_email').isReadOnly());
  assert(!names.some(n=>n.startsWith('intern_')));assert(names.includes('vertragsnummer')&&names.includes('versicherer')&&names.includes('ort_datum'));assert.deepEqual(a.schema.fields.map(f=>f.key).sort(),names);
  for(const field of form.getFields()){if(field.getName().startsWith('broker_'))continue;if(field instanceof PDFTextField)field.setText('Prüfung 123');if(field instanceof PDFDropdown)field.select(field.getOptions().find(v=>v!==''));}
  form.updateFieldAppearances(font);const again=await PDFDocument.load(await pdf.save());assert.equal(again.getPageCount(),1);assert.equal(again.getForm().getTextField('vertragsnummer').getText(),'Prüfung 123');
 }
});
