import {CONSULTING_FINGERPRINTS} from '../server/consulting-control-manifest.mjs';
export const documentControlMessages={unreviewed:'Bestandsvorlage · formale Freigabeprüfung noch offen',approved:'Freigegebene Fassung',draft:'Freigabe der Fassung steht aus',retired:'Fassung zurückgenommen',changed:'Quelldatei geändert · neue Freigabe erforderlich'};
const headers={'cache-control':'private, no-store','x-content-type-options':'nosniff'};
export async function documentControls(request,env,fetcher=fetch,documentId){
 const documents=CONSULTING_FINGERPRINTS.filter(x=>!documentId||x.id===documentId).map(x=>({document_id:x.id,fingerprint:x.fingerprint}));
 try{
  const r=await fetcher(env.SUPABASE_URL.replace(/\/$/,'')+'/rest/v1/rpc/la_management_v100',{method:'POST',headers:{authorization:request.headers.get('authorization')||'',apikey:env.SUPABASE_PUBLISHABLE_KEY,'content-type':'application/json'},body:JSON.stringify({p_action:'document_status_batch',p_data:{documents}}),cache:'no-store',signal:AbortSignal.timeout(10000)});
  if(!r.ok)throw Error('control_unavailable');const values=await r.json();if(!Array.isArray(values)||values.length!==documents.length||values.some(x=>!Object.hasOwn(documentControlMessages,x.state)||typeof x.allowed!=='boolean'||!documents.some(d=>d.document_id===x.document_id))||new Set(values.map(x=>x.document_id)).size!==documents.length)throw Error('invalid_control');
  return values;
 }catch{return Response.json({error:'Die Dokumentenfreigabe konnte nicht geprüft werden. Bitte erneut versuchen.'},{status:503,headers});}
}
export async function checkDocumentControl(request,env,fetcher,documentId){const r=await documentControls(request,env,fetcher,documentId);if(r instanceof Response)return r;const c=r[0];if(!c?.allowed)return Response.json({error:documentControlMessages[c?.state]||'Diese Fassung ist nicht freigegeben.'},{status:409,headers});return c;}
