import {zipSync,strToU8} from 'fflate';
import {authorizeCrmInternal} from './crm-links-api.mjs';
import {documentControls} from './document-controls.mjs';
import {partnerFormProfile} from './partner-form-profile.mjs';
import {CONSULTING_ASSETS} from '../server/consulting-assets.mjs';
import {CONSULTING_FINGERPRINTS} from '../server/consulting-control-manifest.mjs';
import {personalizePartnerForm} from '../server/personalize-partner-form.mjs';
import {PARTNER_FORM_IDS,partnerFormFilename} from '../lib/crm-partner-forms.mjs';
const headers={'cache-control':'private, no-store','vary':'Authorization','x-content-type-options':'nosniff'};
const fail=(error,status)=>Response.json({error},{status,headers});
const decode=s=>Uint8Array.from(atob(s),c=>c.charCodeAt(0));
async function sha(bytes){return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),n=>n.toString(16).padStart(2,'0')).join('');}
export async function onboardingFormsApi(request,env,fetcher=fetch){
 const url=new URL(request.url);if(url.pathname!=='/api/crm/onboarding-forms')return null;
 if(request.method!=='POST')return fail('Methode nicht erlaubt.',405);
 if(request.headers.get('origin')!==url.origin||request.headers.get('sec-fetch-site')==='cross-site')return fail('Zugriff verweigert.',403);
 const access=await authorizeCrmInternal(request,env,fetcher);if(access instanceof Response)return access;
 try{
  const raw=await request.text();if(raw.length>4000)return fail('Anfrage zu groß.',413);const body=JSON.parse(raw);
  if(!['preview','package'].includes(body.action)||typeof body.case_id!=='string'||!/^[0-9a-f-]{36}$/i.test(body.case_id)||(body.action==='preview'&&!PARTNER_FORM_IDS.includes(body.document_id)))return fail('Ungültige Formularauswahl.',400);
  const profile=await partnerFormProfile(request,env,fetcher,'get',{case_id:body.case_id});if(profile instanceof Response)return profile;
  if(!profile.current_identity||!profile.broker_email||!profile.broker_number)return fail('Zuerst die persönlichen Angaben prüfen und speichern.',409);
  if(body.action==='package'&&!profile.can_manage)return fail('Den Dokumentensatz erstellen Admin und Backoffice in einer offenen Einarbeitungsakte oder beim aktiven Teammitglied.',403);
  const controls=await documentControls(request,env,fetcher);if(controls instanceof Response)return controls;
  const ids=body.action==='package'?PARTNER_FORM_IDS:[body.document_id];
  if(ids.some(id=>!controls.find(c=>c.document_id===id)?.allowed))return fail('Eine zentrale Formularfassung ist noch nicht zur Verwendung freigegeben.',409);
  const files={},manifest=[];
  for(const id of ids){
   const a=CONSULTING_ASSETS[id],bytes=await personalizePartnerForm(decode(a.editable),profile),filename=partnerFormFilename(a.metadata.filename,profile.broker_number);
   files[filename]=bytes;manifest.push({document_id:id,version:a.metadata.version,source_sha256:CONSULTING_FINGERPRINTS.find(f=>f.id===id).fingerprint,pdf_sha256:await sha(bytes)});
  }
  if(body.action==='preview'){const filename=Object.keys(files)[0];return new Response(files[filename],{headers:{...headers,'content-type':'application/pdf','content-disposition':'inline; filename="'+filename+'"'}});}
  files['Dokumentenstand.txt']=strToU8('Löwen Assurance\n'+profile.person_name+'\nE-Mail: '+profile.broker_email+'\nVermittlernummer: '+profile.broker_number+'\nErstellt: '+new Date().toLocaleString('de-DE',{timeZone:'Europe/Berlin'})+' Europe/Berlin'+'\n\n'+manifest.map(m=>m.document_id+' | '+m.version+' | PDF SHA256 '+m.pdf_sha256).join('\n'));
  const archive=zipSync(files,{level:6}),filename='LoewenAss_Beraterformulare_'+profile.broker_number.replace(/[^0-9A-Za-z-]/g,'-')+'.zip';
  // Confirm all four outputs together only after every PDF was generated.
  const confirmed=await partnerFormProfile(request,env,fetcher,'prepared',{case_id:profile.case_id,revision:profile.revision,manifest});if(confirmed instanceof Response)return confirmed;
  return new Response(archive,{headers:{...headers,'content-type':'application/zip','content-disposition':'attachment; filename="'+filename+'"'}});
 }catch(error){return fail(error instanceof Error&&/Formularkopf|gültige geschäftliche/.test(error.message)?error.message:'Der Dokumentensatz konnte nicht vollständig erstellt werden. Bitte erneut laden und prüfen.',503);}
}
