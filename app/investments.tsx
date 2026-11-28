"use client";

import type { FormEvent, ReactNode } from "react";
import { useEffect, useState } from "react";
import Image from "next/image";
import {
  Car,
  ChartNoAxesCombined,
  Coins,
  Home,
  LoaderCircle,
  Pencil,
  PiggyBank,
  Plane,
  Plus,
  RefreshCw,
  ShieldCheck,
} from "lucide-react";
import { CartesianGrid, Line, LineChart, XAxis, YAxis } from "recharts";
import { toast } from "sonner";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { ChartContainer, ChartTooltip, ChartTooltipContent, type ChartConfig } from "@/components/ui/chart";
import { Input } from "@/components/ui/input";
import { Progress } from "@/components/ui/progress";
import { Checkbox } from "@/components/ui/checkbox";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Separator } from "@/components/ui/separator";
import type { AppProfile } from "./auth-gate";
import { getSupabaseClient } from "./supabase";
import { euroFundPrice, type QuoteCurrency } from "./fund-pricing";
import { inspectFundCatalog } from "./fund-catalog";
import { FundCatalogNotice } from "./fund-catalog-notice";
import { InvestmentForm, InvestmentStorageNotice, RetirementSummary } from "./investment-form";
import { applyContract, blankInvestment, investmentKinds, investmentSaveMessage, moneyInput, readMoney, readDecimal, type AccountDraft, type ContractOption, type InvestmentKind, type ProductDetails } from "./investment-contract";
import { contributionPlan } from "./investment-payment-plan";
import { policyAssumptions } from "./investment-assumptions";
import { InvestmentCalculator } from "./investment-calculator";
import { investmentGoals } from "./investment-goals";
import { InvestmentGoalDialog, ContributionHistory, FundAutomationStatus } from "./investment-controls";
import { FundPerformance } from "./fund-performance";

type FundRow = {
  id: string;
  name: string;
  short_name: string;
  isin: string;
  provider: string;
  share_class: string;
  currency: string;
  sort_order: number;
  is_active?: boolean;
};

type FundValueRow = {
  id: string;
  fund_id: string;
  value_date: string;
  unit_price: number;
  monthly_change_pct: number | null;
};

type ClosedMonthRow = {
  value_date: string;
  note: string | null;
};

type InvestmentRow = {
  id: string;
  customer_id: string;
  contract_id: string | null;
  title: string;
  status: "active" | "paused" | "ended";
  tax_model: InvestmentKind;
  valuation_mode?: "funds" | "manual";
  product_details?: ProductDetails;
  current_value_cents: number;
  total_contributions_cents: number;
  monthly_contribution_cents: number;
  contract_start_date: string | null;
  planned_payout_date: string | null;
  planned_payout_age: number | null;
  agreed_contribution_sum_cents: number;
  acquisition_cost_pct: number;
  acquisition_cost_months: number;
  contribution_admin_cost_pct: number;
  asset_admin_contractual_monthly_per_10000_cents: number;
  asset_admin_monthly_per_10000_cents: number;
  fund_cost_pct: number;
  effective_cost_pct: number;
  insurance_investment_exemption_pct: number;
  model_tax_rate_pct: number;
  expected_return_pct: number;
  goal_type: GoalType;
  goal_amount_cents: number;
  goal_target_date: string | null;
  last_valuation_date: string | null;
  created_at: string;
};

type AllocationRow = {
  investment_id: string;
  fund_id: string;
  allocation_pct: number;
};

type SnapshotRow = {
  id: string;
  investment_id: string;
  value_date: string;
  value_cents: number;
  contributions_cents: number;
};

type GoalType = "retirement" | "car" | "home" | "travel";

const goalMeta: Record<GoalType, { label: string; image: string; icon: typeof Home }> = {
  retirement: { label: "Wohlstand im Alter", image: "/goal-retirement.webp", icon: PiggyBank },
  car: { label: "Traumauto kaufen", image: "/goal-car.jpeg", icon: Car },
  home: { label: "Eigenheim finanzieren", image: "/goal-home.webp", icon: Home },
  travel: { label: "Weltreise machen", image: "/goal-travel.webp", icon: Plane },
};

const euro = new Intl.NumberFormat("de-DE", { style: "currency", currency: "EUR", maximumFractionDigits: 0 });
const euroDetailed = new Intl.NumberFormat("de-DE", { style: "currency", currency: "EUR", minimumFractionDigits: 2 });
const fundPriceFormat = new Intl.NumberFormat("de-DE", { style: "currency", currency: "EUR", minimumFractionDigits: 2, maximumFractionDigits: 6 });
const chartConfig = { value: { label: "Investmentwert", color: "#3b659c" } } satisfies ChartConfig;


export default function Investments({ profile }: { profile: AppProfile }) {
  const [staffView, setStaffView] = useState<"administration" | "funds">("administration");
  if (isStaff(profile.role)) {
    return <div><div className="mb-5 flex flex-wrap gap-2" aria-label="Investmentverwaltung"><Button variant={staffView === "administration" ? "default" : "outline"} aria-pressed={staffView === "administration"} onClick={() => setStaffView("administration")}>Fondswerte & Automatik</Button><Button variant={staffView === "funds" ? "default" : "outline"} aria-pressed={staffView === "funds"} onClick={() => setStaffView("funds")}><ChartNoAxesCombined />Fondsentwicklung</Button></div>{staffView === "funds" ? <FundPerformance /> : <AdminInvestments />}</div>;
  }

  return <InvestmentWorkspace customerId={profile.id} actorId={profile.id} />;
}

export function CustomerInvestmentWorkspace({ customerId, actorId, onChanged }: { customerId: string; actorId: string; onChanged?: () => void }) {
  return <InvestmentWorkspace customerId={customerId} actorId={actorId} onChanged={onChanged} compact />;
}

