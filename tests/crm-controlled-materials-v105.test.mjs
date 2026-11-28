import test from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs/promises';import {zipSync,strToU8} from 'fflate';
import {setupManagementDb} from './helpers/management-db.mjs';
import {controlledFileDetails,materialLink} from '../lib/crm-controlled-files.mjs';
const pdf=new TextEncoder().encode('%PDF-1.7\ncontrolled test file'),mime='application/pdf',hash='a'.repeat(64),modulePath=process.env.LOEWENASS_PGLITE_MODULE;
const file=(name,bytes)=>({name,size:bytes.length,arrayBuffer:async()=>bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength)});
test('Uploads validate names, file contents, non-macro PPTX, size and safe external links',async()=>{
 const info=await controlledFileDetails(file('AK-FO_Test_V1-0.pdf',pdf),'AK-FO_Test');assert.equal(info.mime,mime);assert.match(info.sha256,/^[a-f0-9]{64}$/);assert.equal(info.size,pdf.length);
 const ppt=zipSync({'[Content_Types].xml':strToU8('application/vnd.openxmlformats-officedocument.presentationml.presentation.main+xml'),'ppt/presentation.xml':strToU8('<p:presentation/>')});
 assert((await controlledFileDetails(file('AK-PR_Test.pptx',ppt),'AK-PR_Test')).mime.includes('presentation'));
 await assert.rejects(()=>controlledFileDetails(file('AK-FO_Test.pdf',new TextEncoder().encode('not a pdf')),'AK-FO_Test'),/keine gültige PDF/);
 await assert.rejects(()=>controlledFileDetails(file('AK-PR_Test.pptx',zipSync({'ppt/vbaProject.bin':strToU8('macro'),'[Content_Types].xml':strToU8('macroEnabled'),'ppt/presentation.xml':strToU8('x')})),'AK-PR_Test'),/ohne Makros/);
 await assert.rejects(()=>controlledFileDetails(file('Other.pdf',pdf),'AK-FO_Test'),/Dateiname/);await assert.rejects(()=>controlledFileDetails(file('AK-FO_Test mit Raum.pdf',pdf),'AK-FO_Test'),/Dateiname/);
 await assert.rejects(()=>controlledFileDetails({name:'AK-FO_Test.pdf',size:26214401},'AK-FO_Test'),/25 MB/);await assert.rejects(()=>controlledFileDetails(file('AK-PR_Test.ppt',ppt),'AK-PR_Test'),/pptx/);
 assert.equal(materialLink('javascript:alert(1)'),null);assert.equal(materialLink('https://user:secret@example.invalid/file'),null);assert.equal(materialLink('/local/file'),null);assert.equal(materialLink('https://example.invalid/file.pdf'),'https://example.invalid/file.pdf');
});

