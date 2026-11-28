import {authorizeCrmInternal} from './crm-links-api.mjs';
import {sendDocumentPush} from '../lib/document-web-push.mjs';
const json=(data,status=200)=>Response.json(data,{status,headers:{'cache-control':'private, no-store',vary:'Authorization','x-content-type-options':'nosniff'}});
export async function documentPushApi(request,env,fetcher=fetch){
 const url=new URL(request.url);if(url.pathname!=='/api/document-push')return null;
 const configured=Boolean(env.DOCUMENT_PUSH_VAPID_PRIVATE&&env.DOCUMENT_PUSH_VAPID_PUBLIC&&env.DOCUMENT_PUSH_WORKER_KEY);
 if(request.method==='GET')return json({available:configured,public_key:configured?env.DOCUMENT_PUSH_VAPID_PUBLIC:null});
 if(request.method!=='POST')return json({error:'Methode nicht erlaubt.'},405);
 if(!configured)return json({error:'Handy-Push ist derzeit nicht eingerichtet. Der Hinweis in der App bleibt verfügbar.'},503);
 const access=await authorizeCrmInternal(request,env,fetcher);if(access instanceof Response)return access;
 let body;try{const text=await request.text();if(text.length>2000)return json({error:'Ungültige Anfrage.'},400);body=JSON.parse(text);}catch{return json({error:'Ungültige Anfrage.'},400);}
 if(!/^[0-9a-f]{8}-[0-9a-f-]{27}$/i.test(body?.document_id||''))return json({error:'Die Dokumentkennung fehlt.'},400);
 const rpc=async(action,data)=>{const r=await fetcher(env.SUPABASE_URL.replace(/\/$/,'')+'/rest/v1/rpc/la_document_notices_v125',{method:'POST',headers:{authorization:request.headers.get('authorization'),apikey:env.SUPABASE_PUBLISHABLE_KEY,'content-type':'application/json'},body:JSON.stringify({p_action:action,p_data:{...data,document_id:body.document_id,worker_key:env.DOCUMENT_PUSH_WORKER_KEY}}),cache:'no-store',signal:AbortSignal.timeout(10000)});if(!r.ok)throw Error('push_scope_or_state_invalid');return r.json();};
 try{
  const jobs=await rpc('claim',{});if(!Array.isArray(jobs)||jobs.length>10)throw Error('invalid_push_jobs');
  const results=await Promise.all(jobs.map(async job=>{let result='error';try{result=await sendDocumentPush(job.endpoint,env.DOCUMENT_PUSH_VAPID_PRIVATE,env.DOCUMENT_PUSH_VAPID_PUBLIC,fetcher);}catch{}
   try{await rpc('finish',{job_id:job.id,lease:job.lease,result});}catch{return 'error';}return result;
  }));
  const status=await rpc('status',{});
  return json({accepted:results.filter(r=>r==='sent').length,failed:Math.max(Number(status.failed)||0,results.filter(r=>r==='error').length),expired:results.filter(r=>r==='gone').length});
 }catch{return json({error:'Der Handy-Push konnte nicht bestätigt werden. Der Dokumenthinweis bleibt in der App.'},409);}
}
