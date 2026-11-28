import {defaultWorkflowClient,type ClientProvider} from './crm-workflow-api';
import {withSaveFeedback} from './crm-customer-drafts';

export type RevenueState={ae:string;revision:number;confirmed_at:string|null;editable:boolean};
export type RevenueNotice={id:string;case_id:string;revision:number;ae:string;confirmed_at:string;person_name:string;credited_name:string;seen_at:string|null};
export function revenueRequest<T>(action:'get'|'confirm'|'inbox'|'seen'|'report',data:Record<string,unknown>={},provider:ClientProvider=defaultWorkflowClient){
 return withSaveFeedback(action==='confirm',async()=>{
  const client=await provider();
  const {data:result,error}=await client.rpc('la_concept_revenue_v171',{p_action:action,p_data:data});
  if(error)throw Error(['40001','22023','42501'].includes(error.code)?error.message:'Die Umsatzdaten konnten nicht geladen oder gespeichert werden.');
  if(result==null)throw Error('Die Umsatzbestätigung fehlt. Bitte den gespeicherten Stand prüfen.');
  if(action==='confirm'||action==='seen')window.dispatchEvent(new Event('la-revenue-changed'));
  return result as T;
 });
}
