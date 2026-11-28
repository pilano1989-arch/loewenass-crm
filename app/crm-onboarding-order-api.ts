import {defaultWorkflowClient,type ClientProvider} from './crm-workflow-api';
export type OnboardingOrder={case_id:string;contract_requested_on:string|null;contract_reference:string;order_status:'open'|'ordered'|'na';ordered_on:string|null;order_items:string;order_reference:string;exception_reason:string;revision:number;can_confirm:boolean;can_order:boolean;resolved:boolean;historical:boolean};
export async function onboardingOrderRequest<T=OnboardingOrder>(action:string,data:Record<string,unknown>,provider:ClientProvider=defaultWorkflowClient):Promise<T>{
 const c=await provider(),r=await c.rpc('la_onboarding_order_v106',{p_action:action,p_data:data});
 if(r.error)throw Error(['42501','22023','40001','23505'].includes(r.error.code)?r.error.message:'Die Organisation konnte nicht bestätigt werden. Bitte erneut laden.');
 if(r.data==null)throw Error('Keine bestätigte Antwort erhalten.');return r.data as T;
}
