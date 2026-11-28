import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test, { after } from "node:test";
import { fileURLToPath } from "node:url";

import { createServer } from "vite";

const root = fileURLToPath(new URL("..", import.meta.url));
const vite = await createServer({
  appType: "custom",
  configFile: false,
  root,
  resolve: { alias: { "@": root } },
  server: { middlewareMode: true },
});

after(async () => {
  await vite.close();
});

test("models the 2.5 percent acquisition costs over 60 months", async () => {
  const { projectInsurance } = await vite.ssrLoadModule("/app/investments.tsx");
  const result = projectInsurance({
    start: 10000,
    monthly: 250,
    years: 20,
    returnRate: 6,
    fundCostRate: 0.77,
    acquisitionCostRate: 2.5,
    contributionAdminRate: 9.5,
    assetAdminMonthly: 1.25,
    payoutAge: 67,
    personalTaxRate: 30,
  });

  assert.equal(result.acquisitionCostMonths, 60);
  assert.equal(result.acquisitionCostTotal, 1500);
  assert.equal(result.acquisitionCostMonthly, 25);
  assert.equal(result.qualifiesFor1262, true);
  assert.ok(result.nominal > 0);
  assert.ok(result.afterTax <= result.nominal);
});

test("uses the confirmed fund ISINs and adds protected identification fields", async () => {
  const sql = await readFile(new URL("../supabase/LoewenAss_V31_Investments_und_Identifikation.sql", import.meta.url), "utf8");
  const masterData = await readFile(new URL("../app/customer-master-data.tsx", import.meta.url), "utf8");

  for (const isin of ["LU0099574567", "LU0122379950", "LU0172157280", "IE00BGV5VN51"]) {
    assert.match(sql, new RegExp(isin));
  }
  assert.match(sql, /model_tax_rate_pct[^\n]*default 30/i);
  assert.match(sql, /investment_snapshots_customer_select_v31/i);
  assert.match(sql, /INVESTMENT_MONAT_BEREITS_ABGESCHLOSSEN/i);
  assert.match(masterData, /Geburtsdatum/);
  assert.match(masterData, /Geburtsort/);
  assert.match(masterData, /Personalausweis/);
  assert.match(masterData, /Aufenthaltstitel\/-erlaubnis/);
});
