'use client';
import {createContext,useCallback,useContext,useEffect,useState,type ReactNode} from 'react';
import {Bell,ChevronRight,LoaderCircle} from 'lucide-react';
import {Button} from '@/components/ui/button';
import {Dialog,DialogContent,DialogHeader,DialogTitle,DialogDescription} from '@/components/ui/dialog';
import {documentNoticesRequest} from './customer-app-documents-api';
import {enableDocumentPush,disableDocumentPush,syncDocumentPush} from './document-push-client';
export type DocumentNotice={id:string;document_id:string;contract_id:string|null;title:string;provider:string;product_name:string;created_at:string};
const NoticeContext=createContext<{notices:DocumentNotice[];error:string;loaded:boolean;refresh:()=>Promise<void>}>({notices:[],error:'',loaded:false,refresh:async()=>{}});
export function ContractDocumentNoticeProvider({children}:{children:ReactNode}){
 const [notices,setNotices]=useState<DocumentNotice[]>([]),[error,setError]=useState(''),[loaded,setLoaded]=useState(false);
 const refresh=useCallback(async()=>{try{const list=await documentNoticesRequest<DocumentNotice[]>('list');setNotices(list);setError('');setLoaded(true);}catch(e){setError((e as Error).message);setLoaded(true);}},[]);
 useEffect(()=>{let active=true;const reload=()=>{if(active&&document.visibilityState==='visible')void refresh();};reload();void syncDocumentPush().catch(()=>{});const timer=setInterval(reload,15000);window.addEventListener('focus',reload);window.addEventListener('la-document-seen',reload);document.addEventListener('visibilitychange',reload);navigator.serviceWorker?.addEventListener('message',reload);return()=>{active=false;clearInterval(timer);window.removeEventListener('focus',reload);window.removeEventListener('la-document-seen',reload);document.removeEventListener('visibilitychange',reload);navigator.serviceWorker?.removeEventListener('message',reload);};},[refresh]);
 return <NoticeContext.Provider value={{notices,error,loaded,refresh}}>{children}</NoticeContext.Provider>;
}
export const useContractDocumentNotices=()=>useContext(NoticeContext);
export default function ContractDocumentNotifications({onOpen}:{onOpen:(contractId:string|null)=>void}){
 const {notices,error,refresh}=useContractDocumentNotices(),[open,setOpen]=useState(false),[push,setPush]=useState(false),[busy,setBusy]=useState(false),[message,setMessage]=useState('');
 useEffect(()=>{void syncDocumentPush().then(setPush).catch(()=>{});},[]);
 return <><Button type="button" size="icon" variant="outline" className="relative size-9 shrink-0 border-[#cbd8e0] text-[#163a70]" aria-label={notices.length?`${notices.length} neue Dokumente`:'Dokumenthinweise öffnen'} onClick={()=>{setOpen(true);void refresh();}}><Bell className="size-4"/>{notices.length>0&&<span className="absolute -right-1 -top-1 rounded-full bg-[#b73545] px-1.5 text-[10px] leading-5 text-white">{notices.length>99?'99+':notices.length}</span>}</Button>
 <Dialog open={open} onOpenChange={setOpen}><DialogContent className="max-h-[85dvh] overflow-y-auto sm:max-w-lg"><DialogHeader><DialogTitle>Neue Dokumente</DialogTitle><DialogDescription>Dokumente beim Vertrag oder unter Allgemeine Dokumente.</DialogDescription></DialogHeader>{error&&<p role="alert" className="text-sm text-red-800">{error}</p>}<div className="space-y-2">{notices.map(n=><button type="button" key={n.id} className="flex w-full items-center gap-3 rounded-xl border p-3 text-left" onClick={()=>{setOpen(false);onOpen(n.contract_id);}}><span className="min-w-0 flex-1"><strong className="block break-words text-sm text-[#163a70]">{n.title}</strong><span className="block text-xs text-slate-500">{n.contract_id?[n.provider,n.product_name].filter(Boolean).join(' · '):'Allgemeine Dokumente'}</span></span><ChevronRight className="size-4 shrink-0"/></button>)}{!notices.length&&!error&&<p className="text-sm text-slate-500">Keine neuen Dokumente.</p>}</div>
 <div className="space-y-2 border-t pt-4"><p className="text-sm font-medium text-[#163a70]">Hinweis auf diesem Gerät</p><p className="text-sm leading-5 text-slate-500">Handy-Push für neue Dokumente. Auf dem iPhone zuerst die App installieren.</p><Button type="button" variant="outline" disabled={busy} onClick={async()=>{setBusy(true);setMessage('');try{if(push){await disableDocumentPush();setPush(false);setMessage('Handy-Push auf diesem Gerät deaktiviert.');}else{await enableDocumentPush();setPush(true);setMessage('Handy-Push auf diesem Gerät aktiviert.');}}catch(e){setMessage((e as Error).message);}finally{setBusy(false);}}}>{busy&&<LoaderCircle className="size-4 animate-spin"/>}{push?'Handy-Push deaktivieren':'Handy-Push aktivieren'}</Button>{message&&<p role="status" className="text-sm text-slate-600">{message}</p>}</div>
 </DialogContent></Dialog></>;
}
