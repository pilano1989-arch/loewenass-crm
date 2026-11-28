"use client";
import type { FormEvent } from "react";
import { Copy, Download, LoaderCircle, RefreshCw } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { applyContract, ageOnDate, updateContributionPlan, investmentKinds, investmentUpdatePath, moneyInput, readMoney, readDecimal, type AccountDraft, type ContractOption, type ProductDetails } from "./investment-contract";
import { retirementDepotRules, retirementDepotSource, retirementGrant } from "./retirement-depot";

import { contributionPlan, paymentFrequencies } from "./investment-payment-plan";
import { GoalPicturePicker } from "./investment-goals";

const goalLabels = { retirement: "Wohlstand im Alter", car: "Traumauto kaufen", home: "Eigenheim finanzieren", travel: "Weltreise machen" } as const;
const euro = (n: number) => new Intl.NumberFormat("de-DE",{style:"currency",currency:"EUR"}).format(n);

export function InvestmentStorageNotice({staff,onRefresh}:{staff:boolean;onRefresh:()=>void}) {
  return <div role="status" className="mb-5 rounded-xl border border-[#edd9af] bg-[#fff9ec] p-5 text-sm leading-6 text-[#755c2c]">
    <p className="font-bold">Investment-Erweiterung einmalig aktivieren</p>
    <p>{staff ? "Für die gemeinsame Speicherung und die zusätzlichen Anlagearten ist V39 erforderlich. Im bestehenden Supabase-Projekt als neue Query mit Rolle postgres vollständig ausführen. Vorhandene Tabellen und Queries bleiben bestehen." : "Die Verwaltung aktiviert gerade die erweiterten Investmentfunktionen. Deine vorhandenen Daten bleiben sichtbar."}</p>
    <div className="mt-3 flex flex-wrap gap-2">{staff && <><Button onClick={async()=>{try{const r=await fetch(investmentUpdatePath);if(!r.ok)throw Error();const sql=await r.text();if(!sql.startsWith("-- LoewenAss V39:"))throw Error();await navigator.clipboard.writeText(sql);toast.success("V39-SQL kopiert.");}catch{toast.error("Bitte die SQL-Datei herunterladen.");}}}><Copy/>V39-SQL kopieren</Button><Button variant="outline" asChild><a href={investmentUpdatePath} download><Download/>SQL herunterladen</a></Button></>}<Button variant="outline" onClick={onRefresh}><RefreshCw/>Erneut prüfen</Button></div>
  </div>;
}
export function CatalogChoice({label,value,options=[],groups,onChange}:{label:string;value:string;options?:readonly string[];groups?:readonly {label:string;options:readonly string[]}[];onChange:(v:string)=>void}) {
  const knownOptions=groups?groups.flatMap(group=>group.options):options;
  const custom=value!==""&&!knownOptions.includes(value);
  return <label className="field-label">{label}
    <select className="form-select" value={custom?"__custom__":value} onChange={e=>onChange(e.target.value==="__custom__"?" ":e.target.value)} required>
      <option value="" disabled>Bitte auswählen</option>
      {groups?groups.map(group=><optgroup key={group.label} label={group.label}>{group.options.map(option=><option key={option} value={option}>{option}</option>)}</optgroup>):options.map(option=><option key={option} value={option}>{option}</option>)}
      <option value="__custom__">Eigenen Anbieter / Tarif eingeben …</option>
    </select>
    {custom&&<Input className="mt-2" value={value} onChange={e=>onChange(e.target.value||" ")} required placeholder={label}/>}
  </label>;
}
export function InvestmentForm({open,setOpen,draft,setDraft,funds,contracts,editing,saving,error,birthDate,onExisting,onSubmit,canEditBalance=true,staff=false}:{open:boolean;setOpen:(v:boolean)=>void;draft:AccountDraft|null;setDraft:(v:AccountDraft)=>void;funds:{id:string;short_name:string;isin?:string;share_class?:string}[];contracts:ContractOption[];editing:boolean;saving:boolean;error:string|null;birthDate:string|null;onExisting:(id:string)=>boolean;onSubmit:(e:FormEvent<HTMLFormElement>)=>void;canEditBalance?:boolean;staff?:boolean}) {
  if(!draft)return null;
  const d=draft, insurance=d.kind==="insurance", retirement=d.kind==="retirement_depot";
  const eligible=contracts.filter(c=>c.status==="active"||c.id===d.contract_id);
  const set=(key:keyof AccountDraft,value:AccountDraft[keyof AccountDraft])=>setDraft({...d,[key]:value});
  const changePlan=(changes:Partial<AccountDraft>)=>setDraft(updateContributionPlan({...d,...changes}));
  const detail=(key:string,value:ProductDetails[string])=>setDraft({...d,details:{...d.details,[key]:value}});
  const plan=contributionPlan({startDate:d.contract_start_date,endDate:d.planned_payout_date,amountCents:readMoney(d.contract_contribution),frequency:d.payment_frequency,oneOffCents:readMoney(d.one_off.trim()||"0")});
  const missingBalance=!d.current_value.trim()||!d.contributions.trim()||!d.valuation_date;
  const selected=contracts.find(c=>c.id===d.contract_id);
  const field=(label:string,key:keyof AccountDraft,required=false,disabled=false)=><label className="field-label">{label}<Input inputMode="decimal" value={String(d[key]??"")} onChange={e=>set(key,e.target.value)} required={required} disabled={disabled}/></label>;
  const detailField=(label:string,key:string,max?:number)=><label className="field-label">{label}<Input type="number" min="0" max={max} step="any" value={String(d.details[key]??"")} onChange={e=>detail(key,e.target.value===""?null:Number(e.target.value))}/></label>;
  const sum=funds.reduce((total,f)=>total+(readDecimal(d.allocations[f.id]||"0")??0),0);
  return <Dialog open={open} onOpenChange={v=>{if(!saving)setOpen(v);}}><DialogContent className="max-h-[92dvh] overflow-y-auto sm:max-w-3xl">
    <DialogHeader><DialogTitle className="text-[#092e5d]">{editing?"Investment bearbeiten":"Laufenden Vertrag übernehmen"}</DialogTitle><DialogDescription>Vertrag auswählen; bekannte Daten übernehmen.</DialogDescription></DialogHeader>
    <form onSubmit={onSubmit} onInvalidCapture={e=>{let section=(e.target as HTMLElement).closest("details");while(section){section.open=true;section=section.parentElement?.closest("details")??null;}}} className="space-y-4">
      {(!editing||!d.contract_id)?<label className="field-label">Laufender Vertrag<select className="form-select" value={d.contract_id} required onChange={e=>{if(onExisting(e.target.value))return;const c=contracts.find(c=>c.id===e.target.value);if(c)setDraft(applyContract(d,c,birthDate));}}><option value="" disabled>Bitte auswählen</option>{eligible.map(c=><option key={c.id} value={c.id}>{c.provider} · {c.product_name}{c.contract_number?` · ${c.contract_number}`:""}</option>)}</select>{!eligible.length&&<span className="mt-2 text-sm font-normal leading-6">Noch kein laufender Vertrag hinterlegt. Lege ihn zuerst unter „Verträge“ an. Für eine geplante Anlage nutze „Neue Anlage berechnen“.</span>}</label>:<div className="rounded-xl bg-[#092e5d] p-4 text-white"><p className="font-bold">{d.title}</p><p className="mt-1 text-sm text-white/70">{investmentKinds[d.kind]}{d.contract_number?` · ${d.contract_number}`:""}</p></div>}
      {(d.contract_id||editing)&&<>
        {!staff && <div className="rounded-xl bg-[#eef3f9] p-4 text-sm leading-6 text-[#2c4b73]"><p>Wähle dein persönliches Ziel.</p><p className="mt-2 font-semibold">{plan?`${euro((readMoney(d.contract_contribution)??0)/100)} · ${paymentFrequencies[d.payment_frequency as keyof typeof paymentFrequencies]} · ${plan.durationLabel}`:"Deine Beratung ergänzt noch die Vertragsangaben."}</p></div>}
        {staff && <>
        <div className="grid gap-4 sm:grid-cols-2">
          <label className="field-label">Beitrag je Zahlung (€)<Input inputMode="decimal" value={d.contract_contribution} disabled={editing} onChange={e=>changePlan({contract_contribution:e.target.value})} required/></label>
          <label className="field-label">Zahlungsweise<select className="form-select" value={d.payment_frequency} disabled={editing} required onChange={e=>changePlan({payment_frequency:e.target.value})}><option value="unknown" disabled>Bitte ergänzen</option>{Object.entries(paymentFrequencies).map(([key,label])=><option key={key} value={key}>{label}</option>)}</select></label>
          <label className="field-label sm:col-span-2">{d.payment_frequency==="single"?"Zusätzliche Einmalzahlung":"Einmalzahlung"} (€ · optional)<Input inputMode="decimal" value={d.one_off} placeholder="0,00" onChange={e=>changePlan({one_off:e.target.value})}/><span className="text-xs font-normal text-[#718195]">Einmalzahlung zu Beginn der Planung. Bereits geleistete Einzahlungen bleiben im Bestandswert enthalten.</span></label>
          <label className="field-label">Beginn<Input type="date" value={d.contract_start_date} required onChange={e=>changePlan({contract_start_date:e.target.value})}/></label>
          <label className="field-label">Ablauf / geplanter Auszahlungstermin<Input type="date" value={d.planned_payout_date} required onChange={e=>changePlan({planned_payout_date:e.target.value,planned_payout_age:ageOnDate(birthDate,e.target.value)||d.planned_payout_age})}/></label>
        </div>
        {editing&&<p className="text-sm leading-5 text-[#40638d]">Beitragsänderungen im Beitragsverlauf erfassen.</p>}
        <div className="grid gap-3 rounded-xl bg-[#eef3f9] p-4 sm:grid-cols-2" aria-live="polite">
          <div><p className="text-xs text-[#40638d]">Automatische Laufzeit</p><p className="mt-1 font-bold text-[#123b69]">{plan?.durationLabel||"Beginn und Ablauf ergänzen"}</p></div>
          <div><p className="text-xs text-[#40638d]">Geplante Beitragssumme inkl. Einmalzahlung</p><p className="mt-1 font-bold text-[#123b69]">{plan?euro(plan.totalCents/100):"Angaben ergänzen"}</p></div>
          <p className="text-xs leading-5 text-[#40638d] sm:col-span-2">Die Beitragssumme ist die Summe der geplanten Zahlungen, kein aktueller Fondswert. {d.details.agreed_sum_from_contract===true&&`Kostenbasis laut Vertrag: ${euro((readMoney(d.agreed_contribution_sum)??0)/100)}.`}</p>
        </div>
        {d.import_note&&<p role="status" className="text-sm leading-5 text-[#40638d]">{d.import_note}</p>}
        <details open={missingBalance||undefined} className="rounded-xl border p-4">
          <summary className="cursor-pointer font-semibold text-[#173b64]">Bestandswerte {missingBalance?"· fehlende Angaben ergänzen":"· aus dem Vertrag übernommen"}</summary>
          <div className="mt-4 grid gap-4 sm:grid-cols-2">{field("Aktuelles Guthaben laut Abrechnung (€)","current_value",true,!canEditBalance)}{field(d.details.contributions_assumed===true?"Einzahlungen laut Zahlungsplan (€)":"Einzahlungen laut Abrechnung (€)","contributions",true,!canEditBalance)}
            <label className="field-label">Bewertungsstichtag<Input type="date" value={d.valuation_date} max={new Date().toISOString().slice(0,10)} required disabled={!canEditBalance} onChange={e=>set("valuation_date",e.target.value)}/></label>
            {editing&&canEditBalance&&selected&&<Button type="button" variant="outline" className="self-end" onClick={()=>setDraft({...d,current_value:moneyInput(selected.current_value_cents),contributions:moneyInput(selected.total_contributions_cents),valuation_date:selected.valuation_date??""})}>Standwerte aus Vertrag übernehmen</Button>}
            <p className="text-sm leading-5 text-[#718195] sm:col-span-2">Abrechnungswert als Guthaben verwenden; künftige Beiträge sind Planwerte.</p>
          </div>
        </details>
        {insurance&&<details className="rounded-xl border p-4"><summary className="cursor-pointer font-semibold text-[#173b64]">Fonds & Aufteilung · {sum.toLocaleString("de-DE")} %</summary><div className="mt-4 grid gap-4 sm:grid-cols-2">{funds.map(f=><label key={f.id} className="field-label">{f.short_name}<span className="text-xs font-normal text-[#718195]">{f.isin} {f.share_class}</span><Input aria-label={`${f.short_name} Anteil in Prozent`} inputMode="decimal" value={d.allocations[f.id]??""} onChange={e=>set("allocations",{...d.allocations,[f.id]:e.target.value})}/></label>)}<p className="text-sm leading-5 text-[#718195] sm:col-span-2">Aufteilung laut Vertrag · Summe 100 %.</p></div></details>}
        <details open={insurance&&!d.planned_payout_age||undefined} className="rounded-xl border p-4"><summary className="cursor-pointer font-semibold text-[#173b64]">Kosten, Steuer & Tarifdetails</summary><div className="mt-4 grid gap-4 sm:grid-cols-2">
          {insurance?<><label className="field-label">Alter bei Auszahlung<Input type="number" min="18" max="120" value={d.planned_payout_age} required readOnly={Boolean(birthDate&&d.planned_payout_date)} onChange={e=>set("planned_payout_age",e.target.value)}/><span className="text-xs font-normal text-[#718195]">{birthDate?"Aus dem Geburtsdatum berechnet.":"Nur einmal ergänzen, solange das Geburtsdatum in den Stammdaten fehlt."}</span></label></>:<>
            {detailField(d.kind==="building_savings"?"Guthabenzins (% p. a.)":"Renditeannahme (% p. a.)","forecast_rate_pct",100)}{detailField("Laufende Gesamtkosten (% p. a.)","annual_cost_pct",100)}{detailField("Jährliche feste Kosten (€)","annual_fixed_cost")}
            {d.kind==="building_savings"&&<>{detailField("Bausparsumme (€)","building_sum")}{detailField("Mindestansparung (%)","savings_target_pct",100)}{detailField("Darlehenszins (%)","loan_interest_pct",100)}{detailField("Abschlussgebühr (%)","acquisition_fee_pct",100)}{detailField("Bewertungszahl","valuation_number")}</>}
            {retirement&&<RetirementFields details={d.details} onChange={detail} monthly={readDecimal(d.monthly)??0}/>}
            <p className="text-sm leading-5 text-[#718195] sm:col-span-2">Kosten und Bedingungen laut Anbieter.</p>
          </>}
        </div></details>
        </>}
        <div className="rounded-xl border p-4"><GoalPicturePicker value={d.goal_type} onChange={value=>set("goal_type",value)}/><div className="mt-4 grid gap-4 sm:grid-cols-2">
          {field("Zielbetrag (€)","goal_amount",true)}
          <p className="text-sm text-[#718195] sm:col-span-2">Persönliches Wunschziel eintragen.</p>
          {staff&&<><label className="field-label">Bezeichnung<Input value={d.title} onChange={e=>set("title",e.target.value)} required/></label><label className="field-label">Status<select className="form-select" value={d.status} onChange={e=>set("status",e.target.value as AccountDraft["status"])}><option value="active">Aktiv</option><option value="paused">Pausiert / in Vorbereitung</option><option value="ended">Beendet</option></select></label></>}
        </div></div>
      </>}
      {error&&<p role="alert" className="rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-800">{error}</p>}
      <DialogFooter><Button type="button" variant="outline" disabled={saving} onClick={()=>setOpen(false)}>Abbrechen</Button><Button disabled={saving||(!d.contract_id&&!editing)} type="submit">{saving&&<LoaderCircle className="animate-spin"/>}{editing?"Änderungen speichern":"Vertrag übernehmen"}</Button></DialogFooter>
    </form>
  </DialogContent></Dialog>;
}