function InvestmentWorkspace({ customerId, compact = false, onChanged }: { customerId: string; actorId: string; compact?: boolean; onChanged?: () => void }) {
  const [funds, setFunds] = useState<FundRow[]>([]);
  const [fundValues, setFundValues] = useState<FundValueRow[]>([]);
  const [accounts, setAccounts] = useState<InvestmentRow[]>([]);
  const [allocations, setAllocations] = useState<AllocationRow[]>([]);
  const [snapshots, setSnapshots] = useState<SnapshotRow[]>([]);
  const [contracts, setContracts] = useState<ContractOption[]>([]);
  const [selectedId, setSelectedId] = useState("");
  const [loading, setLoading] = useState(true);
  const [setupMissing, setSetupMissing] = useState(false);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [view, setView] = useState<"holdings" | "model" | "funds">("holdings");
  const [editing, setEditing] = useState<InvestmentRow | null>(null);
  const [draft, setDraft] = useState<AccountDraft | null>(null);
  const [saving, setSaving] = useState(false);
  const [storageReady, setStorageReady] = useState(false);
  const [birthDate, setBirthDate] = useState<string | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [goalOpen, setGoalOpen] = useState(false);

  const load = async () => {
    setLoading(true);
    const client = await getSupabaseClient();
    const [fundResult, valueResult, accountResult, allocationResult, snapshotResult, contractResult, storageResult, birthResult] = await Promise.all([
      client.from("investment_funds").select("id,name,short_name,isin,provider,share_class,currency,sort_order").eq("is_active", true).order("sort_order"),
      compact ? client.from("fund_values").select("id,fund_id,value_date,unit_price,monthly_change_pct").order("value_date", { ascending: false }) : Promise.resolve({data:[],error:null}),
      client.from("investment_accounts").select("*").eq("customer_id", customerId).order("created_at"),
      client.from("investment_allocations").select("investment_id,fund_id,allocation_pct"),
      client.from("investment_snapshots").select("id,investment_id,value_date,value_cents,contributions_cents").order("value_date"),
      client.from("contracts").select("*").eq("customer_id", customerId).order("created_at", { ascending: false }),
      client.rpc("la_investment_storage_v39"),
      client.from("la_customer_master_data_v25").select("birth_date").eq("customer_id", customerId).maybeSingle(),
    ]);

    setStorageReady(!storageResult.error && storageResult.data?.version === 39);
    setBirthDate(birthResult.data?.birth_date ?? null);
    const missing = Boolean(fundResult.error || accountResult.error || contractResult.error || allocationResult.error || snapshotResult.error);
    setSetupMissing(missing);
    if (!missing) {
      const nextAccounts = (accountResult.data as InvestmentRow[] | null) ?? [];
      setFunds((fundResult.data as FundRow[] | null) ?? []);
      setFundValues((valueResult.data as FundValueRow[] | null) ?? []);
      setAccounts(nextAccounts);
      setAllocations((allocationResult.data as AllocationRow[] | null) ?? []);
      setSnapshots((snapshotResult.data as SnapshotRow[] | null) ?? []);
      setContracts((contractResult.data as ContractOption[] | null) ?? []);
      setSelectedId((current) => nextAccounts.some((item) => item.id === current) ? current : nextAccounts[0]?.id ?? "");
    }
    setLoading(false);
  };

  useEffect(() => {
    // Loading is initiated once for this authenticated customer context.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load();
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [customerId]);

  const selected = accounts.find((account) => account.id === selectedId) ?? accounts[0] ?? null;
  const fundsReady = inspectFundCatalog(funds, allocations.map((allocation) => allocation.fund_id)).ready;

  const openNew = () => {
    if (!storageReady) return toast.info("Bitte zuerst die Investment-Erweiterung V39 aktivieren.");
    setSaveError(null);
    setEditing(null);
    const initial=blankInvestment(funds.map(fund=>fund.id),true);
    const running=contracts.filter(contract=>contract.status==="active"&&!accounts.some(account=>account.contract_id===contract.id));
    setDraft(running.length===1?applyContract(initial,running[0],birthDate):initial);
    setView("holdings");
    setDialogOpen(true);
  };

  const openEdit = (account: InvestmentRow) => {
    if (!storageReady) return toast.info("Bitte zuerst die Investment-Erweiterung V39 aktivieren.");
    setSaveError(null);
    setEditing(account);
    const accountAllocations = allocations.filter((item) => item.investment_id === account.id);
    const contract = contracts.find(item => item.id === account.contract_id);
    const base = blankInvestment(funds.map(fund => fund.id), true);
    setDraft({
      ...(contract ? applyContract(base, contract, birthDate) : base),
      request_id: account.id,
      kind: account.tax_model,
      status: account.status,
      valuation_date: account.last_valuation_date ?? snapshots.filter(row => row.investment_id === account.id).at(-1)?.value_date ?? "",
      details: {agreed_sum_from_contract:account.agreed_contribution_sum_cents>0,...account.product_details},
      payment_frequency:String(account.product_details?.planned_payment_frequency??contract?.payment_frequency??"monthly"),
      contract_contribution:account.product_details?.planned_payment_cents!=null?centsToInput(Number(account.product_details.planned_payment_cents)):contract?moneyInput(contract.contribution_cents):centsToInput(account.monthly_contribution_cents),
      one_off:account.product_details?.planned_one_off_cents!=null?centsToInput(Number(account.product_details.planned_one_off_cents)):"",
      import_note: "",
      contract_id: account.contract_id ?? "",
      title: account.title,
      current_value: centsToInput(account.current_value_cents),
      contributions: centsToInput(account.total_contributions_cents),
      monthly: centsToInput(account.monthly_contribution_cents),
      contract_start_date: account.contract_start_date ?? "",
      planned_payout_date: account.planned_payout_date ?? "",
      planned_payout_age: account.planned_payout_age == null ? "" : String(account.planned_payout_age),
      agreed_contribution_sum: centsToInput(account.agreed_contribution_sum_cents),
      goal_type: account.goal_type,
      goal_amount: centsToInput(account.goal_amount_cents),
      goal_date: account.goal_target_date ?? "",
      allocations: Object.fromEntries(funds.map((fund) => [fund.id, String(accountAllocations.find((item) => item.fund_id === fund.id)?.allocation_pct ?? "")])),
    });
    setDialogOpen(true);
  };

  const saveAccount = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!draft || saving) return;
    const fail = (message: string) => { setSaveError(message); toast.error(message); };
    if (!storageReady) return fail("Bitte zuerst die Investment-Erweiterung V39 aktivieren.");
    const insurance = draft.kind === "insurance";
    if (draft.contract_mode!=="existing"||!draft.contract_id) return fail("Bitte einen laufenden Vertrag auswählen. Eine unverbindliche Berechnung öffnest du über „Neue Anlage berechnen“.");
    const plan=contributionPlan({startDate:draft.contract_start_date,endDate:draft.planned_payout_date,amountCents:readMoney(draft.contract_contribution),frequency:draft.payment_frequency,oneOffCents:readMoney(draft.one_off.trim()||"0")});
    if(!plan) return fail(compact ? "Bitte Beitrag, Zahlungsweise, optionale Einmalzahlung sowie Beginn und Ablauf prüfen." : "Deine Beratung muss noch Beitrag, Zahlungsweise oder Laufzeit im Vertrag ergänzen. Danach kannst du ihn hier übernehmen.");
    if (insurance && !fundsReady) return fail("Bitte zuerst die Fondszuordnung durch die Verwaltung korrigieren lassen.");
    const allocationItems = insurance ? funds.map(fund => ({ fund_id: fund.id, allocation_pct: readDecimal(draft.allocations[fund.id] || "0") })).filter(item => (item.allocation_pct ?? 0) > 0) : [];
    if (insurance && (funds.some(fund => readDecimal(draft.allocations[fund.id] || "0") === null) || Math.abs(allocationItems.reduce((sum,item) => sum + (item.allocation_pct ?? 0),0)-100) > .001)) return fail("Die Fondsaufteilung muss zusammen genau 100 % ergeben.");
    const currentValue = readMoney(draft.current_value), contributions = readMoney(draft.contributions), monthly = readMoney(draft.monthly), goalAmount = readMoney(draft.goal_amount);
    const agreed = insurance ? readMoney(draft.agreed_contribution_sum) : 0;
    if ([currentValue,contributions,monthly,goalAmount,agreed].some(value => value === null) || !goalAmount || !draft.title.trim() || !draft.valuation_date) return fail(compact ? "Bitte Bezeichnung, Bewertungsstichtag und alle Pflichtbeträge vollständig und gültig eingeben." : "Bitte einen Zielbetrag eingeben. Falls die Angaben vollständig sind, fehlt im Vertrag noch der geprüfte Ausgangswert. Deine Beratung ergänzt diesen für dich.");
    if (insurance && (!draft.contract_start_date || !draft.planned_payout_date || !draft.planned_payout_age)) return fail("Bitte Vertragsbeginn, geplante Auszahlung und Auszahlungsalter ergänzen.");
    if (draft.planned_payout_date && draft.contract_start_date && draft.planned_payout_date < draft.contract_start_date) return fail("Die Auszahlung muss nach dem Vertragsbeginn liegen.");
    const productDetails={...draft.details,planned_payment_frequency:draft.payment_frequency,planned_payment_cents:readMoney(draft.contract_contribution),planned_one_off_cents:readMoney(draft.one_off.trim()||"0"),planned_contribution_sum_cents:plan.totalCents};
    const details = draft.kind === "retirement_depot" ? {
      funding_year: 2027, annual_own: (monthly ?? 0) / 100 * 12, eligible_children: 0,
      eligibility: "unchecked", product_variant: "individual", payout_form: "annuity",
      payout_end_age: 85, initial_lump_sum_pct: 0, grants_received: 0,
      ...productDetails,
    } : productDetails;
    setSaving(true); setSaveError(null);
    try {
      const client = await getSupabaseClient();
      const { data, error } = await client.rpc("la_save_investment_v39", {
        p_customer_id: customerId, p_account_id: draft.request_id,
        p_contract_id: draft.contract_id, p_new_contract: null,
        p_values: {
          title: draft.title.trim(), tax_model: draft.kind, status: draft.status, current_value_cents: currentValue,
          total_contributions_cents: contributions, monthly_contribution_cents: monthly,
          agreed_contribution_sum_cents: agreed, contract_start_date: draft.contract_start_date || null,
          planned_payout_date: draft.planned_payout_date || null, planned_payout_age: draft.planned_payout_age ? Number(draft.planned_payout_age) : null,
          valuation_date: draft.valuation_date, goal_type: draft.goal_type, goal_amount_cents: goalAmount,
          goal_target_date: draft.goal_date || null, product_details: details,
        }, p_allocations: allocationItems,
      });
      if (error || !data) return fail(investmentSaveMessage(error ?? { code: "KEINE_ANTWORT" }));
      setDialogOpen(false);
      toast.success(editing ? "Investment aktualisiert." : "Laufenden Vertrag als Investment übernommen.");
      await load(); setSelectedId(String(data)); onChanged?.();
    } catch { fail("Die Verbindung wurde unterbrochen. Bitte erneut speichern. Derselbe Speicherversuch legt keinen doppelten Vertrag an."); }
    finally { setSaving(false); }
  };

  if (loading) return <LoadingCard label="Investments werden geladen …" />;
  if (setupMissing) return <SetupNotice />;

  return (
    <div>
      {!storageReady && <InvestmentStorageNotice staff={compact} onRefresh={() => void load()} />}
      {!compact && <SectionIntro eyebrow="Mein Vermögensaufbau" title="Investments & Ziele" description="Dein Ziel und dein Fortschritt auf einen Blick." />}
      {!fundsReady && <p role="status" className="mb-5 rounded-xl border border-[#f0d4a3] bg-[#fff8e9] px-5 py-4 text-sm text-[#7c5a1c]">Die Fondszuordnung wird vorbereitet. Bestehende Angaben bleiben sichtbar; Fondsgebundene Versicherungen benötigen zuerst die Korrektur durch die Verwaltung. {compact?'Die Modellrechnung kannst du weiterhin nutzen.':'Dein Berater prüft die Zuordnung.'}</p>}

      <div className="mb-5 flex flex-wrap gap-2" aria-label="Investmentbereich"><Button variant={view==="holdings"?"default":"outline"} aria-pressed={view==="holdings"} onClick={()=>setView("holdings")} className="h-auto whitespace-normal px-4 py-4"><PiggyBank/>Laufende Verträge & Investments</Button><Button variant={view==="funds"?"default":"outline"} aria-pressed={view==="funds"} onClick={()=>setView("funds")} className="h-auto whitespace-normal px-4 py-4"><ChartNoAxesCombined/>Fondsentwicklung</Button>{compact&&<Button variant={view==="model"?"default":"outline"} aria-pressed={view==="model"} onClick={()=>setView("model")} className="h-auto whitespace-normal px-4 py-4"><ChartNoAxesCombined/>Neue Anlage berechnen</Button>}</div>
      {view==="holdings"&&<>
      {accounts.length === 0 ? (
        <Card className="overflow-hidden border-0 shadow-[0_10px_36px_rgba(18,59,105,.09)]">
          <div className="grid md:grid-cols-[1.1fr_.9fr]">
            <CardContent className="flex flex-col justify-center p-6 sm:p-8">
              <Badge className="mb-4 w-fit border-0 bg-[#eef3f9] text-[#2c4b73]">Persönliches Investment</Badge>
              <h3 className="text-2xl font-bold text-[#092e5d]">Laufenden Vertrag übernehmen</h3>
              <p className="mt-3 max-w-xl text-sm leading-6 text-[#718195]">Laufenden Vertrag auswählen.</p>
              <Button onClick={openNew} disabled={!storageReady} className="mt-5 w-fit bg-brand-action font-bold text-[#052d58] hover:bg-brand-action-hover"><Plus /> Laufenden Vertrag übernehmen</Button>
              {contracts.length === 0 && <p className="mt-3 text-sm text-[#718195]">Zuerst einen Vertrag anlegen.</p>}
            </CardContent>
            <div className="relative min-h-56 bg-[#092e5d]">
              <Image unoptimized src="/goal-retirement.webp" alt="Finanzielles Ziel für den Ruhestand" fill className="object-cover opacity-70" sizes="(max-width: 768px) 100vw, 40vw" />
              <div className="absolute inset-0 bg-gradient-to-r from-[#092e5d]/65 to-transparent" />
            </div>
          </div>
        </Card>
      ) : selected ? (
        <>
          <GoalHero account={selected} onEdit={() => setGoalOpen(true)} />

            <div className="my-5 flex flex-wrap gap-2" aria-label="Investment auswählen">
              {accounts.map((account) => <Button key={account.id} variant={selected.id === account.id ? "default" : "outline"} aria-pressed={selected.id === account.id} onClick={() => setSelectedId(account.id)}>{account.title}</Button>)}
              <Button variant="outline" onClick={openNew} disabled={!storageReady}><Plus/>Weiteren Vertrag übernehmen</Button>
              {compact && <Button variant="outline" onClick={()=>openEdit(selected)}><Pencil/>Vertragsangaben bearbeiten</Button>}
            </div>

          <AccountOverview
            staff={compact}
            account={selected}
            funds={funds}
            fundValues={fundValues}
            allocations={allocations.filter((item) => item.investment_id === selected.id)}
            snapshots={snapshots.filter((item) => item.investment_id === selected.id)}
          />
          {compact && <ContributionHistory key={selected.id} accountId={selected.id} onChanged={()=>{void load();onChanged?.();}}/>}
          <InvestmentGoalDialog open={goalOpen} onOpenChange={setGoalOpen} account={selected} onSaved={()=>{void load();onChanged?.();}}/>
        </>
      ) : null}

      </>}
      {view==="funds" && <FundPerformance />}
      {compact&&<div hidden={view!=="model"}><InvestmentCalculator staff={compact} birthDate={birthDate} funds={funds} fundValues={fundValues} onUseExisting={storageReady?openNew:undefined}/></div>}

      <InvestmentForm staff={compact} open={dialogOpen} setOpen={setDialogOpen} draft={draft} setDraft={setDraft} funds={funds} contracts={contracts} editing={Boolean(editing)} saving={saving} error={saveError} birthDate={birthDate} canEditBalance={compact} onExisting={id => { const account = accounts.find(item => item.contract_id === id); if (!account) return false; setSelectedId(account.id);setDialogOpen(false);setGoalOpen(true);return true; }} onSubmit={saveAccount} />
    </div>
  );
}

