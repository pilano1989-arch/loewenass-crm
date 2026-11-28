"use client";
import {useCallback,useEffect,useRef,useState} from 'react';
import {Button} from '@/components/ui/button';
import {Dialog,DialogContent,DialogDescription,DialogHeader,DialogTitle} from '@/components/ui/dialog';
import {Textarea} from '@/components/ui/textarea';
import {Input} from '@/components/ui/input';
import {offboarding,offboardingMessage,savePackage} from './offboarding-client';
import {berlinDay,oneYearAfter,reviewDate} from '../supabase/functions/customer-offboarding/report.mjs';
import {toast} from 'sonner';
import {DeletionDocumentation} from './deletion-documentation';

type Bundle={retentionNoticeVersion:number|null;close_requested_at:string|null;close_due_at:string|null;close_state:string|null;close_error:string|null;close_notice_mail_at:string|null;id:string;state:string;formatVersion:number;expires_at:string;document_count:number;previewed_at:string|null;released_at:string|null;customer_name:string;customer_email:string;advisor_email:string;customer_mail_at:string|null;advisor_mail_at:string|null;closure_mail_at:string|null;retention_note:string|null;retention_review_at:string|null;error_code:string|null;downloaded_at:string|null};
type Survey={request:{status:string;request_type:string;deletion_due_at:string};bundle:Bundle|null;mailConfigured:boolean;sourceError:string|null;cleanupLastSuccess:string|null;closureLastSuccess:string|null;source:{hash:string}|null};
type Review={sections:{title:string;items:{title:string;fields:{label:string;value:string}[]}[]}[];documents:{name:string}[];customerName:string;customerEmail:string;advisorEmail:string;scope:string;bundleHash:string};
const date=(v:string|null)=>v?new Date(v).toLocaleString('de-DE',{timeZone:'Europe/Berlin'}):'Noch offen';
export default function OffboardingManagement({requestId,onClose,onChanged}:{requestId:string;onClose:()=>void;onChanged:()=>void}){
 const [view,setView]=useState<Survey|null>(null),[review,setReview]=useState<Review|null>(null),[error,setError]=useState(''),[busy,setBusy]=useState(false);
 const [confirmed,setConfirmed]=useState(false),[closeConfirmed,setCloseConfirmed]=useState(false);
 const [retention,setRetention]=useState(''),[due,setDue]=useState(()=>oneYearAfter(berlinDay()));
 const started=useRef(false);
 const load=useCallback(async()=>{const v:Survey=await offboarding('survey',{requestId});setView(v);if(v.bundle?.retention_note)setRetention(v.bundle.retention_note);if(v.bundle?.retention_review_at)setDue(v.bundle.retention_review_at.slice(0,10));return v;},[requestId]);
 const openReview=async(b:Bundle)=>{const r:Review=await offboarding('review',{bundleId:b.id});setReview(r);setConfirmed(false);};
 const initialize=async()=>{setBusy(true);setError('');try{let v=await load();if(v.source&&(!v.bundle||['failed','expired'].includes(v.bundle.state))){await offboarding('prepare',{requestId,sourceHash:v.source.hash});v=await load();}if(v.bundle?.state==='draft'&&v.bundle.formatVersion===56)await openReview(v.bundle);}catch(e){setError((e as Error).message);}finally{setBusy(false);}};
 useEffect(()=>{if(!started.current){started.current=true;void initialize();}},[]); // A single preparation per user-opened dialog.
 useEffect(()=>{if(!view?.bundle?.close_requested_at)return;const timer=setInterval(()=>{void load().catch(()=>{});},15000);return()=>clearInterval(timer);},[view?.bundle?.close_requested_at,load]);
 const act=async(action:string,values:Record<string,unknown>={})=>{setBusy(true);setError('');try{await offboarding(action,{requestId,bundleId:view?.bundle?.id,...values});toast.success(action==='release'?'Versandstatus aktualisiert.':action==='schedule_close'?'Zugangsende beauftragt. Der Kunde erhält die Fristinformation.':action==='close'?'Versandstatus aktualisiert.':'Gespeichert.');await load();onChanged();}catch(e){setError((e as Error).message);await load().catch(()=>{});}finally{setBusy(false);}};
 const rebuild=async()=>{setBusy(true);setError('');try{await offboarding('discard',{bundleId:view?.bundle?.id});const v=await load();if(!v.source)throw Error('Die Unterlagen sind noch nicht verfügbar. Bitte neu laden.');await offboarding('prepare',{requestId,sourceHash:v.source.hash});const next=await load();if(next.bundle)await openReview(next.bundle);}catch(e){setError((e as Error).message);}finally{setBusy(false);}};
 const download=async()=>{setBusy(true);try{savePackage(await offboarding('preview',{bundleId:view?.bundle?.id}));}catch(e){setError((e as Error).message);}finally{setBusy(false);}};
 const b=view?.bundle;const healthy=Boolean(view?.cleanupLastSuccess&&Date.now()-Date.parse(view.cleanupLastSuccess)<3*3600000);
 const canSchedule=Boolean(b?.released_at&&b.state==='released'&&b.customer_mail_at&&b.advisor_mail_at);
 const closureHealthy=Boolean(view?.closureLastSuccess&&Date.now()-Date.parse(view.closureLastSuccess)<10*60000);
 const dateError=due&&!reviewDate(due)?'Termin: ab morgen bis einschließlich '+oneYearAfter(berlinDay()).split('-').reverse().join('.')+'.':'';
 return <Dialog open onOpenChange={open=>{if(!open&&!busy)onClose();}}><DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-3xl"><DialogHeader><DialogTitle>Unterlagen prüfen & versenden</DialogTitle><DialogDescription>Unterlagenpaket prüfen und Versand bestätigen.</DialogDescription></DialogHeader>
 {error&&<p role="alert" className="rounded-xl bg-red-50 p-3 text-sm text-red-800">{error}</p>}
 {busy&&!review&&!b&&<p role="status">Ihre lesbaren Unterlagen werden vorbereitet …</p>}
 {view?.sourceError&&<p role="alert">{offboardingMessage(view.sourceError)}</p>}
 {view&&<div className="space-y-5 text-sm">
 {!view.mailConfigured&&<p className="rounded-xl bg-amber-50 p-3">Versand derzeit nicht verfügbar.</p>}
 {!healthy&&<p className="rounded-xl bg-amber-50 p-3">Exportprüfung offen. Versand gesperrt.</p>}
 {b?.state==='building'&&<p>Paket wird erstellt.</p>}
 {b?.state==='draft'&&b.formatVersion!==56&&<div className="space-y-3 rounded-xl bg-[#eef3f9] p-4"><p>Aktuelle Paketfassung erstellen.</p><Button disabled={busy} onClick={()=>void rebuild()}>Lesbare Fassung erstellen</Button></div>}
 {review&&b?.state==='draft'&&<>
 <div className="rounded-xl bg-[#f0f6f8] p-4"><strong className="text-base text-[#092e5d]">{review.customerName}</strong><p>{review.scope==='app_only'?'Nur App-Zugang beenden · Maklermandat bleibt bestehen':'App-Zugang und Maklermandat beenden'}</p><p className="mt-3">Unterlagen an: <strong>{review.customerEmail}</strong></p><p>Statusmail an Beratung: {review.advisorEmail}</p></div>
 <section><h3 className="mb-2 font-bold text-[#092e5d]">Inhalt der Unterlagen</h3><p className="mb-3 text-sm text-slate-600">Fertiges Paket vor dem Versand prüfen.</p>
 <div className="space-y-2">{review.sections.map((section,i)=><details key={i} className="rounded-xl border border-slate-200 p-3"><summary className="cursor-pointer font-semibold text-[#173b64]">{section.title}{section.items.length>1?` (${section.items.length})`:''}</summary><div className="mt-3 space-y-4">{!section.items.length&&<p className="text-slate-500">Keine Einträge</p>}{section.items.map((item,j)=><div key={j}>{item.title&&<p className="mb-2 font-semibold">{item.title}</p>}<dl className="space-y-2">{item.fields.map((f,k)=><div key={k} className="grid gap-1 sm:grid-cols-[170px_1fr]"><dt className="text-slate-500">{f.label}</dt><dd className="whitespace-pre-wrap break-words">{f.value}</dd></div>)}</dl></div>)}</div></details>)}</div></section>
 <details className="rounded-xl border p-3"><summary className="cursor-pointer font-semibold">Originaldokumente ({review.documents.length})</summary><ul className="mt-2 space-y-1">{review.documents.map(d=><li key={d.name}>{d.name.replace(/^Dokumente\//,'')}</li>)}</ul>{!review.documents.length&&<p className="mt-2">Keine Originaldokumente hinterlegt.</p>}<Button variant="outline" disabled={busy} className="mt-3" onClick={()=>void download()}>Gesamtes Paket herunterladen</Button><Button variant="outline" disabled={busy} className="ml-2 mt-3" onClick={()=>void rebuild()}>Paket neu erstellen</Button></details>
 </>}
 {b&&['draft','releasing'].includes(b.state)&&(review||b.state==='releasing')&&<div className="space-y-3 rounded-xl border border-[#c2d2e6] p-4">
 <h3 className="font-bold text-[#092e5d]">Einmal bestätigen</h3>
 <label className="block">Aufbewahrung / nächster Löschschritt<Textarea value={retention} onChange={e=>setRetention(e.target.value)} minLength={10} maxLength={3000} rows={4} placeholder="Welche Daten und Dokumente bleiben gespeichert, wofür und auf welcher Grundlage? Bis wann oder nach welchem Kriterium? Was wird als Nächstes gelöscht oder geprüft?" disabled={Boolean(b.released_at)}/></label>
 <p className="text-sm text-slate-600">Kundentext in Sie-Form, ohne interne oder fremde Angaben.</p>
 {!b.released_at&&<details className="rounded-lg bg-slate-50 p-3 text-xs"><summary className="cursor-pointer font-semibold">Formulierungshilfe</summary><p className="mt-2">Wir bewahren [Daten und Unterlagen] für [konkreter Zweck] auf Grundlage von [geprüfte Rechtsgrundlage] bis [Datum oder nachvollziehbares Endkriterium] auf. Als Nächstes werden wir [konkrete Prüfung oder Löschung] bis [Termin] durchführen und Sie über das Ergebnis informieren.</p><p className="mt-2">Platzhalter vollständig ersetzen.</p></details>}
 <div className="flex flex-wrap items-end gap-2"><label className="block grow">Nächster Prüftermin<Input type="date" value={due} min={new Date(Date.now()+86400000).toLocaleDateString('en-CA',{timeZone:'Europe/Berlin'})} max={oneYearAfter(berlinDay())} onChange={e=>setDue(e.target.value)} disabled={Boolean(b.released_at)}/></label><Button variant="outline" disabled={Boolean(b.released_at)} onClick={()=>setDue(oneYearAfter(berlinDay()))}>In einem Jahr</Button></div>
 <p className="text-sm text-slate-600">Wiedervorlage zur Prüfung, kein Löschdatum.</p>
 {dateError&&<p className="text-red-800">{dateError}</p>}
 <label className="flex items-start gap-2"><input className="mt-1" type="checkbox" checked={confirmed} onChange={e=>setConfirmed(e.target.checked)}/><span>Umfang, Unterlagen, Empfänger und Aufbewahrungsinformation geprüft. Versand an Kunde und Berater freigeben.</span></label>
 <Button disabled={busy||!view.mailConfigured||!healthy||!confirmed||retention.trim().length<10||Boolean(dateError)||!due} onClick={()=>void act('release',{confirmContents:true,confirmRecipient:true,confirmCustomerNotice:true,retentionNote:retention,retentionReviewAt:due})}>{b.state==='releasing'?'Offenen Versand fortsetzen':'Bestätigen & E-Mails senden'}</Button>
 </div>}
 {b?.released_at&&<div className="space-y-2 rounded-xl bg-[#eef3f9] p-4"><strong>Versand und Abschluss</strong><p>Kundenmail angenommen: {date(b.customer_mail_at)}</p><p>Beratermail angenommen: {date(b.advisor_mail_at)}</p><p>Unterlagen abrufbar bis: {date(b.expires_at)}</p><p className="text-sm text-slate-500">Posteingang separat prüfen.</p><p className="pt-2">{b.retentionNoticeVersion===58?'Kundeninformation zur Aufbewahrung':'Bisheriger interner Aufbewahrungsvermerk (nicht nachträglich versandt)'}<br/>Wiedervorlage: {date(b.retention_review_at)}<br/>{b.retention_note}</p>
 {view.request.status==='completed'?<p className="font-semibold">App-Zugang deaktiviert · Löschprüfung offen.</p>:b.close_requested_at?<div role="status" className="space-y-2 pt-2"><p className="font-semibold">{b.close_notice_mail_at?'Zugangsende beauftragt für '+date(b.close_due_at)+' Uhr':'Zugangsende beauftragt · Fristinformation an den Kunden wird versandt'}</p><p>{b.close_notice_mail_at?'Die Sperrung erfolgt automatisch ab diesem Termin. Du musst den Vorgang nicht erneut bestätigen.':'Die 24-Stunden-Frist beginnt erst, wenn die Fristinformation vom Versanddienst angenommen wurde. Bis dahin bleibt der Zugang aktiv.'}</p></div>:<><p>Zugangssperre frühestens 24 Stunden nach dem E-Mailversand.</p><label className="flex gap-2"><input type="checkbox" checked={closeConfirmed} onChange={e=>setCloseConfirmed(e.target.checked)}/>Automatisches Zugangsende nach der 24-Stunden-Frist beauftragen.</label></>}
 {b.close_notice_mail_at&&<p>Fristinformation an Kunde angenommen: {date(b.close_notice_mail_at)}</p>}
 {b.closure_mail_at&&<p>Berater-Abschlussmail angenommen: {date(b.closure_mail_at)}</p>}
 {b.close_state==='blocked'&&!b.closure_mail_at&&<p role="alert" className="rounded-lg bg-amber-50 p-3">Der automatische Abschluss benötigt Klärung. {view.request.status==='completed'?'Der Zugang ist bereits gesperrt; die Berater-Abschlussmail ist noch offen.':'Der Zugang wurde nicht gesperrt.'} {offboardingMessage(b.close_error||'closure_processing_failed')} Eine interne Mitteilung wurde angelegt.</p>}
 {b.close_error&&b.close_state!=='blocked'&&<p className="text-amber-800">Ein weiterer Versuch ist eingeplant. {offboardingMessage(b.close_error)}</p>}
 {!closureHealthy&&!b.closure_mail_at&&<p role="alert" className="text-amber-800">Hintergrunddienst nicht bestätigt. Neue Aufträge gesperrt.</p>}
 {!b.close_requested_at&&view.request.status!=='completed'&&<Button disabled={busy||!view.mailConfigured||!closureHealthy||!canSchedule||!closeConfirmed} onClick={()=>void act('schedule_close',{confirmClosure:true})}>Zugangsende beauftragen</Button>}
 {view.request.status==='completed'&&!b.closure_mail_at&&(!b.close_state||b.close_state==='blocked')&&<Button disabled={busy||!view.mailConfigured} onClick={()=>void act('close',{confirmClosure:true})}>Offene Berater-Abschlussmail senden</Button>}
 </div>}
 {b?.error_code&&<p role="alert" className="text-red-800">{offboardingMessage(b.error_code)}</p>}
 <div className="flex flex-wrap gap-2"><Button variant="outline" disabled={busy} onClick={()=>void initialize()}>Status aktualisieren</Button><DeletionDocumentation requestId={requestId}/></div>
 </div>}
 </DialogContent></Dialog>;
}
