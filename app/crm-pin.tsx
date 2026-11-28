"use client";
import {useEffect,useRef,useState,type FormEvent} from 'react';
import type {SupabaseClient} from '@supabase/supabase-js';
import {KeyRound,LoaderCircle} from 'lucide-react';
import {Button} from '@/components/ui/button';
import {Input} from '@/components/ui/input';
import {crmRestRequest,crmRestMessage,announceCrmUnlock} from './crm-rest-client';
import {mayResumeCrmSession,restMetadataKeys} from '../lib/crm-rest-model.mjs';
export async function verifyCrmPin(client:SupabaseClient,pin:string){
 try{
  const {data:session}=await client.auth.getSession();
  if(!session.session)return {ok:false,error:'Die Sitzung ist abgelaufen. Bitte erneut anmelden.'};
  const status=await crmRestRequest(client,'status');
  if(!status.ok)return {ok:false,error:crmRestMessage(status)};
  if(status.pin_configured){const result=await crmRestRequest(client,'verify_pin',pin);if(result.ok){try{sessionStorage.removeItem(restMetadataKeys(session.session.user.id).tab);}catch{}announceCrmUnlock(session.session.user.id,status.session_id,result.pin_version);}return {ok:result.ok,error:result.ok?'':crmRestMessage(result)};}
  const response=await fetch('/api/crm/pin',{method:'POST',headers:{'content-type':'application/json',authorization:'Bearer '+session.session.access_token},body:JSON.stringify({pin}),credentials:'same-origin'});
  const data=await response.json();
  if(response.status>=500)return {ok:false,error:'Die CRM-Freigabe ist derzeit nicht verfügbar. Bitte erneut versuchen.'};
  if(response.ok&&data?.ok===true)return {ok:true,error:''};
  return {ok:false,error:data?.reason==='rate_limited'?'Zu viele PIN-Versuche. Bitte in 15 Minuten erneut versuchen.':data?.reason==='forbidden'?'Dieser Zugang ist nicht für das CRM freigegeben.':'Die CRM-PIN ist nicht korrekt.'};
 }catch{return {ok:false,error:'Die CRM-Freigabe ist derzeit nicht erreichbar. Bitte erneut versuchen.'};}
}
export default function CrmPin({client,onUnlocked,onSignOut}:{client:SupabaseClient;onUnlocked:()=>void;onSignOut:()=>void}){
 const [pin,setPin]=useState(''),[busy,setBusy]=useState(false),[error,setError]=useState('');
 const [checking,setChecking]=useState(true),callbacks=useRef({onUnlocked,onSignOut});callbacks.current={onUnlocked,onSignOut};
 useEffect(()=>{
  let active=true;
  // Remounts, restored tabs and token refreshes must not ask for an already
  // verified PIN. The rest boundary still enforces local manual/idle locks.
  void crmRestRequest(client,'status').then(status=>{
   if(!active)return;
   if(mayResumeCrmSession(status)){callbacks.current.onUnlocked();return;}
   if(status.expired||status.reason==='session_unavailable'){callbacks.current.onSignOut();return;}
   if(!status.ok)setError(crmRestMessage(status));
  }).catch(()=>{if(active)setError('Die Sitzung konnte gerade nicht geprüft werden. Bitte erneut versuchen.');})
   .finally(()=>{if(active)setChecking(false);});
  return()=>{active=false;};
 },[client]);
 async function submit(event:FormEvent){event.preventDefault();setBusy(true);setError('');const result=await verifyCrmPin(client,pin);setPin('');setBusy(false);if(result.ok)onUnlocked();else setError(result.error);}
 if(checking)return <main className="auth-screen grid min-h-dvh place-items-center p-5"><div role="status" className="flex items-center gap-3 text-white"><LoaderCircle className="animate-spin"/>Bestehende CRM-Sitzung wird geprüft …</div></main>;
 return <main className="auth-screen grid min-h-dvh place-items-center p-5"><section className="w-full max-w-sm space-y-5 rounded-2xl bg-white p-7 shadow-xl"><p className="text-xs font-semibold uppercase tracking-widest text-slate-500">Löwen Assurance · CRM</p><h1 className="text-2xl font-semibold text-[#163a70]">Internen Bereich öffnen</h1><form onSubmit={submit} className="space-y-4"><label className="field-label">CRM-PIN<Input type="password" inputMode="numeric" pattern="[0-9]{4}" minLength={4} maxLength={4} autoComplete="off" value={pin} onChange={event=>setPin(event.target.value.replace(/\D/g,''))} required autoFocus/></label>{error&&<p role="alert" className="text-sm text-red-700">{error}</p>}<Button type="submit" disabled={busy||pin.length!==4} className="w-full bg-[#163a70] text-white">{busy?<LoaderCircle className="animate-spin"/>:<KeyRound/>}CRM öffnen</Button></form><Button variant="ghost" className="w-full" onClick={onSignOut}>Konto wechseln</Button></section></main>;
}
