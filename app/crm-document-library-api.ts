import {getSupabaseClient} from './supabase';
export type ControlledFile={id:string;document_version_id:string;path:string;filename:string;mime:string;size:number;sha256:string;state:'pending'|'ready'|'removing'};
export type LibraryMaterial={id:string;document_id:string;title:string;version:string;valid_from:string;source_reference:string;file:ControlledFile|null};
export async function documentLibraryRequest<T=any>(action:string,data:Record<string,unknown>={}):Promise<T>{
 const c=await getSupabaseClient(),r=await c.rpc('la_document_library_v105',{p_action:action,p_data:data});
 if(r.error)throw Error(['42501','22023','40001','23505'].includes(r.error.code)?r.error.message:'Die Dokumentenaktion konnte nicht bestätigt werden. Bitte erneut laden.');
 if(r.data==null)throw Error('Keine bestätigte Antwort erhalten.');
 if(!['list','file_get'].includes(action))window.dispatchEvent(new Event('la-management-changed'));
 return r.data;
}
