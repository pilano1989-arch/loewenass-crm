// Read the existing CRM session through the caller's JWT and a public API key.
// Service-role credentials must never authorize this check.
export async function checkCrmSession({url,publicKey,token,fetchImpl=globalThis.fetch}){
 const unavailable=()=>({ok:false,status:503,code:'crm_session_unavailable'});
 if(!url||!publicKey||!token)return unavailable();
 try{
  const response=await fetchImpl(url.replace(/\/$/,'')+'/rest/v1/rpc/la_crm_rest_v80',{
   method:'POST',redirect:'error',signal:AbortSignal.timeout(8000),
   headers:{authorization:'Bearer '+token,apikey:publicKey,'content-type':'application/json'},
   body:JSON.stringify({p_action:'status'}),
  });
  if(!response.ok)return response.status===401||response.status===403?{ok:false,status:403,code:'crm_session_required'}:unavailable();
  const raw=await response.text();if(raw.length>16384)return unavailable();
  const s=JSON.parse(raw);
  if(s?.expired===true||s?.reason==='session_expired')return {ok:false,status:403,code:'crm_session_expired'};
  if(s?.ok!==true||s?.expired!==false||s?.locked!==false||s?.pin_configured!==true||
   typeof s.session_id!=='string'||!s.session_id||typeof s.pin_version!=='string'||!s.pin_version||
   !Number.isFinite(s.remaining_ms)||s.remaining_ms<=0||s.remaining_ms>12*60*60*1000)
   return {ok:false,status:403,code:'crm_session_required'};
  return {ok:true};
 }catch{return unavailable();}
}