export function RetirementFields({details:d,onChange:set,monthly}:{details:ProductDetails;onChange:(k:string,v:ProductDetails[string])=>void;monthly:number}) {
  const annual=Number(d.annual_own??monthly*12);
  const estimate=retirementGrant({year:Number(d.funding_year??2027),annualOwn:annual,children:Number(d.eligible_children??0),eligibility:String(d.eligibility??"unchecked"),bonusEligible:d.bonus_eligible===true,bonusReceived:d.bonus_received===true});
  const number=(label:string,key:string,value:number,max?:number)=><label className="field-label">{label}<Input type="number" min="0" max={max} step="any" value={String(d[key]??value)} onChange={e=>set(key,e.target.value===""?null:Number(e.target.value))}/></label>;
  return <>
    <div className="rounded-xl border border-[#c2d2e6] bg-[#eef3f9] p-4 text-sm leading-6 sm:col-span-2"><p className="font-bold">Altersvorsorgedepot · Produktstart 01.01.2027</p><p>Planung bis zum Produktstart.</p></div>
    {number("Förderjahr","funding_year",2027)}{number("Geplanter Eigenbeitrag im Förderjahr (€)","annual_own",annual,6840)}
    <label className="field-label">Förderberechtigung<select className="form-select" value={String(d.eligibility??"unchecked")} onChange={e=>set("eligibility",e.target.value)}><option value="unchecked">Noch zu prüfen</option><option value="direct">Unmittelbar – geprüft</option><option value="indirect">Mittelbar über Ehepartner</option><option value="none">Nicht förderberechtigt</option></select></label>
    {number("Zulageberechtigte, diesem Vertrag zugeordnete Kinder","eligible_children",0,30)}
    <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={d.bonus_eligible===true} onChange={e=>set("bonus_eligible",e.target.checked)}/>Berufseinsteigerbonus geprüft: zu Jahresbeginn unter 25</label>
    <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={d.bonus_received===true} onChange={e=>set("bonus_received",e.target.checked)}/>Einmaliger Bonus bereits erhalten</label>
    <label className="field-label">Produktvariante<select className="form-select" value={String(d.product_variant??"individual")} onChange={e=>set("product_variant",e.target.value)}><option value="individual">Individuelles Altersvorsorgedepot</option><option value="standard">Standarddepot (Effektivkostendeckel 1 %)</option></select></label>
    <label className="field-label">Zertifizierungsnummer (wenn bekannt)<Input value={String(d.certificate_number??"")} onChange={e=>set("certificate_number",e.target.value)}/></label>
    {number("Tatsächlich erhaltene Zulagen insgesamt (€)","grants_received",0)}
    {number("Bestätigte Zulage für das Förderjahr (€, optional)","assessed_annual_grant",0)}
    <label className="field-label">Auszahlungsform<select className="form-select" value={String(d.payout_form??"annuity")} onChange={e=>set("payout_form",e.target.value)}><option value="annuity">Lebenslange Rente</option><option value="drawdown">Auszahlungsplan</option></select></label>
    {d.payout_form==="drawdown"&&number("Auszahlungsplan mindestens bis Alter","payout_end_age",85,120)}
    {number("Anfängliche Teilkapitalauszahlung (%)","initial_lump_sum_pct",0,30)}
    <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={d.early_payout_exception===true} onChange={e=>set("early_payout_exception",e.target.checked)}/>Auszahlung vor 65 wegen früherem gesetzlichen Renten-/Versorgungsbeginn geprüft</label>
    <RetirementSummary details={{...d,funding_year:d.funding_year??2027,annual_own:annual}} estimate={estimate}/>
  </>;
}
export function RetirementSummary({details:d,estimate}:{details:ProductDetails;estimate?:ReturnType<typeof retirementGrant>}) {
  const grant=estimate===undefined?retirementGrant({year:Number(d.funding_year??2027),annualOwn:Number(d.annual_own??0),children:Number(d.eligible_children??0),eligibility:String(d.eligibility??"unchecked"),bonusEligible:d.bonus_eligible===true,bonusReceived:d.bonus_received===true}):estimate;
  return <div className="rounded-xl border border-[#dce5f1] p-4 text-sm leading-6 sm:col-span-2"><p className="font-bold text-[#173b64]">Förderübersicht {String(d.funding_year??2027)}</p>
    {grant?<dl className="mt-2 grid grid-cols-2 gap-2"><dt>Grundzulage</dt><dd>{euro(grant.basic)}</dd><dt>Kinderzulage</dt><dd>{euro(grant.children)}</dd><dt>Einmaliger Bonus</dt><dd>{euro(grant.bonus)}</dd><dt className="font-bold">Rechnerische Förderung</dt><dd className="font-bold">{euro(grant.total)}</dd></dl>:<p>Förderberechtigung prüfen.</p>}


    <p className="mt-2 text-xs">Förderbeträge sind eine Jahresmodellrechnung und werden nicht automatisch zum Guthaben addiert. Tatsächliche Zulagen werden aus der Anbieterabrechnung erfasst. Stand {retirementDepotRules.asOf} · <a href={retirementDepotSource} target="_blank" rel="noopener noreferrer" className="underline">Regeln und Voraussetzungen beim BMF</a>.</p>
  </div>;
}
