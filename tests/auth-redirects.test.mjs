import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const root = new URL("..", import.meta.url);
const officialOrigin = "https://loewenass.pillig-koeln.de";

for (const file of [
  "app/registrieren/page.tsx",
  "app/auth-gate.tsx",
  "app/account-credentials.ts",
  "supabase/functions/user-management/admin-api.ts",
  "supabase/functions/user-management/auth-mail.mjs",
]) {
  test(`${file} uses only the official origin for email redirects`, async () => {
    const source = await readFile(new URL(file, root), "utf8");
    assert.match(source, new RegExp(officialOrigin.replaceAll(".", "\\.")));
    assert.doesNotMatch(source, /window\.location\.origin.*(?:bestaetigen|passwort-neu)/);
    assert.doesNotMatch(source, /new URL\("\/aktivieren", request\.url\)/);
    assert.doesNotMatch(source, /chatgpt\.site/);
  });
}
