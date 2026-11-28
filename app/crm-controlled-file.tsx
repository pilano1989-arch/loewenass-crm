'use client';
import {useCallback,useEffect,useRef,useState} from 'react';
import {Download,Eye,Upload,Trash2} from 'lucide-react';
import {Button} from '@/components/ui/button';
import {Dialog,DialogContent,DialogHeader,DialogTitle,DialogDescription} from '@/components/ui/dialog';
import PdfPreview from './pdf-preview';
import {getSupabaseClient} from './supabase';
import {documentLibraryRequest,type ControlledFile} from './crm-document-library-api';
import type {DocumentControl} from './crm-management-api';
import {CONTROLLED_BUCKET,controlledFileDetails} from '@/lib/crm-controlled-files.mjs';
import {prepareBrowserDownload,startBrowserDownload} from '@/lib/browser-download.mjs';

export function ControlledFileButtons({file,title,onBusy}:{file:ControlledFile;title:string;onBusy?:(busy:boolean)=>void}){
 const [busy,setBusy]=useState(false),[error,setError]=useState(''),[preview,setPreview]=useState<Uint8Array|null>(null),downloads=useRef<ReturnType<typeof prepareBrowserDownload>[]>([]);
 useEffect(()=>()=>downloads.current.forEach(d=>d.dispose()),[]);
 async function open(view:boolean){setBusy(true);onBusy?.(true);setError('');try{
  const c=await getSupabaseClient(),r=await c.storage.from(CONTROLLED_BUCKET).download(file.path);if(r.error||!r.data)throw Error('Die Datei konnte nicht geladen werden. Bitte den aktuellen Freigabestand prüfen.');
  const bytes=new Uint8Array(await r.data.arrayBuffer());const digest=await crypto.subtle.digest('SHA-256',bytes),hash=Array.from(new Uint8Array(digest),b=>b.toString(16).padStart(2,'0')).join('');if(bytes.length!==file.size||hash!==file.sha256)throw Error('Die Datei stimmt nicht mit der hinterlegten Fassung überein. Bitte Admin oder Backoffice informieren.');
  if(view)setPreview(bytes);else{const blob=new Blob([bytes],{type:file.mime}) as Blob&{downloadName:string};blob.downloadName=file.filename;const ready=prepareBrowserDownload(blob);downloads.current.push(ready);startBrowserDownload(ready);}
 }catch(e){setError((e as Error).message);}finally{setBusy(false);onBusy?.(false);}}
 return <div className="space-y-2"><div className="flex flex-wrap gap-2">{file.mime==='application/pdf'&&<Button type="button" size="sm" variant="outline" disabled={busy} onClick={()=>void open(true)}><Eye/>Vorschau</Button>}<Button type="button" size="sm" variant="outline" disabled={busy} onClick={()=>void open(false)}><Download/>{file.mime==='application/pdf'?'PDF herunterladen':'PowerPoint herunterladen'}</Button></div>{error&&<p role="alert" className="text-sm text-red-800">{error}</p>}<Dialog open={Boolean(preview)} onOpenChange={o=>{if(!o)setPreview(null);}}><DialogContent className="sm:max-w-5xl"><DialogHeader><DialogTitle>{title}</DialogTitle><DialogDescription>{file.filename}</DialogDescription></DialogHeader>{preview&&<PdfPreview bytes={preview} title={title}/>}<Button type="button" variant="outline" disabled={busy} onClick={()=>void open(false)}><Download/>PDF herunterladen</Button></DialogContent></Dialog></div>;
}

