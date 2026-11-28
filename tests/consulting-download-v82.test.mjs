import test from 'node:test';
import assert from 'node:assert/strict';
import {CONSULTING_ASSETS} from '../server/consulting-assets.mjs';
import {encodePdfForDownload} from '../lib/consulting-download.mjs';
import {consultingDownloadApi} from '../worker/consulting-download-api.mjs';
const origin='https://app.test',token='synthetic-existing-internal-session',id='11111111-1111-4111-8111-111111111111';
const env={SUPABASE_URL:'https://synthetic.supabase.test',SUPABASE_PUBLISHABLE_KEY:'synthetic-public-key'};
const upstream=(role='advisor',active=true)=>async(url,options)=>url.endsWith('/rpc/la_management_v100')?Response.json(JSON.parse(options.body).p_data.documents.map(d=>({...d,state:'unreviewed',allowed:true}))):url.endsWith('/auth/v1/user')?Response.json({id}):Response.json([{id,role,is_active:active}]);
const request=(fields={},headers={origin})=>new Request(origin+'/api/crm/consulting-download',{method:'POST',headers,body:new URLSearchParams({access_token:token,document_id:'vertragsbestandsaufnahme',...fields})});
test('native attachment route returns every original blank PDF intact under its approved filename',async()=>{
 for(const asset of Object.values(CONSULTING_ASSETS)){
  const bytes=new Uint8Array(Buffer.from(asset.blank,'base64'));
  const response=await consultingDownloadApi(request({document_id:asset.metadata.id}),env,upstream('admin'));assert.equal(response.status,200);assert.equal(response.headers.get('content-type'),'application/pdf');assert.equal(response.headers.get('content-disposition'),'attachment; filename="'+asset.metadata.filename+'"');assert.match(response.headers.get('cache-control'),/no-store/);assert.deepEqual(new Uint8Array(await response.arrayBuffer()),bytes);
 }
 const bytes=new Uint8Array(Buffer.from(CONSULTING_ASSETS.vertragsbestandsaufnahme.editable,'base64'));
 const filled=await consultingDownloadApi(request({pdf:encodePdfForDownload(bytes),filename:'ignored.pdf'}),env,upstream());assert.equal(filled.status,200);assert.match(filled.headers.get('content-disposition'),/V1-1_ausgefuellt.pdf/);assert.deepEqual(new Uint8Array(await filled.arrayBuffer()),bytes);
 assert.throws(()=>encodePdfForDownload(new Uint8Array([1,2,3])),/PDF/);
});
test('native downloads deny anonymous, customer, inactive, cross-origin and unsupported requests',async()=>{
 for(const [fields,headers,status] of [[{}, {},403],[{}, {origin:'https://other.test'},403],[{access_token:''},{origin},401],[{document_id:'__proto__'},{origin},404],[{pdf:'not-base64'},{origin},400]])assert.equal((await consultingDownloadApi(request(fields,headers),env,upstream())).status,status);
 for(const [role,active] of [['customer',true],['advisor',false]])assert.equal((await consultingDownloadApi(request(),env,upstream(role,active))).status,403);
 assert.equal((await consultingDownloadApi(new Request(origin+'/api/crm/consulting-download'),env,upstream())).status,405);
 assert.equal((await consultingDownloadApi(request({}, {origin,'content-type':'application/json'}),env,upstream())).status,415);
 assert.equal((await consultingDownloadApi(request({}, {origin,'content-length':String(8*1024*1024)}),env,upstream())).status,413);
});
