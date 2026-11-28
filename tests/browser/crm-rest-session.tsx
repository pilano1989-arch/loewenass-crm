'use client';
// Local-only QA fixture: temporarily mount as an app route for browser checks.
import {useState} from 'react';
import type {SupabaseClient} from '@supabase/supabase-js';
import CrmPin from '../../app/crm-pin';
import CrmRestBoundary from '../../app/crm-rest';
import {CrmSessionMenu} from '../../app/crm-rest-context';
const key='qa-v89-session',offsetKey='qa-v89-clock',userId='00000000-0000-4000-8000-000000000089';
const realNow=Date.now.bind(Date);
if(typeof window!=='undefined')Date.now=()=>realNow()+Number(localStorage.getItem(offsetKey)||0);
function record(){let item;try{item=JSON.parse(localStorage.getItem(key)||'null');}catch{}if(!item){item={started:Date.now(),locked:false};localStorage.setItem(key,JSON.stringify(item));}return item;}
const client={rpc:(_name:string,args:{p_action:string;p_pin?:string})=>({abortSignal:async()=>{
 const r=record(),remaining=r.started+43200000-Date.now();
 if(remaining<=0)return {data:{ok:false,expired:true,reason:'session_expired'},error:null};
 if(args.p_action==='lock'){r.locked=true;localStorage.setItem(key,JSON.stringify(r));return {data:{ok:true,locked:true},error:null};}
 if(args.p_action==='verify_pin'){if(args.p_pin!=='2468')return {data:{ok:false,reason:'wrong_pin'},error:null};r.locked=false;localStorage.setItem(key,JSON.stringify(r));return {data:{ok:true,pin_version:'qa-pin-v89'},error:null};}
 return {data:{ok:true,expired:false,pin_configured:true,locked:r.locked,pin_version:'qa-pin-v89',session_id:'qa-session-v89',remaining_ms:remaining,expires_at:new Date(r.started+43200000).toISOString()},error:null};
}}),auth:{getSession:async()=>({data:{session:{user:{id:userId},access_token:'synthetic'}},error:null})}} as unknown as SupabaseClient;
const profile={id:userId,email:'qa@example.invalid',full_name:'Lokaler Test',phone:null,role:'admin' as const,is_active:true,referral_code:null};
export default function QA(){const [open,setOpen]=useState(false),[ended,setEnded]=useState(false),[value,setValue]=useState('Eingaben bleiben erhalten');
 if(ended)return <main><h1>Abmeldung nach zwölf Stunden</h1></main>;
 if(!open)return <CrmPin client={client} onUnlocked={()=>setOpen(true)} onSignOut={()=>setEnded(true)}/>;
 function advance(minutes:number){localStorage.setItem(offsetKey,String(Number(localStorage.getItem(offsetKey)||0)+minutes*60000));window.dispatchEvent(new Event('focus'));}
 return <CrmRestBoundary client={client} profile={profile} onSignOut={async()=>setEnded(true)}><main className="p-8 space-y-5"><h1>CRM-Arbeitsbereich · lokaler Test</h1><label>Offenes Formular<input aria-label="Offenes Formular" value={value} onChange={e=>setValue(e.target.value)}/></label><CrmSessionMenu/><p>Simulation ohne echte Kundendaten oder Anmeldung</p><button onClick={()=>advance(10)}>10 Minuten vergehen</button><button onClick={()=>advance(59)}>59 Minuten vergehen</button><button onClick={()=>advance(61)}>61 Minuten vergehen</button><button onClick={()=>advance(721)}>12 Stunden vergehen</button><button onClick={()=>{localStorage.removeItem(key);localStorage.removeItem(offsetKey);sessionStorage.clear();location.reload();}}>Test zurücksetzen</button></main></CrmRestBoundary>;
}
