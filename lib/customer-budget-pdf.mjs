import {PDFDocument, rgb} from 'pdf-lib';
import fontkit from '@pdf-lib/fontkit';
import {budgetSummary, actualBudgetSummary} from './customer-budget.mjs';
import layout from '../docs/loewen-assurance-layout.json' with {type:'json'};

const W=595.28,H=841.89,L=38,R=W-38,BOTTOM=72;
const colors=Object.fromEntries(Object.entries(layout.colors).map(([key,hex])=>[key,rgb(...hex.match(/[a-f\d]{2}/gi).map(v=>parseInt(v,16)/255))]));
const labels={income:'Einnahmen',expense:'Ausgaben',reserve:'Rücklagen',investment:'Investments'};
const euros=cents=>new Intl.NumberFormat('de-DE',{style:'currency',currency:'EUR'}).format(cents/100).replaceAll('\u00a0',' ');
const date=value=>value.slice(0,10).split('-').reverse().join('.');

/** Uses only the authorized customer's freshly loaded budget, never a public export URL. */
export async function createBudgetPdf({month,items,transactions,generatedAt=new Date()},assets){
 if(!/^20\d{2}-(0[1-9]|1[0-2])$|^21\d{2}-(0[1-9]|1[0-2])$|^2200-(0[1-9]|1[0-2])$/.test(month)||!Array.isArray(items)||!Array.isArray(transactions)||!Number.isFinite(generatedAt.getTime()))throw Error('Bitte einen gültigen Budgetmonat wählen.');
 for(const row of transactions){
  if(!Object.hasOwn(labels,row.kind)||typeof row.title!=='string'||!row.title.trim()||row.title.length>120||!Number.isSafeInteger(row.amount_cents)||row.amount_cents<=0||!/^\d{4}-\d{2}-\d{2}$/.test(row.booked_on)||row.booked_on.slice(0,7)!==month||new Date(row.booked_on+'T12:00:00Z').toISOString().slice(0,10)!==row.booked_on)throw Error('Die Zahlungen passen nicht vollständig zum gewählten Monat. Bitte erneut laden.');
 }
 const doc=await PDFDocument.create();doc.registerFontkit(fontkit);
 const [regular,bold,serif,logo]=await Promise.all([doc.embedFont(assets.regular,{subset:true}),doc.embedFont(assets.bold,{subset:true}),doc.embedFont(assets.serif,{subset:true}),doc.embedPng(assets.logo)]);
 doc.setTitle('Budgetübersicht '+month);doc.setAuthor('Löwen Assurance');doc.setCreator('Löwen Assurance Kunden-App');doc.setCreationDate(generatedAt);
 const monthLabel=new Intl.DateTimeFormat('de-DE',{month:'long',year:'numeric',timeZone:'UTC'}).format(new Date(month+'-01T12:00:00Z'));
 const issued=new Intl.DateTimeFormat('de-DE',{day:'2-digit',month:'2-digit',year:'numeric',hour:'2-digit',minute:'2-digit',timeZone:'Europe/Berlin'}).format(generatedAt);
 const supported=new Set(regular.getCharacterSet());let substituted=false;
 const clean=value=>Array.from(String(value).replace(/[\u0000-\u001f\u007f]/g,' ').replace(/\s+/g,' ').trim()).map(c=>{if(supported.has(c.codePointAt(0)))return c;substituted=true;return '?';}).join('');
 let page,y;
 const text=(value,x,at,size=9,font=regular,color=colors.dark_blue)=>page.drawText(value,{x,y:at,size,font,color});
 const right=(value,x,at,size=9,font=regular,color=colors.dark_blue)=>text(value,x-font.widthOfTextAtSize(value,size),at,size,font,color);
 function newPage(){
  page=doc.addPage([W,H]);
  page.drawLine({start:{x:L,y:H-20},end:{x:L+108,y:H-20},thickness:1.8,color:colors.blue});
  page.drawLine({start:{x:L+108,y:H-20},end:{x:L+136,y:H-20},thickness:1.8,color:colors.silver});
  page.drawImage(logo,{x:R-26,y:H-65,...logo.scaleToFit(24,28)});
  text('LÖWEN ASSURANCE · BUDGET PLUS',L,H-40,7.1,regular,colors.muted);
  text('Deine Budgetübersicht',L,H-77,25,serif,colors.blue);
  text(monthLabel+'  |  Erstellt: '+issued+' Uhr (Berlin)',L,H-99,8.2,regular,colors.muted);
  y=H-125;
 }
 function wrap(value,width,size=9){
  const lines=[];let line='';
  for(const word of clean(value).split(' ')){
   if(line&&regular.widthOfTextAtSize(line+' '+word,size)>width){lines.push(line);line='';}
   if(regular.widthOfTextAtSize(word,size)<=width){line+=(line?' ':'')+word;continue;}
   for(const char of word){if(regular.widthOfTextAtSize(line+char,size)>width){lines.push(line);line='';}line+=char;}
  }
  if(line)lines.push(line);return lines.length?lines:[''];
 }
 function paragraph(value){for(const line of wrap(value,R-L,8)){if(y-12<BOTTOM)newPage();text(line,L,y,8,regular,colors.muted);y-=12;}y-=8;}
 function tableHead(title,columns){
  if(y-66<BOTTOM)newPage();text(title,L,y,12,bold,colors.blue);y-=16;
  page.drawRectangle({x:L,y:y-23,width:R-L,height:25,color:colors.blue});
  for(const c of columns)(c.right?right:text)(c.label,c.x,y-15,8,bold,colors.paper);
  y-=35;
 }
 newPage();
 const planned=budgetSummary(items),actual=actualBudgetSummary(transactions);
 const summaryColumns=[{label:'Bereich',x:L+8},{label:'Aktueller Plan / Monat',x:L+330,right:true},{label:'Ist im gewählten Monat',x:R-8,right:true}];
 tableHead('Plan und Ist',summaryColumns);
 for(const [index,key] of ['income','expense','reserve','investment','assigned','free'].entries()){
  if(index%2===0)page.drawRectangle({x:L,y:y-8,width:R-L,height:26,color:colors.panel});
  const font=['assigned','free'].includes(key)?bold:regular;
  text(labels[key]||{assigned:'Verplant / Verwendet',free:'Spielraum / Saldo'}[key],L+8,y,9,font);
  right(euros(planned[key]),L+330,y,9,font);right(euros(actual[key]),R-8,y,9,font);y-=26;
 }
 y-=7;paragraph('Die Planung zeigt den aktuellen monatlichen Durchschnitt, keinen historischen Planstand. Ist-Werte beruhen ausschließlich auf erfassten Zahlungen im gewählten Monat. Rücklagen und Investments sind in Verplant / Verwendet enthalten.');
 const columns=[{label:'Datum',x:L+8},{label:'Bezeichnung',x:L+82},{label:'Art',x:L+326},{label:'Betrag',x:R-8,right:true}];
 tableHead('Erfasste Zahlungen ('+transactions.length+')',columns);
 const ordered=[...transactions].sort((a,b)=>b.booked_on.localeCompare(a.booked_on));
 if(!ordered.length)paragraph('Für diesen Monat sind noch keine Zahlungen erfasst.');
 for(const [index,row] of ordered.entries()){
  const lines=wrap(row.title,226),height=Math.max(27,lines.length*12+13);
  if(y-height<BOTTOM){newPage();tableHead('Erfasste Zahlungen - Fortsetzung',columns);}
  if(index%2===0)page.drawRectangle({x:L,y:y-height+15,width:R-L,height,color:colors.panel});
  text(date(row.booked_on),L+8,y,8.5);lines.forEach((line,i)=>text(line,L+82,y-i*12,9));
  text(labels[row.kind],L+326,y,8.5);right(euros(row.amount_cents),R-8,y,9);y-=height;
 }
 y-=8;paragraph('Persönliche Übersicht auf Grundlage deiner Angaben. Kein Kontoauszug und kein Nachweis einer Bankbuchung.');
 if(substituted)paragraph('Einzelne Zeichen, die in der Druckschrift fehlen, wurden durch ? ersetzt. Die gespeicherten Angaben bleiben unverändert.');
 const pages=doc.getPages();for(const [i,p] of pages.entries()){
  page=p;page.drawLine({start:{x:L,y:44},end:{x:R-8,y:44},thickness:.5,color:colors.silver});
  page.drawLine({start:{x:R,y:44},end:{x:R,y:89},thickness:1.8,color:colors.blue});
  text('LA-AW-BUD-001 | Version 1.0 | '+issued.slice(0,10)+' | Persönlich',L,30,6.2,regular,colors.muted);
  right('Seite '+(i+1)+' von '+pages.length,R,30,6.2,regular,colors.muted);
 }
 return {bytes:await doc.save(),filename:'LoewenAss_Budget_'+month+'.pdf',pageCount:pages.length};
}
