import {DOCUMENT_FORMATS,matchesDocumentFormat} from '../supabase/functions/customer-offboarding/document-format.mjs';
export const APP_DOCUMENT_BUCKET='loewenass-contract-documents';
export const APP_DOCUMENT_FOLDERS=['Beratung','Verträge','Schadenfälle','Sonstiges'];
export const APP_DOCUMENT_ACCEPT='.pdf,.jpg,.jpeg,.png,.webp,application/pdf,image/jpeg,image/png,image/webp';
export async function validateAppDocument(file){
 if(!file||!Number.isInteger(file.size)||file.size<1||file.size>10485760)throw Error('Bitte eine Datei mit höchstens 10 MB auswählen.');
 const ext=file.name.split('.').pop()?.toLowerCase();
 const found=Object.entries(DOCUMENT_FORMATS).find(([,format])=>format.extensions.includes(ext));
 if(!found||(file.type&&file.type!==found[0]))throw Error('Bitte eine PDF-, JPG-, PNG- oder WebP-Datei auswählen.');
 if(!matchesDocumentFormat(new Uint8Array(await file.slice(0,12).arrayBuffer()),found[0]))throw Error('Der Dateiinhalt passt nicht zum Dateityp.');
 return found[0];
}
export function documentDownloadName(title,mime){
 const extension=DOCUMENT_FORMATS[mime]?.extension;
 if(!extension)throw Error('Unbekannter Dateityp.');
 const name=String(title||'Dokument').normalize('NFC').replace(/[\x00-\x1f<>:"/\\|?*]/g,'_').replace(/^\.+/,'').trim().replace(/\.(pdf|jpe?g|png|webp)$/i,'').slice(0,150)||'Dokument';
 return name+'.'+extension;
}
