import {withSaveFeedback} from './crm-customer-drafts';
import {defaultWorkflowClient,type ClientProvider} from './crm-workflow-api';
const READ_ACTIONS=new Set(['template_get','case_get','todo_get','todo_board']);
export async function onboardingBuilder<T=any>(action:string,data:Record<string,unknown>={},provider:ClientProvider=defaultWorkflowClient):Promise<T>{
 return withSaveFeedback(!READ_ACTIONS.has(action),async()=>{const c=await provider(),r=await c.rpc('la_onboarding_builder_v116',{p_action:action,p_data:data});
 if(r.error)throw Error(['42501','22023','40001'].includes(r.error.code)?r.error.message:'Die Änderung konnte nicht bestätigt werden. Bitte erneut laden.');
 if(r.data==null)throw Error('Keine bestätigte Antwort erhalten.');
 if(typeof window!=='undefined'&&!READ_ACTIONS.has(action))window.dispatchEvent(new Event('la-workflow-changed'));
 return r.data as T;});
}
