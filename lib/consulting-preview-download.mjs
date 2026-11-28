import {prepareBrowserDownload} from './browser-download.mjs';

function pdfBytes(value){
 if(!(value instanceof Uint8Array)||value.length<5||String.fromCharCode(...value.subarray(0,5))!=='%PDF-')throw Error('Die PDF wurde nicht vollständig vorbereitet. Bitte die Vorschau erneut öffnen.');
 return new Uint8Array(value);
}

/** Prepare before showing the link, so saving runs in the original user gesture. */
export function prepareConsultingPreviewDownload(sourceBytes,previewBytes,filename){
 if(typeof filename!=='string'||!filename.endsWith('.pdf')||/[\r\n/\\]/.test(filename))throw Error('Ungültiger PDF-Dateiname.');
 const source=pdfBytes(sourceBytes),preview=pdfBytes(previewBytes);
 // The viewer receives a read-only PDF; the download keeps the original form.
 // A file MIME type encourages saving instead of Safari's inline PDF viewer.
 const download=prepareBrowserDownload(new Blob([source],{type:'application/octet-stream'}));
 let view;
 try{view=prepareBrowserDownload(new Blob([preview],{type:'application/pdf'}));}catch(failure){download.dispose();throw failure;}
 return {name:filename,downloadUrl:download.url,viewUrl:view.url,dispose(){download.dispose();view.dispose();}};
}
