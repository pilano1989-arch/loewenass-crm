import {getSupabaseClient} from './supabase';
import type {SupabaseClient} from '@supabase/supabase-js';
export type Owner={email:string;name:string;role:string};
export type IsoReview={point_id:string;status:string;revision:number;evidence?:string;reason?:string;responsible_email?:string|null;due_on?:string|null;checked_on?:string|null;checked_by?:string|null};
export type IsoPoint={number:number;id:string;group:string;title:string;question:string;baseline:string;historical_classification:string;priority:string;next_action:string;plan:string;basis:string;review:IsoReview;open_actions:number};
export type QmAction={deadline_detected_at?:string|null;deadline_occurrences?:{due_at:string;source:string;detected_at:string;deadline_revision:number}[];deadline_review_result?:string;deadline_customer_effects?:string;task_representation?:{assignment_text:string;original_name:string|null;deputy_name:string|null;required_by:string}|null;id:string;title:string;kind:string;description:string;reference:string;iso_point:string|null;proof_id?:string|null;last_proof_id?:string|null;case_id:string|null;responsible_email:string;status:string;due_on:string;cause:string;correction:string;success_criterion:string;effect_evidence:string;checked_on:string|null;checked_by?:string|null;reason:string;revision?:number;total_count?:number};
export type DocumentControl={process_source_key?:string|null;process_edition?:number|null;id:string;document_id:string;title:string;version:string;fingerprint:string;source_reference:string;responsible_email:string;authority:string;status:string;approval_evidence:string;valid_from:string|null;approved_by?:string|null;approved_at?:string|null;revision?:number};
export async function managementRequest<T=any>(action:string,data:Record<string,unknown>={},provider:()=>Promise<SupabaseClient>=getSupabaseClient):Promise<T>{
 const c=await provider(),r=await c.rpc('la_management_v100',{p_action:action,p_data:data});
 if(r.error)throw Error(['42501','22023','40001','23505'].includes(r.error.code)?r.error.message:'Die Angaben konnten nicht bestätigt werden. Bitte aktualisieren und erneut versuchen.');
 if(r.data==null)throw Error('Keine bestätigte Antwort erhalten. Bitte aktualisieren.');
 if(typeof window!=='undefined'&&action==='proof_save')window.dispatchEvent(new Event('la-workflow-changed'));
 if(typeof window!=='undefined'&&['iso_save','action_save','proof_save','document_save'].includes(action))window.dispatchEvent(new Event('la-management-changed'));
 return r.data as T;
}
