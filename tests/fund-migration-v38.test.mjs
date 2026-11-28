// Integration tests run in an isolated PostgreSQL engine, never production.
// Optional test-only module path; PGlite is NOT an app/runtime dependency.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { pathToFileURL } from "node:url";

const modulePath = process.env.LOEWENASS_PGLITE_MODULE;
const pgTest = modulePath ? test : test.skip;
const { PGlite } = modulePath ? await import(pathToFileURL(modulePath).href) : {};
const migration = await readFile(new URL("../public/updates/LoewenAss_V38_Fondsbestand_Korrektur.sql", import.meta.url), "utf8");
const original = await readFile(new URL("../supabase/LoewenAss_Neuaufbau_V15.sql", import.meta.url), "utf8");
const oldIsins = ["LU1642889601", "LU1960219571", "LU0368236583", "IE00BGV5VN51"];
const newIsins = ["LU0099574567", "LU0122379950", "LU0172157280", "IE00BGV5VN51"];
const customerInvestment = "11111111-1111-4111-8111-111111111111";

async function fixture({ allocations = true, corrected = false } = {}) {
  const db = new PGlite();
  await db.exec("create table public.profiles (id uuid primary key); create table public.investment_accounts (id uuid primary key, current_value_cents bigint);");
  // Actual table definitions/constraints from the existing V15 source.
  for (const table of ["investment_funds", "fund_values", "investment_allocations", "investment_snapshots"]) {
    const sql = original.match(new RegExp(`create table if not exists public\\.${table} \\([\\s\\S]*?\\n\\);`));
    assert.ok(sql, table);
    await db.exec(sql[0]);
  }
  const ids = [];
  for (const [i, isin] of (corrected ? newIsins : oldIsins).entries()) {
    const result = await db.query("insert into public.investment_funds (name,short_name,isin,provider,share_class,currency,sort_order) values ($1,$1,$2,'fixture',$3,'EUR',$4) returning id", [`Fund ${i}`, isin, corrected ? ["A (EUR)", "A2 EUR", "A2 EUR", "1C"][i] : ["I-Acc-EUR", "I2 EUR", "I2 EUR", "1C"][i], i * 10]);
    ids.push(result.rows[0].id);
  }
  await db.query("insert into public.investment_accounts values ($1, 1000000)", [customerInvestment]);
  await db.query("insert into public.investment_snapshots (investment_id,value_date,value_cents,contributions_cents,note) values ($1,'2026-08-31',1000000,1000000,'Startwert')", [customerInvestment]);
  if (allocations) for (const id of ids) await db.query("insert into public.investment_allocations (investment_id,fund_id,allocation_pct) values ($1,$2,25)", [customerInvestment, id]);
  return { db, ids };
}

async function state(db) {
  const result = {};
  for (const table of ["investment_funds", "investment_allocations", "fund_values", "investment_snapshots", "investment_accounts"]) {
    result[table] = (await db.query(`select to_jsonb(t) as row from public.${table} t order by to_jsonb(t)::text`)).rows;
  }
  return result;
}

async function expectAtomicFailure(db, message) {
  const before = await state(db);
  await assert.rejects(db.exec(migration), message);
  await db.exec("rollback");
  assert.deepEqual(await state(db), before);
}

pgTest("V38 repairs the screenshot state, preserves weights/balances/history and is idempotent", async () => {
  const { db, ids } = await fixture();
  try {
    const before = await state(db);
    const results = await db.exec(migration);
    const rows = results.at(-1).rows;
    assert.equal(rows.length, 4);
    assert.deepEqual(rows.map((row) => row.isin), newIsins);
    assert.deepEqual(rows.map((row) => row.waehrung), ["EUR", "USD", "EUR", "USD"]);
    assert.ok(rows.every((row) => row.result === "loewenass_v38_fondsbestand_erfolgreich"));
    const after = await state(db);
    assert.deepEqual(after.investment_accounts, before.investment_accounts);
    assert.deepEqual(after.investment_snapshots, before.investment_snapshots);
    assert.deepEqual(after.fund_values, before.fund_values);
    const allocation = (await db.query("select f.isin,a.allocation_pct from investment_allocations a join investment_funds f on f.id=a.fund_id order by f.sort_order")).rows;
    assert.deepEqual(allocation.map((row) => row.isin), newIsins);
    assert.ok(allocation.every((row) => Number(row.allocation_pct) === 25));
    assert.equal((await db.query("select count(*)::int as n from investment_funds where id=any($1::uuid[])", [ids])).rows[0].n, 4);
    await db.exec(migration);
    assert.deepEqual(await state(db), after);
  } finally { await db.close(); }
});

