"use client";
import {useState,type FormEvent} from 'react';
import type {SupabaseClient} from '@supabase/supabase-js';
import {Button} from '@/components/ui/button';
import {Input} from '@/components/ui/input';
import {crmRestMessage,crmRestRequest} from './crm-rest-client';
export default function CrmPersonalPin({client,email,userId,reset=false,canSet=false,onDone,onCancel}:{client:SupabaseClient;email:string;userId:string;reset?:boolean;canSet?:boolean;onDone:(version:string)=>void;onCancel?:()=>void}){
 const [pin,setPin]=useState(''),[repeat,setRepeat]=useState(''),[password,setPassword]=useState(''),[requirePassword,setRequirePassword]=useState(reset||!canSet),[busy,setBusy]=useState(false),[error,setError]=useState('');
 async function submit(event:FormEvent){
  event.preventDefault();if(busy)return;setError('');
  if(!/^\d{4}$/.test(pin)||pin!==repeat){setError('Bitte dieselbe vierstellige PIN zweimal eingeben.');return;}
  setBusy(true);
  try{
   if(requirePassword){const result=await client.auth.signInWithPassword({email,password});setPassword('');if(result.error||result.data.user?.id!==userId)throw Error('Das App-Passwort ist nicht korrekt.');}
   const result=await crmRestRequest(client,reset?'reset_pin':'set_pin',pin);
   if(!result.ok){if(result.reason==='reauth_required')setRequirePassword(true);throw Error(crmRestMessage(result));}
   setPin('');setRepeat('');onDone(result.pin_version!);
  }catch(failure){setError(failure instanceof Error?failure.message:'Die PIN konnte nicht gespeichert werden.');}
  finally{setPassword('');setBusy(false);}
 }
 return <form onSubmit={submit} className="space-y-4"><p className="text-sm leading-6 text-slate-600">{reset?'Bestätige mit deinem App-Passwort und lege eine neue persönliche PIN fest.':'Lege einmalig deine eigene vierstellige CRM-PIN fest. Sie wird künftig beim CRM-Einstieg und zum Entsperren des Ruhemodus verwendet.'}</p>{requirePassword&&<label className="field-label">App-Passwort<Input type="password" autoComplete="current-password" value={password} onChange={event=>setPassword(event.target.value)} disabled={busy} required/></label>}<label className="field-label">Neue persönliche CRM-PIN<Input type="password" inputMode="numeric" autoComplete="new-password" pattern="[0-9]{4}" minLength={4} maxLength={4} value={pin} onChange={event=>setPin(event.target.value.replace(/\D/g,''))} disabled={busy} required autoFocus={!requirePassword}/></label><label className="field-label">Persönliche PIN wiederholen<Input type="password" inputMode="numeric" autoComplete="new-password" pattern="[0-9]{4}" minLength={4} maxLength={4} value={repeat} onChange={event=>setRepeat(event.target.value.replace(/\D/g,''))} disabled={busy} required/></label>{error&&<p role="alert" className="text-sm text-red-800">{error}</p>}<Button className="w-full bg-[#163a70] text-white" disabled={busy||pin.length!==4||repeat.length!==4||Boolean(requirePassword&&!password)}>{busy?'Wird gespeichert …':'Persönliche PIN speichern'}</Button>{onCancel&&<Button type="button" variant="ghost" disabled={busy} className="w-full" onClick={onCancel}>Zurück</Button>}</form>;
}
