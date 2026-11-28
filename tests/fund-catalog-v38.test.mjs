import assert from "node:assert/strict";
import test, { after } from "node:test";
import { fileURLToPath } from "node:url";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { createServer } from "vite";

const root = fileURLToPath(new URL("..", import.meta.url));
const vite = await createServer({ appType: "custom", configFile: false, root, resolve: { alias: { "@": root } }, server: { middlewareMode: true } });
after(async () => vite.close());
const { confirmedFunds, inspectFundCatalog } = await vite.ssrLoadModule("/app/fund-catalog.ts");
const correct = () => confirmedFunds.map((fund, i) => ({ ...fund, id: `correct-${i}`, is_active: true }));
const screenshot = () => confirmedFunds.map((fund, i) => ({ id: `old-${i}`, isin: fund.legacyIsin ?? fund.isin, share_class: i === 0 ? "I-Acc-EUR" : i === 3 ? "1C" : "I2 EUR", currency: "EUR", is_active: true }));

test("detects the actual screenshot's legacy classes, not just the old Healthscience metadata condition", () => {
  const result = inspectFundCatalog(screenshot());
  assert.equal(result.ready, false);
  assert.equal(result.rows.filter((row) => row.ready).length, 0);
  assert.deepEqual(result.rows.slice(0, 3).map((row) => row.legacy.isin), ["LU1642889601", "LU1960219571", "LU0368236583"]);
});

test("requires persisted metadata, active target classes and corrected allocation references", () => {
  const corrected = correct();
  const legacy = { ...screenshot()[1], is_active: false };
  assert.equal(inspectFundCatalog([...corrected, legacy]).ready, true);
  assert.equal(inspectFundCatalog([...corrected, legacy], [legacy.id]).ready, false);
  assert.equal(inspectFundCatalog([...corrected, { ...legacy, is_active: true }]).ready, false);
  corrected[1].currency = "EUR";
  assert.equal(inspectFundCatalog(corrected).ready, false);
  assert.equal(inspectFundCatalog([]).ready, false);
});

test("renders the visible correction and SQL-copy controls for the screenshot state", async () => {
  const { FundCatalogNotice } = await vite.ssrLoadModule("/app/fund-catalog-notice.tsx");
  const html = renderToStaticMarkup(createElement(FundCatalogNotice, { funds: screenshot(), allocatedFundIds: [], onRefresh() {} }));
  for (const label of ["Fondszuordnung korrigieren", "Korrektur-SQL kopieren", "SQL herunterladen", "Erneut prüfen", "Rolle postgres"]) assert.ok(html.includes(label), label);
  for (const fund of confirmedFunds) assert.ok(html.includes(fund.isin));
  assert.ok(html.includes("LU1960219571"));
  assert.ok(!html.includes("Fondszuordnung vollständig."));
});

test("shows completion only after the actual catalog is corrected", async () => {
  const { FundCatalogNotice } = await vite.ssrLoadModule("/app/fund-catalog-notice.tsx");
  const html = renderToStaticMarkup(createElement(FundCatalogNotice, { funds: correct(), allocatedFundIds: [], onRefresh() {} }));
  assert.ok(html.includes("Fondszuordnung vollständig."));
  assert.ok(!html.includes("Korrektur-SQL kopieren"));
});