pgTest("V38 updates an already-migrated V31 catalog without changing IDs or stored EUR prices", async () => {
  const { db, ids } = await fixture({ corrected: true });
  try {
    await db.query("insert into fund_values (fund_id,value_date,unit_price) values ($1,'2026-08-31',61.123456)", [ids[1]]);
    const before = await state(db);
    await db.exec(migration);
    const after = await state(db);
    assert.deepEqual(after.fund_values, before.fund_values);
    assert.deepEqual(after.investment_allocations, before.investment_allocations);
    assert.equal((await db.query("select count(*)::int as n from investment_funds")).rows[0].n, 4);
  } finally { await db.close(); }
});

pgTest("V38 keeps unused old price histories under their original ISINs", async () => {
  const { db, ids } = await fixture({ allocations: false });
  try {
    await db.query("insert into fund_values (fund_id,value_date,unit_price) values ($1,'2026-08-31',15.123456)", [ids[1]]);
    const before = await state(db);
    await db.exec(migration);
    assert.deepEqual((await state(db)).fund_values, before.fund_values);
    assert.equal((await db.query("select is_active from investment_funds where id=$1", [ids[1]])).rows[0].is_active, false);
  } finally { await db.close(); }
});

pgTest("V38 aborts duplicate allocation conflicts without changing anything", async () => {
  const { db } = await fixture();
  try {
    const target = (await db.query("insert into investment_funds (name,short_name,isin,provider,share_class,currency,is_active) values ('target','target','LU0122379950','BlackRock','A2 EUR','EUR',false) returning id")).rows[0].id;
    await db.query("insert into investment_allocations (investment_id,fund_id,allocation_pct) values ($1,$2,25)", [customerInvestment, target]);
    await expectAtomicFailure(db, /alter UND neuer Anteilsklasse/);
  } finally { await db.close(); }
});

pgTest("V38 does not silently reassign valued customer investments", async () => {
  const { db, ids } = await fixture();
  try {
    await db.query("insert into fund_values (fund_id,value_date,unit_price) values ($1,'2026-08-31',15)", [ids[1]]);
    await expectAtomicFailure(db, /bereits bewertete Kunden-Zuordnungen/);
  } finally { await db.close(); }
});

pgTest("V38 refuses completed snapshots and unknown active funds without partial writes", async () => {
  const { db } = await fixture();
  try {
    await db.query("update investment_snapshots set note='Monatsfortschreibung 2026-08'");
    await expectAtomicFailure(db, /bereits bewertete Kunden-Zuordnungen/);
    await db.query("update investment_snapshots set note='Startwert'");
    await db.query("insert into investment_funds (name,short_name,isin,provider,share_class,currency) values ('Other','Other','UNEXPECTED','Other','other','EUR')");
    await expectAtomicFailure(db, /Weitere aktive Fonds/);
  } finally { await db.close(); }
});

pgTest("V38 explains the correct execution role without granting customer privileges", async () => {
  const { db } = await fixture();
  try {
    const before = await state(db);
    await db.exec("create role authenticated; set role authenticated");
    await assert.rejects(db.exec(migration), /Ausfuehrungsrolle postgres/);
    await db.exec("rollback; reset role");
    assert.deepEqual(await state(db), before);
  } finally { await db.close(); }
});
