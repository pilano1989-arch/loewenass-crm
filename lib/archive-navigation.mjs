export function navigateArchiveDownload(data,location=window.location){
 let url;try{url=new URL(data?.url);}catch{throw new Error('Der Download konnte nicht bereitgestellt werden. Bitte erneut versuchen.');}
 if(url.origin!=='https://bmsxecqzhfiazbcvcpgz.supabase.co'||!/^\/storage\/v1\/object\/sign\/loewenass-customer-archive\/[0-9a-f-]+\.zip$/.test(url.pathname)||!url.searchParams.get('token')||!url.searchParams.get('download')?.endsWith('.zip'))throw new Error('Der Downloadlink konnte nicht geprüft werden.');
 // Native HTTP attachment download: no Blob URL, popup or simulated anchor click.
 location.assign(url.href);
}
