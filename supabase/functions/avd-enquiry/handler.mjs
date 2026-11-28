import {normalizeAvd,calculateAvd,avdFormText,avdYear,AVD_VERSION,AVD_CONSENT} from '../../../lib/avd-model.mjs';
const recipient='info@loewenass.de';
const uuid=v=>typeof v==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(v);
const sha=async text=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(text))),b=>b.toString(16).padStart(2,'0')).join('');
export function createAvdHandler({client,mailer,region,now=()=>new Date()}){
 const json=(data,status=200)=>Response.json(data,{status,headers:{'cache-control':'no-store','x-content-type-options':'nosniff'}});
 return async request=>{
  try{
   if(request.method!=='POST')return json({error:'Methode nicht erlaubt.'},405);
   if(region!=='eu-central-1')return json({error:'Die Anfrage ist derzeit nicht verfügbar.'},503);
   if(!request.headers.get('content-type')?.startsWith('application/json'))return json({error:'Ungültige Anfrage.'},415);
   const token=/^Bearer (\S+)$/.exec(request.headers.get('authorization')||'')?.[1];
   if(!token)return json({error:'Bitte melde dich in deinem Kundenkonto an.'},401);
   const auth=await client.auth.getUser(token),user=auth.data?.user;
   if(auth.error||!user?.email_confirmed_at||!user.email)return json({error:'Bitte melde dich erneut in deinem bestätigten Kundenkonto an.'},401);
   const profile=await client.from('profiles').select('id,role,is_active,archived_at,email,full_name,phone').eq('id',user.id).maybeSingle();
   if(profile.error||!profile.data?.is_active||profile.data.archived_at||profile.data.role!=='customer'||profile.data.email?.toLowerCase()!==user.email.toLowerCase())return json({error:'Ein aktives Kundenkonto ist erforderlich.'},403);
   const raw=await request.text();if(raw.length>16000)return json({error:'Anfrage zu groß.'},413);
   let data;try{data=JSON.parse(raw);}catch{return json({error:'Ungültige Anfrage.'},400);}
   if(!data||!uuid(data.id)||!['submit','status'].includes(data.action))return json({error:'Ungültige Anfragenummer oder Aktion.'},400);
   const rpc=async(action,body)=>{const r=await client.rpc('la_avd_enquiry_v144',{p_customer:user.id,p_action:action,p_data:body});if(r.error){const status=({'22023':400,'42501':403,'40001':409,'53400':429})[r.error.code]||503;throw Object.assign(new Error(status===503?'Die Anfrage konnte nicht bestätigt werden. Bitte den Status prüfen.':r.error.message),{status});}return r.data;};
   let stored=await rpc('get',{id:data.id});
   const status=()=>stored?{id:stored.id,state:stored.state==='sending'?'uncertain':stored.state,retryable:stored.retryable===true,...(stored.payload?.input?{input:{...normalizeAvd(stored.payload.input,{year:avdYear(new Date(stored.created_at))}),full_name:'',phone:''},year:avdYear(new Date(stored.created_at))}:{})}:{id:data.id,state:'missing',retryable:false};
   if(data.action==='status')return json(status());
   if(stored?.state==='accepted')return json(status());
   if(!stored){
    if(data.consent!==true)return json({error:'Bitte die Übermittlung deiner Angaben und deinen Rückmeldewunsch bestätigen.'},400);
    const year=avdYear(now());
    if(data.year!==year||data.model_version!==AVD_VERSION)return json({error:'Die Berechnungsgrundlage hat sich geändert. Bitte die Seite neu laden und das Ergebnis erneut prüfen.'},409);
    let input;try{input=normalizeAvd({...data.input,full_name:'',phone:''},{year});}catch(e){return json({error:e.message},400);}
    const master=await client.from('la_customer_master_data_v25').select('first_name,last_name,phone,mobile,birth_date,street,house_number,postal_code,city').eq('customer_id',user.id).maybeSingle();
    if(master.error)return json({error:'Deine hinterlegten Kontaktdaten konnten nicht geladen werden. Bitte erneut versuchen.'},503);
    const clean=(value,max)=>String(value??'').replace(/[\x00-\x1f\x7f]/g,' ').trim().slice(0,max),m=master.data||{};
    input.full_name=clean([m.first_name,m.last_name].filter(Boolean).join(' ')||profile.data.full_name||'Nicht hinterlegt',150);
    input.phone=clean(m.mobile||m.phone||profile.data.phone,50);
    const result=calculateAvd(input,{year}),context={email:user.email.toLowerCase(),id:data.id,created_at:now().toISOString(),customer_address:clean([m.street,m.house_number,m.postal_code,m.city].filter(Boolean).join(' '),300),customer_birth_date:m.birth_date?new Date(m.birth_date).toISOString().slice(0,10):null};
    const payload={input,result,...context,consent_version:AVD_CONSENT,consent_method:'Zum Depot · Bestandskundendaten'};
    stored=await rpc('prepare',{id:data.id,payload,form_text:avdFormText(input,result,context),mail_key:await sha('avd-v144/'+data.id),consent:true,consent_version:AVD_CONSENT});
   }
   if(!stored.retryable)return json(status());
   try{
    // Frozen persisted content and recipient; a lost response cannot create a second SMTP delivery.
    await mailer.send(recipient,{subject:'Neue AVD-Beratungsanfrage · '+stored.id,text:stored.form_text},'avd-v144/'+stored.id);
   }catch{
    stored=await rpc('get',{id:data.id});
    return json({...status(),error:'Deine Angaben sind gespeichert. Der E-Mailversand ist noch nicht bestätigt. Bitte den Versandstatus prüfen.'},503);
   }
   stored=await rpc('get',{id:data.id});return json(status());
  }catch(e){return json({error:e.status?e.message:'Die Anfrage konnte nicht bestätigt werden. Bitte den Status prüfen.'},e.status||503);}
 };
}
