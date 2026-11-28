import {OffboardingError,check,sha} from './package.mjs';
import {result} from './data.mjs';

export const SENDER={name:'LöwenAss Kundenservice',address:'info@loewenass.de'};
export function smtpOptions(password){return {
 host:'mail.your-server.de',port:465,secure:true,pool:false,
 auth:{user:SENDER.address,pass:password},
 tls:{servername:'mail.your-server.de',minVersion:'TLSv1.2',rejectUnauthorized:true},
 connectionTimeout:15000,greetingTimeout:10000,socketTimeout:20000,
 logger:false,debug:false,disableFileAccess:true,disableUrlAccess:true,maxRecipients:1,
};}
export function smtpFailure(error){
 // Only known pre-DATA failures or an explicit SMTP negative reply permit retry.
 if(['EAUTH','ENOAUTH'].includes(error?.code))return {state:'rejected',code:'smtp_auth_failed'};
 if(['EDNS','ETLS','ECONFIG'].includes(error?.code)||['CONN','EHLO','HELO','STARTTLS'].includes(error?.command))return {state:'rejected',code:'smtp_connection_failed'};
 if(Number.isInteger(error?.responseCode)&&error.responseCode>=400&&error.responseCode<600)return {state:'rejected',code:'mail_provider_rejected'};
 if(error?.code==='EENVELOPE')return {state:'rejected',code:'mail_provider_rejected'};
 return {state:'uncertain',code:'mail_result_uncertain'};
}
export function createSmtpMailer({client,transport,configured}){
 const finish=async(key,attempt,state,message,error)=>{
  const ok=await result(client.rpc('la_mail_finish_v48',{p_key:key,p_attempt:attempt,p_state:state,p_message:message,p_error:error}));
  check(ok,'mail_result_uncertain',503);
 };
 return {
  configured:()=>Boolean(configured),
  async verify(){
   check(configured,'mail_not_configured',503);
   try{check(await transport.verify(),'smtp_connection_failed',503);return true;}
   catch(e){throw new OffboardingError(e instanceof OffboardingError?e.code:smtpFailure(e).code,503);}
  },
  async send(to,message,idempotencyKey){
   check(configured,'mail_not_configured',503);
   check(typeof to==='string'&&/^[^\s<>@,;]+@[^\s<>@,;]+\.[^\s<>@,;]+$/.test(to),'invalid_mail_recipient');
   check(typeof message?.subject==='string'&&!/[\r\n]/.test(message.subject)&&typeof message.text==='string','invalid_mail_content');
   const key=await sha(idempotencyKey),attempt=crypto.randomUUID(),messageId=`<la-${key}@loewenass.de>`;
   const payload=await sha(JSON.stringify([SENDER,to,message.subject,message.text]));
   const claim=await result(client.rpc('la_mail_claim_v48',{p_key:key,p_payload:payload,p_attempt:attempt}));
   if(claim.state==='accepted'){check(claim.messageId===messageId,'mail_result_uncertain',503);return claim.messageId;}
   check(claim.state!=='payload_changed','mail_payload_changed',409);
   check(claim.state!=='retry_exhausted','mail_retry_exhausted',503);
   check(claim.state==='claimed','mail_result_uncertain',503);
   let info;
   try{info=await transport.sendMail({from:SENDER,replyTo:SENDER.address,to:[{address:to}],envelope:{from:SENDER.address,to:[to]},subject:message.subject,text:message.text,messageId,disableFileAccess:true,disableUrlAccess:true});}
   catch(e){const failure=smtpFailure(e);try{await finish(key,attempt,failure.state,null,failure.code);}catch{throw new OffboardingError('mail_result_uncertain',503);}throw new OffboardingError(failure.code,503);}
   if(!Array.isArray(info?.accepted)||info.accepted.length!==1||String(info.accepted[0]).toLowerCase()!==to.toLowerCase()){
    await finish(key,attempt,'uncertain',null,'mail_result_uncertain');throw new OffboardingError('mail_result_uncertain',503);
   }
   // A persistence failure leaves 'sending' locked. Never retry the SMTP side effect.
   try{await finish(key,attempt,'accepted',messageId,null);}catch{throw new OffboardingError('mail_result_uncertain',503);}
   return messageId;
  },
 };
}
