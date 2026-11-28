import {ARCHIVE_BUCKET,archiveBytes} from './archive-v62.mjs';
import {check,sha} from './package.mjs';
import {customerFolder} from './report.mjs';
const STORAGE_ORIGIN='https://bmsxecqzhfiazbcvcpgz.supabase.co';
export async function archiveDownloadUrl(client,archive){
 await archiveBytes(client,archive); // Verify the stored ZIP before granting access.
 const name=customerFolder(archive.customer_name)+'.zip';
 const signed=await client.storage.from(ARCHIVE_BUCKET).createSignedUrl(archive.archive_id+'.zip',60);
 check(!signed.error&&signed.data?.signedUrl,'archive_download_unavailable',503);
 const url=new URL(signed.data.signedUrl);
 check(url.origin===STORAGE_ORIGIN&&url.pathname===`/storage/v1/object/sign/${ARCHIVE_BUCKET}/${archive.archive_id}.zip`&&url.searchParams.has('token'),'archive_download_unavailable',503);
 // Set the Unicode filename after signing: the pinned SDK applies encodeURI
 // after URLSearchParams and otherwise double-encodes non-ASCII filenames.
 url.searchParams.set('download',name);
 return {url:url.href,expiresIn:60};
}
// Authenticated operational check: no names, URLs, tokens or dossier bytes returned.
export async function verifyArchiveDelivery(client,archive,fetcher=fetch){
 const link=await archiveDownloadUrl(client,archive);
 const response=await fetcher(link.url,{redirect:'error',signal:AbortSignal.timeout(20000)});
 check(response.ok,'archive_delivery_http_failed',503);
 const disposition=response.headers.get('content-disposition')||'';
 check(/^attachment(?:;|$)/i.test(disposition),'archive_delivery_not_attachment',503);
 check(/\.zip/i.test(disposition),'archive_delivery_filename_missing',503);
 const bytes=new Uint8Array(await response.arrayBuffer());
 check(bytes.length>4&&bytes[0]===80&&bytes[1]===75,'archive_delivery_not_zip',503);
 check(await sha(bytes)===archive.zip_hash,'package_checksum_mismatch',503);
 return {status:response.status,attachment:true,zip:true,checksumMatches:true};
}
