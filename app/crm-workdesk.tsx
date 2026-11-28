'use client';
import {useCallback,useEffect,useRef,useState} from 'react';
import {ArrowRight,RefreshCw,UserRound,Users} from 'lucide-react';
import BrandBanner from './brand-banner';
import {Button} from '@/components/ui/button';
import {managementRequest,type QmAction} from './crm-management-api';
import {ActionEditor} from './crm-actions';
import {qmToday} from './crm-quality-model.mjs';
import {workflowDate} from './crm-workflow-model.mjs';
import TaskRepresentation from './task-representation';
import CustomerContactFollowup from './customer-contact-followup';
import CrmIncoming from './crm-incoming';
import CustomerDuplicateReviews from './crm-customer-duplicates';
import {DeadlineNotice} from './crm-case-deadline';import type {DeadlineState} from './crm-case-deadline-api';
type Task={specialist_followup_on?:string;deadline_quality?:boolean;external_deadline?:DeadlineState;deadline_escalation?:boolean;case_id?:string;step_id?:string;year?:number;received_at?:string;absence_cover?:boolean;can_represent?:boolean;can_manage_representation?:boolean;representation_id?:string|null;original_responsible_name?:string|null;original_responsible_email?:string|null;source:string;id:string;kind:string;person_key:string|null;person_name:string|null;title:string;next_action:string|null;responsible_email:string|null;responsible_name?:string|null;due_at:string|null;status:string;phase:string|null;iso_point:string|null};
type Workdesk={items:Task[];can_team:boolean;own_count:number;team_count:number};
type Scope='own'|'team';
function day(value:string|null){if(!value)return '';return new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Berlin'}).format(new Date(value));}
export default function CrmWorkdesk({role,onOpen}:{role:string;onOpen:(page:string,params?:Record<string,string>)=>void}){
 const [items,setItems]=useState<Task[]>([]),[scope,setScope]=useState<Scope>('own'),[counts,setCounts]=useState({own:0,team:0}),[canTeam,setCanTeam]=useState(role==='admin'||role==='backoffice'),[filter,setFilter]=useState('all'),[busy,setBusy]=useState(true),[error,setError]=useState(''),[edit,setEdit]=useState<QmAction|null>(null);
 const [contact,setContact]=useState<string|null>(null);
 const [incoming,setIncoming]=useState<string|null|false>(false);
 const [representation,setRepresentation]=useState<Task|null>(null),[notice,setNotice]=useState('');
 useEffect(()=>{const url=new URL(window.location.href);if(['completed','ended'].includes(url.searchParams.get('representation')||'')){setNotice(url.searchParams.get('representation')==='completed'?'Aufgabe gespeichert. Die Vertretung ist beendet.':'Die Vertretung ist beendet. Der aktuelle Aufgabenstand wird angezeigt.');url.searchParams.delete('representation');window.history.replaceState(null,'',url);}},[]);
 const request=useRef(0),today=qmToday();
 const load=useCallback(async()=>{
  const generation=++request.current;setBusy(true);
  try{
   const r=await managementRequest<Workdesk>('workdesk',{scope});
   if(generation!==request.current)return;
   setItems(r.items);setCanTeam(r.can_team);setCounts({own:r.own_count,team:r.team_count});setError('');
  }catch(e){if(generation===request.current){setItems([]);setCounts({own:0,team:0});setError((e as Error).message);}}
  finally{if(generation===request.current)setBusy(false);}
 },[scope]);
 useEffect(()=>{
  void load();const refresh=()=>void load();const visibleRefresh=()=>{if(document.visibilityState==='visible')void load();};const poll=window.setInterval(visibleRefresh,15000);document.addEventListener('visibilitychange',visibleRefresh);
  window.addEventListener('la-management-changed',refresh);window.addEventListener('la-workflow-changed',refresh);window.addEventListener('la-intake-changed',refresh);
  return()=>{window.clearInterval(poll);document.removeEventListener('visibilitychange',visibleRefresh);request.current++;window.removeEventListener('la-management-changed',refresh);window.removeEventListener('la-workflow-changed',refresh);window.removeEventListener('la-intake-changed',refresh);};
 },[load]);
 function choose(next:Scope){if(next===scope)return;request.current++;setItems([]);setError('');setBusy(true);setScope(next);}
 const selected=items.filter(i=>filter==='overdue'?Boolean(i.external_deadline?.warning==='overdue'||i.due_at&&day(i.due_at)<today):filter==='today'?(day(i.due_at)===today||day(i.external_deadline?.due_at||null)===today):filter==='deadline'?!!i.external_deadline?.warning:filter==='planning'?!['request','order'].includes(i.source)&&(!i.due_at||!i.next_action):filter==='quality'?['action','rating','iso'].includes(i.source):true);
 async function open(t:Task){
  if(t.source==='handover_customer_followup'){setContact(t.id);return;}
  if(t.source==='specialist_followup'){onOpen('customers',{case:t.id,customer:t.person_key||''});return;}
  if(t.source==='deadline'){onOpen('customers',{case:t.case_id||t.id,customer:t.person_key||''});return;}
  if(t.source==='handover'||t.source==='vp_exit'||t.source==='vp_return_legal'||t.source==='partner_exit_lead'||t.source==='handover_customer_info'){onOpen('partner-exit',{handover:t.id,exitStep:t.source==='handover_customer_info'?'customer-info':t.source==='vp_return_legal'?'plan':['handover','partner_exit_lead'].includes(t.source)?'handover':''});return;}
  if(t.source==='onboarding_todo'){onOpen('onboarding',{applicant:t.case_id||'',onboardingStep:t.step_id||''});return;}
  if(t.source==='order'){onOpen('orders',{order:t.id});return;}
  if(t.source==='request'){setIncoming(t.id);return;}
  if(t.source==='leave_plan'){onOpen('absence',{...(t.person_key?{absenceAdvisor:t.person_key}:{}),...(t.year?{absenceYear:String(t.year)}:{})});return;}
  if(t.source==='absence'){onOpen('absence',{...(t.person_key?{absenceAdvisor:t.person_key}:{}),...(t.year?{absenceYear:String(t.year)}:{})});return;}
  if(t.source==='action'){try{setEdit(await managementRequest<QmAction>('action_get',{id:t.id}));}catch(e){setError((e as Error).message);}}
  else if(t.source==='iso')onOpen('quality',{qualityView:'iso',iso:t.iso_point||''});
  else if(t.source==='rating')onOpen('quality',{qualityView:'tasks'});
  else if(t.kind==='onboarding')onOpen('onboarding',{applicant:t.id});
  else onOpen('customers',{case:t.id,customer:t.person_key||''});
 }
 return <section className="workdesk space-y-5" aria-busy={busy}><CustomerDuplicateReviews role={role} onOpenCustomer={key=>onOpen('customers',{customer:key})}/>
  {notice&&<p role="status" className="rounded-lg bg-slate-50 p-3 text-sm text-[#163a70]">{notice}</p>}
  <BrandBanner label="Arbeitskorb" title={scope==='team'?'Team-Aufgaben':'Mein Arbeitstag'}>
   <div className="flex flex-wrap gap-2">{['admin','backoffice'].includes(role)&&<Button variant="outline" size="sm" onClick={()=>setIncoming(null)}>Anliegen aufnehmen</Button>}<Button variant="outline" size="sm" disabled={busy} onClick={()=>void load()}><RefreshCw/>Aktualisieren</Button></div>
  </BrandBanner>
  <div className="view-switch flex flex-wrap gap-2" role="group" aria-label="Aufgabenauswahl">
   <Button variant={scope==='own'?'default':'outline'} aria-pressed={scope==='own'} onClick={()=>choose('own')}><UserRound/>Eigene Aufgaben <span className="ml-1 tabular-nums">({counts.own})</span></Button>
   {(canTeam||scope==='team')&&<Button variant={scope==='team'?'default':'outline'} aria-pressed={scope==='team'} onClick={()=>choose('team')}><Users/>Team-Aufgaben <span className="ml-1 tabular-nums">({counts.team})</span></Button>}
  </div>
  <div className="desk-metrics grid gap-3 sm:grid-cols-3">{[['overdue','Überfällig',items.filter(i=>i.external_deadline?.warning==='overdue'||i.due_at&&day(i.due_at)<today).length],['today','Heute fällig',items.filter(i=>day(i.due_at)===today||day(i.external_deadline?.due_at||null)===today).length],['planning','Planung ergänzen',items.filter(i=>!['request','order'].includes(i.source)&&(!i.due_at||!i.next_action)).length]].map(([key,label,n])=><button key={key} onClick={()=>setFilter(filter===key?'all':String(key))} aria-pressed={filter===key} className={'rounded-xl border bg-white p-4 text-left '+(filter===key?'border-[#163a70]':'border-slate-200')}><span className="text-xs text-slate-500">{label}</span><strong className={'mt-2 block text-2xl '+(key==='overdue'&&Number(n)>0?'text-red-800':'text-[#163a70]')}>{n}</strong></button>)}</div>
  <label className="field-label block max-w-xs">Auswahl<select className="form-select" value={filter} onChange={e=>setFilter(e.target.value)}><option value="all">Alle offenen Aufgaben</option><option value="overdue">Überfällig</option><option value="today">Heute fällig</option><option value="planning">Planung ergänzen</option><option value="deadline">Fristwarnungen</option><option value="quality">Qualität & ISO</option></select></label>
  {error&&<p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-800">{error}</p>}
  <div className="workdesk-list space-y-2">{selected.map(t=><div key={t.source+t.id} className="flex w-full flex-wrap items-center gap-2 rounded-xl border bg-white p-3 hover:border-[#163a70]"><button onClick={()=>void open(t)} className="flex min-w-0 flex-1 items-center gap-3 p-1 text-left">
   <div className="min-w-0 flex-1"><p className="text-sm text-slate-500">{t.person_name||({onboarding_todo:'Onboarding-Zwischenaufgabe',order:'Materialbestellung',request:'Kundenanliegen',leave_plan:'Urlaubsplanung',absence:'Abwesenheit',action:'QM-Maßnahme',rating:'Bewertungsprüfung',iso:'ISO-Gesprächspunkt'} as Record<string,string>)[t.source]||'Partner-Onboarding'}</p>
    <strong className="mt-1 block text-sm text-[#163a70]">{t.title}</strong>{(t.representation_id||t.absence_cover)&&<p className="mt-1 text-xs text-[#163a70]">Vertretung für {t.original_responsible_name||t.original_responsible_email}</p>}
    {(scope==='team'||t.deadline_escalation||t.deadline_quality)&&<p className="mt-1 text-xs font-medium text-[#163a70]">Zuständig: {t.responsible_name||t.responsible_email||'Noch zuordnen'}</p>}
    <p className="mt-1 text-sm text-slate-600">{t.next_action||'Nächste Aktion / Umsetzung ergänzen'}</p>{t.specialist_followup_on&&<p className="mt-1 text-sm text-[#163a70]">Spezialistenrückmeldung bis {workflowDate(t.specialist_followup_on)}</p>}{t.deadline_quality&&<p className="mt-1 text-sm text-[#163a70]">Gemeinsamer Qualitätscheck · Backoffice & Geschäftsführung</p>}{t.external_deadline&&<DeadlineNotice state={t.external_deadline} escalation={t.deadline_escalation}/>}<p className={'mt-2 text-xs '+(t.due_at&&day(t.due_at)<today?'font-semibold text-red-800':'text-slate-500')}>{t.due_at?(t.external_deadline?'Interne Wiedervorlage: ':'')+workflowDate(t.due_at):t.source==='order'?'Stand: '+workflowDate(t.received_at||''):t.source==='request'?'Eingang: '+workflowDate(t.received_at||''):['vp_exit','partner_exit_lead','handover_customer_info'].includes(t.source)?'Partner-Exit offen':'Termin ergänzen'}{t.status==='verification'?' · Wirksamkeitsprüfung erforderlich':''}</p>
   </div><ArrowRight className="size-4 shrink-0 text-slate-400"/>
  </button>{(t.can_represent||t.can_manage_representation)&&<Button size="sm" variant="outline" onClick={()=>setRepresentation(t)}>Vertretung</Button>}</div>)}</div>
  {!selected.length&&!error&&<p role="status" className="rounded-xl border bg-white p-5 text-sm text-slate-500">{busy?'Aufgaben werden geladen …':scope==='team'?'Keine offenen Team-Aufgaben in dieser Auswahl.':'Keine eigenen offenen Aufgaben in dieser Auswahl.'}</p>}

  {contact&&<CustomerContactFollowup id={contact} onClose={()=>setContact(null)} onSaved={()=>{setContact(null);setNotice('Kundenkontakt gespeichert.');void load();}}/>}
  {incoming!==false&&<CrmIncoming id={incoming} onClose={()=>setIncoming(false)} onSaved={message=>{setIncoming(false);setNotice(message);void load();}} onChat={customer=>{setIncoming(false);onOpen('messages',{customer});}}/>}
  {representation&&<TaskRepresentation source={representation.source} taskId={representation.id} onClose={()=>setRepresentation(null)} onSaved={message=>{setRepresentation(null);setNotice(message);void load();}}/>}
  {edit&&<ActionEditor value={edit} role={role} onClose={()=>setEdit(null)} onSaved={()=>{setEdit(null);void load();}}/>}
 </section>;
}
