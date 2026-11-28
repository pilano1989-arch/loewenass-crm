"use client";
import {useEffect,useState} from 'react';
import {Button} from '@/components/ui/button';
import {Input} from '@/components/ui/input';
import {offboarding,savePackage} from '../offboarding-client';
export default function Unterlagen(){
 const [token,setToken]=useState(''),[ready,setReady]=useState(false),[code,setCode]=useState(''),[busy,setBusy]=useState(false),[message,setMessage]=useState(''),[error,setError]=useState('');
 useEffect(()=>{const value=window.location.hash.slice(1);setToken(/^[a-f0-9]{64}$/.test(value)?value:'');setReady(true);history.replaceState(null,'','/unterlagen');},[]);
 const run=async(action:'code'|'download')=>{setBusy(true);setError('');setMessage('');try{const result=await offboarding(action,{token,code});if(action==='download'){savePackage(result);setCode('');setMessage('Dein Download wurde gestartet. Bitte speichere die ZIP-Datei an einem sicheren Ort.');}else setMessage('Der Versanddienst hat die Code-E-Mail angenommen. Bitte prüfe dein Postfach und gegebenenfalls den Spamordner.');}catch(e){setError((e as Error).message);}finally{setBusy(false);}};
 return <main className="grid min-h-dvh place-items-center bg-[#f2f7fa] px-4 py-12"><section className="w-full max-w-lg space-y-5 rounded-3xl bg-white p-6 shadow-lg sm:p-9"><p className="font-bold tracking-widest text-[#2c4b73]">LÖWENASS</p><h1 className="text-2xl font-bold text-[#092e5d]">Deine Unterlagen</h1><p className="text-sm leading-6 text-slate-600">Unterlagenpaket öffnen: Code per E-Mail anfordern.</p>
 {ready&&!token?<p role="alert" className="rounded-xl bg-amber-50 p-4">Vollständigen Link aus der Unterlagen-E-Mail öffnen.</p>:<><Button className="w-full" disabled={busy||!token} onClick={()=>void run('code')}>Bestätigungscode per E-Mail anfordern</Button><form onSubmit={e=>{e.preventDefault();void run('download');}} className="space-y-3"><label className="block text-sm font-semibold" htmlFor="download-code">Sechsstelliger Bestätigungscode</label><Input id="download-code" inputMode="numeric" autoComplete="one-time-code" maxLength={6} pattern="[0-9]{6}" value={code} onChange={e=>setCode(e.target.value.replace(/\D/g,''))}/><Button className="w-full" disabled={busy||!token||code.length!==6} type="submit">Unterlagen als ZIP herunterladen</Button></form></>}
 {message&&<p role="status" className="rounded-xl bg-emerald-50 p-3 text-sm text-emerald-900">{message}</p>}{error&&<p role="alert" className="rounded-xl bg-red-50 p-3 text-sm text-red-800">{error}</p>}
 <p className="text-sm leading-5 text-slate-500">Link und Code vertraulich behandeln.</p><a href="/" className="inline-block text-sm text-[#092e5d] underline">Zur LöwenAss-App</a></section></main>;
}
