import {getSupabaseClient} from './supabase';
export type WelcomeState={steps:Record<string,'done'|'skipped'>;revision:number;completed:boolean;should_start:boolean};
export async function customerWelcomeRequest(action:string,data:Record<string,unknown>={}):Promise<WelcomeState>{
 const c=await getSupabaseClient(),r=await c.rpc('la_customer_welcome_v126',{p_action:action,p_data:data});
 if(r.error)throw Error(['42501','22023','40001'].includes(r.error.code)?r.error.message:'Der Einrichtungsstand konnte nicht gespeichert werden.');return r.data as WelcomeState;
}
