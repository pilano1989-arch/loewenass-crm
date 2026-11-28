import {check,sha} from './package.mjs';
import {result} from './data.mjs';
import {SENDER} from './smtp.mjs';
export const mailPayloadHash=(to,m)=>sha(JSON.stringify([SENDER,to,m.subject,m.text]));
export async function compatibleMail(client,key,to,current,legacy,...alternatives){
 // Payload matching preserves already accepted/in-flight/rejected SMTP claims.
 // No ledger row is changed, no idempotency key is replaced and no retry gate is bypassed.
 const row=await result(client.from('la_mail_outbox_v48').select('payload_hash').eq('key_hash',await sha(key)).maybeSingle());
 if(!row)return current;
 if(row.payload_hash===await mailPayloadHash(to,current))return current;
 for(const previous of [legacy,...alternatives])if(row.payload_hash===await mailPayloadHash(to,previous))return previous;
 check(false,'mail_payload_changed',409);
}
