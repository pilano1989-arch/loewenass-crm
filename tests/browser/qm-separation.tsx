'use client';
// Local-only browser fixture. Move out of app/ before packaging.
import type {SupabaseClient} from '@supabase/supabase-js';
import CrmQuality from '../../app/crm-quality';
const key='la-qa-qm-v90';
// The managed HTTP preview is not a secure context. This fixture-only UUID
// helper lets the actual QM component run there; it is never shipped.
if(typeof window!=='undefined'&&!crypto.randomUUID)Object.defineProperty(crypto,'randomUUID',{value:()=>{const a=crypto.getRandomValues(new Uint8Array(16));a[6]=(a[6]&15)|64;a[8]=(a[8]&63)|128;const s=Array.from(a,b=>b.toString(16).padStart(2,'0')).join('');return [s.slice(0,8),s.slice(8,12),s.slice(12,16),s.slice(16,20),s.slice(20)].join('-');}});
const client={rpc:async(name:string,args:Record<string,unknown>)=>{
 let rows=[];try{rows=JSON.parse(localStorage.getItem(key)||'[]');}catch{}
 if(name==='la_get_quality_checks_v90')return {data:rows.slice(Number(args.p_offset||0),Number(args.p_offset||0)+100).map((r:object)=>({...r,total_count:rows.length})),error:null};
 if(name==='la_add_quality_check_v90'){
  const record=args.p_record as {clientId:string;kind:string;reference:string};const existing=rows.find((r:{details:string})=>JSON.parse(r.details).clientId===record.clientId);if(existing)return {data:existing.id,error:null};
  const id=crypto.randomUUID();rows.unshift({id,occurred_at:new Date().toISOString(),event_category:'compliance',event_type:'manual_entry',event_label:'QM · '+record.kind+' · '+record.reference,details:JSON.stringify(record),actor_name:'Lokaler Test',actor_id:'00000000-0000-4000-8000-000000000090'});localStorage.setItem(key,JSON.stringify(rows));return {data:id,error:null};
 }
 throw Error('Unexpected journal API: '+name);
}} as unknown as SupabaseClient;
const provider=async()=>client;
export default function QA(){return <main className="min-h-screen bg-[#f4f7fa] p-6 sm:p-10"><p className="mb-5 text-xs text-slate-500">Lokale Testansicht mit synthetischen Vorgängen</p><CrmQuality clientProvider={provider}/></main>;}
