/** Statement values take precedence. Missing contributions can be explicitly modelled from the payment plan. */
import { contributionPlan } from "./investment-payment-plan";
export const investmentKinds = {
  insurance: "Fondsgebundene Versicherung",
  depot: "Depot / Fonds- oder ETF-Sparplan",
  building_savings: "Bausparvertrag",
  retirement_depot: "Altersvorsorgedepot ab 2027",
  other: "Sonstige Anlage",
} as const;
export type InvestmentKind = keyof typeof investmentKinds;
export type ProductDetails = Record<string, string | number | boolean | null>;
export type ContractOption = {
  id: string; provider: string; product_name: string; category?: string; status?: string;
  contract_number: string | null; start_date: string | null; end_date: string | null;
  contribution_cents: number | null; payment_frequency: string;
  investment_kind?: InvestmentKind | null; current_value_cents?: number | null;
  total_contributions_cents?: number | null; agreed_contribution_sum_cents?: number | null;
  valuation_date?: string | null;
};
export type AccountDraft = {
  request_id: string; contract_mode: "existing" | "new"; contract_id: string;
  kind: InvestmentKind; status: "active" | "paused" | "ended"; provider: string; product_name: string; contract_number: string;
  payment_frequency: string; contract_contribution: string; one_off: string;
  title: string; current_value: string; contributions: string; monthly: string;
  contract_start_date: string; planned_payout_date: string; planned_payout_age: string;
  agreed_contribution_sum: string; valuation_date: string;
  goal_type: "retirement" | "car" | "home" | "travel"; goal_amount: string; goal_date: string;
  allocations: Record<string, string>; details: ProductDetails; import_note: string;
};
export const investmentUpdatePath = "/updates/LoewenAss_V39_Investment_Speicherung.sql";

