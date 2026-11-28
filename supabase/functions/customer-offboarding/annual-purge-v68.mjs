import {check,OffboardingError} from './package.mjs';
import {result} from './data.mjs';
import {LEGAL_GUIDE_V62} from './archive-v62.mjs';
import {teamTemplate,teamStatic} from './backoffice-tone.mjs';
import {MAIL_FOOTER} from './mail-text.mjs';
const date=d=>new Date(d).toLocaleString('de-DE',{timeZone:'Europe/Berlin'});
export function annualMail(n){
 const p=n.payload,say=teamTemplate(n.to_email),name=String(p.name||'').replace(/[\r\n]/g,' ').slice(0,150);
 check(name&&['upcoming','blocked','purged'].includes(n.stage),'annual_mail_invalid',503);
 const final=n.stage==='purged',subject=final?`Kunde aus der App gelöscht – ${name}`:n.stage==='blocked'?`Jahreslöschung benötigt Klärung – ${name}`:`Jahreslöschung steht an – ${name}`;
 const content=final?say`Die automatische Jahreslöschung für ${name} wurde am ${date(p.completedAt)} abgeschlossen. Der Kundeneintrag, das Anmeldekonto und die kundenbezogenen Akten und Nachweise wurden aus der produktiven App entfernt.\n\nBestätigte externe Ablage: ${p.externalRef}\nAblage bestätigt durch: ${p.confirmedBy}, ${date(p.confirmedAt)}\n\nBitte prüfen Sie die extern gespeicherten Unterlagen anhand der folgenden Fristenübersicht. Gesetzlich erforderliche Dokumente bleiben in der geschützten Unternehmensablage bis zum jeweils maßgeblichen Fristende erhalten; nicht mehr erforderliche Kopien sind zu löschen. Die App-Löschung löscht weder die externe Serverablage noch E-Mails, Papierakten oder historische Sicherungen. Bei Wiederherstellung einer Sicherung muss die bereits durchgeführte Löschung erneut berücksichtigt werden.`:
 say`Für ${name} ist die automatische Löschung des verbliebenen App-Kundeneintrags am ${date(p.dueAt)} vorgesehen. ${teamStatic(n.to_email,n.stage==='blocked'?'Die Löschung wurde nicht ausgeführt: Bitte externe Ablage, den Abschluss der Aktenlöschung und offene Löschsperren prüfen. Es wird kein erfolgreicher Abschluss angenommen.':'Bitte prüfen Sie, ob die erforderlichen Unterlagen extern gesichert und die Ablage in der App bestätigt sind. Eine dokumentierte Löschsperre muss vor dem Termin geklärt werden.')}\n\nGeschützter Vorgang:\nhttps://pillig-koeln.de/?page=archive&customer=${encodeURIComponent(p.customerId)}`;
 return {subject,text:say`Guten Tag,\n\n${content}\n\n${final?teamStatic(n.to_email,LEGAL_GUIDE_V62)+'\n\n':''}Mit freundlichen Grüßen\n${MAIL_FOOTER}`};
}
async function rpc(client,name,args={}){const r=await client.rpc(name,args);if(r.error)throw new OffboardingError(/^annual_[a-z_]+$/.test(r.error.message)?r.error.message:'annual_database_failed',503);return r.data;}
async function patch(client,j,values){const r=await result(client.from('la_annual_purge_jobs_v68').update(values).eq('id',j.id).eq('lease_token',j.lease_token).select('id'));check(r.length===1,'annual_lease_invalid',409);}
export async function purgeAnnualJob(client,j){
 const args={p_id:j.id,p_lease:j.lease_token};
 check(['purging','auth_pending'].includes(j.state)&&Date.parse(j.due_at)<=Date.now(),'annual_not_due',409);
 const files=await rpc(client,'la_annual_files_v68',args),groups=new Map();
 for(const f of files){const list=groups.get(f.bucket)||[];list.push(f.path);groups.set(f.bucket,list);}
 for(const [bucket,paths] of groups)for(let i=0;i<paths.length;i+=100){const r=await client.storage.from(bucket).remove(paths.slice(i,i+100));check(!r.error,'annual_storage_delete_failed',503);}
 if(j.state==='purging'){check(await rpc(client,'la_annual_database_v68',args)===true,'annual_database_failed',503);j.state='auth_pending';}
 // Auth delete may have succeeded before a previous response failed. Only a
 // definite missing-user result allows completion without another API delete.
 const before=await client.auth.admin.getUserById(j.customer_id);
 if(before.data?.user){const removed=await client.auth.admin.deleteUser(j.customer_id);check(!removed.error,'annual_auth_delete_failed',503);}
 else check(before.error?.status===404||before.error?.code==='user_not_found','annual_auth_state_uncertain',503);
 const verify=await client.auth.admin.getUserById(j.customer_id);
 check(!verify.data?.user&&(verify.error?.status===404||verify.error?.code==='user_not_found'),'annual_auth_state_uncertain',503);
 check(await rpc(client,'la_annual_complete_v68',args)===true,'annual_completion_failed',503);
}
export async function processAnnualPurge({client,mailer}){
 await rpc(client,'la_annual_tick_v68');
 let purged=0,accepted=0,needsAttention=0;
 const jobs=await rpc(client,'la_annual_claim_v68');
 for(const j of jobs){try{await purgeAnnualJob(client,j);purged++;}catch(e){needsAttention++;await patch(client,j,{lease_token:null,lease_until:null,retry_at:new Date(Date.now()+15*60000).toISOString(),last_error:e instanceof OffboardingError?e.code:'annual_processing_failed'});}}
 const notices=await rpc(client,'la_annual_mail_claim_v68');
 for(const n of notices){try{check(mailer?.configured(),'mail_not_configured',503);const id=await mailer.send(n.to_email,annualMail(n),'annual-v68/'+n.id);check(await rpc(client,'la_annual_mail_finish_v68',{p_id:n.id,p_lease:n.lease_token,p_message:id,p_error:null}),'mail_result_uncertain',503);accepted++;}
 catch(e){needsAttention++;await rpc(client,'la_annual_mail_finish_v68',{p_id:n.id,p_lease:n.lease_token,p_message:null,p_error:e instanceof OffboardingError?e.code:'annual_mail_failed'});}}
 return {purged,accepted,needsAttention};
}
