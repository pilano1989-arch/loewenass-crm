export async function vpExitNoticeApi(request,env,fetcher=fetch){
 const url=new URL(request.url);if(url.pathname!=='/api/vp-exit-notice')return null;
 const json=(error,status)=>Response.json({error},{status,headers:{'cache-control':'no-store'}});
 if(request.method!=='POST')return json('Methode nicht erlaubt.',405);
 if(request.headers.get('origin')!==url.origin||request.headers.get('sec-fetch-site')==='cross-site')return json('Zugriff verweigert.',403);
 const authorization=request.headers.get('authorization')||'';if(!/^Bearer \S+$/.test(authorization))return json('Bitte erneut anmelden.',401);
 if(!env.SUPABASE_URL||!env.SUPABASE_PUBLISHABLE_KEY)return json('Die sichere Verbindung ist derzeit nicht verfügbar.',503);
 if(!request.headers.get('content-type')?.startsWith('application/json'))return json('Ungültige Anfrage.',415);
 const body=await request.text();if(body.length>16000)return json('Anfrage zu groß.',413);
 try{const r=await fetcher(env.SUPABASE_URL.replace(/\/$/,'')+'/functions/v1/vp-exit-notice',{method:'POST',headers:{authorization,apikey:env.SUPABASE_PUBLISHABLE_KEY,'content-type':'application/json','x-region':'eu-central-1'},body,signal:AbortSignal.timeout(55000),redirect:'error'});return new Response(r.body,{status:r.status,headers:{'content-type':'application/json','cache-control':'no-store','x-content-type-options':'nosniff'}});}catch{return json('Das Ergebnis ist noch unklar. Bitte den Versandstatus prüfen, bevor du erneut sendest.',503);}
}
