import {DOCUMENT_FORMATS,matchesDocumentFormat} from './document-format.mjs';
import {zipSync,strToU8,unzlibSync} from 'fflate';
import {PDFDocument,rgb} from 'pdf-lib';
import fontkit from '@pdf-lib/fontkit';
import fontBase64 from './font.mjs';
import {reportSections,reportText,customerFolder,personName} from './report.mjs';

export const MAX_BYTES=25*1024*1024;
export class OffboardingError extends Error { constructor(code,status=400){super(code);this.code=code;this.status=status;} }
export function check(condition,code,status=400){if(!condition)throw new OffboardingError(code,status);}
export async function sha(value){const bytes=typeof value==='string'?new TextEncoder().encode(value):value;return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),b=>b.toString(16).padStart(2,'0')).join('');}
export async function deliveryToken(secret,id){const key=await crypto.subtle.importKey('raw',strToU8(secret),{name:'HMAC',hash:'SHA-256'},false,['sign']);return Array.from(new Uint8Array(await crypto.subtle.sign('HMAC',key,strToU8('loewenass-offboarding-v47:'+id))),b=>b.toString(16).padStart(2,'0')).join('');}
export const safeName=value=>String(value||'Dokument').normalize('NFC').replace(/[^\p{L}\p{N} ._-]/gu,'_').replace(/^\.+/,'').slice(0,100)||'Dokument';
export function automaticSelection(source){return {formatVersion:56,notes:source.notes.map(n=>({id:n.id,include:true,text:n.text})),files:source.files.map(f=>({id:f.id,include:true}))};}
export function validateReview(source,selection){
 // All notes and documents are included; original note text is authoritative.
 // Old clients cannot redact or omit content through the preparation endpoint.
 check(selection&&Array.isArray(selection.notes)&&Array.isArray(selection.files),'review_required');
 for(const kind of ['notes','files']){
  check(source[kind].length===selection[kind].length&&new Set(selection[kind].map(c=>c.id)).size===source[kind].length,'review_incomplete');
  for(const item of source[kind]){const c=selection[kind].find(c=>c.id===item.id);check(c&&c.include===true,'complete_export_required');if(kind==='notes'&&c.text!==undefined)check(c.text===item.text,'notes_immutable');}
 }
 return {notes:source.notes.map(n=>({...n,include:true})),files:source.files.map(f=>({...f,include:true}))};
}
export async function buildPackage(source,selection,download,now=new Date().toISOString()){
 const review=validateReview(source,selection);
 const data={...source.data,notes:review.notes.map(n=>({title:n.title,note_date:n.note_date,text:n.text}))};
 const folder=customerFolder(personName(data)),sections=reportSections(data);
 const intro=['LöwenAss | Ihre persönlichen Unterlagen',personName(data),'Erstellt: '+new Date(now).toLocaleString('de-DE',{timeZone:'Europe/Berlin'}),
  source.request.request_type==='app_only'?'Nur Ihr App-Zugang wird beendet. Ihr Maklermandat bleibt bestehen.':'Ihr App-Zugang und Ihr Maklermandat werden beendet.',
  'Diese Übersicht enthält Ihre gespeicherten Angaben und unveränderten Notizen. Originaldokumente finden Sie im Ordner Dokumente.',
  'Die Bereitstellung bestätigt keine vollständige Löschung Ihrer gespeicherten Daten.',''];
 const text=intro.join('\n')+reportText(sections);check(strToU8(text).length<2*1024*1024,'data_too_large');
 const entries={'Meine_Daten.txt':strToU8(text),'Technische_Daten/Daten.json':strToU8(JSON.stringify(data,null,2))};let total=Object.values(entries).reduce((n,v)=>n+v.length,0);const manifest=[];
 for(const [index,file] of review.files.entries()){
  check(total+(file.size||0)<=MAX_BYTES,'package_too_large');const bytes=await download(file);
  check(bytes instanceof Uint8Array&&bytes.length>0,'document_missing');total+=bytes.length;check(total<=MAX_BYTES,'package_too_large');
  const mime=file.kind==='Kunden-App-Dokument'?file.mimeType:'application/pdf';
  const extension=DOCUMENT_FORMATS[mime]?.extension;
  check(extension&&matchesDocumentFormat(bytes,mime),mime==='application/pdf'?'document_not_pdf':'document_format_invalid');
  const base=file.kind==='Unterzeichnetes Mandat'?'Maklermandat':safeName(file.name).replace(/\.(pdf|jpe?g|png|webp)$/i,'');
  const name=`Dokumente/${String(index+1).padStart(2,'0')}_${base}.${extension}`;const hash=await sha(bytes);if(file.expectedHash)check(hash===file.expectedHash.toLowerCase(),'document_checksum_mismatch');
  entries[name]=bytes;manifest.push({name,bytes:bytes.length,sha256:hash});
 }
 const pdf=await PDFDocument.create();pdf.registerFontkit(fontkit);const font=await pdf.embedFont(unzlibSync(Uint8Array.from(atob(fontBase64),c=>c.charCodeAt(0))),{subset:true});const charset=new Set(font.getCharacterSet());
 const clean=s=>[...String(s)].map(c=>charset.has(c.codePointAt(0))?c:c==='🙂'?'(lächelnd)':`[U+${c.codePointAt(0).toString(16).toUpperCase()}]`).join('');
 let page,y;const navy=rgb(.035,.18,.36),teal=rgb(.08,.48,.44),ink=rgb(.16,.22,.29);
 const addPage=()=>{check(pdf.getPageCount()<300,'data_too_large');page=pdf.addPage([595.28,841.89]);page.drawRectangle({x:0,y:786,width:596,height:56,color:navy});page.drawText('LÖWENASS | Ihre persönlichen Unterlagen',{x:40,y:807,size:12,font,color:rgb(1,1,1)});page.drawText('Seite '+pdf.getPageCount(),{x:490,y:24,size:9,font,color:ink});y=763;};
 const write=(raw,{size=10,color=ink,gap=5}={})=>{for(const segment of String(raw).replace(/\t/g,'  ').split(/\r?\n/)){let line='';const flush=()=>{if(y<55)addPage();page.drawText(clean(line),{x:40,y,size,font,color});y-=size+4;line='';};for(const word of segment.split(' ')){if(line&&font.widthOfTextAtSize(clean(line+' '+word),size)>510)flush();for(const char of (line?' ':'')+word){if(font.widthOfTextAtSize(clean(line+char),size)>510)flush();line+=char;}}flush();}y-=gap;};
 addPage();write(personName(data),{size:19,color:navy,gap:9});for(const line of intro.slice(2))write(line,{size:10,gap:4});
 for(const section of sections){if(y<130)addPage();y-=8;write(section.title,{size:14,color:teal,gap:8});if(!section.items.length){write('Keine Einträge');continue;}for(const item of section.items){if(item.title){if(y<100)addPage();write(item.title,{size:11,color:navy,gap:5});}for(const field of item.fields)write(field.label+': '+field.value,{size:10,gap:3});y-=5;}}
 if(y<120)addPage();write('Ihre Originaldokumente',{size:14,color:teal});for(const m of manifest)write(m.name);if(!manifest.length)write('Keine Originaldokumente hinterlegt.');
 entries['Meine_Daten.pdf']=await pdf.save();
 entries['Bitte_zuerst_lesen.txt']=strToU8(`Ihre persönlichen Unterlagen\n\nGuten Tag ${personName(data)},\n\nöffnen Sie zuerst Meine_Daten.pdf. Dort finden Sie Ihre Angaben in lesbarer Form.\nMeine_Daten.txt enthält dieselben Angaben als Text, einschließlich aller Originalzeichen.\nIm Ordner Dokumente liegen Ihre unveränderten Originaldateien.\nTechnische_Daten enthält ergänzende maschinenlesbare Daten und Prüfnachweise; diesen Ordner müssen Sie zum Lesen nicht öffnen.\n\nBitte bewahren Sie diese persönlichen Unterlagen sicher auf.\nIhr LöwenAss-Team`);
 entries['Technische_Daten/Dateiverzeichnis.json']=strToU8(JSON.stringify({created_at:now,documents:manifest},null,2));
 check(Object.values(entries).reduce((sum,x)=>sum+x.length,0)<=MAX_BYTES,'package_too_large');const bytes=zipSync(Object.fromEntries(Object.entries(entries).map(([k,v])=>[folder+'/'+k,v])),{level:0});
 return {bytes,manifest,hash:await sha(bytes),review};
}
export {customerMail,advisorMail} from './mail-text.mjs';
