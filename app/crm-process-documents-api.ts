import {defaultWorkflowClient,type ClientProvider} from './crm-workflow-api';
import type {ControlledFile} from './crm-document-library-api';
export type ProcessDocumentRef={id:string;document_id:string;title?:string;mode?:'blank'|'personalized'};
export type ProcessDocumentSource={document_id:string;title:string;version:string;fingerprint:string;source_kind:'builtin'|'upload';control_status:string;available:boolean;filename:string;pages?:number;editable:boolean;file?:ControlledFile};
export type ProcessDocumentUse={id:string;case_id:string;step_id:string;context:'phase'|'check'|'todo';item_id:string;slot_id:string;document_id:string;fingerprint:string;mode:'blank'|'personalized';source_snapshot:ProcessDocumentSource;sender_snapshot:Record<string,unknown>};
export async function processDocuments<T=any>(action:string,data:Record<string,unknown>={},provider:ClientProvider=defaultWorkflowClient):Promise<T>{const c=await provider(),r=await c.rpc('la_process_documents_v120',{p_action:action,p_data:data});if(r.error)throw Error(['42501','22023','40001'].includes(r.error.code)?r.error.message:'Die zentrale Vorlage konnte nicht geladen werden. Bitte erneut versuchen.');if(r.data==null)throw Error('Keine bestätigte Dokumentenantwort erhalten.');return r.data as T;}
export const PERSONAL_DOCUMENT_IDS=['beitragserhoehung','beitragsreduzierung','einmalzahlung','kapitalentnahme'];
