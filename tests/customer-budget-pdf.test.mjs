import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile,writeFile,mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {execFileSync} from 'node:child_process';
import {PDFDocument} from 'pdf-lib';
import {createBudgetPdf} from '../lib/customer-budget-pdf.mjs';

const [regular,bold,serif,logo]=await Promise.all(['advice-fonts/LA-Sans.ttf','advice-fonts/LA-Sans-Bold.ttf','budget-pdf/P052-Roman.otf','budget-pdf/loewen-assurance-mark.png'].map(f=>readFile(new URL('../public/'+f,import.meta.url))));
const assets={regular,bold,serif,logo};
const item=(category,amount_cents,frequency='monthly')=>({category,amount_cents,frequency});
const transaction=(title,kind,amount_cents,day='05')=>({title,kind,amount_cents,booked_on:'2026-11-'+day});
const base={month:'2026-11',generatedAt:new Date('2026-11-14T23:30:00Z'),items:[item('income',300000),item('housing',100000),item('insurance',120000,'annual'),item('reserve',20000),item('investment',30000)],transactions:[transaction('Gehalt','income',300000),transaction('Miete & Nebenkosten','expense',100000),transaction('Rücklage','reserve',20000),transaction('Sparrate','investment',30000)]};
async function textOf(result){const dir=await mkdtemp(join(tmpdir(),'budget-pdf-'));try{const path=join(dir,'test.pdf');await writeFile(path,result.bytes);return execFileSync('pdftotext',['-layout',path,'-'],{encoding:'utf8'});}finally{await rm(dir,{recursive:true,force:true});}}

test('PDF reports the selected month, actual payments and current averaged plan with a local creation date',async()=>{
 const result=await createBudgetPdf(base,assets),pdf=await PDFDocument.load(result.bytes),text=await textOf(result);
 assert.equal(result.filename,'LoewenAss_Budget_2026-11.pdf');assert.equal(result.pageCount,1);assert.equal(pdf.getPageCount(),1);
 assert.match(text,/November 2026/);assert.match(text,/15\.11\.2026/);assert.match(text,/Plan und Ist/);assert.match(text,/1\.100,00/);assert.match(text,/1\.000,00/);assert.match(text,/1\.400,00/);assert.match(text,/1\.500,00/);
 for(const row of base.transactions)assert(text.includes(row.title));assert.match(text,/Erfasste Zahlungen \(4\)/);assert.match(text,/Seite 1 von 1/);assert.match(text,/Kein Kontoauszug/);
 const {width,height}=pdf.getPage(0).getSize();assert(Math.abs(width-595.28)<1&&Math.abs(height-841.89)<1);
});
test('long lists retain every complete payment and repeat column titles and page numbering',async()=>{
 const rows=Array.from({length:100},(_,i)=>transaction('Beleg '+String(i).padStart(3,'0')+' '+('LangeBezeichnung'.repeat(6)),'expense',100+i));
 const result=await createBudgetPdf({...base,transactions:rows},assets),text=await textOf(result),pages=text.split('\f').filter(p=>p.trim());
 assert(result.pageCount>2);assert.equal(pages.length,result.pageCount);
 for(let i=0;i<100;i++)assert(text.includes('Beleg '+String(i).padStart(3,'0')));
 for(const [i,page] of pages.entries()){assert.match(page,/Datum\s+Bezeichnung\s+Art\s+Betrag/);assert(page.includes('Seite '+(i+1)+' von '+result.pageCount));}
});
test('empty months export honest zero totals and explain that no payments have been recorded',async()=>{
 const result=await createBudgetPdf({...base,items:[],transactions:[]},assets),text=await textOf(result);
 assert.equal(result.pageCount,1);assert.match(text,/noch keine Zahlungen erfasst/);assert.match(text,/Erfasste Zahlungen \(0\)/);assert.match(text,/0,00/);
});
test('an export rejects mixed months or malformed payment data instead of publishing a misleading report',async()=>{
 for(const row of [{...base.transactions[0],booked_on:'2026-10-31'},{...base.transactions[0],booked_on:'2026-11-31'},{...base.transactions[0],amount_cents:-1},{...base.transactions[0],kind:'unknown'}])await assert.rejects(createBudgetPdf({...base,transactions:[row]},assets),/gewählten Monat/);
 await assert.rejects(createBudgetPdf({...base,month:'2026-13'},assets),/gültigen Budgetmonat/);
});
test('unprintable symbols are marked visibly while Unicode names stay readable and source data stays untouched',async()=>{
 const rows=[transaction('Łukasz Özdemir 🧑','expense',999)],before=JSON.stringify(rows),text=await textOf(await createBudgetPdf({...base,transactions:rows},assets));
 assert.match(text,/Łukasz Özdemir/);assert.match(text,/durch \? ersetzt/);assert.equal(JSON.stringify(rows),before);
});
