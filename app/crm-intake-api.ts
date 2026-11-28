import {withSaveFeedback} from './crm-customer-drafts';
import {defaultWorkflowClient,type ClientProvider} from './crm-workflow-api';
export type IntakePerson={id:string;name:string};
export type Absence={id:string;advisor_id:string;deputy_id:string|null;deputy_name:string|null;starts_on:string;ends_on:string;state:'pending'|'approved'|'cancelled';kind:'absence'|'vacation';vacation_days?:number|null;vacation_days_by_year?:Record<string,number>|null;weekday_days?:number|null;weekdays_by_year?:Record<string,number>|null;note:string;revision:number;approved_by?:string|null;approved_at?:string|null};
export type LeaveYear={year:number;needs_opening:boolean;budget?:number;carry_days?:number;carry_provisional?:boolean;external_used?:number;approved_days?:number;pending_days?:number;taken_days?:number;unplanned_days?:number;must_plan_days?:number;next_carry?:number;next_carry_provisional?:boolean;plan_revision?:number;submitted_at?:string|null;plan_state?:'not_submitted'|'awaiting_approval'|'approved';submission_due?:string;approval_target?:string;approval_due?:string};
export type AbsenceOptions={year_balance?:LeaveYear;opening?:{starts_year:number;carry_days:number;used_elsewhere:number;note:string;revision:number}|null;items:Absence[];people:IntakePerson[];can_manage:boolean;can_approve_vacation?:boolean;self_id:string;annual_vacation_days:number;vacation_policy_configured:boolean;vacation_counting?:'mon_fri';holidays_configured?:boolean;holiday_region?:'DE-NW';holiday_rule_checked_on?:string};
export type Incoming={id:string;customer_id:string|null;customer_name:string|null;contact_name:string;title:string;body:string;latest_body?:string|null;message_count?:number;status:string;revision:number;assigned_id:string|null;assigned_name:string;original_name:string|null;absence_id:string|null;result_note:string;created_at:string;can_manage:boolean;can_work:boolean;is_open:boolean};
export async function intakeRequest<T=any>(area:'absence'|'incoming',action:string,data:Record<string,unknown>={},provider:ClientProvider=defaultWorkflowClient):Promise<T>{
 const mutation=!['get','options'].includes(action);
 return withSaveFeedback(mutation,async()=>{const c=await provider(),r=await c.rpc(area==='absence'?'la_absence_v134':'la_incoming_v134',{p_action:action,p_data:data});
  if(r.error)throw Error(['42501','22023','40001','23505'].includes(r.error.code)?r.error.message:'Der Stand konnte nicht bestätigt werden. Bitte neu laden; eine unbestätigte Aktion nicht blind wiederholen.');
  if(r.data==null)throw Error('Keine bestätigte Antwort erhalten. Bitte den tatsächlichen Stand neu laden.');
  if(mutation&&typeof window!=='undefined')for(const n of ['la-management-changed','la-team-changed','la-intake-changed'])window.dispatchEvent(new Event(n));return r.data;
 });
}
