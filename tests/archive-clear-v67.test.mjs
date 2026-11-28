import test from 'node:test';import assert from 'node:assert/strict';
import {fixture,customer,requestId,admin} from './helpers/offboarding-mock.mjs';
import {prepareArchive,ARCHIVE_BUCKET} from '../supabase/functions/customer-offboarding/archive-v62.mjs';
import {processArchiveClear} from '../supabase/functions/customer-offboarding/archive-clear-v67.mjs';
async function setup({withDocument=false}={}){
 const f=fixture();f.tables.la_deletion_requests_v17[0].status='completed';f.tables.la_customer_advisors_v28=[];
 const a={customer_id:customer,request_id:requestId,archive_id:'88888888-8888-4888-8888-888888888888',archived_at:'2026-10-15T12:00:00Z',customer_name:'QA',state:'pending',lease_token:'prepare',version:1};f.tables.la_deleted_customers_v61=[a];
 const doc=customer+'/cccccccc-cccc-4ccc-8ccc-cccccccccccc/dddddddd-dddd-4ddd-8ddd-dddddddddddd.pdf';
 if(withDocument){f.tables.contracts=[{id:'cccccccc-cccc-4ccc-8ccc-cccccccccccc',customer_id:customer}];f.tables.contract_documents=[{id:'dddddddd-dddd-4ddd-8ddd-dddddddddddd',contract_id:'cccccccc-cccc-4ccc-8ccc-cccccccccccc',customer_id:customer,storage_path:doc,file_name:'QA.pdf'}];f.storage.set('loewenass-contract-documents/'+doc,new TextEncoder().encode('%PDF- synthetic document only'));}
 await prepareArchive(f.client,a);
 Object.assign(a,{state:'checking',delete_requested_at:new Date().toISOString(),handover_hash:a.zip_hash,confirmed_by:admin,confirmed_at:new Date().toISOString(),version:2});
 const original=f.client.rpc;let finished=0;
 f.client.rpc=async(n,p)=>{
  if(n==='la_archive_claim_clear_v67'){if(!['checking','clearing'].includes(a.state)||a.lease_token)return {data:[]};a.lease_token='clear';return {data:[structuredClone(a)]};}
  if(n==='la_archive_clear_files_v67')return {data:[...f.storage.keys()].filter(k=>k.startsWith(ARCHIVE_BUCKET+'/')||k.startsWith('loewenass-contract-documents/'+customer+'/')).map(k=>({bucket:k.slice(0,k.indexOf('/')),path:k.slice(k.indexOf('/')+1)}))};
  if(n==='la_archive_finish_clear_v67'){const remaining=await f.client.rpc('la_archive_clear_files_v67',p);if(remaining.data.length)return {error:{message:'archive_files_remaining'}};finished++;a.state='minimal';return {data:true};}
  return original(n,p);
 };
 return {...f,a,doc,finished:()=>finished};
}
test('V67 matching complete package clears only customer-owned files and finishes once; delivery remains',async()=>{
 const f=await setup({withDocument:true});f.storage.set('loewenass-offboarding/customer.zip',new Uint8Array([1]));f.storage.set('loewenass-contract-documents/foreign/keep.pdf',new Uint8Array([2]));
 const r=await processArchiveClear(f.client,customer);assert.deepEqual(r,{cleared:1,needsAttention:0});assert.equal(f.finished(),1);assert.equal(f.a.state,'minimal');assert.ok(f.storage.has('loewenass-offboarding/customer.zip'));assert.ok(f.storage.has('loewenass-contract-documents/foreign/keep.pdf'));assert.equal(f.storage.size,2);
 assert.deepEqual(await processArchiveClear(f.client,customer),{cleared:0,needsAttention:0});
});
test('V67 changed source, document bytes, corrupt ZIP and files missing from export never delete anything',async()=>{
 for(const scenario of ['data','bytes','zip','unexported']){
  const f=await setup({withDocument:true});
  if(scenario==='data')f.tables.profiles.find(p=>p.id===customer).phone='changed';
  if(scenario==='bytes')f.storage.set('loewenass-contract-documents/'+f.doc,new TextEncoder().encode('%PDF- changed'));
  if(scenario==='zip')f.storage.set(ARCHIVE_BUCKET+'/'+f.a.archive_id+'.zip',new Uint8Array([1,2]));
  if(scenario==='unexported')f.storage.set('loewenass-contract-documents/'+customer+'/unknown.pdf',new Uint8Array([3]));
  const count=f.storage.size;const r=await processArchiveClear(f.client,customer);assert.equal(r.needsAttention,1,scenario);assert.equal(r.cleared,0);assert.equal(f.storage.size,count);assert.equal(f.finished(),0);assert.equal(f.a.state,'ready');assert.equal(f.a.delete_requested_at,null);assert.equal(f.a.confirmed_at,null);
 }
});
test('V67 failed Storage deletion is not success; explicit saved request can resume safely',async()=>{
 const f=await setup({withDocument:true}),storageFrom=f.client.storage.from;let fail=true;
 f.client.storage.from=b=>({...storageFrom(b),remove:async paths=>{if(fail)return {error:Error('unavailable')};return storageFrom(b).remove(paths);}});
 assert.deepEqual(await processArchiveClear(f.client,customer),{cleared:0,needsAttention:1});assert.equal(f.a.state,'clearing');assert.equal(f.finished(),0);assert.ok(f.a.delete_requested_at);assert.equal(f.a.last_error,'archive_storage_delete_failed');
 fail=false;assert.deepEqual(await processArchiveClear(f.client,customer),{cleared:1,needsAttention:0});assert.equal(f.finished(),1);
});
test('V67 acknowledged Storage remove without actual removal cannot finalize',async()=>{
 const f=await setup(),storageFrom=f.client.storage.from;f.client.storage.from=b=>({...storageFrom(b),remove:async()=>({error:null})});
 assert.deepEqual(await processArchiveClear(f.client,customer),{cleared:0,needsAttention:1});assert.equal(f.finished(),0);assert.equal(f.a.state,'clearing');assert.equal(f.a.last_error,'archive_files_remaining');
});
test('V67 customer/advisor/anonymous cannot invoke clear endpoint',async()=>{
 for(const role of ['advisor','customer']){const f=fixture({role});assert.equal((await f.call('archive_clear',{customerId:customer})).status,403);}
 const f=fixture();assert.equal((await f.call('archive_clear',{customerId:customer},null)).status,401);
});
