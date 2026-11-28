import {PDFDocument,rgb} from 'pdf-lib';
import fontkit from '@pdf-lib/fontkit';
import {normalizeAdvice} from './advice-model.mjs';

const NAVY=rgb(9/255,46/255,93/255),TEAL=rgb(24/255,135/255,126/255),MUTED=rgb(.39,.46,.53),PALE=rgb(.91,.94,.95);
const W=595.28,H=841.89,LEFT=44,RIGHT=W-44,BOTTOM=62;

export async function createAdvicePdf(input,assets,{blank=false,preparedBy=''}={}){
  const data=normalizeAdvice(input),doc=await PDFDocument.create();doc.registerFontkit(fontkit);
  const regular=await doc.embedFont(assets.regular,{subset:true}),bold=await doc.embedFont(assets.bold,{subset:true});
  const supported=new Set(regular.getCharacterSet());
  for(const value of Object.values(data))for(const character of value)if(character!=='\n'&&!supported.has(character.codePointAt(0)))throw Error('Der Bogen enthält ein nicht druckbares Zeichen. Bitte Sonderzeichen im Text prüfen.');
  const logo=assets.logo?await doc.embedPng(assets.logo):null;
  doc.setTitle(blank?'Beratungsbogen blanko':data.kind);doc.setAuthor('Löwen Assurance');doc.setCreator('Löwen Assurance CRM');
  let page,y;
  const text=(value,x,top,size=10,font=regular,color=NAVY)=>page.drawText(value,{x,y:top,size,font,color});
  function newPage(){
    if(doc.getPageCount()>=2)throw Error('Der Inhalt ist für zwei PDF-Seiten zu umfangreich. Bitte Gesprächsnotizen oder Vertragsauszug kürzen.');
    page=doc.addPage([W,H]);
    text('LÖWEN ASSURANCE',LEFT,H-49,17,bold);
    text('Einfach. Klar. Verbunden.',LEFT,H-67,8.5,regular,MUTED);
    if(logo)page.drawImage(logo,{x:RIGHT-41,y:H-73,width:41,height:41});
    page.drawLine({start:{x:LEFT,y:H-89},end:{x:RIGHT,y:H-89},color:TEAL,thickness:1.4});
    text(blank?'Beratungsbogen - Blanko':data.kind==='Selbstauskunft'?'Selbstauskunft - zur Prüfung':data.kind,LEFT,H-113,15,bold);
    const metadata=doc.getPageCount()>1?'Fortsetzung':blank?'Zum Ausfüllen im Gespräch':`Stand: ${formatDate(data.documentDate)}${preparedBy?'  |  Bearbeitung: '+preparedBy:''}`;
    const metaLines=wrap(metadata,RIGHT-LEFT,8.2);
    metaLines.forEach((line,index)=>text(line,LEFT,H-130-index*10,8.2,regular,MUTED));
    y=H-141-metaLines.length*10;
  }
  const ensure=height=>{if(y-height<BOTTOM)newPage();};
  const wrap=(value,width,size=10)=>{
    const lines=[];
    for(const paragraph of String(value).split('\n')){
      if(!paragraph){lines.push('');continue;}
      let line='';
      for(const word of paragraph.split(/\s+/)){
        if(regular.widthOfTextAtSize((line?line+' ':'')+word,size)<=width){line+=(line?' ':'')+word;continue;}
        if(line){lines.push(line);line='';}
        if(regular.widthOfTextAtSize(word,size)<=width){line=word;continue;}
        for(const char of word){if(regular.widthOfTextAtSize(line+char,size)>width){lines.push(line);line='';}line+=char;}
      }
      if(line)lines.push(line);
    }
    return lines;
  };
  function section(title){ensure(68);y-=9;text(title,LEFT,y,10,bold,TEAL);y-=16;}
  function row(fields){
    const gap=23,width=(RIGHT-LEFT-gap)/2;
    const layouts=fields.map(([label,value])=>({label,lines:wrap(blank?'':value,width,9.6)}));
    const height=Math.max(...layouts.map(item=>Math.max(1,item.lines.length)*12+(blank?22:24)));ensure(height);
    layouts.forEach((item,index)=>{const x=LEFT+index*(width+gap);text(item.label,x,y,7.6,bold,MUTED);item.lines.forEach((line,i)=>{if(line)text(line,x,y-15-i*12,9.6);});if(blank||!item.lines.some(Boolean))page.drawLine({start:{x,y:y-20},end:{x:x+width,y:y-20},color:PALE,thickness:.7});});
    y-=height;
  }
  function block(title,value,blankLines=2){
    section(title);const lines=blank?Array(blankLines).fill(''):wrap(value||'Nicht angegeben.',RIGHT-LEFT,9.6);
    for(const line of lines){if(y-14<BOTTOM){newPage();section(title+' (Fortsetzung)');}if(blank)page.drawLine({start:{x:LEFT,y:y-9},end:{x:RIGHT,y:y-9},color:PALE,thickness:.6});else if(line)text(line,LEFT,y,9.6);y-=14;}
    y-=5;
  }
  newPage();
  section('Persönliche Angaben');
  row([['Name',data.name],['Geburtsdatum',formatDate(data.birthDate)]]);
  row([['Anschrift',data.address],['Familienstand',data.maritalStatus]]);
  row([['E-Mail',data.email],['Telefon',data.phone]]);
  section('Beruf und Haushalt');
  row([['Beschäftigung',data.employmentStatus],['Beruf',data.occupation]]);
  row([['Arbeitgeber',data.employer],['Haushalt / Angehörige',data.household]]);
  section('Finanzieller Rahmen - freiwillige Angaben');
  row([['Nettoeinkommen / Monat',data.income],['Regelmäßige Ausgaben / Monat',data.expenses]]);
  row([['Vermögen / Rücklagen',data.assets],['Verbindlichkeiten',data.liabilities]]);
  block('Ziele & Wünsche',data.goals,2);
  block('Bestehende Absicherung - Auszug',data.coverage,2);
  block('Gesprächsnotizen',data.notes,3);
  const closingHeight=25+(blank?2:wrap(data.nextSteps||'Nicht angegeben.',RIGHT-LEFT,9.6).length)*14+5+(data.kind==='Selbstauskunft'||blank?65:32);
  ensure(closingHeight);
  block('Nächste Schritte',data.nextSteps,2);
  ensure(data.kind==='Selbstauskunft'||blank?65:32);
  y-=8;text('Angaben aus dem CRM oder Gespräch. Bitte auf Aktualität und Vollständigkeit prüfen.',LEFT,y,7.3,regular,MUTED);y-=15;
  if(data.kind==='Selbstauskunft'||blank){y-=15;page.drawLine({start:{x:LEFT,y},end:{x:LEFT+180,y},color:MUTED,thickness:.6});page.drawLine({start:{x:LEFT+245,y},end:{x:RIGHT,y},color:MUTED,thickness:.6});text('Ort, Datum',LEFT,y-13,7.5,regular,MUTED);text('Unterschrift Kunde / Kundin',LEFT+245,y-13,7.5,regular,MUTED);}
  const count=doc.getPageCount();
  doc.getPages().forEach((p,index)=>{page=p;p.drawLine({start:{x:LEFT,y:42},end:{x:RIGHT,y:42},color:PALE,thickness:.6});text('LA-FO-BER-001  |  Version 1.0  |  Beratungsunterlage',LEFT,29,7.2,regular,MUTED);text(`Seite ${index+1} von ${count}`,RIGHT-66,29,7.2,regular,MUTED);});
  return {bytes:await doc.save(),pageCount:count};
}
function formatDate(value){return value?value.split('-').reverse().join('.'):'';}
