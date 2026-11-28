'use client';
import {useEffect,useState} from 'react';
import {Button} from '@/components/ui/button';
import {Input} from '@/components/ui/input';
import {qmToday} from './crm-quality-model.mjs';
import {displayPoints,revenuePair,shiftRevenuePeriod} from './crm-concept-revenue-model.mjs';
import {revenueRequest} from './crm-concept-revenue-api';

type Period='week'|'month';
type Report={start:string;end:string;total_ae:string;rows:{key:string;name:string;ae:string}[]};
const dates=new Intl.DateTimeFormat('de-DE',{day:'2-digit',month:'2-digit',year:'numeric',timeZone:'UTC'});
const formatDate=(day:string)=>dates.format(new Date(day+'T12:00:00Z'));
function Amounts({ae}:{ae:string}){
 const pair=revenuePair(ae);
 return <><td className="px-3 py-2 text-right tabular-nums">{pair.approximate?'≈ ':''}{displayPoints(pair.ep)}</td><td className="px-3 py-2 text-right tabular-nums">{displayPoints(pair.ae)}</td></>;
}
export default function VpRevenue(){
 const [period,setPeriod]=useState<Period>('week'),[day,setDay]=useState<string>(()=>qmToday());
 const [report,setReport]=useState<Report|null>(null),[error,setError]=useState(''),[attempt,setAttempt]=useState(0);
 useEffect(()=>{
  let active=true,seq=0;
  async function load(){
   const request=++seq;
   try{const data=await revenueRequest<Report>('report',{period,day});if(active&&request===seq){setReport(data);setError('');}}
   catch(e){if(active&&request===seq){setReport(null);setError((e as Error).message);}}
  }
  setReport(null);setError('');void load();
  const refresh=()=>void load();const timer=window.setInterval(refresh,30000);
  window.addEventListener('focus',refresh);window.addEventListener('la-revenue-changed',refresh);
  return ()=>{active=false;window.clearInterval(timer);window.removeEventListener('focus',refresh);window.removeEventListener('la-revenue-changed',refresh);};
 },[period,day,attempt]);
 return <section className="space-y-5">
  <header><h2 className="font-serif text-2xl font-semibold text-[#163a70]">VP-Umsätze</h2>
   <p className="mt-1 text-sm text-slate-600">Bestätigte Europunkte und Absatzeinheiten aus den Konzeptgesprächen. Die Abrechnung inklusive Stornos findest du im VO-Portal.</p></header>
  <div className="flex flex-wrap items-end gap-3">
   <label className="field-label">Zeitraum<select className="form-select" value={period} onChange={e=>setPeriod(e.target.value as Period)}><option value="week">Woche</option><option value="month">Monat</option></select></label>
   <label className="field-label">{period==='week'?'Woche mit dem Datum':'Monat'}<Input type={period==='week'?'date':'month'} value={period==='week'?day:day.slice(0,7)} onChange={e=>{if(e.target.value)setDay(period==='week'?e.target.value:e.target.value+'-01');}}/></label>
   <Button variant="outline" size="sm" onClick={()=>setDay(shiftRevenuePeriod(day,period,-1))}>Zurück</Button>
   <Button variant="outline" size="sm" onClick={()=>setDay(qmToday())}>{period==='week'?'Diese Woche':'Dieser Monat'}</Button>
   <Button variant="outline" size="sm" onClick={()=>setDay(shiftRevenuePeriod(day,period,1))}>Weiter</Button>
  </div>
  {report?<div className="space-y-3"><h3 className="font-semibold text-[#163a70]">{formatDate(report.start)} bis {formatDate(report.end)}</h3>
   <div className="overflow-x-auto rounded-lg border"><table className="w-full text-sm"><thead className="bg-slate-50"><tr><th scope="col" className="p-3 text-left">Vertriebspartner</th><th scope="col" className="p-3 text-right">Europunkte (€P)</th><th scope="col" className="p-3 text-right">Absatzeinheiten (AE)</th></tr></thead>
   <tbody>{report.rows.map(r=><tr className="border-t" key={r.key}><th scope="row" className="px-3 py-2 text-left font-normal">{r.name}</th><Amounts ae={r.ae}/></tr>)}</tbody>
   <tfoot className="border-t bg-slate-50 font-semibold"><tr><th scope="row" className="px-3 py-2 text-left">Team gesamt</th><Amounts ae={report.total_ae}/></tr></tfoot></table></div>
   <p className="text-sm text-slate-600">Es zählen der zuständige VP und das Datum der ersten positiven Bestätigung. Eine Korrektur ersetzt den bisherigen Betrag im ursprünglichen Zeitraum.</p></div>
   :error?<p role="alert">{error} <Button variant="outline" size="sm" onClick={()=>setAttempt(n=>n+1)}>Neu laden</Button></p>:<p role="status">Umsätze werden geladen …</p>}
 </section>;
}
