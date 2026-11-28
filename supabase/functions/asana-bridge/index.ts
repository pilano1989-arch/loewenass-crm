import {bridgeAction,bridgeError} from './bridge.mjs';
const origins=new Set(['https://pillig-koeln.de','https://loewenass-kundenportal.xandi8911.chatgpt.site']);
Deno.serve(async(req:Request)=>{
 const origin=req.headers.get('origin')||'';
 const headers={'content-type':'application/json','cache-control':'private, no-store','vary':'Origin, Authorization','x-content-type-options':'nosniff',...(origins.has(origin)?{'access-control-allow-origin':origin,'access-control-allow-headers':'authorization, apikey, content-type, x-client-info','access-control-allow-methods':'POST, OPTIONS'}:{})};
 const out=(body:unknown,status=200)=>new Response(JSON.stringify(body),{status,headers});
 if(origin&&!origins.has(origin))return out({error:'Zugriff verweigert.'},403);
 if(req.method==='OPTIONS')return new Response(null,{status:204,headers});
 if(req.method!=='POST')return out({error:'Methode nicht erlaubt.'},405);
 if(Number(req.headers.get('content-length')||0)>12000)return out({error:'Anfrage zu groß.'},413);
 const base=Deno.env.get('SUPABASE_URL'),key=Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')||Deno.env.get('SUPABASE_SECRET_KEY');
 if(!base||!key)return out({error:'Sichere Asana-Verbindung nicht eingerichtet.'},503);
 const auth=req.headers.get('authorization')||'';
 if(!/^Bearer [A-Za-z0-9._~-]{20,6000}$/.test(auth))return out({error:'Anmeldung erforderlich.'},401);
 try{
  const check=await fetch(base+'/auth/v1/user',{headers:{apikey:key,authorization:auth},signal:AbortSignal.timeout(10000)});
  if(!check.ok)return out({error:'Bitte erneut anmelden.'},401);
  const user=await check.json();
  const claims=JSON.parse(atob(auth.slice(7).split('.')[1].replace(/-/g,'+').replace(/_/g,'/')));
  if(!/^[0-9a-f-]{36}$/i.test(user.id)||claims.sub!==user.id||!/^[0-9a-f-]{36}$/i.test(claims.session_id))return out({error:'Gültige CRM-Sitzung erforderlich.'},401);
  const raw=await req.text();if(raw.length>12000)return out({error:'Anfrage zu groß.'},413);const body=JSON.parse(raw);
  const rpc=async(action:string,data={})=>{
   const work=action.startsWith('work_');
   const r=await fetch(base+'/rest/v1/rpc/'+(work?'la_asana_work_v113':'la_asana_backend_v111'),{method:'POST',headers:{apikey:key,authorization:'Bearer '+key,'content-type':'application/json'},body:JSON.stringify({p_action:work?action.slice(5):action,p_actor:user.id,p_session:claims.session_id,p_data:data}),signal:AbortSignal.timeout(10000)});
   if(!r.ok)throw Error('bridge_authorization_or_config_failed');return r.json();
  };
  const asana=async(path:string,token:string,full=false,write?:{method:'POST'|'PUT';data:unknown})=>{
   // Path selection is server-owned. Never proxy a visitor-supplied URL.
   const r=await fetch('https://app.asana.com/api/1.0/'+path,{method:write?.method||'GET',headers:{authorization:'Bearer '+token,...(write?{'content-type':'application/json'}:{})},...(write?{body:JSON.stringify({data:write.data})}:{}),signal:AbortSignal.timeout(10000),redirect:'error'});
   if(!r.ok)throw Error('asana_request_failed');const body=await r.json();return full?body:body.data;
  };
  return out(await bridgeAction(body,{rpc,asana}));
 }catch(error){const e=bridgeError(error);return out({error:e.error},e.status);}
});
