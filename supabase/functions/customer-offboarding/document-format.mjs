export const DOCUMENT_FORMATS = {
 'application/pdf': {extension:'pdf',extensions:['pdf']},
 'image/jpeg': {extension:'jpg',extensions:['jpg','jpeg']},
 'image/png': {extension:'png',extensions:['png']},
 'image/webp': {extension:'webp',extensions:['webp']},
};
export function matchesDocumentFormat(bytes,mime){
 if(!(bytes instanceof Uint8Array))return false;
 const text=(a,b)=>new TextDecoder().decode(bytes.slice(a,b));
 if(mime==='application/pdf')return text(0,5)==='%PDF-';
 if(mime==='image/jpeg')return bytes.length>=3&&bytes[0]===255&&bytes[1]===216&&bytes[2]===255;
 if(mime==='image/png')return bytes.length>=8&&[137,80,78,71,13,10,26,10].every((b,i)=>bytes[i]===b);
 return mime==='image/webp'&&bytes.length>=12&&text(0,4)==='RIFF'&&text(8,12)==='WEBP';
}
