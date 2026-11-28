import {unzipSync} from 'fflate';
export const CONTROLLED_BUCKET='loewenass-controlled-documents';
export const CONTROLLED_MAX_BYTES=25*1024*1024;
export const CONTROLLED_MIMES={pdf:'application/pdf',pptx:'application/vnd.openxmlformats-officedocument.presentationml.presentation'};
export async function controlledFileDetails(file,documentId){
 const extension=file.name.split('.').at(-1)?.toLowerCase(),mime=CONTROLLED_MIMES[extension];
 if(!mime||file.size<5||file.size>CONTROLLED_MAX_BYTES)throw Error('Bitte PDF oder PowerPoint (.pptx) bis 25 MB auswählen.');
 if(!/^[A-Za-z0-9][A-Za-z0-9_.-]{0,179}$/.test(file.name)||!file.name.startsWith(documentId)||!['_','.'].includes(file.name[documentId.length]))throw Error('Der Dateiname muss mit '+documentId+' beginnen. Bitte Leerzeichen und Umlaute im Dateinamen ersetzen.');
 const bytes=new Uint8Array(await file.arrayBuffer());if(bytes.length!==file.size)throw Error('Die Datei wurde nicht vollständig gelesen.');
 if(extension==='pdf'){
  if(new TextDecoder().decode(bytes.subarray(0,5))!=='%PDF-')throw Error('Die Datei ist keine gültige PDF.');
 }else{
  try{
   let macro=false;const entries=unzipSync(bytes,{filter:entry=>{if(/vbaProject\.bin$/i.test(entry.name))macro=true;return ['[Content_Types].xml','ppt/presentation.xml'].includes(entry.name)&&entry.originalSize<=4*1024*1024;}});
   const content=new TextDecoder().decode(entries['[Content_Types].xml']);
   if(macro||!entries['ppt/presentation.xml']||!content.includes('application/vnd.openxmlformats-officedocument.presentationml.presentation.main+xml')||/macroEnabled/i.test(content))throw Error('invalid');
  }catch{throw Error('Bitte eine gültige PowerPoint-Datei im Format .pptx ohne Makros auswählen.');}
 }
 const digest=await crypto.subtle.digest('SHA-256',bytes);return {filename:file.name,size:bytes.length,mime,sha256:Array.from(new Uint8Array(digest),b=>b.toString(16).padStart(2,'0')).join(''),bytes};
}
export function materialLink(value){try{const u=new URL(value);return u.protocol==='https:'&&!u.username&&!u.password?u.href:null;}catch{return null;}}
