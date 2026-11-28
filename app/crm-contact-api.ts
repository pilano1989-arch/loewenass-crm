import {withSaveFeedback} from './crm-customer-drafts';
import {getSupabaseClient} from './supabase';
export type ContactSummary={type:'customer'|'lead';kind:'person'|'company';etag:string;fields:Record<string,string>;email:string;is_active:boolean};
export async function contactSummaryRequest(action:'get'|'save',personKey:string,data:Record<string,unknown>={}):Promise<ContactSummary>{return withSaveFeedback(action==='save',async()=>{
 const client=await getSupabaseClient(),r=await client.rpc('la_contact_v101',{p_action:action,p_data:{...data,person_key:personKey}});
 if(r.error)throw Error(['42501','22023','40001'].includes(r.error.code)?r.error.message:'Die Stammdaten konnten nicht bestätigt werden. Bitte erneut laden.');
 if(!r.data)throw Error('Keine bestätigten Stammdaten erhalten.');
 if(action==='save')window.dispatchEvent(new Event('la-workflow-changed'));
 return r.data;
});}
