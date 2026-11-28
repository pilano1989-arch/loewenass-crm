// These are the ISINs explicitly confirmed for the pilot, not a trading order.
// Never disguise a legacy share class by changing only its displayed label.
export const confirmedFunds = [
  { short_name: "Global Technology", name: "Fidelity Funds – Global Technology Fund", isin: "LU0099574567", legacyIsin: "LU1642889601", provider: "Fidelity International", share_class: "A (EUR)", currency: "EUR", source: "https://www.fidelity.lu/funds/factsheet/LU0099574567" },
  { short_name: "Healthscience", name: "BGF World Healthscience Fund", isin: "LU0122379950", legacyIsin: "LU1960219571", provider: "BlackRock", share_class: "A2 USD", currency: "USD", source: "https://www.blackrock.com/lu/individual/products/229338/blackrock-world-healthscience-a2-usd-fund" },
  { short_name: "World Mining", name: "BGF World Mining Fund", isin: "LU0172157280", legacyIsin: "LU0368236583", provider: "BlackRock", share_class: "A2 EUR", currency: "EUR", source: "https://www.blackrock.com/lu/individual/products/229342/blackrock-world-mining-a2-eur-fund" },
  { short_name: "Artificial Intelligence", name: "Xtrackers Artificial Intelligence & Big Data UCITS ETF", isin: "IE00BGV5VN51", legacyIsin: null, provider: "DWS / Xtrackers", share_class: "1C", currency: "USD", source: "https://etf.dws.com/en-gb/IE00BGV5VN51-artificial-intelligence-big-data-ucits-etf-1c/" },
] as const;

export type CatalogFund = { id: string; isin: string; share_class: string; currency: string; is_active?: boolean };

export function inspectFundCatalog(funds: CatalogFund[], allocatedFundIds: string[] = []) {
  const active = funds.filter((fund) => fund.is_active !== false);
  const rows = confirmedFunds.map((expected) => {
    const actual = funds.find((fund) => fund.isin === expected.isin);
    const legacy = funds.find((fund) => fund.isin === expected.legacyIsin);
    const matched = Boolean(actual && actual.is_active !== false && actual.share_class === expected.share_class && actual.currency === expected.currency);
    const legacyInUse = Boolean(legacy && (legacy.is_active !== false || allocatedFundIds.includes(legacy.id)));
    return { expected, actual, legacy, ready: matched && !legacyInUse };
  });
  const unknownActive = active.filter((fund) => !confirmedFunds.some((expected) => expected.isin === fund.isin || expected.legacyIsin === fund.isin));
  const unknownAllocations = allocatedFundIds.filter((id) => !funds.some((fund) => fund.id === id && confirmedFunds.some((expected) => expected.isin === fund.isin)));
  return { rows, ready: rows.every((row) => row.ready) && unknownActive.length === 0 && unknownAllocations.length === 0, unknownActive, unknownAllocations };
}

export const fundRepairSqlPath = "/updates/LoewenAss_V38_Fondsbestand_Korrektur.sql";