test('One controlled file is shared by onboarding and document control with enforced approval and history',{skip:!modulePath},async t=>{
 const {db,actor,management:m,audit,id}=await setupManagementDb(t,modulePath);
 const before=(await db.query('select count(*)::int n from la_operations_log_v35')).rows[0].n;
 await db.exec('alter table storage.objects add unique(bucket_id,name);grant select,insert,update,delete on storage.objects to authenticated,anon;');
 await db.exec(await fs.readFile(new URL('../supabase/LoewenAss_V105_Controlled_materials.sql',import.meta.url),'utf8'));
 assert.equal((await db.query('select count(*)::int n from la_operations_log_v35')).rows[0].n,before,'Installing this feature creates no release or training evidence');
 const rpc=async(action,data={})=>(await db.query('select public.la_document_library_v105($1,$2::jsonb) r',[action,JSON.stringify(data)])).rows[0].r;
 const today=(await db.query("select (now() at time zone 'Europe/Berlin')::date::text d")).rows[0].d;
 const seed=(n,code='AK-FO_Test',version='1')=>({id:id(n),document_id:code,title:'Controlled material',version,fingerprint:'',source_reference:'',responsible_email:'bo@example.invalid',authority:'loewen',status:'draft',approval_evidence:'',valid_from:null});
 const approve=async d=>m('document_save',{...d,status:'approved',approval_evidence:'Reviewed for intended use',valid_from:today});
 const reserve=async(d,extra={})=>rpc('file_reserve',{document_version_id:d.id,revision:d.revision,filename:d.document_id+'_V'+d.version+'.pdf',mime,size:pdf.length,sha256:hash,...extra});
 const put=async(f,extra={})=>db.query('insert into storage.objects(bucket_id,name,metadata) values($1,$2,$3::jsonb)',['loewenass-controlled-documents',f.path,JSON.stringify({size:f.size,mimetype:f.mime,...extra})]);
 const rows=async path=>(await db.query("select name from storage.objects where bucket_id='loewenass-controlled-documents' and name=$1",[path])).rows;
 let d,f;
 await t.test('Inactive, customer, anonymous and service-role callers cannot use the library; advisors cannot manage it',async()=>{
  for(const [n,role]of[[0,'anon'],[4,'authenticated'],[6,'authenticated'],[1,'service_role']]){await actor(n,role);await assert.rejects(()=>rpc('list'),/permission|Kein Zugriff/);}
  await actor(3);assert.deepEqual(await rpc('list'),[]);await assert.rejects(()=>rpc('file_reserve'),/Admin und Backoffice/);await assert.rejects(()=>db.query('select * from private.la_document_files_v105'),/permission/);
  await actor(1);d=await m('document_save',seed(501));await assert.rejects(()=>approve(d),/Datei oder.*Ablageort/);
 });
 await t.test('Reservations validate the exact version and name, and incomplete uploads cannot be released',async()=>{
  await actor(2);await assert.rejects(()=>reserve(d,{revision:0}),/geändert/);await assert.rejects(()=>reserve(d,{filename:'Other.pdf'}),/Dateiname/);await assert.rejects(()=>reserve(d,{size:26214401}),/25 MB/);await assert.rejects(()=>reserve(d,{mime:'text/html'}),/PDF oder PPTX/);
  f=await reserve(d);assert.equal((await reserve(d)).id,f.id);await assert.rejects(()=>rpc('file_confirm',{document_version_id:d.id,file_id:f.id,sha256:hash}),/noch nicht vollständig/);
  await actor(1);await assert.rejects(()=>approve({...d,fingerprint:hash}),/Upload vollständig/);await actor(3);assert.equal((await rows(f.path)).length,0);assert.deepEqual(await rpc('list'),[]);
 });
 await t.test('The stored file is confirmed once, retains its actual hash, and cannot be overwritten',async()=>{
  await actor(2);await put(f);const confirmed=await rpc('file_confirm',{document_version_id:d.id,file_id:f.id,sha256:hash});assert.equal(confirmed.fingerprint,hash);assert.equal(confirmed.revision,d.revision+1);d=confirmed;
  assert.equal((await rpc('file_confirm',{document_version_id:d.id,file_id:f.id,sha256:hash})).revision,d.revision);assert.equal((await rpc('file_get',{document_version_id:d.id})).file.state,'ready');
  await assert.rejects(()=>approve(d),/Geschäftsführung/);
  await db.exec('reset role');await db.exec('create policy unrelated_broad_policy on storage.objects for all to authenticated using(true) with check(true)');await actor(2);
  assert.equal((await db.query("update storage.objects set metadata='{}' where name=$1 returning *",[f.path])).rows.length,0,'A broad policy elsewhere does not enable overwrites');
  await assert.rejects(()=>put(f),/row-level security/);await actor(3);assert.equal((await rows(f.path)).length,0,'Draft contents stay hidden even with another broad policy');
 });
 await t.test('Only approval makes the same file readable in onboarding; approved files cannot be changed or removed',async()=>{
  await actor(1);d=await approve(d);await actor(3);const list=await rpc('list');assert.equal(list.length,1);assert.equal(list[0].id,d.id);assert.equal(list[0].file.id,f.id);assert.equal(list[0].file.path,f.path);assert.equal((await rows(f.path)).length,1);
  await assert.rejects(()=>rpc('file_get',{document_version_id:d.id}),/Admin und Backoffice/);await actor(4);assert.equal((await rows(f.path)).length,0);
  await actor(2);await assert.rejects(()=>rpc('file_cancel',{document_version_id:d.id,file_id:f.id}),/bleiben unverändert/);assert.equal((await db.query('delete from storage.objects where name=$1 returning *',[f.path])).rows.length,0);
 });
 let second,newFile;
 await t.test('A new release retires the old version atomically and immediately revokes advisor access to its file',async()=>{
  await actor(1);second=await m('document_save',seed(502,'AK-FO_Test','2'));newFile=await reserve(second);await put(newFile);second=await rpc('file_confirm',{document_version_id:second.id,file_id:newFile.id,sha256:hash});
  await actor(3);assert.equal((await rpc('list'))[0].id,d.id,'The current release remains available while a successor is a draft');await actor(1);second=await approve(second);
  await actor(3);const list=await rpc('list');assert.equal(list.length,1);assert.equal(list[0].id,second.id);assert.equal((await rows(f.path)).length,0);assert.equal((await rows(newFile.path)).length,1);
  await actor(1);assert.equal((await rpc('file_get',{document_version_id:d.id})).document.status,'retired');assert.equal((await rows(f.path)).length,1,'Staff retain historical evidence');
 });
 await t.test('Draft removal first prevents approval, then deletes storage, then forgets the association',async()=>{
  await actor(2);let draft=await m('document_save',seed(503,'AK-FO_Removal'));const pending=await reserve(draft);await put(pending);draft=await rpc('file_confirm',{document_version_id:draft.id,file_id:pending.id,sha256:hash});
  await rpc('file_cancel',{document_version_id:draft.id,file_id:pending.id});await actor(1);await assert.rejects(()=>approve(draft),/Upload vollständig/);
  await assert.rejects(()=>rpc('file_forget',{document_version_id:draft.id,file_id:pending.id}),/Speicher entfernen/);await db.query('delete from storage.objects where name=$1',[pending.path]);
  const removed=await rpc('file_forget',{document_version_id:draft.id,file_id:pending.id});assert.equal(removed.fingerprint,'');assert.equal(removed.source_reference,'');assert.equal((await rpc('file_get',{document_version_id:draft.id})).file,null);
 });
 await t.test('External released materials share the register; other document areas never leak into the onboarding list',async()=>{
  await actor(1);await assert.rejects(()=>approve({...seed(506,'AK-FO_InvalidReference'),source_reference:'CRM-Datei:'+f.id}),/anderer Fassungen/);await approve({...seed(504,'AK-IB_Link'),source_reference:'https://example.invalid/material.pdf'});await approve({...seed(505,'02-FO_Private'),source_reference:'https://example.invalid/private.pdf'});
  await actor(5);const list=await rpc('list');assert.equal(list.length,2);assert(list.every(d=>d.document_id.startsWith('AK-')));assert.equal(list.find(d=>d.document_id==='AK-IB_Link').file,null);
  await db.exec('reset role');await db.exec("update staff_access set is_active=false where email='other@example.invalid'");await actor(5);await assert.rejects(()=>rpc('list'),/Kein Zugriff/);assert.equal((await rows(newFile.path)).length,0);
 });
 await t.test('File mutations are journaled by actor and field names, without raw file data or fabricated training checks',async()=>{
  const triggers=(await audit("select tgname from pg_trigger where tgrelid='private.la_document_files_v105'::regclass and not tgisinternal")).rows;assert(triggers.some(t=>t.tgname==='la_business_audit_v95'));
  const logs=(await audit("select actor_id,changed_fields,details from la_operations_log_v35 where subject_type='la_document_files_v105'")).rows;assert(logs.length>0);assert(logs.some(l=>l.actor_id==='00000000-0000-4000-8000-000000000002'&&l.changed_fields.includes('state')));assert(!JSON.stringify(logs).includes('AK-FO_Test'));assert(!JSON.stringify(logs).includes(hash));
 });
});
