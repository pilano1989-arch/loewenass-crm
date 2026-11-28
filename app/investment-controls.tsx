"use client";

import { useEffect, useState, type FormEvent } from "react";
import { Copy, Download, LoaderCircle, RefreshCw } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { getSupabaseClient } from "./supabase";
import { FundReviewRequest } from "./fund-review-request";
import { GoalPicturePicker, type InvestmentGoal } from "./investment-goals";
import { readMoney } from "./investment-contract";
import { paymentFrequencies } from "./investment-payment-plan";

const updatePath="/updates/LoewenAss_V41_Fondsautomatik_Beitraege.sql";
const money=(cents:number)=>new Intl.NumberFormat("de-DE",{style:"currency",currency:"EUR"}).format(cents/100);
const date=(value:string)=>value.slice(0,10).split("-").reverse().join(".");
const errorText=(error:{message?:string;code?:string}|null)=>{
  if(error?.code==="PGRST202")return "Die Verwaltung muss die Erweiterung V41 noch einmalig aktivieren.";
  if(error?.message?.includes("LA41_CLOSED"))return "Dieser Zeitraum ist bereits bewertet. Wähle einen Termin nach dem letzten Bewertungsstichtag. Eine rückwirkende Korrektur muss anhand der Abrechnung geprüft werden.";
  if(error?.message?.includes("LA41_DUPLICATE_DATE"))return "Für dieses Datum ist bereits eine Beitragsänderung hinterlegt. Bitte einen anderen Beginn wählen.";
  if(error?.message?.includes("LA41_ACCESS"))return "Diese Änderung darf nur Admin oder Backoffice vornehmen.";
  if(error?.message?.includes("LA41_BASELINE"))return "Bitte zuerst Beginn, Ablauf und einen gültigen Bestandswert für diesen Vertrag hinterlegen.";
  return "Speichern nicht möglich. Bitte Eingaben und Verbindung prüfen und erneut versuchen.";
};

export function InvestmentGoalDialog({open,onOpenChange,account,onSaved}:{open:boolean;onOpenChange:(open:boolean)=>void;account:{id:string;goal_type:InvestmentGoal;goal_amount_cents:number};onSaved:()=>void}) {
  const [goal,setGoal]=useState(account.goal_type);
  const [amount,setAmount]=useState(String(account.goal_amount_cents/100).replace(".",","));
  const [saving,setSaving]=useState(false);
  const [error,setError]=useState("");
  useEffect(()=>{if(open){setGoal(account.goal_type);setAmount(String(account.goal_amount_cents/100).replace(".",","));setError("");}},[open,account.id,account.goal_type,account.goal_amount_cents]);
  const save=async(event:FormEvent)=>{
    event.preventDefault();const cents=readMoney(amount);if(saving)return;
    if(!cents){setError("Bitte einen Zielbetrag größer als 0 eingeben.");return;}
    setSaving(true);setError("");
    try{const client=await getSupabaseClient();let result=await client.rpc("la_set_investment_goal_v41",{p_account_id:account.id,p_goal:goal,p_amount:cents});if(result.error?.code==="PGRST202")result=await client.from("investment_accounts").update({goal_type:goal,goal_amount_cents:cents}).eq("id",account.id).select("id").single();if(result.error){setError(errorText(result.error));return;}onOpenChange(false);toast.success("Dein Ziel wurde gespeichert.");onSaved();}catch{setError("Die Verbindung wurde unterbrochen. Bitte erneut versuchen.");}finally{setSaving(false);}
  };
  return <Dialog open={open} onOpenChange={value=>{if(!saving)onOpenChange(value);}}><DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-xl"><DialogHeader><DialogTitle>Dein Ziel vor Augen</DialogTitle><DialogDescription>Wähle dein Bild und den Betrag, den du erreichen möchtest.</DialogDescription></DialogHeader><form onSubmit={save} className="space-y-5"><GoalPicturePicker value={goal} onChange={setGoal}/><label className="field-label">Mein Zielbetrag (€)<Input inputMode="decimal" value={amount} onChange={e=>setAmount(e.target.value)} required/></label>{error&&<p role="alert" className="text-sm text-red-700">{error}</p>}<DialogFooter><Button type="button" variant="outline" onClick={()=>onOpenChange(false)} disabled={saving}>Abbrechen</Button><Button type="submit" disabled={saving}>{saving&&<LoaderCircle className="animate-spin"/>}Ziel speichern</Button></DialogFooter></form></DialogContent></Dialog>;
}

