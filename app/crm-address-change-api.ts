import {getSupabaseClient} from './supabase';
import {withSaveFeedback} from './crm-customer-drafts';
export type AddressProof={id:string;filename:string;path:string;mime_type:string;size:number;confirmed:boolean};
export type AddressReceipt={id:string;customer_id:string;change_kind?:'address'|'bank';customer_order_confirmed?:boolean;last_customer_message_id?:string|null;customer_notice_state?:'confirmed'|'reopened'|null;customer_notice_at?:string|null;previous_address:Record<string,string>;address:Record<string,string>;created_at:string;current:boolean;asana_url:string;note:string;informed_on:string|null;confirmed_at:string|null;confirmed_name:string|null;revision:number;files:AddressProof[]};
export type AddressBoard={rows:AddressReceipt[]};
export async function addressChangeRequest<T=AddressBoard>(action:string,data:Record<string,unknown>={}):Promise<T>{
 return withSaveFeedback(action!=='get',async()=>{const c=await getSupabaseClient(),r=await c.rpc('la_master_changes_v166',{p_action:action,p_data:data});
  if(r.error)throw Error(['42501','22023','40001'].includes(r.error.code)?r.error.message:'Die Änderungsbestätigung konnte nicht gespeichert werden. Bitte neu laden.');
  if(!r.data)throw Error('Keine bestätigte Antwort erhalten.');
  if(action!=='get')window.dispatchEvent(new Event('la-address-changed'));
  return r.data;
 });
}
