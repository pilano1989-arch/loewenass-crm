import type { FundHistory, HistoryPoint } from "../app/fund-history";
import { berlinToday, validHistory } from "../app/fund-history";

export const historySources = {
  LU0099574567: { currency: "EUR", provider: "finanzen", label: "finanzen.net · Börse Stuttgart", source: "https://www.finanzen.net/fonds/historisch/fidelity-funds-global-technology-fund-a-lu0099574567" },
  LU0122379950: { currency: "USD", provider: "blackrock", label: "BlackRock", portfolio: "229338", source: "https://www.blackrock.com/lu/individual/products/229338/blackrock-world-healthscience-a2-usd-fund" },
  LU0172157280: { currency: "EUR", provider: "blackrock", label: "BlackRock", portfolio: "229342", source: "https://www.blackrock.com/lu/individual/products/229342/blackrock-world-mining-a2-eur-fund" },
  IE00BGV5VN51: { currency: "USD", provider: "dws", label: "DWS / Xtrackers", source: "https://etf.dws.com/en-gb/IE00BGV5VN51-artificial-intelligence-big-data-ucits-etf-1c/" },
} as const;
export type HistoryIsin = keyof typeof historySources;

function spreadsheetRows(xml: string, sheet: string): string[][] {
  const content = xml.match(new RegExp(`<ss:Worksheet ss:Name="${sheet}">([\\s\\S]*?)</ss:Worksheet>`))?.[1];
  if (!content) throw new Error("Source sheet missing");
  return Array.from(content.matchAll(/<ss:Row>([\s\S]*?)<\/ss:Row>/g), row =>
    Array.from(row[1].matchAll(/<ss:Data[^>]*>([\s\S]*?)<\/ss:Data>/g), cell => cell[1].trim()));
}

function blackrockDate(value: string): string {
  const [day, month, year] = value.split("-");
  const monthNumber = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"].indexOf(month) + 1;
  if (!monthNumber || !/^\d{2}(\d{2})?$/.test(year) || !/^\d{1,2}$/.test(day)) throw new Error("Source date invalid");
  const fullYear = year.length === 4 ? year : `${Number(year) > 70 ? "19" : "20"}${year}`;
  return `${fullYear}-${String(monthNumber).padStart(2, "0")}-${day.padStart(2, "0")}`;
}

export function parseBlackrock(xml: string, isin: HistoryIsin): HistoryPoint[] {
  const facts = spreadsheetRows(xml, "Key Facts");
  if (!facts.some(row => row[0] === "ISIN" && row[1] === isin)
    || !facts.some(row => row[0] === "Share Class Currency" && row[1] === historySources[isin].currency)
    || !facts.some(row => row[0] === "Use of Income" && row[1] === "Accumulating")) throw new Error("Source share class mismatch");
  return spreadsheetRows(xml, "Historical NAVs").slice(1).filter(row => row.length === 2)
    .map(row => ({ date: blackrockDate(row[0]), value: Number(row[1].replaceAll(",", "")) }));
}

export function parseDws(input: unknown): HistoryPoint[] {
  const data = input as { seriesConfiguration?: { chartType: string; identifier: string; notVisibleBefore: number }[]; values?: [number, ([number | null, number | null, number | null] | null)[]][] };
  if (!data || data.seriesConfiguration?.[0]?.chartType !== "Nav" || data.seriesConfiguration[0].identifier !== "NAV (USD)" || !Array.isArray(data.values)) throw new Error("Source share class mismatch");
  return data.values.filter(row => row[0] >= data.seriesConfiguration![0].notVisibleBefore && row[1][0]?.[1] != null)
    .map(row => ({ date: new Date(row[0]).toISOString().slice(0, 10), value: Number(row[1][0]?.[1]) }));
}

export function parseFinanzen(html: string, today = berlinToday()): HistoryPoint[] {
  const headings = Array.from(html.matchAll(/<th\b[^>]*>([\s\S]*?)<\/th>/g), match => match[1].replace(/<[^>]*>/g, "").trim());
  if (headings[0] !== "Datum" || headings[2] !== "Schluss") throw new Error("Source closing-price columns changed");
  return Array.from(html.matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr>/g), match =>
    Array.from(match[1].matchAll(/<td\b[^>]*>([\s\S]*?)<\/td>/g), cell => cell[1].replace(/<[^>]*>/g, "").trim()))
    .filter(row => row.length === 6 && /^\d{2}\.\d{2}\.\d{4}$/.test(row[0]))
    .map(row => ({ date: row[0].split(".").reverse().join("-"), value: Number(row[2].replaceAll(".", "").replace(",", ".")) }))
    // The table can include today's still-changing exchange quote.
    .filter(point => point.date < today);
}

export function normalizeHistory(isin: HistoryIsin, raw: HistoryPoint[], now = new Date()): FundHistory {
  const today = berlinToday(now);
  const floor = `${Number(today.slice(0, 4)) - 11}-01-01`;
  const points = raw.filter(point => point.date >= floor).sort((a, b) => a.date.localeCompare(b.date));
  if (points.some(point => !Number.isFinite(point.value) || point.value <= 0)) throw new Error("Invalid source value");
  const first = points[0]?.value;
  const result: FundHistory = { schemaVersion: 1, isin, currency: historySources[isin].currency, basis: isin === "LU0099574567" ? "exchange-price" : "total-return", source: historySources[isin].source, sourceLabel: historySources[isin].label, fetchedAt: now.toISOString(), points: points.map(point => ({ date: point.date, value: Math.round(point.value / first * 100_000_000) / 1_000_000 })) };
  if (!validHistory(result, isin) || points.length < 250 || points.some(point => point.date > today || new Date(`${point.date}T12:00:00Z`).toISOString().slice(0, 10) !== point.date)) throw new Error("Invalid fund history");
  return result;
}

export async function fetchFundHistory(isin: HistoryIsin, fetcher: typeof fetch = fetch): Promise<FundHistory> {
  const source = historySources[isin];
  let url: string;
  if (source.provider === "blackrock") {
    url = `https://www.blackrock.com/varnish-api/uk-retail01-product-data/product-data/api/v1/get-fund-document?appSubType=ONE&appType=PRODUCT_PAGE&component=fundDownloadV2&locale=en_LU&portfolioId=${source.portfolio}&targetSite=one-lu&userType=individual`;
  } else if (source.provider === "dws") {
    url = "https://etf.dws.com/api/pdp/en-gb/etf/IE00BGV5VN51/performancechart";
  } else {
    const today = berlinToday();
    url = `https://www.finanzen.net/ajax/FundController_HistoricPriceList/fidelity-funds-global-technology-fund-a-lu0099574567/STU/${Number(today.slice(0, 4)) - 11}-01-01_${today}`;
  }
  const response = await fetcher(url, { ...(source.provider === "finanzen" ? { method: "POST", body: "" } : {}), headers: { accept: source.provider === "blackrock" ? "application/vnd.ms-excel" : source.provider === "finanzen" ? "text/html" : "application/json" }, signal: AbortSignal.timeout(20_000) });
  if (!response.ok) throw new Error(`Fund source HTTP ${response.status}`);
  const text = await response.text();
  if (text.length > 8_000_000) throw new Error("Fund source too large");
  return normalizeHistory(isin, source.provider === "blackrock" ? parseBlackrock(text, isin) : source.provider === "finanzen" ? parseFinanzen(text) : parseDws(JSON.parse(text)));
}
