import test from 'node:test';import assert from 'node:assert/strict';
import {archiveDownloadUrl,verifyArchiveDelivery} from '../supabase/functions/customer-offboarding/archive-download.mjs';
import {navigateArchiveDownload} from '../lib/archive-navigation.mjs';
import {fixture,customer,requestId} from './helpers/offboarding-mock.mjs';
import {prepareArchive} from '../supabase/functions/customer-offboarding/archive-v62.mjs';
function setup(role='admin'){
 const f=fixture({role});f.tables.la_deletion_requests_v17[0].status='completed';f.tables.la_customer_advisors_v28=[];
 const a={customer_id:customer,request_id:requestId,archive_id:'88888888-8888-4888-8888-888888888888',archived_at:'2026-10-15T12:00:00Z',customer_name:'Müller',state:'pending',lease_token:'lease'};
 f.tables.la_deleted_customers_v61=[a];const storage=f.client.storage.from;f.signed=[];
 f.client.storage.from=bucket=>({...storage(bucket),createSignedUrl:async(path,ttl,options)=>{f.signed.push({bucket,path,ttl,options});return {data:{signedUrl:`https://bmsxecqzhfiazbcvcpgz.supabase.co/storage/v1/object/sign/${bucket}/${path}?token=SYNTHETIC`}};}});
 const rpc=f.client.rpc;f.client.rpc=async(n,p)=>n==='la_record_staff_action_v35'?{data:'event'}:rpc(n,p);
 return {...f,a};
}
test('one request returns a short-lived ZIP attachment URL; browser navigates directly without a Blob or secondary button',async()=>{
 const f=setup();await prepareArchive(f.client,f.a);const r=await f.call('archive_download_url',{customerId:customer});assert.equal(r.status,200);const data=await r.json();
 assert.equal(f.signed.length,1);assert.equal(f.signed[0].ttl,60);assert.equal(new URL(data.url).searchParams.get('download'),'Müller – Ihre persönlichen Unterlagen.zip');assert.equal(f.signed[0].options,undefined);
 const navigation=[];navigateArchiveDownload(data,{assign:url=>navigation.push(url)});assert.deepEqual(navigation,[data.url]);
 const result=await verifyArchiveDelivery(f.client,f.a,async()=>new Response(f.storage.get('loewenass-customer-archive/'+f.a.archive_id+'.zip'),{headers:{'content-disposition':'attachment; filename="Unterlagen.zip"'}}));
 assert.deepEqual(result,{status:200,attachment:true,zip:true,checksumMatches:true});
});
test('delivery verification rejects inline responses and corrupt data',async()=>{
 const f=setup();await prepareArchive(f.client,f.a);
 await assert.rejects(verifyArchiveDelivery(f.client,f.a,async()=>new Response('not a download')),/archive_delivery_not_attachment/);
 await assert.rejects(verifyArchiveDelivery(f.client,f.a,async()=>new Response(new Uint8Array([80,75,0,0,0]),{headers:{'content-disposition':'attachment; filename="data.zip"'}})),/package_checksum_mismatch/);
});
test('unprivileged callers and unknown archives cannot obtain URLs; unsafe navigation is blocked',async()=>{
 for(const role of ['customer','advisor']){const f=setup(role);assert.equal((await f.call('archive_download_url',{customerId:customer})).status,403);assert.equal(f.signed.length,0);}
 const f=setup();assert.equal((await f.call('archive_download_url',{customerId:customer},'')).status,401);assert.equal((await f.call('archive_delivery_verify',{},'')).status,401);
 assert.equal((await f.call('archive_download_url',{customerId:customer})).status,409);
 for(const url of ['javascript:alert(1)','https://evil.example/data.zip','https://bmsxecqzhfiazbcvcpgz.supabase.co/storage/v1/object/sign/other/data.zip'])assert.throws(()=>navigateArchiveDownload({url},{assign:()=>assert.fail('must not navigate')}));
});
