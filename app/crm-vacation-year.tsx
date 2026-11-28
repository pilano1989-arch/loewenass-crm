'use client';
import {useState} from 'react';
import {Button} from '@/components/ui/button';import {Input} from '@/components/ui/input';import {Textarea} from '@/components/ui/textarea';
import type {AbsenceOptions} from './crm-intake-api';
export default function VacationYear({data,busy,onAction}:{data:AbsenceOptions;busy:boolean;onAction:(action:'year_setup'|'year_submit',values:Record<string,unknown>)=>Promise<void>}){
 const b=data.year_balance,o=data.opening,current=new Date().getFullYear();
 const [start,setStart]=useState(String(o?.starts_year||current)),[carry,setCarry]=useState(o?String(o.carry_days):''),[used,setUsed]=useState(o?String(o.used_elsewhere):''),[note,setNote]=useState(o?.note||'');
 if(!b)return null;
 const due=(day:string)=>new Date(day+'T12:00:00').toLocaleDateString('de-DE');
 return <section className="space-y-3 rounded-xl border border-slate-200 bg-white p-4" aria-label="Jahresplanung Urlaub">
 <div className="flex flex-wrap items-center justify-between gap-2"><h3 className="font-semibold text-[#163a70]">Urlaubsjahr {b.year}</h3><span className="text-xs text-slate-500">35 Tage + höchstens 5 Übertrag · maximal 40</span></div>
 {b.needs_opening?<p role="status" className="rounded-lg bg-amber-50 p-3 text-sm text-amber-900">Jahresstartstand durch die Geschäftsführung bestätigen lassen.</p>:<>
 <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">{[['Budget',b.budget],['Genehmigt',b.approved_days],['Offen beantragt',b.pending_days],['Noch verplanbar',b.unplanned_days]].map(([label,n])=><div key={label} className="rounded-lg bg-slate-50 p-3"><span className="block text-xs text-slate-500">{label}</span><strong className="mt-1 block text-xl tabular-nums text-[#163a70]">{n}</strong></div>)}</div>
 <p className="text-xs leading-5 text-slate-500">Enthalten: {b.carry_days} Übertragstage{b.carry_provisional?' (Prognose aus dem Vorjahr)':''}. Zusätzlich außerhalb des CRM genommen: {b.external_used}. Bis heute berücksichtigt: {b.taken_days}. Genehmigte zukünftige Tage sind bereits reserviert.</p>
 {Number(b.must_plan_days)>0&&<p role="status" className="rounded-lg bg-amber-50 p-3 text-sm text-amber-900">Noch <strong>{b.must_plan_days} Tage verplanen</strong>, damit höchstens fünf Tage offenbleiben. Der mögliche Übertrag wird auf fünf Tage begrenzt; größere Reststände bleiben als Handlungsbedarf sichtbar.</p>}
 <p className="text-sm text-slate-600">{b.plan_state==='approved'?'Jahresplanung eingereicht · alle enthaltenen Urlaubszeiträume genehmigt':b.plan_state==='awaiting_approval'?'Jahresplanung eingereicht · Genehmigungen durch die Geschäftsführung offen':'Jahresplanung noch nicht vollständig eingereicht'}{b.submitted_at&&<span className="mt-1 block text-xs">Zuletzt eingereicht am {new Date(b.submitted_at).toLocaleDateString('de-DE')}</span>}</p>
 {b.plan_state==='not_submitted'&&<Button size="sm" disabled={busy||Number(b.must_plan_days)>0} onClick={()=>void onAction('year_submit',{year:b.year,revision:b.plan_revision||0})}>Jahresplanung einreichen</Button>}
 <p className="text-xs text-slate-500">Möglicher Übertrag nach {b.year+1}: {b.next_carry} Tage{b.next_carry_provisional?' · Prognose bis zum Jahresende':''}. Offene Anträge sind noch keine genehmigten Tage.</p>
 </>}
 {b.submission_due&&<p className="text-xs leading-5 text-slate-500">Einreichen bis {due(b.submission_due)} · Genehmigungsziel {due(b.approval_target!)} · spätestens {due(b.approval_due!)}. Änderungen an eingereichten Zeiträumen erfordern eine erneute Einreichung. Verspätete Planungen können weiter bearbeitet werden.</p>}
 {data.can_approve_vacation&&<details className="border-t pt-3"><summary className="cursor-pointer text-sm font-medium text-[#163a70]">{o?'Startstand prüfen / korrigieren':'Startstand einmalig bestätigen'}</summary><form className="mt-3 space-y-3" onSubmit={e=>{e.preventDefault();void onAction('year_setup',{year:b.year,starts_year:Number(start),carry_days:Number(carry),used_elsewhere:Number(used),note,revision:o?.revision||0});}}>
 <p className="text-sm text-slate-500">Nur außerhalb des CRM genommene Urlaubstage ergänzen.</p>
 <div className="grid gap-3 sm:grid-cols-3"><label className="field-label">Startjahr<Input type="number" min={o?.starts_year||current} max={current+1} required disabled={busy||!!o} value={start} onChange={e=>setStart(e.target.value)}/></label><label className="field-label">Übertrag im Startjahr<Input type="number" min={0} max={5} step={1} required disabled={busy} value={carry} onChange={e=>setCarry(e.target.value)}/></label><label className="field-label">Zusätzlich bereits genommen<Input type="number" min={0} max={40} step={1} required disabled={busy} value={used} onChange={e=>setUsed(e.target.value)}/></label></div>
 <label className="field-label">Grundlage / Korrekturgrund<Textarea minLength={5} maxLength={500} required disabled={busy} rows={2} value={note} onChange={e=>setNote(e.target.value)}/></label><Button size="sm" variant="outline" disabled={busy}>Startstand bestätigen</Button></form></details>}
 </section>;
}
