import {checkDocumentControl} from './document-controls.mjs';
import {authorizeCrmInternal} from './crm-links-api.mjs';
import {CONSULTING_ASSETS} from '../server/consulting-assets.mjs';
import {PARTNER_FORM_IDS,partnerFormFilename} from '../lib/crm-partner-forms.mjs';
import {partnerFormProfile} from './partner-form-profile.mjs';
import {personalizePartnerForm} from '../server/personalize-partner-form.mjs';
const MAX_BODY=7*1024*1024,MAX_PDF=4*1024*1024;
const headers={'cache-control':'private, no-store','x-content-type-options':'nosniff','x-frame-options':'SAMEORIGIN'};
const error=(message,status)=>Response.json({error:message},{status,headers});
async function readBody(request){
 const reader=request.body?.getReader();if(!reader)return '';
 const chunks=[];let length=0;
 for(;;){const {done,value}=await reader.read();if(done)break;length+=value.byteLength;if(length>MAX_BODY){await reader.cancel();throw Error('body_too_large');}chunks.push(value);}
 const bytes=new Uint8Array(length);let offset=0;for(const chunk of chunks){bytes.set(chunk,offset);offset+=chunk.length;}
 return new TextDecoder('utf-8',{fatal:true}).decode(bytes);
}
export async function consultingDownloadApi(request,env,fetcher=fetch){
 const url=new URL(request.url);if(url.pathname!=='/api/crm/consulting-download')return null;
 if(request.method!=='POST')return error('Methode nicht erlaubt.',405);
 if(request.headers.get('origin')!==url.origin||request.headers.get('sec-fetch-site')==='cross-site')return error('Zugriff verweigert.',403);
 if(!request.headers.get('content-type')?.startsWith('application/x-www-form-urlencoded'))return error('Ungültige Download-Anfrage.',415);
 if(Number(request.headers.get('content-length')||0)>MAX_BODY)return error('Die PDF ist für den Download zu groß.',413);
 let form;try{form=new URLSearchParams(await readBody(request));}catch{return error('Die Download-Anfrage ist ungültig oder zu groß.',413);}
 const token=form.get('access_token')||'';
 const access=await authorizeCrmInternal(new Request(url,{headers:{authorization:'Bearer '+token,origin:url.origin}}),env,fetcher);
 if(access instanceof Response)return access;
 const id=form.get('document_id')||'',asset=Object.hasOwn(CONSULTING_ASSETS,id)?CONSULTING_ASSETS[id]:null;
 if(!asset)return error('Diese Beratungsunterlage ist nicht vorhanden.',404);
 const control=await checkDocumentControl(new Request(url,{headers:{authorization:'Bearer '+token,origin:url.origin}}),env,fetcher,id);if(control instanceof Response)return control;
 const filled=form.has('pdf');if(filled&&!asset.metadata.editable)return error('Diese Unterlage ist keine ausfüllbare Vorlage.',400);
 const encoded=filled?form.get('pdf'):asset.blank;
 if(!encoded||encoded.length>Math.ceil(MAX_PDF/3)*4||!/^[A-Za-z0-9+/]*={0,2}$/.test(encoded))return error('Die PDF-Datei ist ungültig oder zu groß.',400);
 let decoded;try{decoded=atob(encoded);}catch{return error('Ungültige PDF-Datei.',400);}
 if(decoded.length>MAX_PDF||!decoded.startsWith('%PDF-'))return error('Ungültige PDF-Datei.',400);
 let bytes=new Uint8Array(decoded.length);for(let index=0;index<decoded.length;index++)bytes[index]=decoded.charCodeAt(index);
 let filename=filled?asset.metadata.filename.replace(/\.pdf$/i,'_ausgefuellt.pdf'):asset.metadata.filename;
 if(access.role==='advisor'&&PARTNER_FORM_IDS.includes(id)){
  const authorized=new Request(url,{headers:{authorization:'Bearer '+token,origin:url.origin}});
  const profile=await partnerFormProfile(authorized,env,fetcher);if(profile instanceof Response)return profile;
  try{bytes=await personalizePartnerForm(bytes,profile);filename=partnerFormFilename(filename,profile.broker_number);}catch{return error('Persönliche Formularangaben fehlen oder passen nicht zur Vorlage. Bitte im Onboarding prüfen lassen.',409);}
 }
 // No database or object storage write: return the supplied PDF intact.
 return new Response(bytes,{headers:{...headers,'content-type':'application/pdf','content-length':String(bytes.length),'content-disposition':'attachment; filename="'+filename+'"'}});
}