export function moneyInput(value: number | null | undefined) {
  return value == null ? "" : (value / 100).toFixed(2).replace(".", ",");
}
export function readDecimal(value: string): number | null {
  const raw = value.trim().replace(/\s/g, "");
  if (!raw || !/^(?:\d+|\d{1,3}(?:\.\d{3})+)(?:,\d+)?$|^\d+\.\d+$/.test(raw)) return null;
  const n = Number(raw.includes(",") || /^\d{1,3}(?:\.\d{3})+$/.test(raw) ? raw.replace(/\./g, "").replace(",", ".") : raw);
  return Number.isFinite(n) && n >= 0 ? n : null;
}
export function readMoney(value: string) {
  const n = readDecimal(value);
  return n == null || n > 1e10 ? null : Math.round(n * 100);
}
export function monthCount(start: string, end: string) {
  if (!start || !end || end < start) return 0;
  const a = new Date(start + "T12:00:00Z"), b = new Date(end + "T12:00:00Z");
  return (b.getUTCFullYear() - a.getUTCFullYear()) * 12 + b.getUTCMonth() - a.getUTCMonth();
}
export function monthlyFromContract(amount: number | null, frequency: string): number | null {
  if (amount == null || frequency === "unknown") return null;
  const divisor: Record<string, number> = { monthly: 1, quarterly: 3, semiannual: 6, annual: 12 };
  return frequency === "single" ? 0 : divisor[frequency] ? Math.round(amount / divisor[frequency]) : null;
}
export function kindFromContract(contract: ContractOption): InvestmentKind {
  if (contract.investment_kind && contract.investment_kind in investmentKinds) return contract.investment_kind;
  const label = `${contract.category ?? ""} ${contract.product_name}`.toLowerCase();
  if (/altersvorsorgedepot|standarddepot/.test(label)) return "retirement_depot";
  if (/bauspar/.test(label)) return "building_savings";
  // Do not apply the private insurance model to Riester, Rürup or bAV.
  if (/riester|rürup|basisrente|betriebliche/.test(label)) return "other";
  if (/depot|etf|fondssparplan|investment/.test(label) && !/versicherung/.test(label)) return "depot";
  return /fondsgebundene|private rentenversicherung/.test(label) ? "insurance" : "other";
}
export function ageOnDate(birth: string | null, date: string): string {
  if (!birth || !date || date < birth) return "";
  let age = Number(date.slice(0,4)) - Number(birth.slice(0,4));
  if (date.slice(5) < birth.slice(5)) age--;
  return String(age);
}
export function applyContract(draft: AccountDraft, contract: ContractOption, birthDate: string | null): AccountDraft {
  const monthly = monthlyFromContract(contract.contribution_cents, contract.payment_frequency);
  const plan = contributionPlan({startDate:contract.start_date??"",endDate:contract.end_date??"",amountCents:contract.contribution_cents,frequency:contract.payment_frequency});
  const calculatedSum = plan?.totalCents ?? null;
  const assumed = contract.total_contributions_cents == null && plan && contract.valuation_date && contract.start_date
    ? contract.valuation_date < contract.start_date ? 0 : plan.initialCents + plan.periods.filter(period=>period.date<=contract.valuation_date!).reduce((sum,period)=>sum+period.paymentCents,0)
    : null;
  return {
    ...draft, contract_mode: "existing", contract_id: contract.id, kind: kindFromContract(contract),
    provider: contract.provider, product_name: contract.product_name, contract_number: contract.contract_number ?? "",
    payment_frequency: contract.payment_frequency, contract_contribution: moneyInput(contract.contribution_cents), one_off: "",
    title: `${contract.provider} · ${contract.product_name}`,
    current_value: moneyInput(contract.current_value_cents), contributions: moneyInput(contract.total_contributions_cents ?? assumed),
    monthly: moneyInput(monthly), contract_start_date: contract.start_date ?? "", planned_payout_date: contract.end_date ?? "",
    planned_payout_age: ageOnDate(birthDate, contract.end_date ?? ""),
    agreed_contribution_sum: moneyInput(contract.agreed_contribution_sum_cents ?? calculatedSum),
    valuation_date: contract.valuation_date ?? "", details: {agreed_sum_from_contract:contract.agreed_contribution_sum_cents!=null,contributions_assumed:assumed!=null},
    goal_amount: draft.goal_amount || (calculatedSum ? moneyInput(calculatedSum) : ""),
    import_note: `Bekannte Vertragsdaten wurden übernommen.${contract.agreed_contribution_sum_cents == null && calculatedSum != null ? " Die Beitragssumme ist aus Zahlungsweise und Laufzeit vorgeschlagen." : ""}`,
  };
}
export function blankInvestment(fundIds: string[], hasContracts: boolean): AccountDraft {
  return {
    request_id: crypto.randomUUID(), contract_mode: hasContracts ? "existing" : "new", contract_id: "",
    kind: "insurance", status: "active", provider: "", product_name: "", contract_number: "", payment_frequency: "monthly", contract_contribution: "", one_off: "",
    title: "", current_value: "", contributions: "", monthly: "", contract_start_date: "", planned_payout_date: "", planned_payout_age: "",
    agreed_contribution_sum: "", valuation_date: "", goal_type: "retirement", goal_amount: "", goal_date: "",
    allocations: Object.fromEntries(fundIds.map(id => [id, fundIds.length === 4 ? "25" : ""])), details: {}, import_note: "",
  };
}
export function updateContributionPlan(draft: AccountDraft): AccountDraft {
  const plan = contributionPlan({ startDate:draft.contract_start_date,endDate:draft.planned_payout_date,amountCents:readMoney(draft.contract_contribution),frequency:draft.payment_frequency,oneOffCents:readMoney(draft.one_off.trim()||"0") });
  return {...draft,monthly:moneyInput(monthlyFromContract(readMoney(draft.contract_contribution),draft.payment_frequency)),agreed_contribution_sum:draft.details.agreed_sum_from_contract===true?draft.agreed_contribution_sum:moneyInput(plan?.totalCents),goal_amount:draft.goal_amount||(plan?.totalCents?moneyInput(plan.totalCents):"")};
}
export function investmentSaveMessage(error: { code?: string; message?: string }) {
  const code = error.code ?? "VERBINDUNG";
  if (["PGRST202", "PGRST204", "42703", "42883"].includes(code)) return "Die Datenbank-Erweiterung V39 fehlt noch. Bitte durch die Verwaltung aktivieren lassen. Deine Eingaben bleiben erhalten.";
  const messages: Record<string, string> = {
    LA39_ACCESS: "Du hast für dieses Kundenkonto keine Schreibberechtigung.",
    LA39_CONTRACT: "Der Vertrag fehlt oder gehört zu einem anderen Kunden. Bitte erneut auswählen.",
    LA39_LINKED: "Zu diesem Vertrag gibt es bereits ein Investment. Bitte dieses bearbeiten.",
    LA39_VALUES: "Bitte Beträge, Bezeichnung, Bewertungsdatum und Laufzeit prüfen.",
    LA39_ALLOCATION: "Die aktiven Fonds müssen zusammen genau 100 % ergeben.",
    LA39_HISTORY: "Für dieses Datum ist bereits ein Monatsabschluss gespeichert. Bitte einen neuen Bewertungsstichtag wählen.",
    LA39_RETIREMENT: "Bitte Beginn ab 2027, Förderangaben und Auszahlungsregeln des Altersvorsorgedepots prüfen.",
    LA39_STALE: "Es liegt bereits ein neuerer Bewertungsstand vor. Bitte das Investment neu öffnen.",
  };
  const key = Object.keys(messages).find(key => error.message?.includes(key));
  if (key) return messages[key];
  if (code === "42501") return "Die Datenbank hat die Speicherung wegen fehlender Berechtigung abgelehnt (42501). Deine Eingaben bleiben erhalten.";
  if (["22P02", "22003", "22007", "22008", "23514"].includes(code)) return `Bitte Datumsangaben, Beträge und Prozentwerte prüfen (${code}). Deine Eingaben bleiben erhalten.`;
  return `Speichern fehlgeschlagen (Fehlercode ${code.replace(/[^A-Z0-9_]/gi, "").slice(0,24)}). Deine Eingaben bleiben erhalten. Bitte diesen Fehlercode der Verwaltung nennen.`;
}
