// Reuses the existing service and its server-side role checks without replacing it.
export async function proxyCustomerOffboarding(request,env,fetcher=fetch){
 const url=new URL(request.url);
 if(url.pathname!=='/api/customer-offboarding')return null;
 const json=(error,status)=>Response.json({error},{status,headers:{'cache-control':'no-store'}});
 if(request.method!=='POST')return json('method_not_allowed',405);
 if(request.headers.get('origin')!==url.origin||request.headers.get('sec-fetch-site')==='cross-site')return json('origin_denied',403);
 const authorization=request.headers.get('authorization')||'';
 if(!/^Bearer \S+$/.test(authorization))return json('authentication_required',401);
 if(!env.SUPABASE_URL||!env.SUPABASE_PUBLISHABLE_KEY)return json('service_unavailable',503);
 if(!request.headers.get('content-type')?.startsWith('application/json'))return json('invalid_request',415);
 const body=await request.text();
 if(body.length>262144)return json('request_too_large',413);
 try{
  const response=await fetcher(env.SUPABASE_URL+'/functions/v1/customer-offboarding',{
   method:'POST',redirect:'error',headers:{'content-type':'application/json',authorization,apikey:env.SUPABASE_PUBLISHABLE_KEY,'x-region':'eu-central-1'},body,signal:AbortSignal.timeout(55000)
  });
  const headers=new Headers({'cache-control':'no-store','x-content-type-options':'nosniff'});
  for(const key of ['content-type','content-disposition'])if(response.headers.has(key))headers.set(key,response.headers.get(key));
  return new Response(response.body,{status:response.status,headers});
 }catch{return json('request_result_uncertain',503);}
}