export default function ControlledFilePanel({document,editable,onChanged,onBusy}:{document:DocumentControl;editable:boolean;onChanged:(document:DocumentControl)=>void;onBusy:(busy:boolean)=>void}){
 const [file,setFile]=useState<ControlledFile|null>(null),[loading,setLoading]=useState(true),[busy,setBusy]=useState(false),[error,setError]=useState(''),input=useRef<HTMLInputElement>(null);
 const load=useCallback(async()=>{setLoading(true);try{const r=await documentLibraryRequest('file_get',{document_version_id:document.id});setFile(r.file);setError('');}catch(e){setError((e as Error).message);}finally{setLoading(false);}},[document.id]);
 useEffect(()=>{void load();},[load]);
 async function upload(selected:File){setBusy(true);onBusy(true);setError('');try{
  const info=await controlledFileDetails(selected,document.document_id),c=await getSupabaseClient();
  const reserved=await documentLibraryRequest<ControlledFile>('file_reserve',{document_version_id:document.id,revision:document.revision,filename:info.filename,mime:info.mime,size:info.size,sha256:info.sha256});setFile(reserved);
  const uploaded=await c.storage.from(CONTROLLED_BUCKET).upload(reserved.path,selected,{contentType:info.mime,upsert:false});
  if(uploaded.error){const existing=await c.storage.from(CONTROLLED_BUCKET).download(reserved.path);if(existing.error||!existing.data)throw Error('Upload nicht bestätigt. Dieselbe Datei erneut auswählen oder den offenen Upload entfernen.');const actual=new Uint8Array(await existing.data.arrayBuffer());const digest=await crypto.subtle.digest('SHA-256',actual),hash=Array.from(new Uint8Array(digest),b=>b.toString(16).padStart(2,'0')).join('');if(hash!==info.sha256||actual.length!==info.size)throw Error('Am Upload-Ziel liegt eine abweichende Datei. Bitte den offenen Upload entfernen.');}
  const saved=await documentLibraryRequest<DocumentControl>('file_confirm',{document_version_id:document.id,file_id:reserved.id,sha256:info.sha256});setFile({...reserved,state:'ready'});onChanged(saved);
 }catch(e){setError((e as Error).message);}finally{setBusy(false);onBusy(false);if(input.current)input.current.value='';}}
 async function remove(){if(!file||!window.confirm('Datei dieser Entwurfsfassung entfernen?'))return;setBusy(true);onBusy(true);setError('');try{
  const removing=await documentLibraryRequest<ControlledFile>('file_cancel',{document_version_id:document.id,file_id:file.id});setFile(removing);const c=await getSupabaseClient(),r=await c.storage.from(CONTROLLED_BUCKET).remove([removing.path]);if(r.error)throw Error('Die Datei konnte noch nicht entfernt werden. Bitte erneut versuchen.');const saved=await documentLibraryRequest<DocumentControl>('file_forget',{document_version_id:document.id,file_id:file.id});setFile(null);onChanged(saved);
 }catch(e){setError((e as Error).message);}finally{setBusy(false);onBusy(false);}}
 return <section className="space-y-3 rounded-xl border bg-slate-50 p-4"><h4 className="text-sm font-semibold text-[#163a70]">Datei dieser Fassung</h4>{loading?<p role="status" className="text-xs text-slate-500">Dateizuordnung wird geladen …</p>:<>{file?<><p className="break-all text-sm">{file.filename}</p><p className="text-xs text-slate-500">{(file.size/1024/1024).toFixed(1)} MB · {file.state==='ready'?'Upload bestätigt':file.state==='removing'?'Entfernung noch abzuschließen':'Upload noch nicht bestätigt'}</p>{file.state==='ready'&&<ControlledFileButtons file={file} title={document.title} onBusy={value=>{setBusy(value);onBusy(value);}}/>}</>:<p className="text-xs text-slate-500">Noch keine Datei hinterlegt.</p>}{editable&&<div className="flex flex-wrap gap-2">{(!file||file.state==='pending')&&<Button type="button" size="sm" variant="outline" disabled={busy} onClick={()=>input.current?.click()}><Upload/>{file?'Upload wiederholen':'PDF / PowerPoint hochladen'}</Button>}{file&&<Button type="button" size="sm" variant="ghost" disabled={busy} onClick={()=>void remove()}><Trash2/>Datei entfernen</Button>}<input ref={input} type="file" accept=".pdf,.pptx,application/pdf,application/vnd.openxmlformats-officedocument.presentationml.presentation" className="sr-only" disabled={busy} onChange={e=>{const selected=e.target.files?.[0];if(selected)void upload(selected);}}/></div>}<p className="text-xs leading-5 text-slate-500">PDF oder PPTX bis 25 MB. Dateiname beginnt mit {document.document_id}. Eine geänderte freigegebene Datei erhält eine neue Fassung.</p></>}{error&&<p role="alert" className="text-sm text-red-800">{error} <button type="button" className="underline" disabled={busy} onClick={()=>void load()}>Erneut laden</button></p>}</section>;
}
