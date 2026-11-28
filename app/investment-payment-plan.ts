import {MODEL_ASSUMPTIONS} from '../lib/model-assumptions.mjs';
/** Scheduled contributions are planned amounts, never a substitute for actual account statements. */
export const paymentFrequencies = {
  monthly: "Monatlich", quarterly: "Vierteljährlich", semiannual: "Halbjährlich", annual: "Jährlich", single: "Einmalig",
} as const;

function parseDate(value: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const date = new Date(value + "T12:00:00Z");
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value ? date : null;
}
function addMonths(start: Date, months: number) {
  const date = new Date(Date.UTC(start.getUTCFullYear(), start.getUTCMonth() + months, 1, 12));
  const lastDay = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + 1, 0)).getUTCDate();
  date.setUTCDate(Math.min(start.getUTCDate(), lastDay));
  return date;
}
export function contributionPlan(input: { startDate: string; endDate: string; amountCents: number | null; frequency: string; oneOffCents?: number | null }) {
  const start = parseDate(input.startDate), end = parseDate(input.endDate);
  const oneOff = input.oneOffCents ?? 0;
  const step = ({ monthly: 1, quarterly: 3, semiannual: 6, annual: 12, single: 0 } as Record<string, number>)[input.frequency];
  if (!start || !end || end <= start || end > addMonths(start, 1440) || input.amountCents == null || !Number.isSafeInteger(input.amountCents) || input.amountCents < 0 || input.oneOffCents === null || !Number.isSafeInteger(oneOff) || oneOff < 0 || step === undefined) return null;
  const periods: { date: string; paymentCents: number; fraction: number }[] = [];
  let fullMonths = 0;
  for (let month = 0; month < 1440; month++) {
    const date = addMonths(start, month);
    if (date >= end) break;
    const next = addMonths(start, month + 1);
    const fraction = Math.min(1, (end.getTime() - date.getTime()) / (next.getTime() - date.getTime()));
    if (fraction === 1) fullMonths++;
    periods.push({ date: date.toISOString().slice(0, 10), paymentCents: step > 0 && month % step === 0 ? input.amountCents : 0, fraction });
  }
  const remainingDays = Math.round((end.getTime() - addMonths(start, fullMonths).getTime()) / 86_400_000);
  const recurringTotalCents = periods.reduce((sum, period) => sum + period.paymentCents, 0);
  const initialCents = oneOff + (step === 0 ? input.amountCents : 0);
  const years = periods.reduce((sum, period) => sum + period.fraction, 0) / 12;
  return {
    periods, fullMonths, remainingDays, years, initialCents, recurringTotalCents,
    totalCents: initialCents + recurringTotalCents,
    paymentCount: step === 0 ? 1 : periods.filter(period => period.paymentCents > 0).length,
    twelveYears: end >= addMonths(start, 144),
    durationLabel: [Math.floor(fullMonths / 12) ? `${Math.floor(fullMonths / 12)} Jahre` : "", fullMonths % 12 ? `${fullMonths % 12} Monate` : "", remainingDays ? `${remainingDays} Tage` : ""].filter(Boolean).join(", "),
  };
}
export type ContributionPlan = NonNullable<ReturnType<typeof contributionPlan>>;

export function projectPaymentPlan(plan: ContributionPlan, input: { insurance: boolean; returnPct: number; fundCostPct: number; payoutAge: number | null; contributionAdminPct?: number; acquisitionPct?: number; assetMonthlyPer10000?: number; taxPct?: number; annualFixedCost?: number }) {
  const costMonths = Math.min(60, plan.periods.length);
  // The verified policy model prices recurring premiums. Tariff-specific one-off fees are not inferred.
  const acquisitionTotal = input.insurance ? plan.recurringTotalCents / 100 * (input.acquisitionPct ?? 2.5) / 100 : 0;
  const acquisitionMonthly = acquisitionTotal / Math.max(1, costMonths);
  let value = plan.initialCents / 100, contractCosts = 0, fundCosts = 0, paid = plan.initialCents / 100;
  const series = [{month:0,value,contributions:paid}];
  plan.periods.forEach((period, index) => {
    const payment = period.paymentCents / 100;
    const acquisition = index < costMonths ? acquisitionMonthly : 0;
    const administration = input.insurance ? payment * (input.contributionAdminPct ?? 9.5) / 100 + Math.max(0, value) / 10000 * (input.assetMonthlyPer10000 ?? 1.25) * period.fraction : 0;
    const fixed = (input.annualFixedCost ?? 0) / 12 * period.fraction;
    value += payment - acquisition - administration - fixed;
    const fundCost = Math.max(0, value) * input.fundCostPct / 100 / 12 * period.fraction;
    value += Math.max(0, value) * input.returnPct / 100 / 12 * period.fraction - fundCost;
    contractCosts += acquisition + administration + fixed;
    fundCosts += fundCost;
    paid += payment;
    series.push({month:index+1,value:Math.max(0,value),contributions:paid});
  });
  const nominal = Math.max(0, value), contributions = plan.totalCents / 100, gain = nominal - contributions;
  const qualifiesFor1262 = input.insurance && input.payoutAge != null ? plan.twelveYears && input.payoutAge >= 62 : null;
  const taxBase = Math.max(0, gain) * .85;
  const tax = !input.insurance || qualifiesFor1262 == null ? null : qualifiesFor1262 ? taxBase * .5 * (input.taxPct ?? 30) / 100 : taxBase * .25 * 1.055;
  return { series, nominal, contributions, gain, tax, afterTax: tax == null ? null : nominal - tax, real: (nominal - (tax ?? 0)) / Math.pow(1+MODEL_ASSUMPTIONS.inflation_pct/100, plan.years), totalCosts: contractCosts + fundCosts, acquisitionTotal, acquisitionMonthly, costMonths, qualifiesFor1262 };
}
