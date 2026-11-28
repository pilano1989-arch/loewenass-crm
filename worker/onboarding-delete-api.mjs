import {authorizeCrmInternal} from './crm-links-api.mjs';
const headers={'cache-control':'private, no-store',vary:'Authorization','x-content-type-options':'nosniff'};
const json=(data,status=200)=>Response.json(data,{status,headers});
export async function onboardingDeleteApi(request,env,fetcher=fetch){
 if(new URL(request.url).pathname!=='/api/crm/onboarding-delete')return null;
 if(request.method!=='POST')return json({error:'Methode nicht erlaubt.'},405);
 if(request.headers.get('origin')!==new URL(request.url).origin||request.headers.get('sec-fetch-site')==='cross-site')return json({error:'Zugriff verweigert.'},403);
 const access=await authorizeCrmInternal(request,env,fetcher);if(access instanceof Response)return access;
 if(access.role!=='admin')return json({error:'Bewerber löschen darf ausschließlich der Admin.'},403);
 try{
  const raw=await request.text();if(raw.length>2000)return json({error:'Anfrage zu groß.'},413);const body=JSON.parse(raw);
  if(typeof body.case_id!=='string'||!/^[0-9a-f-]{36}$/i.test(body.case_id)||typeof body.confirmation!=='string'||body.confirmation.length>160||!Number.isInteger(body.revision))return json({error:'Bitte die Bewerberakte erneut prüfen.'},400);
  const base=env.SUPABASE_URL.replace(/\/$/,''),authHeaders={authorization:request.headers.get('authorization'),apikey:env.SUPABASE_PUBLISHABLE_KEY,'content-type':'application/json'};
  async function rpc(action,data){const r=await fetcher(base+'/rest/v1/rpc/la_onboarding_lifecycle_v118',{method:'POST',headers:authHeaders,body:JSON.stringify({p_action:action,p_data:data}),signal:AbortSignal.timeout(15000)});const result=await r.json();if(!r.ok)throw Error(['42501','22023','40001'].includes(result.code)?result.message:'Die Löschung konnte nicht bestätigt werden. Bitte erneut ausführen.');return result;}
  const prepared=await rpc('delete_prepare',{case_id:body.case_id,confirmation:body.confirmation,revision:body.revision});
  // Only server-selected, case-owned paths are accepted. Shared templates never enter this list.
  if(!Array.isArray(prepared.paths)||prepared.paths.some(p=>typeof p!=='string'||!p.startsWith('cases/'+body.case_id+'/')))throw Error('Die Dateizuordnung konnte nicht bestätigt werden.');
  for(let i=0;i<prepared.paths.length;i+=100){const r=await fetcher(base+'/storage/v1/object/loewenass-workflow-files',{method:'DELETE',headers:authHeaders,body:JSON.stringify({prefixes:prepared.paths.slice(i,i+100)}),signal:AbortSignal.timeout(20000)});if(!r.ok)throw Error('Dateien konnten noch nicht vollständig gelöscht werden. Bitte die Löschung erneut ausführen.');}
  const result=await rpc('delete_finish',{case_id:body.case_id,revision:prepared.revision,token:prepared.token});
  return json(result);
 }catch(e){return json({error:e instanceof Error?e.message:'Die Löschung konnte nicht bestätigt werden.'},409);}
}
