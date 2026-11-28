'use client';
import {useState} from 'react';import {CalendarDays,FileText} from 'lucide-react';
import {Button} from '@/components/ui/button';import {Input} from '@/components/ui/input';
import {WorkflowFiles} from './crm-workflow-files';import {ProcessDocument} from './crm-process-documents';
import {defaultWorkflowClient,type ClientProvider,type PhaseDefinition,type WorkflowFile,type WorkflowStep} from './crm-workflow-api';import {documentFor,measureState,measureStatuses} from './crm-customer-model.mjs';
import {measureFiles,measureGroups,measureResolved} from './crm-measures-model.mjs';
import {validateWorkflowUrl} from './crm-workflow-model.mjs';

export function AppointmentLink({stage,measure,url}:{stage:string;measure:{id:string;label:string};url?:string}){
 if(measure.id!=='c3'||!url)return null;
 const appointment=(stage==='strategy'&&measure.label==='Folgetermin vereinbart')||
   (stage==='preparation'&&measure.label==='Termin fürs Konzeptgespräch vereinbart');
 if(!appointment)return null;
 let href:string;
 try{href=validateWorkflowUrl(url,'calendly');}catch{return null;}
 return <Button size="sm" variant="outline" asChild>
   <a href={href} target="_blank" rel="noopener noreferrer"><CalendarDays/>Termin vereinbaren</a>
 </Button>;
}

type Measure=PhaseDefinition['checks'][number];
type RowProps={calendlyUrl?:string;caseId:string;stage:string;measure:Measure;step:WorkflowStep;files:WorkflowFile[];editable:boolean;filesEditable?:boolean;provider?:ClientProvider;onChange:(s:{status:string;reason:string})=>void;onSaved:()=>void};
export function MeasureRow({calendlyUrl,caseId,stage,measure,step,files,editable,filesEditable=editable,provider=defaultWorkflowClient,onChange,onSaved,expanded=false,onExpand}:{expanded?:boolean;onExpand?:()=>void}&RowProps){
 const state=measureState(step,measure.id),docId=measure.document_id??documentFor(stage,measure.id),linked=measureFiles(files,stage,measure.id),missing=measure.document_required&&state.status!=='na'&&!linked.some((f:WorkflowFile)=>f.confirmed!==false);
 return <div className="@container min-w-0 border-b border-slate-200 last:border-b-0"><div className="flex flex-wrap items-center gap-2 py-2.5"><span className="min-w-0 basis-full break-words text-base @[36rem]:basis-0 @[36rem]:flex-1">{measure.label}{missing&&<span className="mt-0.5 block text-sm text-red-800">Pflichtunterlage fehlt</span>}</span><select aria-label={'Status: '+measure.label} disabled={!editable} className="w-44 max-w-full rounded-sm border bg-white px-2 py-2 text-sm" value={state.status} onChange={e=>onChange({...state,status:e.target.value})}>{measureStatuses.map(([k,t]:string[])=><option key={k} value={k}>{t}</option>)}</select><AppointmentLink stage={stage} measure={measure} url={calendlyUrl}/><Button type="button" variant="ghost" size="sm" aria-label={'Unterlagen: '+measure.label} aria-expanded={expanded} onClick={onExpand}><FileText className="size-4"/>Unterlagen{linked.length?' ('+linked.length+')':''}</Button></div>{state.status==='na'&&<div className="pb-2"><Input disabled={!editable} required maxLength={1000} aria-label={'Begründung: '+measure.label} placeholder="Warum nicht erforderlich?" value={state.reason||''} onChange={e=>onChange({...state,reason:e.target.value})}/></div>}{expanded&&<div className="mb-3 space-y-3 rounded-sm border border-[#d6dee8] bg-[#f8fafc] p-3">{editable&&!filesEditable&&<p role="status" className="text-sm text-[#163a70]">Änderungen im Schritt zuerst speichern, um Unterlagen zu bearbeiten.</p>}{docId&&<ProcessDocument caseId={caseId} stepId={stage} context="check" itemId={measure.id} reference={{id:'document',document_id:docId,mode:measure.document_mode}} files={files} editable={filesEditable} kind="customer" provider={provider} onSaved={onSaved}/>}<WorkflowFiles caseId={caseId} kind="customer" stepId={stage} measureId={measure.id} files={linked} editable={filesEditable} isAdmin={false} clientProvider={provider} onSaved={onSaved}/></div>}</div>;
}
export function CustomerMeasureList({checks,savedStep,step,files,stage,...props}:{checks:Measure[];savedStep?:WorkflowStep;step:WorkflowStep;files:WorkflowFile[];stage:string}&Omit<RowProps,'measure'|'onChange'|'step'|'stage'|'files'>&{onChange:(id:string,value:{status:string;reason:string})=>void}){
 const [expanded,setExpanded]=useState(''),groups=measureGroups(checks,savedStep,files,stage),done=checks.filter(m=>measureResolved(m,step,files,stage)).length;
 const row=(m:Measure)=><MeasureRow key={m.id} {...props} measure={m} stage={stage} step={step} files={files} expanded={expanded===m.id} onExpand={()=>setExpanded(v=>v===m.id?'':m.id)} onChange={v=>props.onChange(m.id,v)}/>;
 return <section aria-label="Maßnahmenliste" className="min-w-0"><p className="mb-1 text-sm text-slate-600">{done} von {checks.length} Maßnahmen erledigt</p>{groups.open.map(row)}{!groups.open.length&&checks.length>0&&<p className="py-3 text-sm text-[#163a70]">Alle Maßnahmen bearbeitet.</p>}{!checks.length&&<p className="py-3 text-sm text-slate-500">Für diesen Schritt sind keine einzelnen Maßnahmen vorgegeben.</p>}{groups.completed.length>0&&<details className="mt-2 border-t border-slate-200 pt-2"><summary className="cursor-pointer py-1 text-sm text-[#163a70]">Erledigte Maßnahmen ({groups.completed.length})</summary>{groups.completed.map(row)}</details>}</section>;
}
