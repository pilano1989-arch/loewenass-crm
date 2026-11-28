import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test, { after } from "node:test";
import { fileURLToPath } from "node:url";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { createServer } from "vite";

const root = fileURLToPath(new URL("..", import.meta.url));
const vite = await createServer({ appType: "custom", configFile: false, root, resolve: { alias: { "@": root } }, server: { middlewareMode: true, hmr: false } });
after(() => vite.close());
const { periodHistory, periodBounds, berlinToday, validHistory } = await vite.ssrLoadModule("/app/fund-history.ts");
const { parseBlackrock, parseDws, parseFinanzen, normalizeHistory } = await vite.ssrLoadModule("/worker/fund-history-source.ts");
const { fundHistoryApi } = await vite.ssrLoadModule("/worker/fund-history-api.ts");
const history = points => ({ schemaVersion: 1, isin: "LU0099574567", currency: "EUR", basis: "total-return", source: "https://www.fidelity.lu", fetchedAt: "2026-09-16T08:00:00Z", points: points.map(([date, value]) => ({ date, value })) });
const closeTo = (actual, expected) => assert.ok(Math.abs(actual - expected) < 0.000001, `${actual} != ${expected}`);

test("calendar views include the preceding closing value and previous year excludes current-year changes", () => {
  const data = history([["2024-12-31",100],["2025-01-02",102],["2025-12-31",120],["2026-01-02",121],["2026-08-31",140],["2026-09-01",143],["2026-09-15",147]]);
  closeTo(periodHistory(data,"month","2026-09-16").change,5);
  closeTo(periodHistory(data,"year","2026-09-16").change,22.5);
  const last = periodHistory(data,"previous-year","2026-09-16");
  closeTo(last.change,20); assert.equal(last.end,"2025-12-31");
});

test("rolling periods clamp leap day; dates use Europe/Berlin", () => {
  assert.equal(periodBounds("five-years","2024-02-29").start,"2019-02-28");
  assert.deepEqual(periodBounds("month","2026-01-01"),{start:"2025-12-31",end:"2026-01-01"});
  assert.equal(berlinToday(new Date("2026-09-30T23:00:00Z")),"2026-10-01");
});

test("missing current-month data is unavailable, with no fabricated zero return", () => {
  const data=history([["2026-08-28",100],["2026-08-31",105]]);
  const month=periodHistory(data,"month","2026-09-01");
  assert.equal(month.available,false);assert.equal(month.change,null);
  assert.equal(periodHistory(history([["2026-07-01",100],["2026-09-15",110]]),"month","2026-09-16").available,false);
  assert.equal(periodHistory(history([["2025-12-31",100],["2026-09-15",110]]),"previous-year","2027-01-15").available,false);
});

test("short fund history starts at inception and exposes genuine gaps", () => {
  const data=history([["2019-01-29",50],["2019-01-30",51],["2026-09-15",200]]);
  const full=periodHistory(data,"ten-years","2026-09-16");
  assert.equal(full.limited,true);assert.equal(full.start,"2019-01-29");assert.equal(full.gap,true);closeTo(full.change,300);
});

test("BlackRock parser requires the exact accumulating share class and original currency", () => {
  const row=(...values)=>`<ss:Row>${values.map(value=>`<ss:Cell><ss:Data ss:Type="String">${value}</ss:Data></ss:Cell>`).join("")}</ss:Row>`;
  const xml=`<ss:Worksheet ss:Name="Key Facts">${row("ISIN","LU0172157280")}${row("Share Class Currency","EUR")}${row("Use of Income","Accumulating")}</ss:Worksheet><ss:Worksheet ss:Name="Historical NAVs">${row("Historical NAVs")}${row("15-Sep-26","98.17")}</ss:Worksheet>`;
  assert.deepEqual(parseBlackrock(xml,"LU0172157280"),[{date:"2026-09-15",value:98.17}]);
  assert.throws(()=>parseBlackrock(xml,"LU0122379950"),/mismatch/);
  assert.throws(()=>parseBlackrock(xml.replace("Accumulating","Distributing"),"LU0172157280"),/mismatch/);
});

test("DWS uses the adjusted fund series, ignoring the benchmark and unpublished holiday values", () => {
  const data={seriesConfiguration:[{chartType:"Nav",identifier:"NAV (USD)",notVisibleBefore:1548720000000}],values:[[1548720000000,[[50,100,0],[999,999,0]]],[1548806400000,[[null,null,null],[999,999,0]]]]};
  assert.deepEqual(parseDws(data),[{date:"2019-01-29",value:100}]);
  assert.throws(()=>parseDws({...data,seriesConfiguration:[{chartType:"Index"}]}),/mismatch/);
});

