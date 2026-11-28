import {processArchiveClear} from './archive-clear-v67.mjs';
import {archiveBytes,archiveView} from './archive-v62.mjs';
import {archiveDownloadUrl,verifyArchiveDelivery} from './archive-download.mjs';
import {processRetention} from './retention.mjs';
import {downloadCodeMail} from './mail-text.mjs';
import {compatibleMail} from './mail-compat.mjs';
import * as legacy from './legacy-mail-v57.mjs';
import {processClosure,verifyClosureRecipients,sendClosureMail,closureRpc} from './closure.mjs';
import {unzipSync,strFromU8} from 'fflate';
import {reportSections,reviewDate,customerFolder,personName} from './report.mjs';
import {OffboardingError,check,sha,deliveryToken,buildPackage,automaticSelection,customerMail,advisorMail} from './package.mjs';
import {result,snapshot,recipients} from './data.mjs';
const BUCKET='loewenass-offboarding';
const ORIGINS=new Set(['https://pillig-koeln.de','https://www.pillig-koeln.de','https://loewenass-kundenportal.xandi8911.chatgpt.site']);
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const TOKEN=/^[a-f0-9]{64}$/;
const iso=()=>new Date().toISOString();
const addHours=n=>new Date(Date.now()+n*3600000).toISOString();
export function createHandler({client,secret,mailer,region,checkSession}){
 const configured=()=>Boolean(mailer?.configured());
 const patch=async(id,values)=>result(client.from('la_offboarding_v47').update(values).eq('id',id));
 const event=async(id,name,actor=null)=>result(client.from('la_offboarding_events_v47').insert({bundle_id:id,event:name,actor_id:actor}));
 async function staff(req){const token=req.headers.get('authorization')?.match(/^Bearer (.+)$/i)?.[1];check(token,'authentication_required',401);const u=await client.auth.getUser(token);check(!u.error&&u.data?.user,'authentication_required',401);const p=await result(client.from('profiles').select('id,role,is_active').eq('id',u.data.user.id).single());check(p.is_active&&['admin','backoffice'].includes(p.role),'staff_required',403);const session=await checkSession?.(token);check(session?.ok===true,session?.code||'crm_session_unavailable',session?.status||503);return p.id;}
 async function send(to,message,key){
  check(configured(),'mail_not_configured',503);
  return mailer.send(to,message,key);
 }
 async function readBundle(id){check(typeof id==='string'&&UUID.test(id),'invalid_id');const b=await result(client.from('la_offboarding_v47').select('*').eq('id',id).maybeSingle());check(b,'bundle_missing',404);return b;}
 const publicBundle=b=>b?{formatVersion:b.selection?.formatVersion||47,archiveVersion:b.selection?.archiveVersion||null,retentionNoticeVersion:b.selection?.retentionNoticeVersion||null,...Object.fromEntries(['id','state','created_at','expires_at','purged_at','manifest','byte_size','document_count','previewed_at','released_at','customer_email','customer_name','advisor_email','customer_mail_at','advisor_mail_at','closure_mail_at','retention_note','retention_review_at','error_code','downloaded_at','close_requested_at','close_due_at','close_state','close_error','close_notice_mail_at'].map(k=>[k,b[k]]))}:null;
 async function validToken(token){check(typeof token==='string'&&TOKEN.test(token),'download_unavailable',404);const b=await result(client.from('la_offboarding_v47').select('*').eq('token_hash',await sha(token)).maybeSingle());check(b&&['releasing','released'].includes(b.state)&&b.customer_mail_at&&b.expires_at>iso()&&!b.purged_at,'download_unavailable',404);return b;}
 async function blob(b){const downloaded=await client.storage.from(BUCKET).download(b.id+'.zip');check(!downloaded.error&&downloaded.data,'package_unavailable',503);const bytes=new Uint8Array(await downloaded.data.arrayBuffer());check(await sha(bytes)===b.bundle_hash,'package_checksum_mismatch',503);return bytes;}
 async function requestFor(id){check(typeof id==='string'&&UUID.test(id),'invalid_id');const r=await result(client.from('la_deletion_requests_v17').select('id,customer_id,request_type,status,deletion_due_at').eq('id',id).maybeSingle());check(r,'request_missing',404);return r;}
 return async req=>{
  const origin=req.headers.get('origin');const headers={'Cache-Control':'no-store','Referrer-Policy':'no-referrer','X-Content-Type-Options':'nosniff','Access-Control-Expose-Headers':'Content-Disposition',...(ORIGINS.has(origin)?{'Access-Control-Allow-Origin':origin,'Vary':'Origin'}:{})};
  const json=(v,status=200)=>Response.json(v,{status,headers});
  const binary=(bytes,name)=>new Response(bytes,{headers:{...headers,'Content-Type':'application/octet-stream','Content-Disposition':`attachment; filename="Unterlagen.zip"; filename*=UTF-8''${encodeURIComponent(customerFolder(name)+'.zip')}`}});
  try{
   check(!origin||ORIGINS.has(origin),'origin_denied',403);
   if(req.method==='OPTIONS')return new Response(null,{status:204,headers:{...headers,'Access-Control-Allow-Headers':'authorization,apikey,x-client-info,content-type,x-region','Access-Control-Allow-Methods':'POST'}});
   check(req.method==='POST','method_not_allowed',405);check(region==='eu-central-1','region_unavailable',503);
   const raw=await req.text();check(raw.length<=262144,'request_too_large',413);let body;try{body=JSON.parse(raw);}catch{throw new OffboardingError('invalid_request');}check(body&&typeof body==='object'&&!Array.isArray(body),'invalid_request');
   const action=body.action;
   if(action==='process_retention'||action==='process_closures'||action==='cleanup'||action==='smtp_verify'||action==='archive_delivery_verify'||action==='authorized_smtp_test_20261013'){
    check(typeof body.jobSecret==='string'&&TOKEN.test(body.jobSecret),'authentication_required',401);
    const cfg=await result(client.from('la_offboarding_job_v47').select('secret').eq('id',1).single());check(await sha(body.jobSecret)===await sha(cfg.secret),'authentication_required',401);
    if(action==='archive_delivery_verify'){
     const archives=await result(client.from('la_deleted_customers_v61').select('archive_id,state,zip_hash,customer_name').eq('state','ready').limit(3));
     check(archives.length>0,'archive_not_ready',409);
     const checked=[];for(const archive of archives)checked.push(await verifyArchiveDelivery(client,archive));
     return json({checked});
    }
    if(action==='process_retention')return json(await processRetention({client,mailer}));
    if(action==='process_closures')return json(await processClosure({client,mailer}));
    if(action==='authorized_smtp_test_20261013'){
     // User authorized this exact recipient on 2026-10-13. No arbitrary mail API.
     check(!body.to&&!body.subject&&!body.text,'invalid_request');
     const id=await send('info@loewenass.de',{
      subject:'LöwenAss Kundenservice – Test des E-Mail-Versands',
      text:'Hallo Alex,\n\ndies ist die von dir angeforderte Testmail aus der LöwenAss-Kundenapp.\n\nBitte prüfe, ob die Nachricht angekommen ist und als Absender „LöwenAss Kundenservice“ angezeigt wird. Antworten gehen an info@loewenass.de.\n\nDiese Nachricht enthält keine Kundendaten oder Anhänge und löst keinen Kundenabschluss aus.\n\nViele Grüße\nDein LöwenAss Kundenservice',
     },'loewenass/smtp-test/2026-10-13/user-authorized');
     return json({accepted:true,messageId:id});
    }
    if(action==='smtp_verify'){
     let error=null;try{await mailer.verify();}catch(e){error=e instanceof OffboardingError?e.code:'smtp_connection_failed';}
     const checked=iso();await result(client.from('la_offboarding_job_v47').update({mail_checked_at:checked,mail_verified_at:error?null:checked,mail_error_code:error}).eq('id',1));
     return json({configured:configured(),verified:!error,error},error?503:200);
    }
    const expired=await result(client.from('la_offboarding_v47').select('id').is('purged_at',null).lte('expires_at',iso()).limit(100));
    let removed=0;for(const b of expired){const r=await client.storage.from(BUCKET).remove([b.id+'.zip']);if(r.error)continue;
     await patch(b.id,{state:'expired',purged_at:iso(),token_hash:null,code_hash:null,selection:null,manifest:null,customer_email:null,customer_name:null,advisor_email:null});await event(b.id,'export_copy_purged');removed++;}
    check(removed===expired.length,'cleanup_incomplete',503);await result(client.from('la_offboarding_job_v47').update({last_success_at:iso()}).eq('id',1));return json({removed});
   }
   if(action==='code'||action==='download'){
    const b=await validToken(body.token);
    if(action==='code'){
     check(configured(),'mail_not_configured',503);
     // Six digits sampled uniformly; the secret link scopes rate limits to one package.
     const a=new Uint32Array(1);do{crypto.getRandomValues(a);}while(a[0]>=4294000000);const code=String(a[0]%1000000).padStart(6,'0');
     const ok=await result(client.rpc('la_offboarding_code_v47',{p_id:b.id,p_hash:await sha(b.id+':'+code),p_action:'issue'}));check(ok,'code_rate_limited',429);
     await send(b.customer_email,downloadCodeMail(code),`${b.id}/code/${b.code_count+1}`);
     await event(b.id,'download_code_accepted');return json({ok:true});
    }
    check(typeof body.code==='string'&&/^\d{6}$/.test(body.code),'invalid_code');
    const ok=await result(client.rpc('la_offboarding_code_v47',{p_id:b.id,p_hash:await sha(b.id+':'+body.code),p_action:'verify'}));check(ok,'invalid_code',403);
    const bytes=await blob(b);await event(b.id,'download_response_created');return binary(bytes,b.customer_name);
   }
   const actor=await staff(req);
   if(action==='archive_clear'){
    check(typeof body.customerId==='string'&&UUID.test(body.customerId),'invalid_id');
    const outcome=await processArchiveClear(client,body.customerId);
    return json(outcome);
   }
   if(action==='health')return json({mailConfigured:configured()});
   if(['archive_view','archive_export','archive_document','archive_download_url'].includes(action)){
    check(typeof body.customerId==='string'&&UUID.test(body.customerId),'invalid_id');
    const archived=await result(client.from('la_deleted_customers_v61').select('*').eq('customer_id',body.customerId).maybeSingle());
    check(archived,'archive_missing',404);
    if(action==='archive_download_url'){
     const link=await archiveDownloadUrl(client,archived);
     await result(client.rpc('la_record_staff_action_v35',{p_actor_id:actor,p_event_type:'archive_package_download_v62',p_event_label:'ZIP-Download bereitgestellt',p_subject_type:'customer_archive',p_subject_id:archived.archive_id,p_customer_id:archived.customer_id,p_changed_fields:[],p_details:null}));
     return json(link);
    }
    check(!['checking','clearing','purging','purged'].includes(archived.state),'archive_unavailable',409);
    if(archived.state==='minimal'){
     check(action==='archive_view','archive_contents_removed',410);
     return json({customerName:archived.customer_name,sections:[],documents:[],minimal:true});
    }
    if(archived.state==='ready'){
     const bytes=await archiveBytes(client,archived);
     if(action==='archive_view')return json({customerName:archived.customer_name,...archiveView(bytes)});
     if(action==='archive_export'){
      await result(client.rpc('la_record_staff_action_v35',{p_actor_id:actor,p_event_type:'archive_package_download_v62',p_event_label:'Übergabepaket heruntergeladen',p_subject_type:'customer_archive',p_subject_id:archived.archive_id,p_customer_id:archived.customer_id,p_changed_fields:[],p_details:null}));
      return binary(bytes,archived.customer_name);
     }
     const zip=unzipSync(bytes),f=archiveView(bytes).documents.find(f=>f.id===body.fileId);check(f,'document_missing',404);
     return new Response(zip[f.id],{headers:{...headers,'Content-Type':'application/pdf','Content-Disposition':`attachment; filename="Dokument.pdf"; filename*=UTF-8''${encodeURIComponent(f.name)}`}});
    }

    const r=await requestFor(archived.request_id);check(r.status==='completed'&&r.customer_id===archived.customer_id,'archive_missing',404);
    const source=await snapshot(client,r,{archive:true,extended:true});
    if(action==='archive_view')return json({archive:archived,customerName:personName(source.data),sections:reportSections({...source.data,notes:source.notes.map(n=>({title:n.title,note_date:n.note_date,text:n.text}))}),documents:source.files.map(f=>({id:f.id,name:f.name,kind:f.kind,size:f.size}))});
    if(action==='archive_document'){
     const f=source.files.find(f=>f.id===body.fileId);check(f,'document_missing',404);
     const resultFile=await client.storage.from(f.bucket).download(f.path);check(!resultFile.error&&resultFile.data,'document_missing');
     const bytes=new Uint8Array(await resultFile.data.arrayBuffer());if(f.expectedHash)check(await sha(bytes)===f.expectedHash.toLowerCase(),'document_checksum_mismatch');
     await result(client.rpc('la_record_staff_action_v35',{p_actor_id:actor,p_event_type:'archive_document_download_v61',p_event_label:'Archivdokument heruntergeladen',p_subject_type:'customer_archive',p_subject_id:archived.customer_id,p_customer_id:archived.customer_id,p_changed_fields:[],p_details:null}));
     return new Response(bytes,{headers:{...headers,'Content-Type':'application/octet-stream','Content-Disposition':`attachment; filename="Dokument.pdf"; filename*=UTF-8''${encodeURIComponent(f.name.replace(/[\\/]/g,'_').replace(/\.pdf$/i,'')+'.pdf')}`}});
    }
    check(source.files.length<=200,'too_many_documents');
    const pack=await buildPackage(source,automaticSelection(source),async f=>{const d=await client.storage.from(f.bucket).download(f.path);check(!d.error&&d.data,'document_missing');return new Uint8Array(await d.data.arrayBuffer());});
    await result(client.rpc('la_record_staff_action_v35',{p_actor_id:actor,p_event_type:'archive_package_download_v61',p_event_label:'Archivpaket heruntergeladen',p_subject_type:'customer_archive',p_subject_id:archived.customer_id,p_customer_id:archived.customer_id,p_changed_fields:[],p_details:null}));
    return binary(pack.bytes,personName(source.data));
   }
   if(action==='survey'){
    const r=await requestFor(body.requestId);const b=await result(client.from('la_offboarding_v47').select('*').eq('request_id',r.id).order('created_at',{ascending:false}).limit(1).maybeSingle());
    let source=null,sourceError=null;if(r.status==='approved'&&(!b||['failed','expired'].includes(b.state))){try{source=await snapshot(client,r,{extended:true});}catch(e){if(e instanceof OffboardingError)sourceError=e.code;else throw e;}}
    const cleanup=await result(client.from('la_offboarding_job_v47').select('last_success_at,close_last_success_at').eq('id',1).single());
    return json({request:r,bundle:publicBundle(b),source,sourceError,mailConfigured:configured(),cleanupLastSuccess:cleanup.last_success_at,closureLastSuccess:cleanup.close_last_success_at});
   }
   if(action==='prepare'){
    const r=await requestFor(body.requestId);check(r.status==='approved','request_not_approved');const source=await snapshot(client,r,{extended:true});check(body.sourceHash===source.hash,'source_changed',409);
    const b=await result(client.from('la_offboarding_v47').insert({request_id:r.id,customer_id:r.customer_id,created_by:actor,request_type:r.request_type}).select('*').single());
    try{
     const selection={...automaticSelection(source),closureNoticeVersion:57,archiveVersion:68,contentVersion:61};
     if(body.selection){ // Explicitly reject old clients attempting note edits or exclusions.
      const {validateReview}=await import('./package.mjs');validateReview(source,body.selection);
     }
     const pack=await buildPackage(source,selection,async f=>{const d=await client.storage.from(f.bucket).download(f.path);check(!d.error&&d.data,'document_missing');return new Uint8Array(await d.data.arrayBuffer());},b.created_at);
     const uploaded=await client.storage.from(BUCKET).upload(b.id+'.zip',pack.bytes,{contentType:'application/zip',upsert:false});check(!uploaded.error,'package_upload_failed',503);
     // Source changes during a potentially long download invalidate the entire package.
     const current=await snapshot(client,await requestFor(r.id),{extended:true});check(current.hash===source.hash,'source_changed',409);
     await patch(b.id,{state:'draft',source_hash:source.hash,bundle_hash:pack.hash,byte_size:pack.bytes.length,document_count:pack.manifest.length,manifest:pack.manifest,selection,customer_email:source.to.customer,customer_name:personName(source.data),advisor_email:source.to.advisor});
     await event(b.id,'package_prepared',actor);return json({ok:true});
    }catch(e){await patch(b.id,{state:'failed',expires_at:iso(),error_code:e instanceof OffboardingError?e.code:'preparation_failed'});throw e;}
   }
   const b=await readBundle(body.bundleId);
   if(action==='archive_download'){
    check(b.released_at&&b.customer_mail_at&&['releasing','released'].includes(b.state)&&b.expires_at>iso()&&!b.purged_at,'package_expired');
    const bytes=await blob(b);await event(b.id,'backoffice_archive_downloaded',actor);return binary(bytes,b.customer_name);
   }
   if(action==='review'){
    check(b.state==='draft'&&b.selection?.formatVersion===56&&b.expires_at>iso(),'readable_package_required');
    const bytes=await blob(b);const entries=unzipSync(bytes);const path=Object.keys(entries).find(k=>k.endsWith('/Technische_Daten/Daten.json'));
    check(path,'package_unavailable');const data=JSON.parse(strFromU8(entries[path]));
    await patch(b.id,{previewed_at:iso()});await event(b.id,'package_review_opened',actor);
    return json({sections:reportSections(data),documents:b.manifest,customerName:b.customer_name,customerEmail:b.customer_email,advisorEmail:b.advisor_email,scope:b.request_type,bundleHash:b.bundle_hash});
   }
   if(action==='preview'){
    check(b.state==='draft'&&b.expires_at>iso(),'preview_unavailable');const bytes=await blob(b);await patch(b.id,{previewed_at:iso()});await event(b.id,'package_previewed',actor);return binary(bytes,b.customer_name);
   }
   if(action==='discard'){
    check(!b.close_requested_at,'closure_already_scheduled');
    check(['draft','failed','building','releasing','released'].includes(b.state),'cannot_discard');check(!b.lease_until||b.lease_until<iso(),'operation_running',409);check(b.state!=='building'||b.created_at<new Date(Date.now()-15*60000).toISOString(),'preparation_running',409);
    await patch(b.id,{state:'expired',expires_at:iso(),token_hash:null});await event(b.id,'package_discarded',actor);return json({ok:true});
   }
   if(action==='release'){
    check(configured(),'mail_not_configured',503);const cleanup=await result(client.from('la_offboarding_job_v47').select('last_success_at').eq('id',1).single());check(cleanup.last_success_at&&Date.parse(cleanup.last_success_at)>Date.now()-3*3600000,'cleanup_not_healthy',503);check(b.expires_at>iso()&&!b.purged_at,'package_expired');
    check(['draft','releasing','released'].includes(b.state),'release_unavailable');
    if(b.state==='released'&&b.customer_mail_at&&b.advisor_mail_at)return json({ok:true});
    check(body.confirmContents===true&&body.confirmRecipient===true&&b.previewed_at,'release_confirmation_required');
    check(b.selection?.formatVersion===56||b.state==='releasing','readable_package_required');
    const r=await requestFor(b.request_id);check(r.status==='approved','request_not_approved');
    const current=await snapshot(client,r,{extended:b.selection?.contentVersion===61});check(current.hash===b.source_hash,'source_changed',409);
    const note=typeof body.retentionNote==='string'?body.retentionNote.trim():'';
    check(note.length>=10&&note.length<=3000,'retention_note_required');
    const day=reviewDate(body.retentionReviewAt);check(day,'retention_date_invalid');
    const reviewAt=Date.parse(day+'T12:00:00Z');
    // Only a new, explicitly reviewed release makes this note customer-facing.
    if(!b.released_at){check(body.confirmCustomerNotice===true,'customer_notice_confirmation_required');check(!/\[[^\]]+\]/.test(note),'retention_placeholders_remaining');}
    // One attestation, written before any mail and bound to this package hash.
    await result(client.rpc('la_record_offboarding_review_v56',{p_id:b.id,p_actor:actor,p_note:b.retention_note||note,p_due_on:b.retention_review_at?.slice(0,10)||day,p_confirm:true}));
    check(!b.released_at||Date.parse(b.released_at)>Date.now()-23*3600000,'mail_retry_window_expired');
    const token=await deliveryToken(secret,b.id);const values={selection:b.released_at?b.selection:{...b.selection,retentionNoticeVersion:58},state:'releasing',lease_until:addHours(1/12),released_at:b.released_at||iso(),released_by:b.released_by||actor,expires_at:b.released_at?b.expires_at:addHours(168),token_hash:await sha(token),retention_note:b.retention_note||note,retention_review_at:b.retention_review_at||new Date(reviewAt).toISOString(),error_code:null};
    let q=client.from('la_offboarding_v47').update(values).eq('id',b.id).eq('state',b.state);q=b.lease_until?q.eq('lease_until',b.lease_until).lt('lease_until',iso()):q.is('lease_until',null);
    const locked=await result(q.select('id').maybeSingle());check(locked,'operation_running',409);Object.assign(b,values);
    try{
     if(!b.customer_mail_at){const id=await send(b.customer_email,await compatibleMail(client,b.id+'/customer',b.customer_email,customerMail(b,token),legacy.customerMail(b,token)),b.id+'/customer');await patch(b.id,{customer_mail_id:id,customer_mail_at:iso()});await event(b.id,'customer_mail_accepted',actor);}
     if(!b.advisor_mail_at){const id=await send(b.advisor_email,await compatibleMail(client,b.id+'/advisor',b.advisor_email,advisorMail(b),legacy.advisorMail(b),advisorMail(b,false,false)),b.id+'/advisor');await patch(b.id,{advisor_mail_id:id,advisor_mail_at:iso()});await event(b.id,'advisor_mail_accepted',actor);}
     await patch(b.id,{state:'released',lease_until:null});return json({ok:true});
    }catch(e){await patch(b.id,{lease_until:null,error_code:e instanceof OffboardingError?e.code:'delivery_failed'});throw e;}
   }
   if(action==='schedule_close'||action==='close'){
    check(configured(),'mail_not_configured',503);check(body.confirmClosure===true,'closure_confirmation_required');
    await verifyClosureRecipients(client,b);
    const r=await requestFor(b.request_id);
    if(r.status==='completed'){
     await sendClosureMail({client,mailer,b,actor});
     if(b.close_state==='blocked')await result(client.from('la_offboarding_v47').update({close_state:'completed',close_error:null}).eq('id',b.id).eq('close_state','blocked'));
     return json({ok:true,completed:true});
    }
    const health=await result(client.from('la_offboarding_job_v47').select('close_last_success_at').eq('id',1).single());
    check(health.close_last_success_at&&Date.parse(health.close_last_success_at)>Date.now()-10*60000,'closure_job_not_healthy',503);
    const due=await closureRpc(client,'la_schedule_offboarding_v57',{p_id:b.id,p_actor:actor,p_confirm:true});
    return json({ok:true,scheduled:true,dueAt:due});
   }
   throw new OffboardingError('unknown_action',404);
  }catch(e){return json({error:e instanceof OffboardingError?e.code:'operation_failed'},e instanceof OffboardingError?e.status:503);}
 };
}
