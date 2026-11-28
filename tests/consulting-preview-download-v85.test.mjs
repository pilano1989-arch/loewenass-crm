import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import {PDFDocument} from 'pdf-lib';
import {CONSULTING_ASSETS} from '../server/consulting-assets.mjs';
import {fillConsultingPdf,readConsultingValues,consultingPdfPreview} from '../lib/consulting-pdf.mjs';
import {prepareConsultingPreviewDownload} from '../lib/consulting-preview-download.mjs';

test('each preview has an immediately usable download with the exact original bytes and approved filename',async()=>{
 for(const asset of Object.values(CONSULTING_ASSETS)){
  const bytes=new Uint8Array(Buffer.from(asset.blank,'base64')),preview=await consultingPdfPreview(bytes);
  const file=prepareConsultingPreviewDownload(bytes,preview,asset.metadata.filename);
  assert.equal(file.name,asset.metadata.filename);assert.notEqual(file.downloadUrl,file.viewUrl);
  const response=await fetch(file.downloadUrl);assert.equal(response.headers.get('content-type'),'application/octet-stream');
  assert.deepEqual(new Uint8Array(await response.arrayBuffer()),bytes);
  assert.equal((await fetch(file.viewUrl)).headers.get('content-type'),'application/pdf');
  assert.equal((await PDFDocument.load(await (await fetch(file.downloadUrl)).arrayBuffer())).getPageCount(),asset.metadata.pages);
  assert.equal((await fetch(file.downloadUrl)).ok,true,'the link stays valid for repeated clicks while the preview is open');
  file.dispose();file.dispose();await assert.rejects(fetch(file.downloadUrl));await assert.rejects(fetch(file.viewUrl));
 }
});

test('the filled source stays editable and round-trips separately from the read-only canvas preview',async()=>{
 const asset=CONSULTING_ASSETS.beduerfnispyramide,source=new Uint8Array(Buffer.from(asset.editable,'base64'));
 const values=await readConsultingValues(source,asset.schema);values.s1_r1_heute='100,00';values.s1_r1_neu='80,00';values.s1_r1_diff='-20,00';
 const font=await fs.readFile(new URL('../public/advice-fonts/LA-Sans.ttf',import.meta.url));
 const bytes=await fillConsultingPdf(source,asset.schema,values,font),preview=await consultingPdfPreview(bytes);
 const file=prepareConsultingPreviewDownload(bytes,preview,'LA_Beduerfnispyramide_ausgefuellt.pdf');
 try{
  const result=new Uint8Array(await (await fetch(file.downloadUrl)).arrayBuffer());assert.deepEqual(await readConsultingValues(result,asset.schema),values);
  assert.ok((await PDFDocument.load(result)).getForm().getFields().every(f=>!f.isReadOnly()));
  const shown=await PDFDocument.load(await (await fetch(file.viewUrl)).arrayBuffer());assert.ok(shown.getForm().getFields().every(f=>f.isReadOnly()));
 }finally{file.dispose();}
});

test('incomplete files and unsafe filenames are rejected before a download link is offered',()=>{
 const bytes=new TextEncoder().encode('%PDF-test');
 assert.throws(()=>prepareConsultingPreviewDownload(new Uint8Array(),bytes,'doc.pdf'),/nicht vollständig/);
 assert.throws(()=>prepareConsultingPreviewDownload(bytes,new Uint8Array([1,2]),'doc.pdf'),/nicht vollständig/);
 assert.throws(()=>prepareConsultingPreviewDownload(bytes,bytes,'../doc.pdf'),/Dateiname/);
});
