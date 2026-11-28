const uuid=v=>typeof v==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(v);
export function createExitNoticeHandler({auth,clientForToken,mailer,region}){
 const json=(v,status=200)=>Response.json(v,{status,headers:{'cache-control':'no-store','x-content-type-options':'nosniff'}});
 return async req=>{try{
  if(req.method!=='POST')return json({error:'Methode nicht erlaubt.'},405);
  if(region!=='eu-central-1')return json({error:'Versand derzeit nicht verfügbar.'},503);
  const token=/^Bearer (\S+)$/.exec(req.headers.get('authorization')||'')?.[1];if(!token)return json({error:'Bitte im CRM anmelden.'},401);
  const verified=await auth.getUser(token);if(verified.error||!verified.data?.user?.id)return json({error:'Bitte erneut im CRM anmelden.'},401);
  if(!req.headers.get('content-type')?.startsWith('application/json'))return json({error:'Ungültige Anfrage.'},415);
  const text=await req.text();if(text.length>4000)return json({error:'Anfrage zu groß.'},413);
  let body;try{body=JSON.parse(text);}catch{return json({error:'Ungültige Anfrage.'},400);}
  if(!body||!uuid(body.id)||!['send','status'].includes(body.action))return json({error:'Ungültige Austrittsanfrage.'},400);
  // The user's JWT reaches the RPC unchanged: active role, live session and personal CRM-PIN are checked in Postgres.
  const client=clientForToken(token),payload=await client.rpc('la_vp_exit_v148',{p_action:'mail_payload',p_data:{id:body.id}});
  if(payload.error)return json({error:['42501','22023','40001'].includes(payload.error.code)?payload.error.message:'Der Austritt konnte nicht geprüft werden.'},payload.error.code==='42501'?403:503);
  const p=payload.data;if(!p?.to||!p?.text||p.key!=='vp-exit-v148/'+body.id)return json({error:'Der Austritt konnte nicht geprüft werden.'},503);
  const state=()=>({state:p.mail_state,retryable:p.mail_retryable===true});
  if(body.action==='status'||p.mail_state==='accepted'||!p.mail_retryable)return json(state());
  try{await mailer.send(p.to,{subject:p.subject,text:p.text},p.key);}catch{
   const fresh=await client.rpc('la_vp_exit_v148',{p_action:'get',p_data:{id:body.id}});
   return json({state:fresh.data?.mail_state||'uncertain',retryable:fresh.data?.mail_retryable===true,error:'Die E-Mail ist noch nicht als versendet bestätigt.'},503);
  }
  const fresh=await client.rpc('la_vp_exit_v148',{p_action:'get',p_data:{id:body.id}});
  if(fresh.error||!fresh.data)return json({state:'uncertain',retryable:false,error:'Bitte den Versandstatus prüfen.'},503);
  return json({state:fresh.data.mail_state,retryable:fresh.data.mail_retryable===true});
 }catch{return json({error:'Der Versand konnte nicht bestätigt werden. Bitte den Status prüfen.'},503);}};
}
