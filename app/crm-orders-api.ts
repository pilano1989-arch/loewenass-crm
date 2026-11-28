import {withSaveFeedback} from './crm-customer-drafts';
import {defaultWorkflowClient,type ClientProvider} from './crm-workflow-api';
export type OrderField={id:string;label:string;type:'text'|'longtext'|'number'|'date'|'select'|'checkbox';required:boolean;options?:string[]};
export type OrderForm={version:number;fields:OrderField[];can_configure:boolean;document_id:string};
export type MaterialOrder={id:string;requester_id:string;requester_name:string;requester_email:string;requester_role:string;form_version:number;form_fields:OrderField[];answers:Record<string,string|boolean>;state:'draft'|'backoffice'|'approval'|'approved'|'ordered'|'completed'|'returned';onboarding_case_id:string|null;backoffice_on:string|null;admin_on:string|null;approved_at:string|null;ordered_on:string|null;order_reference:string;revision:number;created_at:string;completed_at?:string|null;completed_by?:string|null;can_complete?:boolean;events?:OrderEvent[]};
export type OrderEvent={id:string;action:string;state:string;actor_name:string;actor_role:string;actual_on:string|null;occurred_at:string;note:string;answers:Record<string,string|boolean>|null};
export type OrderPage={items:MaterialOrder[];total:number;page:number;page_size:number};
export const ORDER_STATES={draft:'Entwurf',backoffice:'Prüfung im Backoffice',approval:'Freigabe durch Geschäftsführung',approved:'Freigegeben · zu bestellen',ordered:'Bestellung getätigt',completed:'Erledigt',returned:'Zur Bearbeitung zurückgegeben'};
export async function ordersRequest<T>(action:string,data:Record<string,unknown>={},provider:ClientProvider=defaultWorkflowClient):Promise<T>{
 return withSaveFeedback(!['form_get','list','get'].includes(action),async()=>{const c=await provider(),r=await c.rpc('la_orders_v108',{p_action:action,p_data:data});
 if(r.error)throw Error(['42501','22023','40001'].includes(r.error.code)?r.error.message:'Bestellungen konnten nicht bestätigt werden. Bitte erneut laden.');
 if(r.data==null)throw Error('Keine bestätigte Antwort erhalten.');if(typeof window!=='undefined'&&!['form_get','list','get'].includes(action))for(const event of ['la-orders-changed','la-management-changed'])window.dispatchEvent(new Event(event));return r.data as T;});
}
