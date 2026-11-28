import {defaultWorkflowClient,type ClientProvider} from './crm-workflow-api';
export type PartnerForms={case_id:string;person_name:string;suggested_email:string;partner_profile_id?:string|null;broker_email?:string;broker_number?:string;revision:number;can_manage:boolean;current_identity:boolean;resolved:boolean;prepared_at?:string|null;prepared_revision?:number|null;prepared_manifest?:{document_id:string;version:string}[];people:{id:string;name:string;email:string}[]};
export async function partnerFormsRequest(action:string,data:Record<string,unknown>,provider:ClientProvider=defaultWorkflowClient):Promise<PartnerForms>{
 const c=await provider(),r=await c.rpc('la_partner_forms_v114',{p_action:action,p_data:data});
 if(r.error)throw Error(['42501','22023','40001','23505'].includes(r.error.code)?r.error.code==='23505'?'Dieses CRM-Konto ist bereits einer anderen Formularzuordnung zugeordnet. Bitte den bestehenden Onboarding-Vorgang prüfen.':r.error.message:'Die persönlichen Formularangaben konnten nicht bestätigt werden.');
 if(!r.data)throw Error('Keine bestätigte Antwort erhalten.');return r.data;
}
