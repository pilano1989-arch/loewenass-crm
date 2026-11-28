import {getSupabaseClient} from './supabase';
import {withSaveFeedback} from './crm-customer-drafts';
export type Representation={created_at?:string;id:string;revision:number;status:string;original_name:string|null;deputy_name:string|null;original_email:string;deputy_email:string;assignment_text:string;reason_code:string;deadline_reason:string;required_by:string;result_note:string;ended_reason:string|null};
export type RepresentationOptions={task:{source:string;id:string;title:string;description?:string|null;revision:number;due_at?:string|null};people:{id:string;name:string;email:string}[];representation:Representation|null;history?:Representation[];can_assign:boolean;can_finish:boolean;can_cancel:boolean};
export async function representationRequest<T=RepresentationOptions>(action:string,data:Record<string,unknown>={}):Promise<T>{
 return withSaveFeedback(action!=='options',async()=>{
  const client=await getSupabaseClient();const r=await client.rpc('la_task_representation_v133',{p_action:action,p_data:data});
  if(r.error)throw Error(['42501','22023','40001','23505'].includes(r.error.code)?r.error.message:'Die Vertretung konnte nicht bestätigt werden. Bitte neu laden.');
  if(!r.data)throw Error('Es wurde keine bestätigte Antwort empfangen. Bitte neu laden.');
  if(action!=='options'&&typeof window!=='undefined'){window.dispatchEvent(new Event('la-management-changed'));window.dispatchEvent(new Event('la-workflow-changed'));}
  return r.data as T;
 });
}
