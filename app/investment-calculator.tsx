"use client";
import { useState } from "react";
import { Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { CatalogChoice, RetirementFields } from "./investment-form";
import { providerOptions, productGroups } from "./contract-catalog";
import { ageOnDate, investmentKinds, readMoney, type InvestmentKind, type ProductDetails } from "./investment-contract";
import { contributionPlan, paymentFrequencies, projectPaymentPlan } from "./investment-payment-plan";
import { policyAssumptions as assumptions } from "./investment-assumptions";
import { GoalPicturePicker, investmentGoals, type InvestmentGoal } from "./investment-goals";

const euro=(value:number)=>new Intl.NumberFormat("de-DE",{style:"currency",currency:"EUR",maximumFractionDigits:2}).format(value);
type ModelFund={id:string;short_name:string;isin:string;share_class:string};
type ModelPrice={fund_id:string;value_date:string;unit_price:number};

export function InvestmentCalculator({onUseExisting,birthDate,funds=[],fundValues=[],staff=false}:{onUseExisting?:()=>void;birthDate?:string|null;funds?:ModelFund[];fundValues?:ModelPrice[];staff?:boolean}) {
  const today=new Date().toISOString().slice(0,10);
  const [kind,setKind]=useState<InvestmentKind>("insurance");
  const [amount,setAmount]=useState("250");
  const [frequency,setFrequency]=useState("monthly");
  const [oneOff,setOneOff]=useState("");
  const [begin,setBegin]=useState(today);
  const [end,setEnd]=useState(`${Number(today.slice(0,4))+20}${today.slice(4)}`);
  const [payoutAge,setPayoutAge]=useState("67");
  const [provider,setProvider]=useState("");
  const [product,setProduct]=useState("");
  const [details,setDetails]=useState<ProductDetails>({});
  const [goal,setGoal]=useState<InvestmentGoal>("retirement");
  const insurance=kind==="insurance", building=kind==="building_savings", retirement=kind==="retirement_depot";
  const plan=contributionPlan({startDate:begin,endDate:end,amountCents:readMoney(amount),frequency,oneOffCents:readMoney(oneOff.trim()||"0")});
  const age=ageOnDate(birthDate??null,end)||payoutAge;
  const rate=building?Number(details.forecast_rate_pct??0):assumptions.expectedReturnPct;
  const costs=insurance?assumptions.fundCostPct:Number(details.annual_cost_pct??0);
  const invalidCosts=!Number.isFinite(costs)||costs<0||costs>100||!Number.isFinite(rate)||rate<0||rate>100||!Number.isFinite(Number(details.annual_fixed_cost??0))||Number(details.annual_fixed_cost??0)<0||(retirement&&details.product_variant==="standard"&&costs>1);
  const validPlan=plan&&!invalidCosts&&(!retirement||begin>="2027-01-01")?plan:null;
  const result=validPlan?projectPaymentPlan(validPlan,{insurance,returnPct:rate,fundCostPct:costs,payoutAge:age&&Number(age)>=18&&Number(age)<=120?Number(age):null,annualFixedCost:Number(details.annual_fixed_cost??0),contributionAdminPct:assumptions.contributionAdminCostPct,acquisitionPct:assumptions.acquisitionCostPct,assetMonthlyPer10000:assumptions.assetAdminCurrentMonthlyPer10000Cents/100,taxPct:assumptions.personalTaxRatePct}):null;
  const updateDetail=(key:string,value:ProductDetails[string])=>setDetails({...details,[key]:value});
  const line=(label:string,value:string)=><div className="flex justify-between gap-4 text-sm"><span className="text-white/65">{label}</span><span className="text-right font-semibold">{value}</span></div>;
  const detailNumber=(label:string,key:string,max?:number)=><label className="field-label">{label}<Input type="number" min="0" max={max} step="any" value={String(details[key]??"")} placeholder="0" onChange={e=>updateDetail(key,e.target.value===""?null:Number(e.target.value))}/></label>;
  return <section className="mt-6">
    <div className="mb-5 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between"><div><h2 className="mt-1 text-2xl font-bold text-[#092e5d]">Was kannst du erreichen?</h2></div>{onUseExisting&&<Button variant="outline" onClick={onUseExisting}><Plus/>Laufenden Vertrag übernehmen</Button>}</div>
    <div className="grid items-start gap-5 xl:grid-cols-[1.1fr_.9fr]">
      <div className="rounded-2xl bg-white p-5 shadow-sm sm:p-6">
        <details className="mb-5 rounded-xl border p-4"><summary className="cursor-pointer font-semibold text-[#173b64]">Zielbild auswählen · {investmentGoals[goal].label}</summary><div className="mt-4"><GoalPicturePicker value={goal} onChange={setGoal}/></div></details>
        <div className="grid gap-4 sm:grid-cols-2">
          <label className="field-label sm:col-span-2">Anlageart<select className="form-select" value={kind} onChange={e=>{const next=e.target.value as InvestmentKind;setKind(next);setDetails({});setProvider("");setProduct("");if(next==="retirement_depot"&&begin<"2027-01-01")setBegin("2027-01-01");}}>{Object.entries(investmentKinds).map(([key,label])=><option key={key} value={key}>{label}</option>)}</select></label>
          <label className="field-label">Beitrag je Zahlung (€)<Input inputMode="decimal" value={amount} onChange={e=>setAmount(e.target.value)}/></label>
          <label className="field-label">Zahlungsweise<select className="form-select" value={frequency} onChange={e=>setFrequency(e.target.value)}>{Object.entries(paymentFrequencies).map(([key,label])=><option key={key} value={key}>{label}</option>)}</select></label>
          <label className="field-label sm:col-span-2">{frequency==="single"?"Zusätzliche Einmalzahlung":"Einmalzahlung"} (€ · optional)<Input inputMode="decimal" value={oneOff} placeholder="0,00" onChange={e=>setOneOff(e.target.value)}/></label>
          <label className="field-label">Beginn<Input type="date" value={begin} onChange={e=>setBegin(e.target.value)}/></label>
          <label className="field-label">Ablauf<Input type="date" value={end} onChange={e=>setEnd(e.target.value)}/></label>
        </div>
        <div className="mt-5 grid gap-3 rounded-xl bg-[#eef3f9] p-4 sm:grid-cols-2" aria-live="polite"><div><p className="text-xs text-[#40638d]">Laufzeit · automatisch</p><p className="mt-1 font-bold text-[#123b69]">{plan?.durationLabel||"Zeitraum ergänzen"}</p></div><div><p className="text-xs text-[#40638d]">Beitragssumme · automatisch</p><p className="mt-1 font-bold text-[#123b69]">{plan?euro(plan.totalCents/100):"Angaben ergänzen"}</p></div><p className="text-sm leading-5 text-[#40638d] sm:col-span-2">Geplante Zahlungen inklusive Einmalzahlung.</p></div>
        <details className="mt-4 rounded-xl border p-4"><summary className="cursor-pointer font-semibold text-[#173b64]">Tarif, Fonds & Rechenannahmen</summary><div className="mt-4 space-y-4">
          <div className="grid gap-4 sm:grid-cols-2"><CatalogChoice label="Anbieter / Gesellschaft (optional)" value={provider} options={providerOptions} onChange={setProvider}/><CatalogChoice label="Produkt / Tarif (optional)" value={product} groups={productGroups} onChange={setProduct}/></div>
          <p className="text-sm leading-6 text-[#40638d]">{insurance?"Fest hinterlegt: 6 % Rendite vor Kosten und Steuern, 0,77 % Fondskosten, 9,5 % Verwaltung vom Beitrag und aktuell 1,25 € je 10.000 € monatlich. Kosten einer zusätzlichen Einmalzahlung sind tarifabhängig und in dieser Modellrechnung nicht enthalten.":building?"Ohne hinterlegten Tarifzins wird zunächst nur mit den Einzahlungen gerechnet. Ein möglicher Bausparkredit zählt nicht zum Guthaben; eine Zuteilung wird nicht prognostiziert.":"Feste Renditeannahme vor Kosten und Steuern: 6 % jährlich. Ohne ergänzte Kostenangaben wird das Ergebnis vor individuellen Produktkosten ausgewiesen."}</p>
          {insurance&&result&&<div className="rounded-xl border border-[#c2d2e6] p-4"><p className="text-sm font-semibold text-[#2c4b73]">Abschluss- und Vertriebskosten*</p><p className="mt-1 font-bold text-[#123b69]">{euro(result.acquisitionMonthly)} monatlich in den ersten {result.costMonths} Monaten</p><p className="mt-1 text-xs leading-5 text-[#40638d]">* 2,5 % der laufenden Beitragssumme, insgesamt {euro(result.acquisitionTotal)}. In der Modellrechnung bereits berücksichtigt.</p></div>}
          {!insurance&&<div className="grid gap-4 sm:grid-cols-2">{building&&detailNumber("Guthabenzins (% p. a.)","forecast_rate_pct",100)}{detailNumber("Laufende Kosten (% p. a.)","annual_cost_pct",retirement&&details.product_variant==="standard"?1:100)}{detailNumber("Jährliche feste Kosten (€)","annual_fixed_cost")}</div>}
          {staff&&funds.length>0&&!building&&<div className="space-y-3">{funds.map(f=>{const price=fundValues.filter(v=>v.fund_id===f.id).sort((a,b)=>b.value_date.localeCompare(a.value_date))[0];return <div key={f.id} className="rounded-lg bg-[#f4f8fa] p-3"><p className="text-sm font-semibold text-[#173b64]">{f.short_name}</p><p className="mt-1 text-xs text-[#718195]">{f.isin} · {f.share_class}</p><p className="mt-1 text-sm text-[#40638d]">{price?`Gespeicherter Anteilspreis in EUR: ${euro(price.unit_price)} · ${price.value_date.split("-").reverse().join(".")}`:"Noch kein Monatswert gespeichert"}</p></div>;})}</div>}
        </div></details>
        <details className="mt-4 rounded-xl border p-4"><summary className="cursor-pointer font-semibold text-[#173b64]">Steuerliche Bewertung{retirement?" & Förderung":""}</summary><div className="mt-4 space-y-4">
          {insurance?<><label className="field-label">Alter bei Auszahlung {birthDate?"· aus Stammdaten":"· Modellannahme"}<Input type="number" min="18" max="120" value={age} readOnly={Boolean(birthDate)} onChange={e=>setPayoutAge(e.target.value)}/></label><p className="text-sm leading-5 text-[#718195]">Steuern nach hinterlegten Annahmen.</p></>:retirement?<div className="grid gap-4 sm:grid-cols-2"><RetirementFields details={details} onChange={updateDetail} monthly={frequency==="single"?0:(readMoney(amount)??0)/100/(({monthly:1,quarterly:3,semiannual:6,annual:12} as Record<string,number>)[frequency]??1)}/></div>:<p className="text-sm leading-6 text-[#718195]">Vor individuellen Steuern.</p>}
        </div></details>
      </div>
      <div className="rounded-2xl bg-[#092e5d] p-5 text-white shadow-sm sm:p-6" aria-live="polite">
        <div className="relative mb-5 overflow-hidden rounded-xl"><img src={investmentGoals[goal].image} alt="" className="h-40 w-full object-cover"/><div className="absolute inset-0 bg-gradient-to-t from-[#061f41] to-transparent"/><p className="absolute bottom-3 left-4 right-4 text-lg font-bold">{investmentGoals[goal].label}</p></div>
        <p className="text-sm text-white/65">Deine Übersicht{plan?` · ${plan.durationLabel}`:""}</p>
        {result?<><p className="mt-5 text-sm text-white/70">Prognostizierter Wert zum Ablauf</p><p className="mt-2 text-3xl font-bold sm:text-4xl">{euro(result.nominal)}</p><p className="mt-2 text-sm text-white/70">Nach den angesetzten Kosten, vor Steuern.</p><div className="my-5 border-t border-white/15"/><div className="space-y-4">{line("Geplante Einzahlungen",euro(result.contributions))}{line("Rechnerischer Wertzuwachs",euro(result.gain))}</div><details className="mt-5 border-t border-white/20 pt-4" open={staff||undefined}><summary className="cursor-pointer text-sm font-semibold">Kosten, Steuern & Kaufkraft</summary><div className="mt-4 space-y-4">{line("Eingeplante Kosten",euro(result.totalCosts))}{line("Vereinfachte Steuerreserve",result.tax==null?"Individuell zu prüfen":euro(result.tax))}{result.afterTax!=null&&line("Nach Modell-Steuerreserve",euro(result.afterTax))}{line(`Kaufkraft bei 2 % Inflation${result.tax==null?" · vor Steuern":""}`,euro(result.real))}</div>{insurance&&<p className="mt-4 text-xs leading-5 text-white/75">12/62-Prüfung im Modell: {result.qualifiesFor1262==null?"Auszahlungsalter ergänzen":result.qualifiesFor1262?"erfüllt":"nicht erfüllt"}.</p>}</details></>:<p role="status" className="mt-5 text-sm leading-6">{retirement&&begin<"2027-01-01"?"Das Altersvorsorgedepot kann frühestens ab 01.01.2027 geplant werden.":"Bitte gültige Beträge sowie einen Ablauf nach dem Beginn eingeben."}</p>}
      </div>
    </div>
  </section>;
}
