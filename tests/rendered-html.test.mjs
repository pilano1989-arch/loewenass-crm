import assert from "node:assert/strict";
import test from "node:test";

test("renders LöwenAss portal metadata", async () => {
  const workerUrl = new URL("../dist/server/index.js", import.meta.url);
  workerUrl.searchParams.set("test", `${process.pid}-${Date.now()}`);
  const { default: worker } = await import(workerUrl.href);

  const response = await worker.fetch(
    new Request("http://localhost/", {
      headers: { accept: "text/html" },
    }),
    {
      ASSETS: {
        fetch: async () => new Response("Not found", { status: 404 }),
      },
    },
    {
      waitUntil() {},
      passThroughOnException() {},
    },
  );

  assert.equal(response.status, 200);
  assert.match(
    response.headers.get("content-type") ?? "",
    /^text\/html\b/i,
  );
  const html = await response.text();
  assert.match(html, /<title>LöwenAss Kundenportal<\/title>/i);
  assert.match(html, /content="Verträge, Maklermandat, Investmentrechner und persönliche Beratung/i);
});

for (const path of ['/app/login','/app/registrierung','/crm/partner','/crm/partner/registrierung','/registrieren','/aktivieren','/auth/bestaetigen','/passwort-neu','/empfehlung/TEST-ONLY','/unterlagen']) {
  test(`public entry route renders HTML: ${path}`, async () => {
    const {default:worker}=await import('../dist/server/index.js');
    const response=await worker.fetch(new Request('http://localhost'+path,{headers:{accept:'text/html'}}),
      {ASSETS:{fetch:async()=>new Response('Not found',{status:404})}},
      {waitUntil(){},passThroughOnException(){}});
    assert.equal(response.status,200);
    assert.match(response.headers.get('content-type')??'',/^text\/html\b/i);
    assert.match(await response.text(),/LöwenAss/);
  });
}
