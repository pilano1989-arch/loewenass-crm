import {checkDocumentControl} from './document-controls.mjs';
import {authorizeCrmInternal} from './crm-links-api.mjs';
import {CONSULTING_ASSETS} from '../server/consulting-assets.mjs';
import {PARTNER_FORM_IDS,partnerFormFilename} from '../lib/crm-partner-forms.mjs';
import {partnerFormProfile} from './partner-form-profile.mjs';
import {personalizePartnerForm} from '../server/personalize-partner-form.mjs';
const headers={'cache-control':'private, no-store',vary:'Authorization','x-content-type-options':'nosniff'};
const error=(message,status)=>Response.json({error:message},{status,headers});

export async function consultingDocumentsApi(request,env,fetcher=fetch){
 const url=new URL(request.url);
 if(!url.pathname.startsWith('/api/crm/consulting-documents/'))return null;
 if(request.method!=='GET')return error('Methode nicht erlaubt.',405);
 const access=await authorizeCrmInternal(request,env,fetcher);
 if(access instanceof Response)return access;
 const id=url.pathname.slice('/api/crm/consulting-documents/'.length);
 const asset=Object.hasOwn(CONSULTING_ASSETS,id)?CONSULTING_ASSETS[id]:null;
 if(!asset)return error('Diese Beratungsunterlage ist nicht vorhanden.',404);
 const control=await checkDocumentControl(request,env,fetcher,id);if(control instanceof Response)return control;
 const format=url.searchParams.get('format')||'blank';
 if(format==='schema')return asset.schema?Response.json(asset.schema,{headers}):error('Für diese Übersicht ist kein Ausfüllformular vorgesehen.',400);
 if(!['blank','editable'].includes(format))return error('Unbekannte Ausgabeart.',400);
 const encoded=asset[format];if(!encoded)return error('Diese Unterlage steht als PDF-Ansicht zur Verfügung.',400);
 const decoded=atob(encoded);let bytes=new Uint8Array(decoded.length),filename=asset.metadata.filename;for(let index=0;index<decoded.length;index++)bytes[index]=decoded.charCodeAt(index);
 if(access.role==='advisor'&&PARTNER_FORM_IDS.includes(id)){
  const profile=await partnerFormProfile(request,env,fetcher);if(profile instanceof Response)return profile;
  try{bytes=await personalizePartnerForm(bytes,profile);filename=partnerFormFilename(filename,profile.broker_number);}catch{return error('Die persönlichen Formularangaben passen nicht zur Vorlage. Bitte im Onboarding prüfen lassen.',409);}
 }
 return new Response(bytes,{headers:{...headers,'content-type':'application/pdf','content-disposition':'attachment; filename="'+filename+'"'}});
}
