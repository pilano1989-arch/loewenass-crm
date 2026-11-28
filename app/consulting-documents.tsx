"use client";
import {useEffect,useRef,useState} from 'react';
import {Download,FilePenLine,FileText,LoaderCircle,Upload} from 'lucide-react';
import {Button} from '@/components/ui/button';
import {Card,CardContent,CardDescription,CardHeader,CardTitle} from '@/components/ui/card';
import {Dialog,DialogContent,DialogDescription,DialogFooter,DialogHeader,DialogTitle} from '@/components/ui/dialog';
import {AlertDialog,AlertDialogAction,AlertDialogCancel,AlertDialogContent,AlertDialogDescription,AlertDialogFooter,AlertDialogHeader,AlertDialogTitle} from '@/components/ui/alert-dialog';
import {Input} from '@/components/ui/input';
import {Textarea} from '@/components/ui/textarea';
import {getSupabaseClient} from './supabase';
import {prepareConsultingPreviewDownload} from '../lib/consulting-preview-download.mjs';
import PdfPreview from './pdf-preview';

import {markCustomerDraft} from './crm-customer-drafts';
export type ConsultingDocument={documentCode?:string;categoryId?:string;documentType?:string;id:string;title:string;description:string;filename:string;pages:number;version:string;editable:boolean;available?:boolean;controlStatus?:string;controlMessage?:string;fingerprint?:string};
type Field={key:string;label:string;group:string;page:number;type:'text'|'choice';options?:string[];maxLength:number;multiline:boolean};
type Schema={id:string;title:string;pages:number;fields:Field[];guidance?:string};
type Prepared={name:string;dispose:()=>void};
type BlankFile={bytes:Uint8Array};
type Loader=(id:string,format:'blank'|'editable'|'schema')=>Promise<Response>;

export async function loadConsultingResource(id:string,format:'blank'|'editable'|'schema'){
 const client=await getSupabaseClient(),session=await client.auth.getSession();
 if(session.error||!session.data.session)throw Error('Bitte erneut anmelden.');
 const response=await fetch('/api/crm/consulting-documents/'+encodeURIComponent(id)+'?format='+format,{headers:{authorization:'Bearer '+session.data.session.access_token},cache:'no-store'});
 if(!response.ok){const body=await response.json().catch(()=>({}));throw Error(body.error||'Die Beratungsunterlage konnte nicht geladen werden.');}
 return response;
}

