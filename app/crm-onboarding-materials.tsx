'use client';
import {useCallback,useEffect,useState} from 'react';
import {RefreshCw,ExternalLink,Copy} from 'lucide-react';
import {Button} from '@/components/ui/button';
import type {AppProfile} from './auth-gate';
import {documentLibraryRequest,type LibraryMaterial} from './crm-document-library-api';
import {ControlledFileButtons} from './crm-controlled-file';
import {materialLink} from '@/lib/crm-controlled-files.mjs';

export default function OnboardingMaterials({profile}:{profile:AppProfile}){
 const staff=['admin','backoffice'].includes(profile.role),[rows,setRows]=useState<LibraryMaterial[]>([]),[busy,setBusy]=useState(true),[error,setError]=useState('');
 const load=useCallback(async()=>{setBusy(true);try{setRows(await documentLibraryRequest<LibraryMaterial[]>('list'));setError('');}catch(e){setError((e as Error).message);}finally{setBusy(false);}},[]);
 useEffect(()=>{void load();const refresh=()=>void load();window.addEventListener('focus',refresh);window.addEventListener('la-management-changed',refresh);return()=>{window.removeEventListener('focus',refresh);window.removeEventListener('la-management-changed',refresh);};},[load]);
 return <section className="space-y-4"><div className="flex flex-wrap items-start justify-between gap-3"><div><h2 className="text-2xl font-semibold text-[#163a70]">Akquise & Gesprächsführung</h2></div><div className="flex flex-wrap gap-2"><Button size="sm" variant="outline" disabled={busy} onClick={()=>void load()}><RefreshCw/>Aktualisieren</Button>{staff&&<Button size="sm" variant="ghost" asChild><a href="/crm?page=configuration&configurationView=documents">Vorlagen in der Verwaltung pflegen</a></Button>}</div></div>{error&&<p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-800">{error}</p>}{busy&&!rows.length?<p role="status" className="p-4 text-sm text-slate-500">Unterlagen werden geladen …</p>:error&&!rows.length?null:<OnboardingMaterialsView rows={rows}/>}</section>;
}
export function OnboardingMaterialsView({rows}:{rows:LibraryMaterial[]}){
 return <div className="space-y-3">{rows.length?rows.map(item=><article key={item.id} className="space-y-3 rounded-xl border bg-white p-4"><div><h3 className="font-semibold text-[#163a70]">{item.title}</h3><p className="mt-1 break-all font-mono text-sm text-slate-500">{item.document_id}</p><p className="mt-2 text-xs text-slate-500">Fassung {item.version} · gültig ab {new Intl.DateTimeFormat('de-DE',{dateStyle:'medium',timeZone:'UTC'}).format(new Date(item.valid_from+'T00:00:00Z'))}</p></div>{item.file?<><p className="break-all text-sm text-slate-500">{item.file.filename}</p><ControlledFileButtons file={item.file} title={item.title}/></>:<ExternalMaterial reference={item.source_reference}/>}</article>):<p className="rounded-xl border bg-white p-5 text-sm text-slate-500">Noch keine freigegebenen Unterlagen.</p>}</div>;
}
function ExternalMaterial({reference}:{reference:string}){
 const [message,setMessage]=useState(''),href=materialLink(reference);
 return <div className="space-y-2">{href?<Button size="sm" variant="outline" asChild><a href={href} target="_blank" rel="noopener noreferrer" referrerPolicy="no-referrer"><ExternalLink/>Unterlage öffnen</a></Button>:<><p className="break-all text-xs text-slate-500">Ablageort: {reference||'Bitte bei Admin oder Backoffice erfragen.'}</p>{reference&&<Button type="button" size="sm" variant="outline" onClick={async()=>{try{await navigator.clipboard.writeText(reference);setMessage('Ablageort kopiert.');}catch{setMessage('Bitte den angezeigten Ablageort markieren und kopieren.');}}}><Copy/>Ablageort kopieren</Button>}</>}{message&&<p role="status" className="text-sm text-slate-500">{message}</p>}</div>;
}
