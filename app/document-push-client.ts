import {getSupabaseClient} from './supabase';
import {documentNoticesRequest} from './customer-app-documents-api';
export function pushSupport(){
 if(typeof window==='undefined')return {supported:false,installFirst:false};
 const ios=/iP(hone|ad|od)/.test(navigator.userAgent)||(navigator.platform==='MacIntel'&&navigator.maxTouchPoints>1);
 const standalone=window.matchMedia('(display-mode: standalone)').matches||(navigator as Navigator&{standalone?:boolean}).standalone===true;
 return {supported:'serviceWorker' in navigator&&'PushManager' in window&&'Notification' in window,installFirst:ios&&!standalone};
}
const keyBytes=(key:string)=>Uint8Array.from(atob(key.replace(/-/g,'+').replace(/_/g,'/')),c=>c.charCodeAt(0));
export async function enableDocumentPush(){
 const support=pushSupport();if(support.installFirst)throw Error('Auf dem iPhone die App zuerst zum Home-Bildschirm hinzufügen und von dort öffnen.');if(!support.supported)throw Error('Dieser Browser unterstützt Handy-Push nicht. Die Hinweise in der App bleiben verfügbar.');
 // Ask immediately within the user's click, before doing network work.
 const permission=await Notification.requestPermission();if(permission!=='granted')throw Error('Push wurde nicht erlaubt. Du kannst die Berechtigung in den Browser-Einstellungen ändern.');
 const response=await fetch('/api/document-push',{cache:'no-store'}),config=await response.json();if(!response.ok||!config.available)throw Error('Handy-Push ist derzeit nicht verfügbar.');
 await navigator.serviceWorker.register('/sw.js');const registration=await navigator.serviceWorker.ready;
 const subscription=await registration.pushManager.getSubscription()||await registration.pushManager.subscribe({userVisibleOnly:true,applicationServerKey:keyBytes(config.public_key)});
 await documentNoticesRequest('subscribe',{endpoint:subscription.endpoint});return true;
}
export async function syncDocumentPush(){
 if(!pushSupport().supported||Notification.permission!=='granted')return false;
 const registration=await navigator.serviceWorker.getRegistration(),subscription=await registration?.pushManager.getSubscription();
 if(!subscription)return false;await documentNoticesRequest('subscribe',{endpoint:subscription.endpoint});return true;
}
export async function disableDocumentPush(){
 if(typeof navigator==='undefined'||!('serviceWorker' in navigator))return;
 const registration=await navigator.serviceWorker.getRegistration(),subscription=await registration?.pushManager.getSubscription();if(!subscription)return;
 // Invalidate the device subscription even if the database cannot be reached.
 const endpoint=subscription.endpoint;await subscription.unsubscribe();try{const client=await getSupabaseClient(),{data}=await client.auth.getSession();if(data.session)await documentNoticesRequest('unsubscribe',{endpoint});}catch{}
}