function GoalHero({ account, onEdit }: { account: InvestmentRow; onEdit: () => void }) {
  const meta = investmentGoals[account.goal_type] ?? investmentGoals.retirement;
  const progress = Math.min(100, account.goal_amount_cents ? (account.current_value_cents / account.goal_amount_cents) * 100 : 0);
  const remaining = Math.max(0, account.goal_amount_cents - account.current_value_cents);
  const months = monthsToGoal(account);

  return (
    <section className="relative min-h-[330px] overflow-hidden rounded-[1.6rem] bg-[#092e5d] shadow-[0_18px_52px_rgba(9,46,93,.2)]">
      <Image unoptimized src={meta.image} alt={meta.label} fill priority className="object-cover" sizes="(max-width: 1320px) 100vw, 1320px" />
      <div className="absolute inset-0 bg-gradient-to-r from-[#061f41] via-[#092e5d]/88 to-[#092e5d]/25" />
      <div className="relative z-10 flex min-h-[330px] max-w-3xl flex-col justify-end p-6 text-white sm:p-9">
        <div className="flex items-start justify-between gap-4">
          <div>
            <p className="text-sm font-semibold text-[#c2d2e6]">Dein Ziel</p>
            <h2 className="mt-1 text-3xl font-bold tracking-tight sm:text-4xl">{meta.label}</h2>
            <p className="mt-2 text-sm text-white/65">{account.title} · {investmentKinds[account.tax_model]}{account.status === "paused" ? " · In Vorbereitung / pausiert" : ""}</p>
          </div>
          <Button onClick={onEdit} variant="outline" className="shrink-0 border-white/25 bg-white/10 text-white hover:bg-white/20 hover:text-white" aria-label="Ziel und Bild auswählen"><Pencil /> <span className="hidden sm:inline">Ziel & Bild</span></Button>
        </div>
        <div className="mt-7 grid gap-4 sm:grid-cols-3">
          <HeroValue label="Bereits erreicht" value={euro.format(account.current_value_cents / 100)} />
          <HeroValue label="Fehlt noch" value={euro.format(remaining / 100)} />
          <HeroValue label="Voraussichtlich" value={progress >= 100 ? "Ziel erreicht" : account.status !== "active" ? "Derzeit pausiert / beendet" : months === null && account.tax_model !== "insurance" ? "Keine Schätzung" : formatDuration(months)} />
        </div>
        <div className="mt-6">
          <div className="mb-2 flex justify-between text-xs font-semibold"><span>{progress.toFixed(1).replace(".", ",")} % erreicht</span><span>Ziel: {euro.format(account.goal_amount_cents / 100)}</span></div>
          <Progress value={progress} className="h-3 bg-white/18 [&_[data-slot=progress-indicator]]:bg-[#a8c0dc]" />
        </div>
        {account.tax_model === "insurance" && <p className="mt-3 text-sm leading-5 text-white/75">Entwicklung bei planmäßiger Beitragszahlung.</p>}
        {account.tax_model !== "insurance" && <p className="mt-3 text-sm text-white/70">Rechnerische Zielzeit.</p>}
      </div>
    </section>
  );
}

