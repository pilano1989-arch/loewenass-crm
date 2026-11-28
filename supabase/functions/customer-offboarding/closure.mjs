import {closureNoticeMail} from './mail-text.mjs';
import * as legacy from './legacy-mail-v57.mjs';
import {compatibleMail} from './mail-compat.mjs';
import {OffboardingError,check,advisorMail} from './package.mjs';
import {result,recipients} from './data.mjs';
const iso=()=>new Date().toISOString();
const sqlErrors=new Set(['actor_not_authorized','closure_confirmation_required','closure_not_ready','closure_review_due','closure_documentation_incomplete','closure_not_due','closure_package_changed','notice_not_ready','closure_not_completed']);
export async function closureRpc(client,name,params){const {data,error}=await client.rpc(name,params);if(error)throw new OffboardingError(sqlErrors.has(error.message)?error.message:'database_operation_failed',503);return data;}
export {closureNoticeMail} from './mail-text.mjs';
export async function verifyClosureRecipients(client,b){
 const p=await result(client.from('profiles').select('id,email,advisor_id').eq('id',b.customer_id).single());
 const archived=await result(client.from('la_deleted_customers_v61').select('customer_id,request_id').eq('customer_id',b.customer_id).maybeSingle());
 if(archived){
  check(archived.request_id===b.request_id,'request_not_approved');
  const auth=await client.auth.admin.getUserById(p.id);check(!auth.error&&auth.data?.user?.email_confirmed_at,'verified_customer_email_required');
  check(p.email?.toLowerCase()===b.customer_email?.toLowerCase()&&auth.data.user.email?.toLowerCase()===b.customer_email?.toLowerCase(),'customer_email_mismatch');
  return; // Final status mail uses the recipient already verified and frozen before detachment.
 }
 const to=await recipients(client,p);check(to.advisor===b.advisor_email,'advisor_changed');check(to.customer===b.customer_email,'customer_email_mismatch');
}
export async function sendClosureMail({client,mailer,b,actor}){
 if(b.closure_mail_at)return;
 check(!b.closure_started_at||Date.parse(b.closure_started_at)>Date.now()-23*3600000,'mail_retry_window_expired');
 if(!b.closure_started_at)await result(client.from('la_offboarding_v47').update({closure_started_at:iso()}).eq('id',b.id));
 const id=await mailer.send(b.advisor_email,await compatibleMail(client,b.id+'/closed',b.advisor_email,advisorMail(b,true),legacy.advisorMail(b,true),advisorMail(b,true,false)),b.id+'/closed');
 await result(client.from('la_offboarding_v47').update({closure_mail_id:id,closure_mail_at:iso()}).eq('id',b.id));
 await result(client.from('la_offboarding_events_v47').insert({bundle_id:b.id,event:'advisor_closure_mail_accepted',actor_id:actor}));
}
export async function processClosure({client,mailer}){
 // One leased item per invocation; concurrent cron invocations cannot claim it twice.
 const jobs=await result(client.rpc('la_claim_offboarding_v57',{}));
 let processed=0,blocked=0;
 for(const job of jobs){
  try{
   const b=await result(client.from('la_offboarding_v47').select('*').eq('id',job.bundle_id).single());
   check(b.close_attempts<=3,'closure_retry_exhausted');
   const a=await result(client.from('profiles').select('is_active,role').eq('id',b.close_requested_by).maybeSingle());
   check(a?.is_active&&['admin','backoffice'].includes(a.role),'staff_required');
   const r=await result(client.from('la_deletion_requests_v17').select('status').eq('id',b.request_id).single());
   check(['approved','completed'].includes(r.status),'request_not_approved');
   check(b.state==='released'&&!b.purged_at&&Date.parse(b.expires_at)>Date.now(),'package_expired');
   check(b.bundle_hash===b.close_bundle_hash,'closure_package_changed');
   check(mailer?.configured(),'mail_not_configured',503);
   await verifyClosureRecipients(client,b);
   if(!b.close_notice_mail_at){
    check(r.status==='approved','request_not_approved');
    const id=await mailer.send(b.customer_email,await compatibleMail(client,b.id+'/closure-notice-v57',b.customer_email,closureNoticeMail(b),legacy.closureNoticeMail(b)),b.id+'/closure-notice-v57');
    await result(client.rpc('la_notice_offboarding_v57',{p_id:b.id,p_lease:job.lease_token,p_mail_id:id}));
   }else{
    // The transaction repeats deadline/role/package/documentation checks before deactivation.
    await closureRpc(client,'la_execute_offboarding_v57',{p_id:b.id,p_lease:job.lease_token});
    await sendClosureMail({client,mailer,b,actor:b.close_requested_by});
    check(await result(client.rpc('la_finish_offboarding_v57',{p_id:b.id,p_lease:job.lease_token,p_error:null,p_retry:false})),'closure_finish_failed',503);
   }
   processed++;
  }catch(e){
   const code=e instanceof OffboardingError?e.code:'closure_processing_failed';
   // SMTP ambiguity is never retried. Safe pre-send failures have bounded retries.
   const retry=['smtp_connection_failed','mail_provider_rejected'].includes(code);
   await result(client.rpc('la_finish_offboarding_v57',{p_id:job.bundle_id,p_lease:job.lease_token,p_error:code,p_retry:retry}));blocked++;
  }
 }
 await result(client.from('la_offboarding_job_v47').update({close_last_success_at:iso()}).eq('id',1));
 return {processed,needsAttention:blocked};
}
