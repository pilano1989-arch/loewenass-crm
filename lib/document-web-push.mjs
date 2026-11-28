// Empty Web Push messages deliberately carry no customer or contract data.
// RFC 8292 VAPID authenticates the sender; visible text is owned by our worker.
const encode=value=>btoa(String.fromCharCode(...value)).replace(/=/g,'').replace(/\+/g,'-').replace(/\//g,'_');
const json64=value=>encode(new TextEncoder().encode(JSON.stringify(value)));
export function validPushEndpoint(value){
 try{const u=new URL(value),h=u.hostname;return u.protocol==='https:'&&!u.username&&!u.password&&!u.port&&!u.hash&&u.pathname.length>1&&(h==='fcm.googleapis.com'||h==='push.services.mozilla.com'||h.endsWith('.push.services.mozilla.com')||h==='push.apple.com'||h.endsWith('.push.apple.com')||h.endsWith('.notify.windows.com'));}catch{return false;}
}
export async function vapidAuthorization(endpoint,privateJwk,publicKey,now=Date.now()){
 if(!validPushEndpoint(endpoint))throw Error('invalid_push_endpoint');
 const payload={aud:new URL(endpoint).origin,exp:Math.floor(now/1000)+3600,sub:'https://pillig-koeln.de'};
 const content=json64({typ:'JWT',alg:'ES256'})+'.'+json64(payload);
 const key=await crypto.subtle.importKey('jwk',typeof privateJwk==='string'?JSON.parse(privateJwk):privateJwk,{name:'ECDSA',namedCurve:'P-256'},false,['sign']);
 const signature=new Uint8Array(await crypto.subtle.sign({name:'ECDSA',hash:'SHA-256'},key,new TextEncoder().encode(content)));
 return 'vapid t='+content+'.'+encode(signature)+', k='+publicKey;
}
export async function sendDocumentPush(endpoint,privateJwk,publicKey,fetcher=fetch){
 const authorization=await vapidAuthorization(endpoint,privateJwk,publicKey);
 const response=await fetcher(endpoint,{method:'POST',headers:{authorization,TTL:'3600',Urgency:'normal'},body:new Uint8Array(0),redirect:'error',signal:AbortSignal.timeout(10000)});
 return response.ok?'sent':[404,410].includes(response.status)?'gone':'error';
}
