const json=(error,status)=>Response.json({error},{status,headers:{'cache-control':'private, no-store'}});
export async function asanaApi(request,env,fetcher=fetch){
 const url=new URL(request.url);if(url.pathname!=='/api/crm/asana')return null;
 if(request.method!=='POST')return json('Methode nicht erlaubt.',405);
 if(request.headers.get('origin')!==url.origin||request.headers.get('sec-fetch-site')==='cross-site')return json('Zugriff verweigert.',403);
 const authorization=request.headers.get('authorization')||'';
 if(!/^Bearer [A-Za-z0-9._~-]{20,6000}$/.test(authorization))return json('Anmeldung erforderlich.',401);
 if(!env.SUPABASE_URL||!env.SUPABASE_PUBLISHABLE_KEY)return json('Verbindung nicht eingerichtet.',503);
 try{
  const body=await request.text();if(body.length>12000)return json('Anfrage zu groß.',413);
  const r=await fetcher(env.SUPABASE_URL.replace(/\/$/,'')+'/functions/v1/asana-bridge',{method:'POST',headers:{authorization,apikey:env.SUPABASE_PUBLISHABLE_KEY,'content-type':'application/json'},body,signal:AbortSignal.timeout(55000),redirect:'error'});
  return new Response(r.body,{status:r.status,headers:{'content-type':'application/json','cache-control':'private, no-store','x-content-type-options':'nosniff','vary':'Authorization'}});
 }catch{return json('Asana konnte nicht geladen werden. Bitte erneut versuchen.',503);}
}
