// The ISIN identifies the share class. Correct its description, never replace
// it with the different EUR share class or rewrite historical fund values.
// Verified 2026-09-15 against the issuer:
// https://www.blackrock.com/no/individual/products/229338/blackrock-world-healthscience-a2-usd-fund
export const healthscienceCorrection = {
  isin: "LU0122379950",
  share_class: "A2 USD",
  currency: "USD",
  source: "https://www.blackrock.com/no/individual/products/229338/blackrock-world-healthscience-a2-usd-fund",
} as const;

type FundIdentity = { isin: string; share_class: string; currency: string };

export function correctedFundIdentity<T extends FundIdentity>(fund: T): T {
  return fund.isin === healthscienceCorrection.isin
    ? { ...fund, share_class: healthscienceCorrection.share_class, currency: healthscienceCorrection.currency }
    : fund;
}

export function needsFundCorrection(fund: FundIdentity): boolean {
  return fund.isin === healthscienceCorrection.isin
    && (fund.share_class !== healthscienceCorrection.share_class || fund.currency !== healthscienceCorrection.currency);
}

export type QuoteCurrency = "" | "EUR" | "USD";

// Quote inputs accept a decimal comma or point, but deliberately no grouping
// separators: an ambiguous pasted price must not silently change by x1000.
export function parseFundNumber(value: string): number | null {
  const cleaned = value.trim();
  if (!/^\d+(?:[.,]\d+)?$/.test(cleaned)) return null;
  const number = Number(cleaned.replace(",", "."));
  return Number.isFinite(number) && number > 0 && number < 1e12 ? number : null;
}

// Legacy fund_values.unit_price and monthly_change_pct feed EUR customer
// accounts. Keep that EUR valuation convention even for USD share classes.
// Rate direction is explicit: 1 EUR = usdPerEuro USD; divide, do not multiply.
export function euroFundPrice(price: string, currency: QuoteCurrency, usdPerEuro: string): number | null {
  const raw = parseFundNumber(price);
  if (raw == null || (currency !== "EUR" && currency !== "USD")) return null;
  const rate = currency === "USD" ? parseFundNumber(usdPerEuro) : 1;
  if (rate == null) return null;
  const converted = Math.round((raw / rate) * 1e6) / 1e6;
  return Number.isFinite(converted) && converted > 0 && converted < 1e12 ? converted : null;
}
