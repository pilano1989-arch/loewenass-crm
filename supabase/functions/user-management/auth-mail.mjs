import {teamTemplate,isBackoffice} from '../customer-offboarding/backoffice-tone.mjs';
import {MAIL_FOOTER} from '../customer-offboarding/mail-text.mjs';
import {sha} from '../customer-offboarding/package.mjs';
export async function claimAuthMail(client,actor,email){
 const r=await client.rpc('la_auth_mail_claim_v50',{p_actor:await sha('actor:'+actor),p_target:await sha('target:'+email)});
 return !r.error&&r.data===true;
}
const APP_ORIGIN='https://loewenass.pillig-koeln.de';
export async function sendAuthLink(client,mailer,{type,email,data,audience='customer'}){
 const path=type==='invite'?'/aktivieren':'/passwort-neu';
 const generated=await client.auth.admin.generateLink({type,email,options:{redirectTo:APP_ORIGIN+path,...(data?{data}:{})}});
 if(generated.error)return generated;
 const hash=generated.data?.properties?.hashed_token;
 const user=generated.data?.user;
 if(!hash||typeof hash!=='string'||!user?.id||user.email?.toLowerCase()!==email)return {data:{user:null},error:{code:'link_invalid',message:'link_invalid'}};
 const destination=type==='invite'&&audience==='partner'?'/crm/partner/registrierung':path;
 const link=APP_ORIGIN+destination+'#token_hash='+encodeURIComponent(hash)+'&type='+type;
 const say=teamTemplate(email);
 const invitationArea=audience==='partner'?'zum LöwenAss CRM':'zur LöwenAss-Kundenapp';
 const message={subject:isBackoffice(email)?(type==='invite'?'Euer Zugang '+invitationArea:'Euer neuer LöwenAss-Zugangslink'):(type==='invite'?'Ihr Zugang '+invitationArea:'Ihr neuer LöwenAss-Zugangslink'),text:(type==='invite'?say`Guten Tag,\n\nSie wurden ${invitationArea} eingeladen.\n\nÖffnen Sie diesen einmalig nutzbaren Link und legen Sie Ihr eigenes Passwort fest:\n${link}\n\nWenn der Link abgelaufen ist, fordern Sie bitte einen neuen bei LöwenAss an. Falls Sie diese Einladung nicht erwartet haben, öffnen Sie den Link nicht und kontaktieren Sie uns unter info@loewenass.de. Geben Sie den persönlichen Link nicht weiter.`:say`Guten Tag,\n\nfür Ihren LöwenAss-Zugang wurde ein neuer Zugangslink angefordert.\n\nÖffnen Sie diesen einmalig nutzbaren Link, um Ihr Passwort festzulegen:\n${link}\n\nWenn der Link abgelaufen ist, fordern Sie bitte einen neuen an. Falls Sie die Anfrage nicht veranlasst haben, ignorieren Sie diese E-Mail. Ihr Passwort wird dadurch nicht geändert. Geben Sie den persönlichen Link nicht weiter.`)+say`\n\nMit freundlichen Grüßen\n${MAIL_FOOTER}`};
 try{await mailer.send(email,message,'auth/'+type+'/'+user.id+'/'+await sha(hash));}
 catch(e){return {data:{user},error:{code:'mail_failed',message:'mail_failed',safeCode:['smtp_auth_failed','smtp_connection_failed','mail_result_uncertain','mail_retry_exhausted'].includes(e?.code)?e.code:'mail_failed'}};}
 // Never expose link properties or OTPs to staff callers.
 return {data:{user},error:null};
}
