'use client';
import {useEffect,useRef,useState} from 'react';
import {Button} from '@/components/ui/button';
import {Input} from '@/components/ui/input';
import {markCustomerDraft} from './crm-customer-drafts';
import {defaultWorkflowClient,type ClientProvider} from './crm-workflow-api';
import {workflowDate} from './crm-workflow-model.mjs';
import {parseRevenue,revenuePair} from './crm-concept-revenue-model.mjs';
import {revenueRequest,type RevenueState} from './crm-concept-revenue-api';

type Unit='ep'|'ae';
type Props={caseId:string;provider?:ClientProvider;onDirty:(dirty:boolean)=>void};
export default function ConceptRevenue({caseId,provider=defaultWorkflowClient,onDirty}:Props){
 const [saved,setSaved]=useState<RevenueState|null>(null);
 const [draft,setDraft]=useState<{unit:Unit;text:string}|null>(null);
 const [error,setError]=useState(''),[busy,setBusy]=useState(false),[retry,setRetry]=useState(0);
 const lock=useRef(false);
 useEffect(()=>{
  let current=true;
  revenueRequest<RevenueState>('get',{case_id:caseId},provider).then(state=>{
   if(current){setSaved(state);setDraft(null);setError('');}
  }).catch(e=>{if(current)setError(e.message);});
  return ()=>{current=false;};
 },[caseId,provider,retry]);
 const stored=revenuePair(saved?.ae??'0');
 const parsed=draft?parseRevenue(draft.unit,draft.text):null;
 const dirty=!!draft&&(!parsed||parsed.ae!==stored.ae||!saved?.revision);
 useEffect(()=>{
  markCustomerDraft('revenue:'+caseId,dirty);onDirty(dirty);
  return ()=>{markCustomerDraft('revenue:'+caseId,false);onDirty(false);};
 },[dirty,caseId,onDirty]);
 function reload(){
  if(dirty&&!window.confirm('Umsatzeingabe verwerfen und den gespeicherten Stand laden?'))return;
  setDraft(null);setSaved(null);setError('');setRetry(n=>n+1);
 }
 async function confirm(){
  if(!saved||!saved.editable||lock.current||(draft&&!parsed))return;
  lock.current=true;setBusy(true);setError('');
  try{
   const state=await revenueRequest<RevenueState>('confirm',{case_id:caseId,revision:saved.revision,
    unit:draft?.unit??'ae',value:parsed?.value??saved.ae},provider);
   setSaved(state);setDraft(null);
  }catch(e){setError((e as Error).message);}
  finally{setBusy(false);lock.current=false;}
 }
 const values=draft?parsed:stored;
 return <section aria-label="Umsatz im Konzeptgespräch" className="space-y-2 rounded-lg border bg-slate-50 p-3">
  <h4 className="font-semibold text-[#163a70]">Umsatz im Konzeptgespräch</h4>
  {saved?<form className="space-y-3" onSubmit={e=>{e.preventDefault();void confirm();}}>
   <fieldset disabled={busy||!saved.editable} className="grid gap-3 sm:grid-cols-2">
    {(['ep','ae'] as const).map(unit=><label className="field-label" key={unit}>
     {unit==='ep'?'Europunkte (€P)':'Absatzeinheiten (AE)'}
     <Input inputMode="decimal" autoComplete="off" maxLength={27} value={draft?.unit===unit?draft.text:values?.[unit]??''}
       onFocus={e=>e.target.select()} onChange={e=>{setDraft({unit,text:e.target.value});setError('');}}/>
    </label>)}
   </fieldset>
   <p className="text-sm text-slate-600">1 €P = 28 AE.{values?.approximate?' €P gerundet. Der eingegebene AE-Wert wird exakt gespeichert.':''}</p>
   {draft&&!parsed&&<p role="alert" className="text-sm text-red-800">Bitte einen positiven Wert oder 0 eingeben. Dezimaltrennzeichen ist das Komma, bis zu sechs Nachkommastellen sind möglich.</p>}
   <div className="flex flex-wrap items-center gap-2">
    {saved.editable&&<Button type="submit" size="sm" disabled={busy||!!draft&&!parsed||!!saved.revision&&!dirty}>{busy?'Wird bestätigt …':'Umsatz bestätigen'}</Button>}
    {draft&&<Button type="button" variant="ghost" size="sm" disabled={busy} onClick={()=>{setDraft(null);setError('');}}>Eingabe verwerfen</Button>}
    <span role="status" className="text-sm text-slate-600">{dirty?'Noch nicht bestätigt':saved.confirmed_at?'Bestätigt am '+workflowDate(saved.confirmed_at):'Noch kein Umsatz bestätigt'}</span>
   </div>
  </form>:!error&&<p role="status">Umsatz wird geladen …</p>}
  {error&&<div role="alert" className="text-sm text-red-800">{error} <Button type="button" size="sm" variant="outline" onClick={reload}>Neu laden</Button></div>}
 </section>;
}
