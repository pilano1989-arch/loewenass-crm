import {withSaveFeedback} from './crm-customer-drafts';
import {defaultWorkflowClient,type ClientProvider} from './crm-workflow-api';
export type DeadlineState={due_at:string;warning:'soon'|'critical'|'overdue'|null;vp_warn_on:string;management_warn_on:string;escalated:boolean};
export type CaseDeadline=DeadlineState&{case_id:string;source:string;status:'open'|'met'|'cancelled';proof:string;revision:number;resolved_at:string|null;resolved_name?:string|null;history:{at:string;by_name:string;reason:string;previous?:{due_at:string;source:string;status:string}|null}[]};
export type DeadlineBoard={quality_check?:{id:string;status:string;title:string}|null;deadline:CaseDeadline|null;can_edit:boolean;internal_due_at:string|null};
export async function caseDeadlineRequest(action:'get'|'save',data:Record<string,unknown>,provider:ClientProvider=defaultWorkflowClient):Promise<DeadlineBoard>{
 return withSaveFeedback(action==='save',async()=>{const c=await provider(),r=await c.rpc('la_case_deadline_v141',{p_action:action,p_data:data});if(r.error)throw Error(['42501','22023','40001'].includes(r.error.code)?r.error.message:'Der Friststand konnte nicht bestätigt werden. Bitte neu laden.');if(!r.data)throw Error('Keine bestätigte Antwort zum Friststand erhalten.');if(action==='save'&&typeof window!=='undefined')window.dispatchEvent(new Event('la-workflow-changed'));return r.data;});
}