type PaymentChange={id:string;effective_from:string;amount_cents:number;payment_frequency:string;created_at?:string};
type PaymentHistory={changes:PaymentChange[];base:PaymentChange;last_valuation_date:string|null};
export function ContributionHistory({accountId,onChanged}:{accountId:string;onChanged:()=>void}) {
  const [history,setHistory]=useState<PaymentHistory|null>(null),[loadError,setLoadError]=useState("");
  const [amount,setAmount]=useState(""),[frequency,setFrequency]=useState("monthly"),[from,setFrom]=useState(new Date().toISOString().slice(0,10));
  const [saving,setSaving]=useState(false),[error,setError]=useState("");
  const [requestId,setRequestId]=useState(()=>crypto.randomUUID());
  const load=async()=>{try{const client=await getSupabaseClient();const r=await client.rpc("la_contribution_history_v41",{p_account_id:accountId});if(r.error){setLoadError(errorText(r.error));return;}setHistory(r.data);setLoadError("");}catch{setLoadError("Beitragsverlauf konnte nicht geladen werden.");}};
  useEffect(()=>{void load();},[accountId]);
  const save=async(event:FormEvent)=>{
    event.preventDefault();const cents=readMoney(amount);if(saving)return;
    if(cents==null||!from){setError("Bitte Betrag und Gültigkeitsdatum eingeben. 0 € entspricht einer Beitragspause.");return;}
    setSaving(true);setError("");
    try{const client=await getSupabaseClient();const r=await client.rpc("la_change_contribution_v41",{p_account_id:accountId,p_request_id:requestId,p_from:from,p_amount:cents,p_frequency:frequency});if(r.error){setError(errorText(r.error));return;}setRequestId(crypto.randomUUID());setAmount("");toast.success("Beitragsänderung mit Gültigkeitsdatum hinterlegt.");await load();onChanged();}catch{setError("Die Verbindung wurde unterbrochen. Derselbe Speicherversuch legt keinen doppelten Eintrag an.");}finally{setSaving(false);}
  };
  return <details className="mt-5 rounded-2xl border border-[#dce5f1] bg-white p-5"><summary className="cursor-pointer font-semibold text-[#173b64]">Beitragsverlauf & Änderungen</summary><p className="mt-3 text-sm leading-6 text-[#718195]">Änderung ab dem ersten gewählten Zahlungstermin.</p>
    {loadError?<div role="status" className="mt-4"><p className="text-sm text-[#755c2c]">{loadError}</p><Button className="mt-2" variant="outline" onClick={()=>void load()}><RefreshCw/>Erneut prüfen</Button></div>:history?<>
      <div className="mt-4 overflow-x-auto"><table className="w-full text-left text-sm"><thead><tr className="border-b text-[#718195]"><th className="py-2 pr-3">Gültig ab</th><th className="py-2 pr-3">Beitrag</th><th className="py-2">Zahlungsweise</th></tr></thead><tbody>{[history.base,...history.changes].map((row,index)=><tr key={row.id||`base-${index}`} className="border-b"><td className="py-3 pr-3">{date(row.effective_from)}{index===0?" · Ausgangsplan":""}</td><td className="py-3 pr-3">{money(row.amount_cents)}</td><td className="py-3">{paymentFrequencies[row.payment_frequency as keyof typeof paymentFrequencies]??row.payment_frequency}</td></tr>)}</tbody></table></div>
      <form className="mt-5 space-y-4" onSubmit={save}><div className="grid gap-3 sm:grid-cols-3"><label className="field-label">Neuer Beitrag (€)<Input inputMode="decimal" required value={amount} onChange={e=>setAmount(e.target.value)}/></label><label className="field-label">Zahlungsweise<select className="form-select" value={frequency} onChange={e=>setFrequency(e.target.value)}>{Object.entries(paymentFrequencies).map(([key,label])=><option value={key} key={key}>{label}</option>)}</select></label><label className="field-label">Erste Zahlung ab<Input type="date" required value={from} onChange={e=>setFrom(e.target.value)}/></label></div><p className="text-sm text-[#718195]">Ursprüngliche Abschlusskostenbasis bleibt bestehen.</p>{error&&<p role="alert" className="text-sm text-red-700">{error}</p>}<Button type="submit" disabled={saving}>{saving&&<LoaderCircle className="animate-spin"/>}Beitragsänderung speichern</Button></form>
    </>:<p className="mt-4 text-sm">Beitragsverlauf wird geladen …</p>}
  </details>;
}

type AutomationStatus={version:number;enabled:boolean;target_month:string;last_completed_month:string|null;state:string;message:string|null;processed?:number;skipped?:number};
export function FundAutomationStatus({onReady}:{onReady?:(ready:boolean)=>void}) {
  const [status,setStatus]=useState<AutomationStatus|null>(null),[error,setError]=useState("");
  const load=async()=>{try{const client=await getSupabaseClient();const r=await client.rpc("la_fund_automation_status_v41");if(r.error){setStatus(null);onReady?.(false);setError(errorText(r.error));return;}setStatus(r.data);onReady?.(r.data?.version===41);setError("");}catch{setError("Status konnte nicht geladen werden.");}};
  useEffect(()=>{void load();},[]);
  return <div className="mb-6 rounded-2xl border border-[#c2d2e6] bg-[#eef3f9] p-5 text-sm leading-6 text-[#2c4b73]"><p className="font-bold text-[#2c4b73]">Monatliche Fondsaktualisierung</p>
    {status?<><p className="mt-3 font-semibold">{status.enabled?"Datenbank-Automatik aktiviert":"Zeitplanung noch nicht aktiviert"} · Letzter Abschluss: {status.last_completed_month?date(status.last_completed_month):"noch keiner"}</p><p>{status.message||"Wartet auf das nächste geprüfte Monatspaket."}</p>{Boolean(status.skipped)&&<p className="mt-2 text-[#8a591d]">{status.skipped} Investment(s) benötigen eine geprüfte Ausgangsbewertung oder eine individuelle Korrektur.</p>}</>:<div className="mt-3"><p>{error||"Status wird geprüft …"}</p>{error&&<><p>Beitragsverlauf derzeit nicht verfügbar.</p><div className="mt-3 flex flex-wrap gap-2"><Button onClick={async()=>{try{const r=await fetch(updatePath);if(!r.ok)throw Error();const sql=await r.text();if(!sql.startsWith("-- LoewenAss V41:"))throw Error();await navigator.clipboard.writeText(sql);toast.success("V41-SQL kopiert.");}catch{toast.error("Bitte die SQL-Datei herunterladen.");}}}><Copy/>V41-SQL kopieren</Button><Button asChild variant="outline"><a href={updatePath} download><Download/>SQL herunterladen</a></Button></div></>}</div>}
    <Button variant="outline" className="mt-3" onClick={()=>void load()}><RefreshCw/>Status prüfen</Button>
    <FundReviewRequest />
  </div>;
}
