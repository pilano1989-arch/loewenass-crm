'use client';
import {useCallback,useEffect,useState} from 'react';
import {Plus,RefreshCw} from 'lucide-react';
import {Button} from '@/components/ui/button';
import {Input} from '@/components/ui/input';
import {Textarea} from '@/components/ui/textarea';
import {Dialog,DialogContent,DialogHeader,DialogTitle,DialogDescription} from '@/components/ui/dialog';
import {managementRequest,type Owner,type DocumentControl} from './crm-management-api';
import {getSupabaseClient} from './supabase';
import ProcessEdition from './process-edition';
import ControlledFilePanel from './crm-controlled-file';
import {qmToday} from './crm-quality-model.mjs';
import {DOCUMENT_CATEGORIES,DOCUMENT_TYPES,documentClassification,documentCategoryCode,documentTypeCode,isDocumentCodeComplete,sourceIdForDocumentCode,documentRegisterGroups} from '@/lib/crm-document-catalog.mjs';

type Source={id:string;title:string;version:string;fingerprint:string;filename?:string;controlStatus?:string;controlMessage?:string};
type RegisterItem={id:string;title:string;code:string;source?:Source;versions:DocumentControl[]};
const states:Record<string,string>={draft:'Entwurf / Prüfung offen',approved:'Freigegeben',retired:'Zurückgenommen'};

