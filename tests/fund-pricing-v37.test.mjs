import assert from "node:assert/strict";
import test, { after } from "node:test";
import { fileURLToPath } from "node:url";
import { createServer } from "vite";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";

const root = fileURLToPath(new URL("..", import.meta.url));
const vite = await createServer({ appType: "custom", configFile: false, root, resolve: { alias: { "@": root } }, server: { middlewareMode: true, hmr: false } });
after(async () => { await vite.close(); });
const { correctedFundIdentity, needsFundCorrection, euroFundPrice, parseFundNumber } = await vite.ssrLoadModule("/app/fund-pricing.ts");

test("corrects Healthscience metadata without replacing the ISIN or row ID", () => {
  const before = { id: "existing-fund", isin: "LU0122379950", share_class: "A2 EUR", currency: "EUR", sort_order: 20 };
  assert.equal(needsFundCorrection(before), true);
  const after = correctedFundIdentity(before);
  assert.deepEqual(after, { ...before, share_class: "A2 USD", currency: "USD" });
  assert.equal(needsFundCorrection(after), false);
  assert.equal(before.currency, "EUR");
  const separateEurClass = { isin: "LU0171307068", share_class: "A2 EUR", currency: "EUR" };
  assert.equal(correctedFundIdentity(separateEurClass), separateEurClass);
});

test("requires an explicit currency and a positive USD-per-EUR rate", () => {
  assert.equal(euroFundPrice("120", "USD", "1,2"), 100);
  assert.equal(euroFundPrice("120", "USD", "1.2"), 100);
  assert.equal(euroFundPrice("100", "EUR", "1.2"), 100);
  assert.equal(euroFundPrice("100", "", "1.2"), null);
  assert.equal(euroFundPrice("120", "USD", ""), null);
  assert.equal(euroFundPrice("120", "USD", "0"), null);
  assert.equal(euroFundPrice("120", "USD", "-1"), null);
  assert.equal(euroFundPrice("120", "GBP", "1"), null);
});

test("keeps sub-cent unit-price precision and rejects ambiguous or invalid input", () => {
  assert.equal(euroFundPrice("77,27", "USD", "1,15"), 67.191304);
  assert.equal(euroFundPrice("67,191304", "EUR", ""), 67.191304);
  assert.equal(parseFundNumber("68.73"), 68.73);
  for (const input of ["", "1.234,56", "1,234.56", "-2", "0", "Infinity", "NaN", "15 EUR", "1e3"]) {
    assert.equal(parseFundNumber(input), null, input);
  }
  assert.equal(euroFundPrice("0.00000001", "EUR", ""), null);
});

test("EUR month-on-month change includes currency movement", () => {
  const previous = euroFundPrice("120", "USD", "1.2");
  const next = euroFundPrice("120", "USD", "1.25");
  assert.equal(previous, 100);
  assert.equal(next, 96);
  assert.ok(Math.abs(((next / previous) - 1) * 100 + 4) < 1e-10);
});

test("renders the simplified calculator heading and identifies it as a non-binding projection", async () => {
  const { InvestmentCalculator } = await vite.ssrLoadModule("/app/investment-calculator.tsx");
  const html = renderToStaticMarkup(createElement(InvestmentCalculator, { funds: [], fundValues: [] }));
  assert.match(html, /<h2[^>]*>Was kannst du erreichen\?<\/h2>/);
  assert.match(html, /Modellrechnung/);
  assert.match(html, /unverbindliche Planung/);
  assert.doesNotMatch(html, /Rechner für fondsgebundene Versicherungen/);
});
