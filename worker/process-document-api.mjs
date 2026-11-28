import {authorizeCrmInternal} from './crm-links-api.mjs';
import {CONSULTING_ASSETS} from '../server/consulting-assets.mjs';
import {CONSULTING_FINGERPRINTS} from '../server/consulting-control-manifest.mjs';
import {personalizePartnerForm} from '../server/personalize-partner-form.mjs';
import {PARTNER_FORM_IDS,partnerFormFilename} from '../lib/crm-partner-forms.mjs';
const headers={'cache-control':'private, no-store',vary:'Authorization','x-content-type-options':'nosniff'};
const fail=(error,status)=>Response.json({error},{status,headers});
export async function processDocumentApi(request,env,fetcher=fetch){
 const url=new URL(request.url);if(url.pathname!=='/api/crm/process-document')return null;
 if(request.method!=='GET')return fail('Methode nicht erlaubt.',405);
 const access=await authorizeCrmInternal(request,env,fetcher);if(access instanceof Response)return access;
 const id=url.searchParams.get('use_id'),format=url.searchParams.get('format')||'blank';if(!/^[0-9a-f-]{36}$/i.test(id||'')||!['blank','editable','schema'].includes(format))return fail('Ungültige Dokumentenauswahl.',400);
 try{
  const r=await fetcher(env.SUPABASE_URL.replace(/\/$/,'')+'/rest/v1/rpc/la_process_documents_v120',{method:'POST',headers:{authorization:request.headers.get('authorization')||'',apikey:env.SUPABASE_PUBLISHABLE_KEY,'content-type':'application/json'},body:JSON.stringify({p_action:'get',p_data:{use_id:id}}),cache:'no-store',signal:AbortSignal.timeout(10000)});
  const use=await r.json();if(!r.ok)return fail(['42501','22023'].includes(use.code)?use.message:'Die Dokumentzuordnung konnte nicht geprüft werden.',r.status===403?403:409);
  const asset=Object.hasOwn(CONSULTING_ASSETS,use.document_id)?CONSULTING_ASSETS[use.document_id]:null;
  if(!asset||use.source_snapshot?.source_kind!=='builtin'||CONSULTING_FINGERPRINTS.find(d=>d.id===use.document_id)?.fingerprint!==use.fingerprint)return fail('Diese integrierte Vorlagenfassung wurde inzwischen geändert. Bereits gespeicherte Unterlagen bleiben in der Akte erhalten. Für eine neue Bearbeitung bitte die aktuelle Vorlage zuordnen.',409);
  if(format==='schema')return asset.schema?Response.json(asset.schema,{headers}):fail('Diese Vorlage besitzt kein Onlineformular.',400);
  if(!asset[format])return fail('Diese Ausgabe ist nicht vorhanden.',400);
  let bytes=Uint8Array.from(atob(asset[format]),c=>c.charCodeAt(0)),filename=asset.metadata.filename;
  if(use.mode==='personalized'){
   if(!PARTNER_FORM_IDS.includes(use.document_id)||!use.sender_snapshot?.broker_email||!use.sender_snapshot?.broker_number)return fail('Geprüfte Beraterangaben fehlen.',409);
   bytes=await personalizePartnerForm(bytes,use.sender_snapshot);filename=partnerFormFilename(filename,use.sender_snapshot.broker_number);
  }
  return new Response(bytes,{headers:{...headers,'content-type':'application/pdf','content-disposition':'attachment; filename="'+filename+'"'}});
 }catch{return fail('Die zentrale Vorlage konnte nicht geöffnet werden. Bitte erneut versuchen.',503);}
}