export default function CrmDocumentRegister({role}:{role:string}){
 const [rows,setRows]=useState<DocumentControl[]>([]),[sources,setSources]=useState<Source[]>([]),[edit,setEdit]=useState<DocumentControl|null>(null),[busy,setBusy]=useState(false),[error,setError]=useState(''),[loaded,setLoaded]=useState(false);
 const load=useCallback(async()=>{
  setBusy(true);
  try{
   const c=await getSupabaseClient(),{data}=await c.auth.getSession();if(!data.session)throw Error('Bitte erneut anmelden.');
   const sync=await c.rpc('la_process_register_v177',{p_action:'sync'});
   const [list,response]=await Promise.all([managementRequest<DocumentControl[]>('documents_list'),fetch('/api/crm/links',{headers:{authorization:'Bearer '+data.session.access_token},cache:'no-store'})]);
   if(!response.ok)throw Error('Beratungsvorlagen konnten nicht geladen werden.');
   const body=await response.json();if(!Array.isArray(body.documents))throw Error('Die Vorlagenübersicht ist unvollständig. Bitte erneut laden.');
   setRows(list);setSources(body.documents);setError(sync.error?'Der Abgleich der integrierten Vorlagen ist ausstehend. Bitte erneut aktualisieren.':'');setLoaded(true);
  }catch(e){setError((e as Error).message);}finally{setBusy(false);}
 },[]);
 useEffect(()=>{void load();},[load]);
 function create(source?:Source,previous?:DocumentControl){
  setEdit({id:crypto.randomUUID(),document_id:source?.id||previous?.document_id||'SO-FO_',title:source?.title||previous?.title||'',version:source?.version||'',fingerprint:source?.fingerprint||'',source_reference:source?'CRM · Ausarbeitung & Beratung':(previous?.source_reference?.startsWith('CRM-Datei:')?'':previous?.source_reference||''),responsible_email:previous?.responsible_email||'',authority:source&&['antragserfassung','maklerunterlagen'].includes(source.id)?'wk':previous?.authority||'loewen',status:'draft',approval_evidence:'',valid_from:null});
 }
 return <section className="space-y-4">
  <div className="flex flex-wrap justify-between gap-3"><div><h3 className="text-lg font-semibold text-[#163a70]">Dokumentenlenkung</h3></div><div className="flex gap-2"><Button size="sm" variant="outline" disabled={busy} onClick={()=>void load()}><RefreshCw/>Aktualisieren</Button><Button size="sm" disabled={!loaded} onClick={()=>create()}><Plus/>Dokument erfassen</Button></div></div>
  {error&&<p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-800">{error}</p>}
  {!loaded?(busy?<p role="status" className="p-4 text-sm text-slate-500">Dokumentenregister wird geladen …</p>:<p className="text-sm text-slate-500">Dokumentenregister derzeit nicht verfügbar.</p>):<DocumentRegisterView sources={sources} rows={rows} onCreate={create} onEdit={setEdit}/>}

  {edit&&<DocumentEditor value={edit} sources={sources} role={role} onClose={()=>{setEdit(null);void load();}} onSaved={()=>{setEdit(null);void load();}}/>}
 </section>;
}

export function DocumentRegisterView({sources,rows,onCreate,onEdit}:{sources:Source[];rows:DocumentControl[];onCreate:(source?:Source,previous?:DocumentControl)=>void;onEdit:(value:DocumentControl)=>void}){
 const groups=documentRegisterGroups(sources,rows);
 return <div className="space-y-5">{groups.categories.map(category=><section key={category.id} aria-labelledby={'documents-'+category.id} className="overflow-hidden rounded-xl border border-[#d6e0ec] bg-white">
  <header className="flex items-center gap-3 border-b border-[#e2e8f0] bg-[#f4f7fb] px-4 py-3"><span className="rounded-md bg-white px-2 py-1 text-sm font-semibold text-[#163a70]">{category.id}</span><h4 id={'documents-'+category.id} className="font-semibold text-[#163a70]">{category.title}</h4></header>
  <div className="divide-y divide-slate-100">{(category.id==='SO'?[...category.items,...groups.other]:category.items).map(item=><DocumentCard key={item.id} item={item} onCreate={onCreate} onEdit={onEdit}/>)}{!category.items.length&&!(category.id==='SO'&&groups.other.length)&&<p className="px-4 py-5 text-sm text-slate-500">{category.empty}</p>}{category.planned&&<p className="m-3 rounded-lg border border-dashed border-slate-200 bg-slate-50 px-3 py-3 text-sm text-slate-500">{category.planned}</p>}</div>
 </section>)}</div>;
}

function DocumentCard({item,onCreate,onEdit}:{item:RegisterItem;onCreate:(source?:Source,previous?:DocumentControl)=>void;onEdit:(value:DocumentControl)=>void}){
 const {source,versions}=item,active=versions.find(v=>v.status==='approved');
 return <article className="p-4"><div className="flex flex-wrap items-start justify-between gap-3"><div className="min-w-0"><h5 className="font-semibold text-[#163a70]">{item.title}</h5><p className="mt-1 break-all font-mono text-sm text-slate-600">{item.code}</p><p className="mt-2 text-sm text-slate-500">{source?.controlMessage||(active?'Freigegebene Fassung':'Formale Freigabeprüfung offen')}</p>{versions[0]?.process_source_key&&versions[0].status==='draft'&&<p className="mt-2 text-sm font-semibold text-[#234e87]">{versions[0].version} · Änderung zur Prüfung offen</p>}{source?.filename&&<p className="mt-1 break-all text-xs text-slate-400">Datei: {source.filename}</p>}{active&&<p className="mt-2 text-xs text-slate-500">Freigabe: {active.version} · Verantwortung: {active.responsible_email}</p>}{source&&active&&active.fingerprint!==source.fingerprint&&<p className="mt-2 text-sm text-red-800">Quelldatei geändert. Freigabe prüfen.</p>}</div>{versions[0]?.process_source_key?<Button size="sm" variant="outline" onClick={()=>onEdit(versions[0])}>Letzte Änderung ansehen</Button>:<Button size="sm" variant="outline" onClick={()=>onCreate(source,versions[0])}>Neue Fassung erfassen</Button>}</div><details className="mt-3"><summary className="cursor-pointer text-xs text-slate-500">Erfasste Fassungen ({versions.length})</summary><div className="mt-2 space-y-2">{versions.map(v=><button key={v.id} onClick={()=>onEdit(v)} className="block w-full rounded-lg border p-3 text-left text-sm">{v.version} · {states[v.status]}</button>)}{!versions.length&&<p className="text-xs text-slate-500">Noch keine dokumentierte Freigabe.</p>}</div></details></article>;
}

export function DocumentEditor({value,sources,role,onClose,onSaved}:{value:DocumentControl;sources:Source[];role:string;onClose:()=>void;onSaved:()=>void}){
 const [v,setV]=useState(value),[persisted,setPersisted]=useState(value),[fileBusy,setFileBusy]=useState(false),[savedMessage,setSavedMessage]=useState(''),[owners,setOwners]=useState<Owner[]>([]),[busy,setBusy]=useState(false),[error,setError]=useState('');
 const generated=Boolean(persisted.process_source_key);
 const locked=['approved','retired'].includes(persisted.status),classification=documentClassification(v.document_id),integrated=sources.some(s=>s.id===v.document_id);
 useEffect(()=>{void managementRequest<{owners:Owner[]}>('bootstrap').then(r=>setOwners(r.owners)).catch(()=>setError('Verantwortliche Personen konnten nicht geladen werden.'));},[]);
 function selectSource(source:Source){setV({...v,document_id:source.id,title:source.title,fingerprint:source.fingerprint,version:source.version,source_reference:'CRM · Ausarbeitung & Beratung',authority:['antragserfassung','maklerunterlagen'].includes(source.id)?'wk':'loewen'});}
 return <Dialog open onOpenChange={o=>{if(!o&&!busy&&!fileBusy)onClose();}}><DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-2xl"><DialogHeader><DialogTitle>Dokumentenfassung & Freigabe</DialogTitle><DialogDescription>Freigabe durch die zuständige Stelle bestätigen.</DialogDescription></DialogHeader><form className="space-y-3" onSubmit={async e=>{
  e.preventDefault();setBusy(true);setError('');
  try{
   if(classification.categoryId&&!generated&&!integrated&&!isDocumentCodeComplete(v.document_id))throw Error('Bitte das Kürzel mit einem Dokumentnamen vervollständigen, zum Beispiel AK-PR_Unternehmensvorstellung oder 02-FO_Vertragsbestandsaufnahme.');
   const alias=sourceIdForDocumentCode(v.document_id);if(alias&&sources.some(s=>s.id===alias))throw Error('Bitte diese vorhandene Beratungsvorlage oben auswählen, damit ihre Freigabe mit der tatsächlichen PDF verknüpft bleibt.');
   const saved=await managementRequest<DocumentControl>('document_save',v as any);setPersisted(saved);setV(saved);if(saved.status==='draft')setSavedMessage(generated?'Quellstand und Verantwortlichkeit zur Prüfung gespeichert.':integrated?'Entwurf gespeichert. Angaben prüfen und Freigabe dokumentieren.':'Entwurf gespeichert. Datei hochladen oder eine eindeutige Fundstelle hinterlegen.');else onSaved();
  }catch(e){setError((e as Error).message);}finally{setBusy(false);}
 }}>
  {generated&&<ProcessEdition id={persisted.id}/>}
  {!locked&&!generated&&<label className="field-label">Vorhandene Beratungsvorlage<select className="form-select" value={integrated?v.document_id:''} disabled={busy||fileBusy} onChange={e=>{const s=sources.find(s=>s.id===e.target.value);if(s)selectSource(s);else setV({...v,document_id:'',fingerprint:''});}}><option value="">Anderes Unternehmensdokument</option>{sources.map(s=><option key={s.id} value={s.id}>{documentClassification(s.id).code} · {s.title}</option>)}</select></label>}
  <fieldset disabled={locked||busy||fileBusy} className="space-y-3"><label className="field-label">Dokumentbereich<select className="form-select" value={classification.categoryId} disabled={generated||integrated||locked||busy||fileBusy} onChange={e=>setV({...v,document_id:documentCategoryCode(v.document_id,e.target.value)})}><option value="">Sonstige · bisheriges / eigenes Kürzel</option>{DOCUMENT_CATEGORIES.map(c=><option key={c.id} value={c.id}>{c.id} · {c.title}</option>)}</select></label>
   {classification.categoryId&&<label className="field-label">Dokumentart<select className="form-select" value={classification.type} disabled={generated||integrated||locked||busy||fileBusy} onChange={e=>setV({...v,document_id:documentTypeCode(v.document_id,e.target.value)})}>{!Object.hasOwn(DOCUMENT_TYPES,classification.type)&&<option value={classification.type}>{classification.type} · Eigene Dokumentart</option>}{Object.entries(DOCUMENT_TYPES).map(([id,label])=><option key={id} value={id}>{id} · {label}</option>)}</select></label>}
   <div className="grid gap-3 sm:grid-cols-2"><label className="field-label">Dokumentkürzel / Dokument-ID<Input required maxLength={100} readOnly={generated||integrated} value={classification.code} onChange={e=>setV({...v,document_id:e.target.value})}/><span className="text-xs font-normal text-slate-500">{integrated?'Die Zuordnung dieser Beratungsvorlage ist fest hinterlegt.':'Schema: Bereich–Art_Name, z. B. AK-PR_Unternehmensvorstellung oder AK-FO_Gespraechsleitfaden.'}</span></label><label className="field-label">Version / Fassung<Input readOnly={generated} required maxLength={80} value={v.version} onChange={e=>setV({...v,version:e.target.value})}/></label></div>
   <label className="field-label">Titel<Input readOnly={generated} required maxLength={200} value={v.title} onChange={e=>setV({...v,title:e.target.value})}/></label><label className="field-label">Fundstelle / Ablage / externer Nachweis<Input readOnly={generated} maxLength={1000} value={v.source_reference} onChange={e=>setV({...v,source_reference:e.target.value})}/><span className="text-xs font-normal text-slate-500">Bei direktem Upload wird die Dateizuordnung automatisch eingetragen. Für externe Dateien einen eindeutigen Ablageort der Fassung angeben.</span></label><label className="field-label">Dokumentenverantwortung<select className="form-select" required value={v.responsible_email} onChange={e=>setV({...v,responsible_email:e.target.value})}><option value="">Bitte wählen</option>{owners.map(p=><option key={p.email} value={p.email}>{p.name}</option>)}</select></label><label className="field-label">Zuständige Freigabestelle<select className="form-select" value={v.authority} onChange={e=>setV({...v,authority:e.target.value})}><option value="loewen">Geschäftsführung Löwen Assurance</option><option value="wk">Zuständige externe Stelle / Wohlstandskollektiv</option></select></label>
  </fieldset>
  {!integrated&&!generated&&(persisted.revision!==undefined?<><ControlledFilePanel document={persisted} editable={!locked&&!busy&&v.document_id===persisted.document_id&&v.version===persisted.version} onBusy={setFileBusy} onChanged={saved=>{setPersisted(saved);setV(current=>({...current,revision:saved.revision,fingerprint:saved.fingerprint,source_reference:saved.source_reference}));setSavedMessage('Dateizuordnung gespeichert.');}}/>{!locked&&(v.document_id!==persisted.document_id||v.version!==persisted.version)&&<p className="text-sm text-slate-500">Änderungen zuerst als Entwurf speichern.</p>}</>:<p className="rounded-lg bg-slate-50 p-3 text-sm text-slate-500">Datei-Upload nach Entwurfsspeicherung.</p>)}
  {classification.type&&<p className="text-xs text-slate-500">{classification.type} = {DOCUMENT_TYPES[classification.type as keyof typeof DOCUMENT_TYPES]||'Eigene Dokumentart'}</p>}
  <label className="field-label">Status<select className="form-select" value={v.status} disabled={busy||fileBusy||role!=='admin'||value.status==='retired'} onChange={e=>setV({...v,status:e.target.value})}>{Object.entries(states).filter(([k])=>!locked||k===value.status||k==='retired').map(([k,t])=><option key={k} value={k}>{t}</option>)}</select></label><label className="field-label">Freigabevermerk / Beleg der Freigabestelle<Textarea maxLength={3000} rows={3} disabled={busy||fileBusy} readOnly={locked} value={v.approval_evidence} onChange={e=>setV({...v,approval_evidence:e.target.value})}/></label><label className="field-label">Tatsächlich gültig ab<Input type="date" max={qmToday()} readOnly={locked} disabled={busy||fileBusy} value={v.valid_from||''} onChange={e=>setV({...v,valid_from:e.target.value||null})}/></label>{v.fingerprint&&<p className="text-sm text-slate-500">{generated?'Freigabe für den dokumentierten Quellstand.':'Freigabe für diese Dateifassung.'}</p>}{locked&&<p className="text-sm text-slate-500">{generated?'Änderungen an der Quelle erzeugen automatisch einen neuen Entwurf.':'Für geänderte Inhalte eine neue Fassung anlegen.'}</p>}{error&&<p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-800">{error}</p>}{(!locked||role==='admin'&&v.status==='retired'&&value.status==='approved')&&<Button disabled={busy||fileBusy}>{v.status==='draft'?'Entwurf speichern':'Fassung speichern'}</Button>}
  {savedMessage&&<p role="status" className="text-sm text-[#163a70]">{savedMessage}</p>}
 </form></DialogContent></Dialog>;
}
