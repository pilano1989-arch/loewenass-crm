import type {SupabaseClient} from '@supabase/supabase-js';
import {restMetadataKeys} from '../lib/crm-rest-model.mjs';
export type RestResult={ok:boolean;reason?:string;session_id?:string;expired?:boolean;expires_at?:string;remaining_ms?:number;pin_configured?:boolean;pin_version?:string|null;locked?:boolean;can_set_pin?:boolean;retry_after_seconds?:number};
export async function crmRestRequest(client:SupabaseClient,action:string,pin?:string):Promise<RestResult>{
 const {data,error}=await client.rpc('la_crm_rest_v80',{p_action:action,p_pin:pin??null}).abortSignal(AbortSignal.timeout(20000));
 if(error)throw Error(error.code==='42501'?'Dieser Zugang ist nicht für das CRM freigegeben.':'Die CRM-Freigabe ist gerade nicht erreichbar. Bitte erneut versuchen.');
 if(!data||typeof data.ok!=='boolean')throw Error('Die CRM-Freigabe konnte nicht bestätigt werden.');
 return data as RestResult;
}
export function announceCrmUnlock(userId:string,sessionId:string|undefined,pinVersion:string|undefined|null){
 if(!sessionId||!pinVersion)return;
 const keys=restMetadataKeys(userId),message={type:'unlock',session_id:sessionId,pin_version:pinVersion,nonce:Date.now()+':'+Math.random()};
 try{localStorage.setItem(keys.unlock,JSON.stringify(message));}catch{}
 try{const channel=new BroadcastChannel(keys.broadcast);channel.postMessage(message);channel.close();}catch{}
}
export function crmRestMessage(result:RestResult){
 if(result.reason==='rate_limited')return 'Zu viele PIN-Versuche. Bitte nach 15 Minuten erneut versuchen.';
 if(result.reason==='wrong_pin')return 'Die persönliche CRM-PIN ist nicht korrekt.';
 if(result.reason==='session_expired')return 'Die zwölf Stunden sind abgelaufen. Bitte neu anmelden.';
 if(result.reason==='session_unavailable')return 'Die Sitzung ist nicht mehr verfügbar. Bitte neu anmelden.';
 if(result.reason==='reauth_required')return 'Bitte mit deinem App-Passwort bestätigen.';
 if(result.reason==='pin_already_set')return 'Für dieses Konto wurde inzwischen eine PIN eingerichtet. Bitte die Anmeldung erneut öffnen.';
 if(result.reason==='invalid_pin')return 'Bitte eine vierstellige persönliche PIN eingeben.';
 return 'Die PIN konnte nicht bestätigt werden. Bitte erneut versuchen.';
}
