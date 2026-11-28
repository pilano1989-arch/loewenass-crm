const ACTIONS=new Set(['invite','status','send-access-link','delete-staff','update-staff']);
const ORIGINS=new Set(['https://pillig-koeln.de','https://www.pillig-koeln.de','https://loewenass-kundenportal.xandi8911.chatgpt.site','https://loewenass.pillig-koeln.de']);
export async function proxyAdminRequest(request,env,fetcher=fetch){
 const path=new URL(request.url).pathname;
 if(!path.startsWith('/api/admin/users'))return null;
 const json=(data,status)=>Response.json(data,{status,headers:{'cache-control':'no-store'}});
 if(!env.SUPABASE_URL||!env.SUPABASE_PUBLISHABLE_KEY)return json({error:'Die Verbindung zur Benutzerverwaltung ist noch nicht eingerichtet.'},503);
 if(request.method!=='POST')return json({error:'Methode nicht erlaubt.'},405);
 const action=path.slice('/api/admin/users/'.length);if(!ACTIONS.has(action))return json({error:'Unbekannte Benutzeraktion.'},404);
 const origin=request.headers.get('origin');if(origin&&!ORIGINS.has(origin))return json({error:'Zugriff verweigert.'},403);
 const authorization=request.headers.get('authorization')||'';if(!/^Bearer \S+$/.test(authorization))return json({error:'Anmeldung erforderlich.'},401);
 const body=await request.text();if(body.length>16384)return json({error:'Anfrage zu groß.'},413);
 try{
  const response=await fetcher(env.SUPABASE_URL+'/functions/v1/user-management/'+action,{method:'POST',headers:{'Content-Type':'application/json',apikey:env.SUPABASE_PUBLISHABLE_KEY,authorization,'x-region':'eu-central-1'},body,signal:AbortSignal.timeout(55000)});
  return new Response(await response.text(),{status:response.status,headers:{'content-type':'application/json','cache-control':'no-store'}});
 }catch{return json({error:'Der Vorgang konnte nicht bestätigt werden. Bitte zuerst den Status prüfen, bevor du erneut sendest.'},503);}
}
