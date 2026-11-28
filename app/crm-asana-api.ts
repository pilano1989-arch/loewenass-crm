import {getSupabaseClient} from './supabase';
export async function asanaRequest(action:string,data:Record<string,unknown>={}){
 const c=await getSupabaseClient(),s=await c.auth.getSession();if(!s.data.session)throw Error('Bitte erneut anmelden.');
 const r=await fetch('/api/crm/asana',{method:'POST',headers:{authorization:'Bearer '+s.data.session.access_token,'content-type':'application/json'},body:JSON.stringify({action,...data}),cache:'no-store'});
 const body=await r.json();if(!r.ok)throw Error(body.error||'Asana konnte nicht geladen werden.');return body;
}