function HeroValue({ label, value }: { label: string; value: string }) {
  return <div className="rounded-2xl border border-white/12 bg-white/10 p-4 backdrop-blur-sm"><p className="text-sm uppercase tracking-[.1em] text-white/55">{label}</p><p className="mt-2 text-xl font-bold">{value}</p></div>;
}

export function AccountOverview({ account, funds, fundValues, allocations, snapshots, staff=false }: { account: InvestmentRow; funds: FundRow[]; fundValues: FundValueRow[]; allocations: AllocationRow[]; snapshots: SnapshotRow[];staff?:boolean }) {
  const insurance = account.tax_model === "insurance";
  const details = account.product_details ?? {};
  const grants = account.tax_model === "retirement_depot" ? Number(details.grants_received ?? 0) * 100 : 0;
  const gain = account.current_value_cents - account.total_contributions_cents - grants;
  const chartData = snapshots.map((item) => ({ date: shortDate(item.value_date), value: item.value_cents / 100 }));
  const taxRule = getTaxRuleStatus(account);
  const taxModel = insurance ? currentTaxModel(account) : null;

  return (
    <div className={`mt-5 grid gap-5 ${staff?"xl:grid-cols-[1.1fr_.9fr]":""}`}>
      <Card className="border-0 shadow-[0_8px_30px_rgba(18,59,105,.08)]">
        <CardHeader><CardTitle className="text-[#092e5d]">Deine Entwicklung</CardTitle><CardDescription>So entwickelt sich dein Weg zum Ziel.</CardDescription></CardHeader>
        <CardContent>
          <div className="mb-5 grid gap-3 sm:grid-cols-3">
            <MiniMetric icon={Coins} label={staff ? "Aktueller Wert" : "Monatlich angesetzt"} value={euro.format((staff ? account.current_value_cents : account.monthly_contribution_cents) / 100)} />
            <MiniMetric icon={PiggyBank} label={insurance?"Angesetzte Einzahlungen":"Einzahlungen"} value={euro.format(account.total_contributions_cents / 100)} />
            <MiniMetric icon={ChartNoAxesCombined} label="Ergebnis" value={euro.format(gain / 100)} positive={gain >= 0} />
          </div>
          {chartData.length > 1 ? (
            <ChartContainer config={chartConfig} className="h-[260px] w-full aspect-auto">
              <LineChart data={chartData} margin={{ top: 8, right: 12, left: 6, bottom: 0 }}>
                <CartesianGrid vertical={false} strokeDasharray="3 3" />
                <XAxis dataKey="date" tickLine={false} axisLine={false} minTickGap={24} />
                <YAxis tickLine={false} axisLine={false} width={58} tickFormatter={(value) => `${Math.round(Number(value) / 1000)} T€`} />
                <ChartTooltip content={<ChartTooltipContent formatter={(value) => <span className="font-bold text-[#092e5d]">{euroDetailed.format(Number(value))}</span>} />} />
                <Line type="monotone" dataKey="value" stroke="var(--color-value)" strokeWidth={3} dot={{ fill: "#3b659c", r: 3 }} activeDot={{ r: 5 }} />
              </LineChart>
            </ChartContainer>
          ) : <div className="rounded-xl bg-[#f4f8fa] p-5 text-sm text-[#718195]">Nach dem nächsten gespeicherten Bewertungsstand erscheint hier der Verlauf.</div>}
          <p className="mt-4 text-sm leading-5 text-[#82909e]">{insurance ? "Modellierte Entwicklung anhand der hinterlegten Fondsaufteilung. Maßgeblich bleiben die Abrechnungen und Standmitteilungen des Produktgebers." : "Manuell erfasste Werte aus Depot-/Bankabrechnungen. Die Monatsfortschreibung der Fondspolice verändert diese Anlage nicht."}</p>
          <p className="mt-2 text-xs font-semibold text-[#557089]">Datenstand: {account.last_valuation_date ? shortDateLong(account.last_valuation_date) : "Startwert – noch kein Monatsabschluss"}</p>
        </CardContent>
      </Card>

      {!staff && insurance && <details className="rounded-2xl bg-white p-5 shadow-sm"><summary className="cursor-pointer font-semibold text-[#173b64]">Deine Fonds · {allocations.length} Bausteine</summary><div className="mt-4 grid gap-3 sm:grid-cols-2">{allocations.map(allocation=>{const fund=funds.find(row=>row.id===allocation.fund_id);return fund?<div key={fund.id} className="flex items-center justify-between gap-4 rounded-xl bg-[#f4f8fa] p-4 text-sm"><span className="font-semibold text-[#173b64]">{fund.short_name}</span><span className="shrink-0 text-[#2c4b73]">{formatPercent(allocation.allocation_pct)}</span></div>:null;})}</div></details>}
      {insurance ? staff && <Card className="border-0 shadow-[0_8px_30px_rgba(18,59,105,.08)]">
        <CardHeader><CardTitle className="text-[#092e5d]">Fondsaufteilung</CardTitle><CardDescription>Anteilspreis in EUR · Monatsveränderung.</CardDescription></CardHeader>
        <CardContent className="grid gap-3">
          {allocations.map((allocation) => {
            const fund = funds.find((item) => item.id === allocation.fund_id);
            const latest = latestValue(fundValues, allocation.fund_id);
            if (!fund) return null;
            return (
              <div key={fund.id} className="rounded-xl border border-[#e0e8ec] p-4">
                <div className="flex items-start justify-between gap-3"><div><p className="font-bold text-[#173b64]">{fund.short_name}</p><p className="mt-1 text-xs text-[#7c8b99]">{fund.isin} · {fund.share_class}</p></div><Badge className="border-0 bg-[#eef3f9] text-[#2c4b73]">{formatPercent(allocation.allocation_pct)}</Badge></div>
                <div className="mt-3 flex items-center justify-between text-sm"><span className="text-[#7a8998]">{latest ? `${fundPriceFormat.format(latest.unit_price)} · ${shortDate(latest.value_date)}` : "Noch kein Fondswert"}</span>{latest?.monthly_change_pct != null && <strong className={latest.monthly_change_pct >= 0 ? "text-[#2c4b73]" : "text-[#b2464e]"}>{latest.monthly_change_pct >= 0 ? "+" : ""}{formatPercent(latest.monthly_change_pct)}</strong>}</div>
                {fund.currency === "USD" && <p className="mt-2 text-sm leading-5 text-[#718195]">Anteilsklasse USD · Bewertung EUR.</p>}
              </div>
            );
          })}
          <div className="rounded-xl bg-[#f4f8fa] p-4 text-xs leading-5 text-[#718195]">
            <strong className="text-[#385776]">Kosten laut Policenmodell:</strong> {formatPercent(account.acquisition_cost_pct)} der vereinbarten Beitragssumme über {account.acquisition_cost_months} Monate, {formatPercent(account.contribution_admin_cost_pct)} beitragsbezogene Verwaltungskosten sowie vertraglich {euroDetailed.format(account.asset_admin_contractual_monthly_per_10000_cents / 100)} je 10.000 € Vertragsvermögen pro Monat. Aktuell werden nach Überschussverrechnung {euroDetailed.format(account.asset_admin_monthly_per_10000_cents / 100)} modelliert. Die Fondskosten von {formatPercent(account.fund_cost_pct)} sind in veröffentlichten Anteilspreisen bereits enthalten; Effektivkosten: {formatPercent(account.effective_cost_pct)}.
          </div>
        </CardContent>
      </Card>

      : <Card className="border-0 shadow-sm"><CardHeader><CardTitle>{investmentKinds[account.tax_model]}</CardTitle><CardDescription>Vertragsangaben und Guthaben laut Anbieter</CardDescription></CardHeader><CardContent className="space-y-3 text-sm">
        <p>Beginn: {account.contract_start_date ? shortDateLong(account.contract_start_date) : "Noch offen"}</p>
        <p>Monatlicher Beitrag: {euroDetailed.format(account.monthly_contribution_cents / 100)}</p>
        <p>{account.tax_model === "building_savings" ? "Guthabenzins" : "Renditeannahme"}: {details.forecast_rate_pct == null ? "Noch offen" : `${details.forecast_rate_pct} % p. a.`}</p>
        <p>Laufende Kosten: {details.annual_cost_pct == null ? "Noch offen" : `${details.annual_cost_pct} % p. a.`} · feste Kosten: {details.annual_fixed_cost == null ? "Noch offen" : euroDetailed.format(Number(details.annual_fixed_cost)) + " / Jahr"}</p>
        {account.tax_model === "building_savings" && <><p>Bausparsumme: {details.building_sum == null ? "Noch offen" : euroDetailed.format(Number(details.building_sum))}</p><p>Mindestansparung: {details.savings_target_pct ?? "Noch offen"} % · Darlehenszins: {details.loan_interest_pct ?? "Noch offen"} %</p><p>Abschlussgebühr: {details.acquisition_fee_pct ?? "Noch offen"} % · Bewertungszahl: {details.valuation_number ?? "Noch offen"}</p><p className="text-sm text-[#718195]">Zielstand: Guthaben ohne Darlehen.</p></>}
        {account.tax_model === "retirement_depot" && <><p>Erhaltene Zulagen: {euroDetailed.format(grants / 100)}</p><p>Zulagen separat ausgewiesen.</p><RetirementSummary details={details}/></>}
        <p className="text-sm text-[#718195]">Vor individuellen Steuern.</p>
      </CardContent></Card>}

      {insurance && taxModel && <details open={staff||undefined} className={`rounded-2xl bg-white p-5 shadow-sm ${staff?"xl:col-span-2":""}`}><summary className="cursor-pointer font-semibold text-[#173b64]">Kosten & steuerliche Übersicht</summary><Card className="mt-4 border-0 shadow-none">
        <CardHeader>
          <CardTitle className="text-[#092e5d]">Steuerliche Modellansicht</CardTitle>
          <CardDescription>Rechnerische Steuerreserve.</CardDescription>
        </CardHeader>
        <CardContent>
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            <MiniMetric icon={ChartNoAxesCombined} label="Bisheriger Unterschiedsbetrag" value={euro.format(taxModel.gain / 100)} positive={taxModel.gain >= 0} />
            <MiniMetric icon={ShieldCheck} label="Modellhafte Bemessungsgrundlage" value={euro.format(taxModel.taxBase / 100)} />
            <MiniMetric icon={Coins} label="Modell-Steuerreserve" value={euro.format(taxModel.tax / 100)} />
            <MiniMetric icon={PiggyBank} label="Wert nach Modellreserve" value={euro.format(taxModel.afterTax / 100)} />
          </div>
          <div className="mt-4 rounded-xl border border-[#c2d2e6] bg-[#eef3f9] p-4 text-xs leading-5 text-[#2c4b73]">
            <strong className="text-[#2c4b73]">Geplante 12/62-Prüfung:</strong> {taxRule} Steuerannahme: {formatPercent(account.model_tax_rate_pct ?? policyAssumptions.personalTaxRatePct)} bei erfüllter Regel, sonst 25 % zzgl. Solidaritätszuschlag.
          </div>
        </CardContent>
      </Card></details>}
    </div>
  );
}

