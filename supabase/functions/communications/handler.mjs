const uuid=v=>typeof v==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(v);
export function createCommunicationsHandler({auth,clientForToken,service,mailer,region}){
 const json=(value,status=200)=>Response.json(value,{status,headers:{'cache-control':'no-store','x-content-type-options':'nosniff'}});
 return async req=>{try{
  if(req.method!=='POST')return json({error:'Methode nicht erlaubt.'},405);
  if(region!=='eu-central-1')return json({error:'Versand derzeit nicht verfügbar.'},503);
  if(!req.headers.get('content-type')?.startsWith('application/json'))return json({error:'Ungültige Anfrage.'},415);
  const raw=await req.text();if(raw.length>6000)return json({error:'Anfrage zu groß.'},413);
  let body;try{body=JSON.parse(raw);}catch{return json({error:'Ungültige Anfrage.'},400);}
  if(['confirm','unsubscribe-token'].includes(body?.action)){
   if(!/^[a-f0-9]{64}$/.test(body.token||''))return json({ok:false},400);
   const r=await service.rpc('la_newsletter_service_v154',{p_action:body.action==='confirm'?'confirm':'unsubscribe',p_data:{token:body.token}});
   if(r.error)return json({error:'Der Link konnte gerade nicht verarbeitet werden.'},503);
   return json({ok:r.data?.ok===true});
  }
  const token=/^Bearer (\S+)$/.exec(req.headers.get('authorization')||'')?.[1];if(!token)return json({error:'Bitte anmelden.'},401);
  const verified=await auth.getUser(token),user=verified.data?.user;if(verified.error||!user?.id)return json({error:'Bitte erneut anmelden.'},401);
  const client=clientForToken(token);
  if(body?.action==='subscribe'){
   if(!user.email_confirmed_at)return json({error:'Bitte zuerst deine Konto-E-Mail bestätigen.'},403);
   const r=await client.rpc('la_newsletter_v154',{p_action:'request',p_data:{consent:body.consent===true,version:body.version}});
   if(r.error)return json({error:['22023','42501'].includes(r.error.code)?r.error.message:'Newsletter-Anmeldung nicht bestätigt.'},403);
   if(r.data?.status==='subscribed')return json({status:'subscribed'});
   if(!uuid(r.data?.request_id))return json({error:'Newsletter-Anmeldung nicht bestätigt.'},503);
   const p=await service.rpc('la_newsletter_service_v154',{p_action:'payload',p_data:{user_id:user.id,request_id:r.data.request_id}});
   if(p.error||!p.data?.key||String(p.data.to).toLowerCase()!==String(user.email||'').toLowerCase())return json({error:'Bestätigungsmail nicht verfügbar.'},503);
   try{await mailer.send(p.data.to,{subject:p.data.subject,text:p.data.text},p.data.key);return json({status:'pending',mail_state:'accepted'});}
   catch{return json({status:'pending',error:'Bestätigungsmail noch nicht als versendet bestätigt. Bitte den Status später erneut prüfen.'},503);}
  }
  if(!['send','status'].includes(body?.action)||!uuid(body.id))return json({error:'Ungültige Nachricht.'},400);
  const status=()=>client.rpc('la_communications_v154',{p_action:'status',p_data:{id:body.id}});
  let r=await status();if(r.error)return json({error:r.error.code==='42501'?r.error.message:'Versandstatus nicht verfügbar.'},r.error.code==='42501'?403:503);
  if(body.action==='status')return json(r.data);
  // A bounded batch. Every individual payload rechecks the current role, CRM PIN/session,
  // active recipient, consent or actual advisor assignment immediately before SMTP.
  const recipients=(r.data?.recipients||[]).filter(x=>x.retryable||x.needs_proof).slice(0,3);
  let failures=0;
  for(const recipient of recipients){
   const p=await client.rpc('la_communications_v154',{p_action:'payload',p_data:{id:body.id,delivery_id:recipient.id}});
   if(p.error)return json({error:p.error.code==='42501'?p.error.message:'Versandprüfung nicht bestätigt.'},p.error.code==='42501'?403:503);
   if(!p.data)continue;
   try{
    if(!p.data.accepted){if(!p.data.to||!p.data.key||!p.data.text)throw Error('payload');await mailer.send(p.data.to,{subject:p.data.subject,text:p.data.text},p.data.key);}
    const finish=await client.rpc('la_communications_v154',{p_action:'finish',p_data:{id:body.id,delivery_id:recipient.id}});
    if(finish.error||!finish.data?.ok)failures++;
   }catch{failures++;}
  }
  r=await status();if(r.error)return json({error:'Ergebnis noch unklar. Bitte den Versandstatus prüfen.'},503);
  return json({...r.data,failures});
 }catch{return json({error:'Ergebnis noch unklar. Bitte den Status prüfen, bevor du erneut sendest.'},503);}};
}
