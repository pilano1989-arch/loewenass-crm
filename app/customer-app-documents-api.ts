import {getSupabaseClient} from './supabase';
import {withSaveFeedback} from './crm-customer-drafts';
export type AppDocument={id:string;customer_id:string;contract_id:string|null;title:string;folder:string;filename:string;mime_type:string;size:number;storage_path:string;confirmed:boolean;published:boolean;revision:number;created_at:string;released_at:string|null;uploaded?:boolean;push_pending?:boolean};
export type DocumentContract={id:string;provider:string;product_name:string;contract_number:string|null};
export type AppDocumentList={documents:AppDocument[];can_publish:boolean;contracts:DocumentContract[]};
export async function appDocumentsRequest<T=AppDocument>(action:string,data:Record<string,unknown>={}):Promise<T>{
 const client=await getSupabaseClient(),{data:result,error}=await client.rpc('la_customer_app_documents_v124',{p_action:action,p_data:data});
 if(error)throw Error(['42501','22023','40001','23514'].includes(error.code)?error.message:'Die Dokumentaktion konnte nicht bestätigt werden. Bitte erneut versuchen.');
 if(result==null)throw Error('Keine bestätigte Antwort erhalten.');
 return result as T;
}
export const changeAppDocument=(action:string,data:Record<string,unknown>)=>withSaveFeedback(true,()=>appDocumentsRequest(action,data));

export async function documentNoticesRequest<T=any>(action:string,data:Record<string,unknown>={}):Promise<T>{
 const client=await getSupabaseClient(),{data:result,error}=await client.rpc('la_document_notices_v125',{p_action:action,p_data:data});
 if(error)throw Error(['42501','22023','40001'].includes(error.code)?error.message:'Die Dokumenthinweise konnten nicht geladen werden.');
 return result as T;
}
export async function dispatchDocumentPush(documentId:string){
 const client=await getSupabaseClient(),{data}=await client.auth.getSession();
 if(!data.session)return {error:true};
 try{const response=await fetch('/api/document-push',{method:'POST',headers:{'content-type':'application/json',authorization:'Bearer '+data.session.access_token},body:JSON.stringify({document_id:documentId})});return response.ok?await response.json():{error:true};}catch{return {error:true};}
}