function MiniMetric({ icon: Icon, label, value, positive }: { icon: typeof Coins; label: string; value: string; positive?: boolean }) {
  return <div className="rounded-xl bg-[#f4f8fa] p-4"><Icon className="size-4 text-[#2c4b73]" /><p className="mt-3 text-sm text-[#7b8998]">{label}</p><p className={`mt-1 font-bold ${positive === false ? "text-[#b2464e]" : "text-[#173b64]"}`}>{value}</p></div>;
}

function AdminInvestments() {
  const [automationReady, setAutomationReady] = useState(false);
  const [funds, setFunds] = useState<FundRow[]>([]);
  const [values, setValues] = useState<FundValueRow[]>([]);
  const [closedMonths, setClosedMonths] = useState<Set<string>>(new Set());
  const [valueDate, setValueDate] = useState(new Date().toISOString().slice(0, 10));
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [quoteCurrencies, setQuoteCurrencies] = useState<Record<string, QuoteCurrency>>({});
  const [usdPerEuro, setUsdPerEuro] = useState("");
  const [eurBasisConfirmed, setEurBasisConfirmed] = useState(false);
  const [catalogFunds, setCatalogFunds] = useState<FundRow[]>([]);
  const [allocatedFundIds, setAllocatedFundIds] = useState<string[]>([]);
  const [loadError, setLoadError] = useState(false);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [setupMissing, setSetupMissing] = useState(false);

  const load = async (resetDrafts = false) => {
    setLoadError(false);
    if (resetDrafts) setLoading(true);
    try {
    const client = await getSupabaseClient();
    const [fundResult, valueResult, snapshotResult, allocationResult] = await Promise.all([
      client.from("investment_funds").select("id,name,short_name,isin,provider,share_class,currency,sort_order,is_active").order("sort_order"),
      client.from("fund_values").select("id,fund_id,value_date,unit_price,monthly_change_pct").order("value_date", { ascending: false }),
      client.from("investment_snapshots").select("value_date,note").like("note", "Monatsfortschreibung%"),
      client.from("investment_allocations").select("fund_id"),
    ]);
    if (fundResult.error || valueResult.error || snapshotResult.error || allocationResult.error) throw new Error("fund data incomplete");
    setSetupMissing(false);
    {
      const nextValues = (valueResult.data as FundValueRow[] | null) ?? [];
      const allFunds = (fundResult.data as FundRow[] | null) ?? [];
      const nextFunds = allFunds.filter((fund) => fund.is_active !== false);
      setCatalogFunds(allFunds);
      setAllocatedFundIds([...new Set((allocationResult.data ?? []).map((row) => String(row.fund_id)))]);
      setFunds(nextFunds);
      setValues(nextValues);
      setDrafts((current) => !resetDrafts && Object.keys(current).length
        ? current
        : Object.fromEntries(nextValues.filter((value) => value.value_date === valueDate).map((value) => [value.fund_id, String(value.unit_price).replace(".", ",")])));
      setQuoteCurrencies((current) => !resetDrafts && Object.keys(current).length ? current : Object.fromEntries(nextFunds.map((fund) => [fund.id,
        nextValues.some((value) => value.fund_id === fund.id && value.value_date === valueDate) ? "EUR" : "",
      ])));
      setClosedMonths(new Set(((snapshotResult.data as ClosedMonthRow[] | null) ?? []).map((row) => monthKey(row.value_date))));
      if (resetDrafts) { setUsdPerEuro(""); setEurBasisConfirmed(false); }
    }
    } catch {
      setLoadError(true);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    // Initial administrative fund data load.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load();
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const saveValues = async (closeMonth: boolean) => {
    if (closeMonth && automationReady) return toast.info("Der Monatsabschluss erfolgt automatisch mit dem geprüften Kurspaket.");
    if (loadError || !inspectFundCatalog(catalogFunds, allocatedFundIds).ready) return toast.error("Bitte zuerst die vollständige Fondszuordnung korrigieren und erneut prüfen.");
    if (closeMonth && funds.some((fund) => fund.currency === "USD") && !eurBasisConfirmed) return toast.error("Bitte zuerst die EUR-Bewertungsbasis des Vormonats prüfen und bestätigen.");
    const entries = funds.map((fund) => ({ fund_id: fund.id, value_date: valueDate, unit_price: euroFundPrice(drafts[fund.id] || "", quoteCurrencies[fund.id] ?? "", usdPerEuro) }));
    if (!funds.length || entries.some((item) => item.unit_price == null)) return toast.error("Bitte alle Anteilspreise, ihre Währung und bei USD den Wechselkurs angeben. Dezimalwerte ohne Tausendertrennzeichen eingeben.");
    setSaving(true);
    try {
    const client = await getSupabaseClient();
    const { error } = await client.from("fund_values").upsert(entries, { onConflict: "fund_id,value_date" });
    if (error) {
      setSaving(false);
      if (/INVESTMENT_(ZIEL)?MONAT_BEREITS_ABGESCHLOSSEN/i.test(error.message)) {
        return toast.error("Dieser Monat wurde bereits auf Kundenkonten angewendet und ist deshalb gegen Änderungen gesperrt.");
      }
      return toast.error("Die Fondswerte konnten nicht gespeichert werden.");
    }
    if (closeMonth) {
      const { data, error: closeError } = await client.rpc("close_investment_month", { p_value_date: valueDate });
      if (closeError) {
        setSaving(false);
        return toast.error("Fondswerte gespeichert, die Kundenwerte konnten aber noch nicht fortgeschrieben werden.");
      }
      const result = data as { processed?: number; skipped?: number; already_closed?: number; total_active?: number } | null;
      const details = [
        result?.skipped ? `${result.skipped} wegen fehlender Grundlage übersprungen` : "",
        result?.already_closed ? `${result.already_closed} bereits abgeschlossen` : "",
      ].filter(Boolean).join(", ");
      const processedLabel = result?.total_active == null
        ? `${result?.processed ?? 0} Investments`
        : `${result?.processed ?? 0} von ${result.total_active} aktiven Investments`;
      toast.success(`${processedLabel} aktualisiert${details ? ` · ${details}` : ""}.`);
    } else {
      toast.success("Fondswerte gespeichert.");
    }
    // Preserve the entered USD price/rate after saving. Replacing it with the
    // converted EUR price would convert it a second time on the next click.
    await load();
    } catch {
      toast.error("Die Verbindung ist unterbrochen. Deine Eingaben bleiben erhalten; bitte den gespeicherten Stand vor einem erneuten Versuch prüfen.");
    } finally {
    setSaving(false);
    }
  };

  if (loading) return <LoadingCard label="Fondsverwaltung wird geladen …" />;
  if (loadError) return <Card><CardContent className="p-6"><p>Fondsdaten unvollständig. Keine Änderung gespeichert.</p><Button className="mt-4" onClick={() => void load(true)}><RefreshCw />Erneut laden</Button></CardContent></Card>;
  if (setupMissing) return <SetupNotice />;

  const catalog = inspectFundCatalog(catalogFunds, allocatedFundIds);
  const hasCompleteBaseline = funds.length > 0 && funds.every((fund) => values.some((value) => value.fund_id === fund.id && value.value_date < valueDate));
  const selectedDateAlreadyExists = funds.length > 0 && funds.every((fund) => values.some((value) => value.fund_id === fund.id && value.value_date === valueDate));
  const selectedMonthClosed = closedMonths.has(monthKey(valueDate));
  const needsUsdRate = funds.some((fund) => quoteCurrencies[fund.id] === "USD");
  const needsBasisReview = funds.some((fund) => fund.currency === "USD");
  const selectValueDate = (nextDate: string) => {
    setValueDate(nextDate);
    setDrafts(Object.fromEntries(values.filter((value) => value.value_date === nextDate).map((value) => [value.fund_id, String(value.unit_price).replace(".", ",")])));
    setQuoteCurrencies(Object.fromEntries(funds.map((fund) => [fund.id,
      values.some((value) => value.fund_id === fund.id && value.value_date === nextDate) ? "EUR" : "",
    ])));
    setUsdPerEuro("");
    setEurBasisConfirmed(false);
  };

  return (
    <div>
      <SectionIntro eyebrow="Administration" title="Fondswerte & Automatik" description="Monatsaktualisierung und Kontrolle der vier Fonds. Depot-, Bauspar- und andere Guthabenstände werden am jeweiligen Kundeninvestment aus der Anbieterabrechnung gepflegt." />
      <FundAutomationStatus onReady={setAutomationReady}/>
      <details open={!automationReady||undefined} className="mb-5 rounded-2xl border border-[#dbe7ed] p-4"><summary className="cursor-pointer font-semibold text-[#173b64]">Startwerte & manuelle Kontrolle</summary><div className="mt-5">
      <FundCatalogNotice funds={catalogFunds} allocatedFundIds={allocatedFundIds} onRefresh={() => { if (!saving) void load(true); }} />
      <div className="mb-5 grid gap-3 md:grid-cols-3">
        <MiniMetric icon={ShieldCheck} label="Passende Fondsklassen" value={`${catalog.rows.filter((row) => row.ready).length} von 4`} positive={catalog.ready} />
        <MiniMetric icon={ChartNoAxesCombined} label="Bewertungsgrundlage" value={hasCompleteBaseline ? "Vormonat vorhanden" : "Ersten Basiswert speichern"} positive={hasCompleteBaseline} />
        <MiniMetric icon={RefreshCw} label="Gewählter Monat" value={selectedMonthClosed ? "Abgeschlossen & gesperrt" : selectedDateAlreadyExists ? "Werte gespeichert, noch offen" : "Noch nicht erfasst"} positive={selectedMonthClosed || selectedDateAlreadyExists} />
      </div>
      <Card className="border-0 shadow-[0_8px_30px_rgba(18,59,105,.08)]">
        <CardHeader className="sm:flex-row sm:items-end sm:justify-between">
          <div><CardTitle className="text-[#092e5d]">Monatswerte</CardTitle><CardDescription>Entwicklung ab dem zweiten Monatswert.</CardDescription></div>
          <label className="field-label w-full sm:w-48">Bewertungsdatum<Input type="date" disabled={saving || !catalog.ready} value={valueDate} onChange={(event) => selectValueDate(event.target.value)} /></label>
        </CardHeader>
        <CardContent className="grid gap-3">
          <p className="rounded-xl bg-[#f4f8fa] p-4 text-sm leading-6 text-[#557089]">Bewertungswert in EUR; Quellenwährung und Datum prüfen.</p>
          {needsUsdRate && <label className="field-label rounded-xl border border-[#c2d2e6] bg-[#eef3f9] p-4">Wechselkurs am {shortDateLong(valueDate)}: 1 EUR = wie viele USD?
            <Input className="mt-2 max-w-xs" inputMode="decimal" disabled={saving || selectedMonthClosed || !catalog.ready} value={usdPerEuro} onChange={(event) => { setUsdPerEuro(event.target.value); setEurBasisConfirmed(false); }} placeholder="USD je 1 EUR, ohne Tausendertrennzeichen" />
            <span className="mt-2 block text-sm font-normal">EUR-Wert = USD-Anteilspreis ÷ Wechselkurs. Kein vorbelegter oder geschätzter Kurs.</span>
          </label>}
          {funds.map((fund) => {
            const latest = latestValue(values, fund.id);
            const quoteCurrency = quoteCurrencies[fund.id] ?? "";
            const converted = euroFundPrice(drafts[fund.id] ?? "", quoteCurrency, usdPerEuro);
            return (
              <div key={fund.id} className="grid gap-4 rounded-xl border border-[#e0e8ec] p-4 lg:grid-cols-[1fr_180px_230px] lg:items-center">
                <div><p className="font-bold text-[#173b64]">{fund.short_name}</p><p className="mt-1 text-xs text-[#718195]">{fund.isin} · {fund.share_class} · {fund.provider}</p></div>
                <div><p className="data-label">Gespeicherter EUR-Wert</p><p className="mt-1 text-sm font-semibold text-[#385776]">{latest ? `${fundPriceFormat.format(latest.unit_price)} · ${shortDateLong(latest.value_date)}` : "Noch nicht vorhanden"}</p><p className="mt-1 text-xs text-[#8a98a5]">{values.filter((value) => value.fund_id === fund.id).length} Monatswert(e)</p></div>
                <div className="space-y-2">
                  <label className="field-label">Währung der Preisquelle
                    <Select disabled={saving || selectedMonthClosed || !catalog.ready} value={quoteCurrency || "choose"} onValueChange={(value) => { setQuoteCurrencies((current) => ({ ...current, [fund.id]: value === "choose" ? "" : value as QuoteCurrency })); setDrafts((current) => ({ ...current, [fund.id]: "" })); setEurBasisConfirmed(false); }}>
                      <SelectTrigger className="mt-1 w-full"><SelectValue /></SelectTrigger>
                      <SelectContent><SelectItem value="choose">Bitte auswählen</SelectItem><SelectItem value="EUR">EUR-Bewertungswert</SelectItem><SelectItem value="USD">USD-Anteilspreis</SelectItem></SelectContent>
                    </Select>
                  </label>
                  <label className="field-label">Anteilspreis {quoteCurrency && `(${quoteCurrency})`}<Input inputMode="decimal" disabled={saving || selectedMonthClosed || !catalog.ready} value={drafts[fund.id] ?? ""} onChange={(event) => { setDrafts((current) => ({ ...current, [fund.id]: event.target.value })); setEurBasisConfirmed(false); }} placeholder="z. B. 68,73" /></label>
                  {converted != null && <p className="text-sm font-semibold text-[#2c4b73]">Wird gespeichert: {fundPriceFormat.format(converted)}</p>}
                </div>
              </div>
            );
          })}
          {needsBasisReview && hasCompleteBaseline && !selectedMonthClosed && <label className="flex items-start gap-3 rounded-xl border border-[#f0d4a3] bg-[#fff8e9] p-4 text-sm leading-6 text-[#7c5a1c]">
            <Checkbox disabled={saving} checked={eurBasisConfirmed} onCheckedChange={(checked) => setEurBasisConfirmed(checked === true)} className="mt-1 shrink-0" />
            <span>EUR-Vergleichswerte derselben ISIN geprüft; ungeklärte Altwerte nicht fortschreiben.</span>
          </label>}
          <div className="flex flex-col gap-2 pt-2 sm:flex-row sm:justify-end">
            <Button variant="outline" disabled={saving || selectedMonthClosed || !catalog.ready} onClick={() => void saveValues(false)}>{saving && <LoaderCircle className="animate-spin" />} Nur Werte speichern</Button>
            {!automationReady && <Button disabled={saving || !hasCompleteBaseline || selectedMonthClosed || !catalog.ready || (needsBasisReview && !eurBasisConfirmed)} onClick={() => void saveValues(true)} className="bg-[#092e5d] hover:bg-[#16477c]">{saving ? <LoaderCircle className="animate-spin" /> : <RefreshCw />} Werte speichern & Kunden aktualisieren</Button>}
          </div>
          {selectedMonthClosed && <p className="rounded-xl border border-[#c2d2e6] bg-[#eef3f9] px-4 py-3 text-sm leading-5 text-[#2c4b73]">Monat abgeschlossen · Werte gesperrt.</p>}
          {!hasCompleteBaseline && <p className="rounded-xl border border-[#f0d4a3] bg-[#fff8e9] px-4 py-3 text-sm leading-5 text-[#7c5a1c]">Zuerst einen früheren Basiswert speichern.</p>}
        </CardContent>
      </Card>
      <Card className="mt-5 border-0 shadow-[0_8px_30px_rgba(18,59,105,.08)]">
        <CardHeader><CardTitle className="text-[#092e5d]">Letzte Monatswerte</CardTitle><CardDescription>Gespeicherte Anteilspreise und Monatsveränderungen.</CardDescription></CardHeader>
        <CardContent className="grid gap-4 lg:grid-cols-2">
          {funds.map((fund) => (
            <div key={fund.id} className="rounded-xl border border-[#e0e8ec] p-4">
              <p className="font-bold text-[#173b64]">{fund.short_name}</p>
              <p className="mt-1 text-xs text-[#718195]">{fund.isin} · {fund.share_class}</p>
              <div className="mt-3 divide-y divide-[#e7edf0]">
                {values.filter((value) => value.fund_id === fund.id).slice(0, 4).map((value) => (
                  <div key={value.id} className="grid grid-cols-[1fr_auto_auto] items-center gap-3 py-2 text-sm">
                    <span className="text-[#718195]">{shortDateLong(value.value_date)}</span>
                    <span className="font-semibold text-[#173b64]">{fundPriceFormat.format(value.unit_price)}</span>
                    <span className={value.monthly_change_pct == null ? "text-[#8a98a5]" : value.monthly_change_pct >= 0 ? "font-semibold text-[#2c4b73]" : "font-semibold text-[#b2464e]"}>{value.monthly_change_pct == null ? "Basis" : `${value.monthly_change_pct >= 0 ? "+" : ""}${formatPercent(value.monthly_change_pct)}`}</span>
                  </div>
                ))}
                {!values.some((value) => value.fund_id === fund.id) && <p className="py-3 text-sm text-[#8a98a5]">Noch kein Wert gespeichert.</p>}
              </div>
            </div>
          ))}
        </CardContent>
      </Card>
      </div></details>
      <InvestmentCalculator staff funds={funds} fundValues={values}/>
    </div>
  );
}


function SectionIntro({ eyebrow, title, description, action }: { eyebrow: string; title: ReactNode; description: string; action?: ReactNode }) {
  return <div className="mb-6 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between"><div><p className="text-sm font-bold uppercase tracking-[0.15em] text-[#2c4b73]">{eyebrow}</p><h2 className="mt-1 text-2xl font-bold tracking-tight text-[#092e5d]">{title}</h2><p className="mt-2 max-w-3xl text-sm leading-6 text-[#718195]">{description}</p></div>{action}</div>;
}

function NumberField({ label, value, setValue, suffix, step = "1" }: { label: string; value: number; setValue: (value: number) => void; suffix: string; step?: string }) {
  return <label className="field-label">{label}<span className="relative block"><Input type="number" min="0" step={step} value={value} onChange={(event) => setValue(Number(event.target.value))} className="pr-16" /><span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-xs font-semibold text-[#7c8a99]">{suffix}</span></span></label>;
}

function ResultLine({ label, value, accent = false }: { label: string; value: string; accent?: boolean }) {
  return <div className="flex items-center justify-between gap-4 text-sm"><span className="text-white/55">{label}</span><strong className={accent ? "text-[#a8c0dc]" : "text-white"}>{value}</strong></div>;
}

function LoadingCard({ label }: { label: string }) {
  return <Card className="border-0 shadow-sm"><CardContent className="flex items-center gap-2 p-6 text-sm text-[#718195]"><LoaderCircle className="size-4 animate-spin" />{label}</CardContent></Card>;
}

function SetupNotice() {
  return <Card className="border border-[#edd9af] bg-[#fff9ec] shadow-none"><CardContent className="flex items-start gap-3 p-5 text-sm leading-6 text-[#755c2c]"><ShieldCheck className="mt-0.5 size-5 shrink-0" /><div><p className="font-bold">Investmentbereich vorbereitet</p><p>Fondsverwaltung derzeit nicht verfügbar.</p></div></CardContent></Card>;
}

function latestValue(values: FundValueRow[], fundId: string) {
  return values.find((item) => item.fund_id === fundId) ?? null;
}

function parseNumber(value: string) {
  const cleaned = value.trim().replace(/\s/g, "");
  if (!cleaned) return 0;
  const normalized = cleaned.includes(",") ? cleaned.replace(/\./g, "").replace(",", ".") : cleaned;
  const number = Number(normalized);
  return Number.isFinite(number) ? number : 0;
}

function centsToInput(value: number) {
  return (value / 100).toFixed(2).replace(".", ",");
}

function formatPercent(value: number) {
  return `${new Intl.NumberFormat("de-DE", { maximumFractionDigits: 2 }).format(value)} %`;
}

function shortDate(value: string) {
  return new Intl.DateTimeFormat("de-DE", { month: "short", year: "2-digit" }).format(new Date(`${value.slice(0, 10)}T12:00:00`));
}

function shortDateLong(value: string) {
  return new Intl.DateTimeFormat("de-DE", { day: "2-digit", month: "2-digit", year: "numeric" }).format(new Date(`${value.slice(0, 10)}T12:00:00`));
}

function monthKey(value: string) {
  return value.slice(0, 7);
}

function monthsToGoal(account: InvestmentRow) {
  if (account.current_value_cents >= account.goal_amount_cents) return 0;
  if (account.tax_model !== "insurance") {
    const details = account.product_details ?? {};
    if (details.forecast_rate_pct == null || details.annual_cost_pct == null || details.annual_fixed_cost == null) return null;
    const rate = (Number(details.forecast_rate_pct) - Number(details.annual_cost_pct)) / 100 / 12;
    let value = account.current_value_cents;
    for (let month = 1; month <= 1200; month++) {
      value = Math.max(0, (value + account.monthly_contribution_cents - Number(details.annual_fixed_cost) * 100 / 12) * (1 + rate));
      if (value >= account.goal_amount_cents) return month;
    }
    return null;
  }
  let current = account.current_value_cents;
  const rate = Math.max(-0.99, (account.expected_return_pct - account.fund_cost_pct) / 100) / 12;
  const elapsed = account.contract_start_date ? Math.max(0, monthsBetween(account.contract_start_date, new Date().toISOString().slice(0, 10))) : account.acquisition_cost_months;
  const monthlyAcquisitionCost = account.acquisition_cost_months > 0
    ? account.agreed_contribution_sum_cents * account.acquisition_cost_pct / 100 / account.acquisition_cost_months
    : 0;
  for (let month = 1; month <= 1200; month += 1) {
    const acquisitionCost = elapsed + month <= account.acquisition_cost_months ? monthlyAcquisitionCost : 0;
    const contributionAdmin = account.monthly_contribution_cents * account.contribution_admin_cost_pct / 100;
    const assetAdmin = current / 1_000_000 * account.asset_admin_monthly_per_10000_cents;
    const netContribution = Math.max(0, account.monthly_contribution_cents - acquisitionCost - contributionAdmin);
    current = Math.max(0, (current + netContribution - assetAdmin) * (1 + rate));
    if (current >= account.goal_amount_cents) return month;
  }
  return null;
}

function formatDuration(months: number | null) {
  if (months == null) return "Nicht erreichbar";
  if (months === 0) return "Ziel erreicht";
  const years = Math.floor(months / 12);
  const rest = months % 12;
  if (!years) return `${rest} Monate`;
  return `${years} J.${rest ? ` ${rest} Mon.` : ""}`;
}

function getTaxRuleStatus(account: InvestmentRow) {
  if (!account.contract_start_date || !account.planned_payout_date || account.planned_payout_age == null) return "Für die Prüfung fehlen Vertragsbeginn, Auszahlungsdatum oder Auszahlungsalter.";
  const durationMonths = monthsBetween(account.contract_start_date, account.planned_payout_date);
  if (qualifiesFor1262(account)) return `Voraussichtlich erfüllt (${Math.floor(durationMonths / 12)} Jahre Laufzeit, Auszahlung mit ${account.planned_payout_age}).`;
  return `Nicht erfüllt (${Math.floor(durationMonths / 12)} Jahre Laufzeit, Auszahlung mit ${account.planned_payout_age}); erforderlich sind mindestens 12 Jahre und Alter 62.`;
}

export function qualifiesFor1262(account: InvestmentRow) {
  if (account.tax_model !== "insurance") return false;
  if (!account.contract_start_date || !account.planned_payout_date || account.planned_payout_age == null) return false;
  return monthsBetween(account.contract_start_date, account.planned_payout_date) >= 144 && account.planned_payout_age >= 62;
}

export function currentTaxModel(account: InvestmentRow) {
  if (account.tax_model !== "insurance") throw new Error("Insurance tax model only");
  const gain = Math.max(0, account.current_value_cents - account.total_contributions_cents);
  const investmentExemption = Math.min(100, Math.max(0, account.insurance_investment_exemption_pct ?? 15)) / 100;
  const afterInvestmentExemption = gain * (1 - investmentExemption);
  const qualifies = qualifiesFor1262(account);
  const taxBase = qualifies ? afterInvestmentExemption * 0.5 : afterInvestmentExemption;
  const modelTaxRate = Math.min(100, Math.max(0, account.model_tax_rate_pct ?? policyAssumptions.personalTaxRatePct)) / 100;
  const tax = qualifies ? taxBase * modelTaxRate : taxBase * 0.25 * 1.055;
  return {
    gain,
    taxBase,
    tax,
    afterTax: Math.max(0, account.current_value_cents - tax),
  };
}

function monthsBetween(start: string, end: string) {
  const startDate = new Date(`${start.slice(0, 10)}T12:00:00`);
  const endDate = new Date(`${end.slice(0, 10)}T12:00:00`);
  return Math.max(0, (endDate.getFullYear() - startDate.getFullYear()) * 12 + endDate.getMonth() - startDate.getMonth());
}

export function projectInsurance(input: { start: number; monthly: number; years: number; returnRate: number; fundCostRate: number; acquisitionCostRate: number; contributionAdminRate: number; assetAdminMonthly: number; payoutAge: number; personalTaxRate: number }) {
  const months = Math.max(0, Math.round(input.years * 12));
  const contributionMonths = Math.min(60, Math.max(1, months));
  const agreedContributionSum = input.monthly * months;
  const acquisitionCostTotal = agreedContributionSum * input.acquisitionCostRate / 100;
  const acquisitionCostMonthly = acquisitionCostTotal / contributionMonths;
  const rate = Math.max(-0.99, (input.returnRate - input.fundCostRate) / 100) / 12;
  let nominal = Math.max(0, input.start);
  let contractCosts = 0;
  let fundCosts = 0;

  for (let month = 1; month <= months; month += 1) {
    const acquisitionCost = month <= contributionMonths ? acquisitionCostMonthly : 0;
    const contributionAdmin = input.monthly * input.contributionAdminRate / 100;
    const assetAdmin = nominal / 10_000 * input.assetAdminMonthly;
    const netContribution = Math.max(0, input.monthly - acquisitionCost - contributionAdmin);
    fundCosts += Math.max(0, nominal + netContribution - assetAdmin) * input.fundCostRate / 100 / 12;
    nominal = Math.max(0, (nominal + netContribution - assetAdmin) * (1 + rate));
    contractCosts += acquisitionCost + contributionAdmin + assetAdmin;
  }

  const contributions = Math.max(0, input.start) + Math.max(0, input.monthly) * months;
  const gain = nominal - contributions;
  const taxableInvestmentGain = Math.max(0, gain) * 0.85;
  const qualifiesFor1262 = input.years >= 12 && input.payoutAge >= 62;
  const tax = qualifiesFor1262
    ? taxableInvestmentGain * 0.5 * Math.max(0, input.personalTaxRate) / 100
    : taxableInvestmentGain * 0.25 * 1.055;
  const afterTax = nominal - tax;
  const real = afterTax / Math.pow(1.02, Math.max(0, input.years));
  return { nominal, contributions, gain, tax, afterTax, real, totalCosts: contractCosts + fundCosts, qualifiesFor1262, acquisitionCostMonthly, acquisitionCostTotal, acquisitionCostMonths: contributionMonths };
}

function isStaff(role: AppProfile["role"]) {
  return role === "admin" || role === "backoffice";
}
