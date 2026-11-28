'use client';
import {Textarea} from '@/components/ui/textarea';import type {QmAction} from './crm-management-api';import {workflowDate} from './crm-workflow-model.mjs';
export const deadlineReviewStates:Record<string,string>={open:'Prüfung offen',working:'In Klärung',verification:'Nachprüfung offen',closed:'Prüfung abgeschlossen'};
export function DeadlineReviewFields({value,onChange,onOpenCase}:{value:QmAction;onChange:(next:QmAction)=>void;onOpenCase?:()=>boolean}){
 if(!value.deadline_detected_at)return null;
 return <section className="space-y-3 rounded-xl border border-[#d1dbe8] bg-[#f7f9fc] p-4"><p className="text-sm text-[#163a70]">Automatischer Prüfauftrag zur Fristüberschreitung.</p>
 <a className="inline-block text-sm text-[#163a70] underline" href={'/crm/partner?page=customers&case='+value.case_id} onClick={e=>{if(onOpenCase&&!onOpenCase())e.preventDefault();}}>Zugehörigen Kundenvorgang öffnen</a>
 <details><summary className="cursor-pointer text-sm text-slate-600">Erkannte Fristen ({value.deadline_occurrences?.length||0})</summary>{value.deadline_occurrences?.map((o,i)=><p key={i} className="mt-2 whitespace-pre-wrap border-t pt-2 text-sm text-slate-600"><strong>{workflowDate(o.due_at)}</strong><span className="block">Quelle: {o.source}</span><span className="block">Automatisch erkannt: {workflowDate(o.detected_at)}</span></p>)}</details>
 <label className="field-label text-sm">Ergebnis der Prüfung<select className="form-select" value={value.deadline_review_result||''} onChange={e=>onChange({...value,deadline_review_result:e.target.value})}><option value="">Noch offen</option><option value="missed">Frist tatsächlich versäumt</option><option value="not_missed">Kein tatsächliches Fristversäumnis</option></select></label>
 <label className="field-label text-sm">Kundenfolgen und Bewertung<Textarea rows={3} maxLength={2000} value={value.deadline_customer_effects||''} onChange={e=>onChange({...value,deadline_customer_effects:e.target.value})}/></label>
 <p className="text-sm text-slate-500">Prüfergebnis und Nachweis ergänzen.</p></section>;
}
