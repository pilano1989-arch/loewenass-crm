export const MAX_DOWNLOAD_PDF_BYTES=4*1024*1024;
export function encodePdfForDownload(bytes){
 if(!(bytes instanceof Uint8Array)||bytes.length<5||String.fromCharCode(...bytes.subarray(0,5))!=='%PDF-')throw Error('Es wurde keine vollständige PDF-Datei empfangen.');
 if(bytes.length>MAX_DOWNLOAD_PDF_BYTES)throw Error('Die PDF ist für den direkten Download zu groß.');
 let binary='';for(let offset=0;offset<bytes.length;offset+=32768)binary+=String.fromCharCode(...bytes.subarray(offset,offset+32768));
 return btoa(binary);
}

// Native attachment response. Token and PDF travel only in a same-origin POST body.
/** @param {{token:string,documentId:string,bytes?:Uint8Array,onError?:(message:string)=>void,endpoint?:string}} options */
export function submitConsultingDownload({token,documentId,bytes,onError=()=>{},endpoint='/api/crm/consulting-download'}){
 const frame=document.createElement('iframe'),form=document.createElement('form'),name='la-download-'+Date.now().toString(36)+'-'+Math.random().toString(36).slice(2);
 frame.name=name;frame.hidden=true;frame.setAttribute('aria-hidden','true');
 form.method='POST';form.action=endpoint;form.target=name;form.hidden=true;form.acceptCharset='UTF-8';
 const fields={access_token:token,document_id:documentId,...(bytes?{pdf:encodePdfForDownload(bytes)}:{})};
 for(const [key,value] of Object.entries(fields)){const input=document.createElement('input');input.type='hidden';input.name=key;input.value=value;form.appendChild(input);}
 frame.addEventListener('load',()=>{
  try{const value=(frame.contentDocument?.body?.textContent||'').trim();if(!value)return;const result=JSON.parse(value);onError(typeof result.error==='string'?result.error:'Der Download konnte nicht gestartet werden.');}catch{onError('Der Download konnte nicht gestartet werden. Bitte erneut versuchen.');}
 });
 document.body.append(frame,form);form.submit();
 setTimeout(()=>form.remove(),1000);setTimeout(()=>frame.remove(),60000);
}
