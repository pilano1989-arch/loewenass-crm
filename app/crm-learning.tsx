'use client';
import {useCallback,useEffect,useRef,useState} from 'react';
import {ArrowLeft,ArrowRight,BookOpen,Check,ExternalLink,LoaderCircle,RefreshCw,X} from 'lucide-react';
import {toast} from 'sonner';
import {Button} from '@/components/ui/button';
import {Dialog,DialogContent,DialogDescription,DialogHeader,DialogTitle} from '@/components/ui/dialog';
import {getSupabaseClient} from './supabase';
import CrmHelpReference from './crm-help-reference';
import {CRM_COURSE_VERSION,crmCourse,learningProgress} from './crm-learning-model.mjs';

type Progress={role:string;course_version:number;completed:string[];welcome_dismissed:boolean;revision:number;updated_at:string|null};
type Lesson={id:string;group:string;title:string;page:string|null;path:string;steps:string[];practice:string};
export default function CrmLearning({role,open,onOpenChange,onNavigate}:{role:string;open:boolean;onOpenChange:(open:boolean)=>void;onNavigate:(page:string)=>boolean}) {
 const course=crmCourse(role) as Lesson[];
 const [progress,setProgress]=useState<Progress|null>(null),[selected,setSelected]=useState(''),[loading,setLoading]=useState(true),[saving,setSaving]=useState(false),[error,setError]=useState('');
 const writing=useRef(false),mounted=useRef(true);
 const request=useCallback(async(action:string,data:Record<string,unknown>={})=>{
   const client=await getSupabaseClient();
   const {data:result,error:failure}=await client.rpc('la_crm_learning_v99',{p_action:action,p_data:{course_version:CRM_COURSE_VERSION,...data}});
   if(failure)throw Error(['42501','22023','40001'].includes(failure.code)?failure.message:'Der CRM-Lernstand konnte nicht bestätigt werden. Bitte aktualisieren.');
   if(!result||result.role!==role||result.course_version!==CRM_COURSE_VERSION)throw Error('Die Rolle oder der Kursstand hat sich geändert. Bitte die Seite neu laden.');
   return result as Progress;
 },[role]);
 const load=useCallback(async()=>{setLoading(true);try{const result=await request('get');if(mounted.current){setProgress(result);setError('');setSelected(current=>current||crmCourse(role).find((m:Lesson)=>!result.completed.includes(m.id))?.id||'orientation');}}catch(e){if(mounted.current)setError((e as Error).message);}finally{if(mounted.current)setLoading(false);}},[request,role]);
 useEffect(()=>{mounted.current=true;void load();return()=>{mounted.current=false;};},[load]);
 // Reload across tabs without writing progress or touching the rest/PIN session.
 useEffect(()=>{const refresh=()=>{if(!writing.current)void load();};window.addEventListener('focus',refresh);return()=>window.removeEventListener('focus',refresh);},[load]);
 const count=learningProgress(role,progress?.completed),index=Math.max(0,course.findIndex(m=>m.id===selected)),current=course[index];
 if(!current)return null;
 const done=Boolean(progress?.completed.includes(current.id));
 async function save(completed:string[],dismissed:boolean):Promise<boolean>{
   if(!progress||writing.current)return false;writing.current=true;setSaving(true);setError('');
   try{const result=await request('save',{course_version:CRM_COURSE_VERSION,revision:progress.revision,completed,welcome_dismissed:dismissed});if(mounted.current)setProgress(result);return true;}catch(e){if(mounted.current)setError((e as Error).message);return false;}finally{writing.current=false;if(mounted.current)setSaving(false);}
 }
 async function next(){if(!progress)return;const saved=done||await save([...progress.completed,current.id],progress.welcome_dismissed);if(!saved)return;if(index<course.length-1)setSelected(course[index+1].id);else{onOpenChange(false);toast.success('Alle Abschnitte als selbst geübt vermerkt. Die praktische Freigabe erfolgt separat.');}}
 const groups=[...new Set(course.map(m=>m.group))];
 return <>
  {progress&&!loading&&!progress.welcome_dismissed&&count.done===0&&<section aria-label="CRM-Einstieg" className="mb-4 flex flex-wrap items-center gap-3 rounded-xl border border-[#ccd8e6] bg-white p-3 text-sm"><BookOpen className="size-5 text-[#163a70]"/><div className="min-w-0 flex-1"><strong className="text-[#163a70]">Neu im CRM?</strong></div><Button size="sm" variant="outline" onClick={()=>onOpenChange(true)}>Einstieg starten</Button><Button size="icon" variant="ghost" aria-label="Einstiegshinweis ausblenden" disabled={saving} onClick={()=>void save(progress.completed,true)}><X className="size-4"/></Button></section>}
  {!open&&error&&<p role="status" className="mb-3 text-sm text-slate-600">Lernstand nicht verfügbar. Bitte erneut versuchen.</p>}
  <Dialog open={open} onOpenChange={value=>{if(!saving)onOpenChange(value);}}><DialogContent className="max-h-[92dvh] overflow-y-auto sm:max-w-3xl"><DialogHeader><DialogTitle className="text-[#163a70]">CRM-Einstieg & Hilfe</DialogTitle><DialogDescription>Dein Leitfaden für {role==='admin'?'Administration':role==='backoffice'?'das Backoffice':'Vertriebspartner'}. Mit sechs Grundlagen beginnen und weitere Themen nach Bedarf öffnen.</DialogDescription></DialogHeader>
   <div className="space-y-4"><CrmHelpReference role={role}/>
    <div className="rounded-lg bg-[#f2f5f9] p-3"><div className="flex flex-wrap justify-between gap-2 text-xs text-slate-600"><span>Schnellstart: {count.quickDone} von {count.quickTotal} selbst geübt</span><span>Alle Themen: {count.done} von {count.total}</span></div><div role="progressbar" aria-label="Persönlicher CRM-Lernfortschritt" aria-valuemin={0} aria-valuemax={count.total} aria-valuenow={count.done} className="mt-2 h-1.5 overflow-hidden rounded-full bg-slate-200"><div className="h-full rounded-full bg-[#163a70]" style={{width:`${count.total?100*count.done/count.total:0}%`}}/></div></div>
    <label className="field-label">Thema auswählen<select className="form-select" value={current.id} onChange={e=>setSelected(e.target.value)} disabled={saving}>{groups.map(group=><optgroup key={group} label={group}>{course.filter(m=>m.group===group).map(m=><option key={m.id} value={m.id}>{progress?.completed.includes(m.id)?'✓ ':''}{m.title}</option>)}</optgroup>)}</select></label>
    {loading&&<p role="status" className="flex items-center gap-2 text-xs text-slate-600"><LoaderCircle className="size-4 animate-spin"/>Lernstand wird geladen …</p>}
    {error&&<div role="alert" className="space-y-2 rounded-lg bg-red-50 p-3 text-sm text-red-800"><p>{error}</p><Button variant="outline" size="sm" disabled={loading||saving} onClick={()=>void load()}><RefreshCw/>Lernstand aktualisieren</Button></div>}
    <article aria-live="polite" aria-atomic="true" className="space-y-4"><div><p className="text-xs text-slate-500">{current.group} · Thema {index+1} von {course.length}</p><h3 className="mt-1 text-lg font-semibold text-[#163a70]">{current.title}</h3><p className="mt-1 text-sm text-slate-500">{current.path}</p></div><ol className="list-decimal space-y-3 pl-5 text-sm leading-6 text-slate-700">{current.steps.map((step,i)=><li key={i} className="pl-1">{step}</li>)}</ol><div className="rounded-lg border border-[#d8e1ec] p-3"><h4 className="text-sm font-semibold text-[#163a70]">Praktisch nachvollziehen</h4><p className="mt-2 text-sm leading-6 text-slate-600">{current.practice}</p>{current.page&&<Button className="mt-3" size="sm" variant="outline" disabled={saving} onClick={()=>{if(onNavigate(current.page!))onOpenChange(false);}}><ExternalLink className="size-4"/>Bereich öffnen</Button>}</div></article>

    <div className="flex flex-wrap items-center justify-between gap-2 border-t pt-3"><Button variant="ghost" size="sm" disabled={index===0||saving} onClick={()=>setSelected(course[index-1].id)}><ArrowLeft/>Zurück</Button><div className="flex flex-wrap gap-2">{done&&<Button variant="ghost" size="sm" disabled={saving||loading} onClick={()=>progress&&void save(progress.completed.filter(id=>id!==current.id),progress.welcome_dismissed)}>Als offen markieren</Button>}<Button size="sm" variant="outline" disabled={saving||index===course.length-1} onClick={()=>setSelected(course[index+1].id)}>Überspringen<ArrowRight/></Button><Button size="sm" disabled={saving||loading||!progress} onClick={()=>void next()}>{saving?<LoaderCircle className="size-4 animate-spin"/>:<Check className="size-4"/>}{done?(index===course.length-1?'Schließen':'Weiter'):'Selbst geübt & weiter'}</Button></div></div>
    {progress?.updated_at&&<p className="text-[11px] text-slate-500">Zuletzt gespeichert: {new Intl.DateTimeFormat('de-DE',{dateStyle:'medium',timeStyle:'short',timeZone:'Europe/Berlin'}).format(new Date(progress.updated_at))} · Kursfassung {CRM_COURSE_VERSION}</p>}
   </div>
  </DialogContent></Dialog>
 </>;
}
