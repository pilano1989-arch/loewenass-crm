export async function partnerFormProfile(request,env,fetcher=fetch,action='resolve_self',data={}){
 const r=await fetcher(env.SUPABASE_URL.replace(/\/$/,'')+'/rest/v1/rpc/la_partner_forms_v114',{method:'POST',headers:{authorization:request.headers.get('authorization')||'',apikey:env.SUPABASE_PUBLISHABLE_KEY,'content-type':'application/json'},body:JSON.stringify({p_action:action,p_data:data}),cache:'no-store',signal:AbortSignal.timeout(10000)});
 const result=await r.json();if(!r.ok){const known=['42501','22023','40001','23505'].includes(result.code);return Response.json({error:known?result.message:'Die persönlichen Formularangaben konnten nicht geprüft werden.'},{status:result.code==='42501'?403:409,headers:{'cache-control':'private, no-store'}});}
 return result;
}