test("normalization rejects duplicate dates, invalid values and future observations", () => {
  const raw=Array.from({length:300},(_,i)=>({date:new Date(Date.UTC(2025,0,i+1)).toISOString().slice(0,10),value:100+i}));
  const valid=normalizeHistory("LU0099574567",raw,new Date("2026-09-16T08:00:00Z"));assert.equal(valid.points[0].value,100);
  for(const bad of [[...raw,raw[0]],raw.map((p,i)=>i===8?{...p,value:-1}:p),[...raw,{date:"2099-01-01",value:1}]])assert.throws(()=>normalizeHistory("LU0099574567",bad));
  assert.equal(validHistory({...valid,points:[{date:"2025-01-01",value:NaN}]},valid.isin),false);
});

test("Fidelity exchange series uses closing prices and excludes incomplete current-day trading", () => {
  const row = cells => `<tr>${cells.map(value=>`<td>${value}</td>`).join("")}</tr>`;
  const html=`<th>Datum</th><th>Eröffnung</th><th>Schluss</th>${row(["15.09.2026","92,99","92,60","94,00","91,00","100"])}${row(["16.09.2026","92,60","95,00","96,00","91,00","100"])}`;
  assert.deepEqual(parseFinanzen(html,"2026-09-16"),[{date:"2026-09-15",value:92.60}]);
  assert.throws(()=>parseFinanzen(html.replace("Schluss","Andere Spalte")),/columns changed/);
});

test("API accepts only the four fixed funds, uses its cache and clearly marks source failures", async () => {
  let calls=0;const mockFetch=async isin=>{calls++;return {...history([["2026-08-31",100],["2026-09-15",105]]),isin};};
  const rows=new Map();const cache={match:async request=>rows.get(request.url)?.clone(),put:async(request,response)=>{rows.set(request.url,response.clone());}};
  const url="https://example.test/api/fund-history?isin=LU0099574567";
  assert.equal((await fundHistoryApi(new Request(url.replace("LU0099574567","__proto__")),cache,mockFetch)).status,400);
  assert.equal((await fundHistoryApi(new Request(url,{method:"POST"}),cache,mockFetch)).status,405);
  assert.equal((await fundHistoryApi(new Request(url),cache,mockFetch)).status,200);
  await fundHistoryApi(new Request(url+"&url=https://invalid.test"),cache,mockFetch);assert.equal(calls,1);
  const fallback=await (await fundHistoryApi(new Request(url.replace("LU0099574567","LU0172157280")),undefined,async()=>{throw Error("offline");})).json();
  assert.equal(fallback.fallback,true);assert.ok(fallback.points.length>2000);
});

test("all four real provider histories cover the promised range and every period can be computed", async () => {
  const data=JSON.parse(await readFile(root+"/data/fund-history.json","utf8"));
  const isins=["LU0099574567","LU0122379950","LU0172157280","IE00BGV5VN51"];
  assert.deepEqual(Object.keys(data).sort(),isins.sort());
  for(const isin of isins){const h=data[isin];assert.equal(validHistory(h,isin),true);assert.ok(h.points[0].date<=(isin.startsWith("IE")?"2019-01-29":"2016-09-16"));assert.ok(h.points.at(-1).date>="2026-09-14");for(const p of ["month","year","previous-year","five-years","ten-years"]){const selected=periodHistory(h,p,"2026-09-16");assert.equal(selected.available,true,isin+p);assert.equal(selected.gap,false,isin+p);}}
});

test("customer UI has four independent fund cards with all periods and no raw valuation fields", async () => {
  const {FundPerformance}=await vite.ssrLoadModule("/app/fund-performance.tsx");
  const html=renderToStaticMarkup(createElement(FundPerformance));
  assert.equal((html.match(/Zeitraum für /g)||[]).length,4);
  assert.equal((html.match(/>Aktueller Monat</g)||[]).length,4);
  assert.equal((html.match(/>Seit Auflegung</g)||[]).length,1);
  assert.equal((html.match(/aria-pressed="true"/g)||[]).length,4);
  assert.match(html,/Börsenkurs Stuttgart/);assert.match(html,/ohne Wiederanlage von Ausschüttungen/);
  assert.doesNotMatch(html,/Gespeicherter Anteilspreis|Bewertungsgrundlage|Monatswert speichern/);
});
