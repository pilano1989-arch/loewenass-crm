import {unzipSync,strFromU8} from 'fflate';
import {check,sha,OffboardingError} from './package.mjs';
import {result,snapshot} from './data.mjs';
const BUCKET='loewenass-customer-archive';
const stable=v=>JSON.stringify(normalize(v));
function normalize(v){if(Array.isArray(v))return v.map(normalize);if(v&&typeof v==='object')return Object.fromEntries(Object.keys(v).sort().map(k=>[k,normalize(v[k])]));return v;}
async function rpc(client,name,args){const r=await client.rpc(name,args);if(r.error)throw new OffboardingError(['archive_on_hold','archive_files_remaining','document_ownership_mismatch','archive_lease_invalid'].includes(r.error.message)?r.error.message:'database_operation_failed',409);return r.data;}
async function patch(client,a,values){const r=await result(client.from('la_deleted_customers_v61').update(values).eq('customer_id',a.customer_id).eq('lease_token',a.lease_token).select('customer_id'));check(r.length===1,'archive_lease_invalid',409);Object.assign(a,values);}
export async function verifyHandoverSource(client,a){
 const pack=await client.storage.from(BUCKET).download(a.archive_id+'.zip');check(!pack.error&&pack.data,'package_unavailable',503);
 const bytes=new Uint8Array(await pack.data.arrayBuffer());check(await sha(bytes)===a.handover_hash&&a.handover_hash===a.zip_hash,'package_checksum_mismatch',409);
 const entries=unzipSync(bytes),dataKey=Object.keys(entries).find(k=>k.endsWith('/Technische_Daten/Daten.json')),listKey=Object.keys(entries).find(k=>k.endsWith('/Technische_Daten/Dateiverzeichnis.json'));
 check(dataKey&&listKey,'package_unavailable',503);
 const request=await result(client.from('la_deletion_requests_v17').select('id,customer_id,request_type,status').eq('id',a.request_id).single());check(request.status==='completed','archive_unavailable',409);
 const source=await snapshot(client,request,{archive:true,extended:true});
 const data={...source.data,notes:source.notes.map(n=>({title:n.title,note_date:n.note_date,text:n.text}))};
 check(stable(data)===stable(JSON.parse(strFromU8(entries[dataKey]))),'archive_source_changed',409);
 check(stable(source.files.map(f=>({bucket:f.bucket,path:f.path})))===stable(a.files),'archive_source_changed',409);
 const manifest=JSON.parse(strFromU8(entries[listKey])).documents;check(manifest.length===source.files.length,'archive_source_changed',409);
 for(const [i,f] of source.files.entries()){
  const current=await client.storage.from(f.bucket).download(f.path);check(!current.error&&current.data,'document_missing',409);
  check(await sha(new Uint8Array(await current.data.arrayBuffer()))===manifest[i].sha256,'archive_source_changed',409);
 }
 const all=await rpc(client,'la_archive_clear_files_v67',{p_customer:a.customer_id,p_lease:a.lease_token});
 const expected=new Set(a.files.map(f=>f.bucket+'/'+f.path));expected.add(BUCKET+'/'+a.archive_id+'.zip');
 check(all.every(f=>expected.has(f.bucket+'/'+f.path)),'archive_unexported_files',409);
}
export async function clearOneArchive(client,a){
 const args={p_customer:a.customer_id,p_lease:a.lease_token};
 if(a.state==='checking'){
  await verifyHandoverSource(client,a);
  await patch(client,a,{state:'clearing',last_error:null});
 }
 check(a.state==='clearing'&&a.delete_requested_at&&a.handover_hash===a.zip_hash,'archive_confirmation_required',409);
 const files=await rpc(client,'la_archive_clear_files_v67',args);
 // Only server-enumerated paths; the browser never supplies a storage key.
 const grouped=new Map();for(const f of files){const list=grouped.get(f.bucket)||[];list.push(f.path);grouped.set(f.bucket,list);}
 for(const [bucket,paths] of grouped)for(let i=0;i<paths.length;i+=100){const r=await client.storage.from(bucket).remove(paths.slice(i,i+100));check(!r.error,'archive_storage_delete_failed',503);}
 check(await rpc(client,'la_archive_finish_clear_v67',args)===true,'archive_clear_incomplete',503);
}
export async function processArchiveClear(client,customerId=null){
 const jobs=await rpc(client,'la_archive_claim_clear_v67',{p_customer:customerId});let cleared=0,needsAttention=0;
 for(const a of jobs){try{await clearOneArchive(client,a);cleared++;}catch(e){needsAttention++;const code=e instanceof OffboardingError?e.code:'archive_clear_failed';
  // Before physical deletion a failed check returns to a reviewable state. After
  // physical deletion began, retain the exact explicit request for safe retry.
  await patch(client,a,{...(a.state==='checking'?{state:'ready',delete_requested_at:null,confirmed_at:null,confirmed_by:null,confirmed_name:null,handover_hash:null,version:a.version+1}:{}),lease_token:null,lease_until:null,last_error:code,retry_at:a.state==='clearing'?new Date(Date.now()+300000).toISOString():null});
 }}
 return {cleared,needsAttention};
}