export default function ConsultingDocuments({documents,loadResource=loadConsultingResource,initialDocumentId,initialBytes,onSave,caseLabel='Kundenakte'}:{documents:ConsultingDocument[];loadResource?:Loader;initialDocumentId?:string;initialBytes?:Uint8Array;onSave?:(bytes:Uint8Array,filename:string)=>Promise<void>;caseLabel?:string}){
 const autoOpened=useRef(false);const lock=useRef(false),pdfRef=useRef<Prepared|null>(null);
 const revision=useRef(0);
 const [blankFiles,setBlankFiles]=useState<Record<string,BlankFile>>({}),[blankErrors,setBlankErrors]=useState<Record<string,string>>({});
 const [busy,setBusy]=useState(false),[error,setError]=useState(''),[editorOpen,setEditorOpen]=useState(false);
 const [document,setDocument]=useState<ConsultingDocument|null>(null),[schema,setSchema]=useState<Schema|null>(null),[template,setTemplate]=useState<Uint8Array|null>(null);
 const [values,setValues]=useState<Record<string,string>>({}),[group,setGroup]=useState(''),[dirty,setDirty]=useState(false);
 const [pdf,setPdf]=useState<(Prepared&{title:string;pages:number;viewUrl:string;downloadUrl:string;bytes:Uint8Array;filled:boolean;documentId:string;revision:number})|null>(null),[replace,setReplace]=useState<(()=>void)|null>(null);
 async function prepareBlank(item:ConsultingDocument){
  const response=await loadResource(item.id,'blank'),bytes=new Uint8Array(await response.arrayBuffer());
  return {bytes};
 }
 useEffect(()=>{
  let active=true;setBlankFiles({});setBlankErrors({});
  for(const item of documents.filter(item=>item.available!==false))void prepareBlank(item).then(file=>{
   if(!active)return;setBlankFiles(previous=>({...previous,[item.id]:file}));
  }).catch(()=>{if(active)setBlankErrors(previous=>({...previous,[item.id]:'PDF konnte nicht vorbereitet werden.'}));});
  return()=>{active=false;};
 },[documents,loadResource]);
 async function retryBlank(item:ConsultingDocument){
  setBlankErrors(previous=>({...previous,[item.id]:''}));
  try{const file=await prepareBlank(item);setBlankFiles(previous=>({...previous,[item.id]:file}));}
  catch{setBlankErrors(previous=>({...previous,[item.id]:'PDF konnte nicht vorbereitet werden. Bitte erneut versuchen.'}));}
 }
 useEffect(()=>()=>pdfRef.current?.dispose(),[]);
 useEffect(()=>{if(!dirty)return;const warn=(event:BeforeUnloadEvent)=>{event.preventDefault();event.returnValue='';};window.addEventListener('beforeunload',warn);return()=>window.removeEventListener('beforeunload',warn);},[dirty]);
 async function run(action:()=>Promise<void>){if(lock.current)return;lock.current=true;setBusy(true);setError('');try{await action();}catch(failure){setError(failure instanceof Error?failure.message:'Die Unterlage konnte nicht bearbeitet werden.');}finally{lock.current=false;setBusy(false);}}
 async function present(bytes:Uint8Array,item:ConsultingDocument,filled=false){
  const {consultingPdfPreview}=await import('../lib/consulting-pdf.mjs');
  const previewBytes=await consultingPdfPreview(bytes);
  const name=filled?item.filename.replace(/\.pdf$/i,'_ausgefuellt.pdf'):item.filename;
  const file=prepareConsultingPreviewDownload(bytes,previewBytes,name);
  pdfRef.current?.dispose();pdfRef.current=file;setPdf({...file,bytes:previewBytes,title:item.title,pages:item.pages,filled,documentId:item.id,revision:revision.current});
 }
 function guard(action:()=>void){if(dirty)setReplace(()=>action);else action();}
 async function open(item:ConsultingDocument){
  if(item.available===false){setError(item.controlMessage||'Diese Vorlage ist nicht freigegeben.');return;}
  if(document?.id===item.id&&schema){setEditorOpen(true);return;}
  guard(()=>{setEditorOpen(true);void run(async()=>{
   setDocument(item);setSchema(null);setTemplate(null);setDirty(false);
   const [source,structure]=await Promise.all([loadResource(item.id,'editable'),loadResource(item.id,'schema')]);
   const structureValue=await structure.json() as Schema,bytes=new Uint8Array(await source.arrayBuffer());
   const {readConsultingValues}=await import('../lib/consulting-pdf.mjs');
   const restored=await readConsultingValues(initialBytes||bytes,structureValue);
   setDocument(item);setSchema(structureValue);setTemplate(bytes);revision.current++;setValues(restored);setGroup(structureValue.fields[0]?.group||'');setDirty(false);
  });});
 }
 useEffect(()=>{if(initialDocumentId&&!autoOpened.current){const item=documents.find(d=>d.id===initialDocumentId);if(item?.editable){autoOpened.current=true;void open(item);}}},[initialDocumentId,documents]);
 async function preview(item:ConsultingDocument){const file=blankFiles[item.id];if(file)await run(()=>present(file.bytes,item));}
 async function generate(){if(!schema||!template||!document)return;await run(async()=>{
  const fontResponse=await fetch('/advice-fonts/LA-Sans.ttf',{cache:'force-cache'});if(!fontResponse.ok)throw Error('Die PDF-Schrift konnte nicht geladen werden.');
  const {fillConsultingPdf}=await import('../lib/consulting-pdf.mjs');
  const bytes=await fillConsultingPdf(template,schema,values,new Uint8Array(await fontResponse.arrayBuffer()));await present(bytes,document,true);
 });}
 function restore(file:File){if(!schema)return;guard(()=>void run(async()=>{
  if(file.size>20*1024*1024)throw Error('Bitte eine PDF mit höchstens 20 MB auswählen.');
  const {readConsultingValues}=await import('../lib/consulting-pdf.mjs');const restored=await readConsultingValues(new Uint8Array(await file.arrayBuffer()),schema);revision.current++;setValues(restored);setDirty(true);
 }));}
 function downloadRequested(){if(pdf?.filled&&pdf.documentId===document?.id&&pdf.revision===revision.current)setDirty(false);}
 async function saveToCase(){if(!schema||!template||!document||!onSave)return;await run(async()=>{const r=await fetch('/advice-fonts/LA-Sans.ttf');if(!r.ok)throw Error('Schrift konnte nicht geladen werden.');const {fillConsultingPdf}=await import('../lib/consulting-pdf.mjs');await onSave(await fillConsultingPdf(template,schema,values,new Uint8Array(await r.arrayBuffer())),document.filename);setDirty(false);});}
 useEffect(()=>{if(!onSave)return;const key='pdf:'+initialDocumentId;markCustomerDraft(key,dirty);return()=>markCustomerDraft(key,false);},[onSave,initialDocumentId,dirty]);
 const fields=schema?[...new Map(schema.fields.map(item=>[item.key,item])).values()]:[],groups=[...new Set(fields.map(item=>item.group))],groupIndex=groups.indexOf(group);
 return <>
  {!initialDocumentId&&<Card className="border-[#dfe8ed] shadow-[0_6px_24px_rgba(18,59,105,.04)]"><CardHeader><CardTitle className="flex items-center gap-2 text-[#092e5d]"><FileText className="size-5 text-[#2c4b73]"/>Beratungsunterlagen</CardTitle><CardDescription>PDF ansehen, ausfüllen und herunterladen.</CardDescription></CardHeader><CardContent className="space-y-3">
   {documents.length===0&&<p className="text-sm text-slate-600">Für diesen Bereich sind noch keine Beratungsunterlagen hinterlegt.</p>}
   {documents.map(item=><article key={item.id} aria-label={item.title} className="flex flex-col justify-between gap-4 rounded-xl border border-[#e1e9ed] p-4 lg:flex-row lg:items-center"><div><h4 className="font-semibold text-[#173b64]">{item.title}</h4>{item.documentCode&&<p className="mt-1 break-all font-mono text-sm text-slate-500">{item.documentCode}</p>}<p className="mt-1 max-w-2xl text-sm leading-6 text-[#718195]">{item.description}</p><p className="mt-2 text-xs text-[#82909d]">{item.pages} {item.pages===1?'Seite':'Seiten'} · {item.version}</p>{item.controlMessage&&<p className={"mt-2 text-xs "+(item.available===false?"text-red-800":"text-slate-500")}>{item.controlMessage}</p>}{blankErrors[item.id]&&<p role="alert" className="mt-2 text-sm text-red-800">{blankErrors[item.id]} <button type="button" className="underline" onClick={()=>void retryBlank(item)}>Erneut laden</button></p>}</div><div className="flex shrink-0 flex-wrap gap-2"><Button variant="outline" disabled={busy||item.available===false||!blankFiles[item.id]} onClick={()=>void preview(item)}><FileText/>Vorschau</Button>{item.editable&&<Button disabled={busy||item.available===false} onClick={()=>void open(item)}><FilePenLine/>Online ausfüllen</Button>}</div></article>)}
   {error&&!editorOpen&&<p role="alert" className="rounded-xl bg-red-50 p-3 text-sm text-red-800">{error}</p>}
  </CardContent></Card>}
  <Dialog open={editorOpen} onOpenChange={open=>{if(!busy)setEditorOpen(open);}}><DialogContent className="max-h-[92dvh] overflow-y-auto sm:max-w-4xl"><DialogHeader><DialogTitle>{document?.title||'Beratungsunterlage'} · online ausfüllen</DialogTitle><DialogDescription>Angaben ergänzen und prüfen. {onSave?'Mit „In '+caseLabel+' speichern“ wird die ausgefüllte Fassung direkt in dieser Akte abgelegt.':'Zum Aufbewahren die ausgefüllte PDF herunterladen und im passenden Kundenvorgang ablegen.'} Die Vorlage bleibt unverändert.</DialogDescription></DialogHeader>
   {busy&&!schema?<p role="status" className="flex items-center gap-2 py-10 text-sm"><LoaderCircle className="size-4 animate-spin"/>Vorlage wird geladen …</p>:schema&&<div className="space-y-5">
    {schema.guidance&&<p className="rounded-xl bg-[#eef3f9] p-4 text-sm leading-6 text-[#294259]">{schema.guidance}</p>}
    <div className="flex flex-wrap items-end justify-between gap-3 rounded-xl bg-[#eef3f9] p-4"><label className="field-label min-w-64 flex-1">Bereich auswählen<select className="form-select" disabled={busy} value={group} onChange={event=>setGroup(event.target.value)}>{groups.map(name=><option key={name}>{name}</option>)}</select></label><Button asChild variant="outline" disabled={busy}><label className="cursor-pointer"><Upload/>Gespeicherte PDF laden<input type="file" accept="application/pdf,.pdf" className="sr-only" disabled={busy} onChange={event=>{const file=event.target.files?.[0];event.target.value='';if(file)restore(file);}}/></label></Button></div>
    <fieldset disabled={busy} className={"grid gap-4 rounded-xl border border-[#dfe8ed] p-4 "+(schema.id==='beduerfnispyramide'?'sm:grid-cols-3':'sm:grid-cols-2')}><legend className="px-2 text-sm font-semibold text-[#2c4b73]">{group}</legend>{fields.filter(item=>item.group===group).map(item=><label key={item.key} className={'field-label '+(item.multiline?'sm:col-span-2':'')}>{item.label}{item.type==='choice'?<select className="form-select" value={values[item.key]||item.options?.[0]} onChange={event=>{revision.current++;setValues(previous=>({...previous,[item.key]:event.target.value}));setDirty(true);}}>{item.options?.map(option=><option key={option}>{option}</option>)}</select>:item.multiline?<Textarea rows={3} maxLength={item.maxLength} value={values[item.key]||''} onChange={event=>{revision.current++;setValues(previous=>({...previous,[item.key]:event.target.value}));setDirty(true);}}/>:<Input maxLength={item.maxLength} value={values[item.key]||''} onChange={event=>{revision.current++;setValues(previous=>({...previous,[item.key]:event.target.value}));setDirty(true);}}/>}</label>)}</fieldset>
    <div className="flex flex-wrap items-center justify-between gap-2"><p className="text-xs text-[#718195]">Bereich {groupIndex+1} von {groups.length} · {dirty?'Angaben noch nicht als PDF gesichert.':'Vorlage geöffnet.'}</p><div className="flex gap-2"><Button variant="outline" size="sm" disabled={busy||groupIndex<=0} onClick={()=>setGroup(groups[groupIndex-1])}>Vorheriger Bereich</Button><Button variant="outline" size="sm" disabled={busy||groupIndex>=groups.length-1} onClick={()=>setGroup(groups[groupIndex+1])}>Nächster Bereich</Button></div></div>
    {error&&<p role="alert" className="rounded-xl bg-red-50 p-3 text-sm text-red-800">{error}</p>}
    <DialogFooter><Button variant="outline" disabled={busy} onClick={()=>setEditorOpen(false)}>Schließen</Button>{onSave&&<Button disabled={busy} onClick={()=>void saveToCase()}>In {caseLabel} speichern</Button>}<Button variant={onSave?"outline":"default"} disabled={busy} onClick={()=>void generate()}>{busy?<LoaderCircle className="animate-spin"/>:<FileText/>}Ausgefüllte PDF erstellen</Button></DialogFooter>
   </div>}{error&&!schema&&<p role="alert" className="text-sm text-red-800">{error}</p>}
  </DialogContent></Dialog>
  <Dialog open={Boolean(pdf)} onOpenChange={open=>{if(!open){setPdf(null);pdfRef.current?.dispose();pdfRef.current=null;}}}><DialogContent className="sm:max-w-5xl"><DialogHeader><DialogTitle>{pdf?.title} · PDF</DialogTitle><DialogDescription>{pdf?.pages} {pdf?.pages===1?'Seite':'Seiten'} · {pdf?.name}</DialogDescription></DialogHeader>{pdf&&<><PdfPreview bytes={pdf.bytes} title={pdf.title}/>{error&&<p role="alert" className="text-sm text-red-800">{error}</p>}<DialogFooter><Button variant="outline" asChild><a href={pdf.viewUrl} target="_blank" rel="noopener noreferrer">In neuem Tab öffnen / drucken</a></Button><Button asChild><a href={pdf.downloadUrl} download={pdf.name} rel="noopener" onClick={downloadRequested}><Download/>PDF herunterladen</a></Button></DialogFooter></>}</DialogContent></Dialog>
  <AlertDialog open={Boolean(replace)} onOpenChange={open=>{if(!open)setReplace(null);}}><AlertDialogContent><AlertDialogHeader><AlertDialogTitle>Ungesicherte Angaben ersetzen?</AlertDialogTitle><AlertDialogDescription>Die bisherigen Angaben wurden noch nicht als PDF heruntergeladen.</AlertDialogDescription></AlertDialogHeader><AlertDialogFooter><AlertDialogCancel>Zurück</AlertDialogCancel><AlertDialogAction onClick={()=>{const action=replace;setReplace(null);action?.();}}>Ersetzen</AlertDialogAction></AlertDialogFooter></AlertDialogContent></AlertDialog>
 </>;
}
