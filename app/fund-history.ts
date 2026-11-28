export type FundPeriod = "month" | "year" | "previous-year" | "five-years" | "ten-years";
export type HistoryPoint = { date: string; value: number };
export type FundHistory = {
  schemaVersion: 1;
  isin: string;
  currency: "EUR" | "USD";
  basis: "total-return" | "exchange-price";
  source: string;
  sourceLabel: string;
  fetchedAt: string;
  points: HistoryPoint[];
  fallback?: boolean;
};

export const fundPeriods: { value: FundPeriod; label: string }[] = [
  { value: "month", label: "Aktueller Monat" },
  { value: "year", label: "Aktuelles Jahr" },
  { value: "previous-year", label: "Letztes Jahr" },
  { value: "five-years", label: "Letzte 5 Jahre" },
  { value: "ten-years", label: "Letzte 10 Jahre" },
];

export function berlinToday(now = new Date()): string {
  return new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Berlin", year: "numeric", month: "2-digit", day: "2-digit" }).format(now);
}

export function previousDay(date: string): string {
  return new Date(Date.parse(`${date}T12:00:00Z`) - 86_400_000).toISOString().slice(0, 10);
}

function yearsBefore(date: string, years: number): string {
  const [year, month, day] = date.split("-").map(Number);
  const lastDay = new Date(Date.UTC(year - years, month, 0)).getUTCDate();
  return `${year - years}-${String(month).padStart(2, "0")}-${String(Math.min(day, lastDay)).padStart(2, "0")}`;
}

export function periodBounds(period: FundPeriod, today: string) {
  const year = Number(today.slice(0, 4));
  if (period === "month") return { start: previousDay(`${today.slice(0, 7)}-01`), end: today };
  if (period === "year") return { start: `${year - 1}-12-31`, end: today };
  if (period === "previous-year") return { start: `${year - 2}-12-31`, end: `${year - 1}-12-31` };
  return { start: yearsBefore(today, period === "five-years" ? 5 : 10), end: today };
}

export function periodHistory(history: FundHistory, period: FundPeriod, today: string) {
  const bounds = periodBounds(period, today);
  const eligible = history.points.filter(point => point.date <= bounds.end);
  const anchor = eligible.findLast(point => point.date <= bounds.start);
  const baseline = anchor ?? eligible[0];
  const points = baseline ? eligible.filter(point => point.date >= baseline.date).map(point => ({
    date: point.date, time: Date.parse(`${point.date}T12:00:00Z`), change: (point.value / baseline.value - 1) * 100,
  })) : [];
  // An old close alone is not a current-month performance of 0%.
  const available = points.length > 1 && points[points.length - 1].date > bounds.start;
  const gap = points.some((point, index) => index > 0 && point.time - points[index - 1].time > 14 * 86_400_000);
  const missingStart = Boolean(anchor && Date.parse(`${bounds.start}T12:00:00Z`) - Date.parse(`${anchor.date}T12:00:00Z`) > 7 * 86_400_000);
  const missingEnd = period === "previous-year" && (!points.length || Date.parse(`${bounds.end}T12:00:00Z`) - points[points.length - 1].time > 7 * 86_400_000);
  return { points, available: available && !missingStart && !missingEnd, gap, limited: !anchor, change: available ? points[points.length - 1].change : null, start: baseline?.date, end: points.at(-1)?.date };
}

export function validHistory(value: unknown, isin: string): value is FundHistory {
  if (!value || typeof value !== "object") return false;
  const data = value as FundHistory;
  return data.schemaVersion === 1 && data.isin === isin && ["EUR", "USD"].includes(data.currency)
    && ["total-return", "exchange-price"].includes(data.basis) && typeof data.source === "string" && data.source.startsWith("https://")
    && typeof data.fetchedAt === "string" && Number.isFinite(Date.parse(data.fetchedAt))
    && Array.isArray(data.points) && data.points.length > 1 && data.points.length < 15000
    && data.points.every((point, index) => /^\d{4}-\d{2}-\d{2}$/.test(point.date) && Number.isFinite(point.value) && point.value > 0
      && (!index || data.points[index - 1].date < point.date));
}
