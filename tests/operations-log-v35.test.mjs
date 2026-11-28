import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const root = new URL("..", import.meta.url);

test("shows the full operations log only to admins after V90 role separation", async () => {
  const page = await readFile(new URL("app/page.tsx", root), "utf8");
  const operations = await readFile(new URL("app/operations-log.tsx", root), "utf8");

  const customerNavigation = page.slice(page.indexOf("const customerNavigation"), page.indexOf("const adminNavigation"));
  const advisorNavigation = page.slice(page.indexOf("const advisorNavigation"), page.indexOf("export default"));

  assert.doesNotMatch(customerNavigation, /Betriebstagebuch|key:\s*"operations"/);
  assert.doesNotMatch(advisorNavigation, /Betriebstagebuch|key:\s*"operations"/);
  assert.match(page, /adminOnlyNavigation[\s\S]*key:\s*"operations", label:\s*"Betriebstagebuch"/);
  assert.match(page, /navigation\.filter\(\(item\) => item\.key !== "operations"\)/);
  assert.match(page, /<SidebarFooter[\s\S]*profile\.role === "admin"[\s\S]*label: "Betriebstagebuch"[\s\S]*protectedArea[\s\S]*<KeyRound/);
  assert.match(page, /activePage === "operations" && profile\.role === "admin"/);
  assert.match(operations, /ausschließlich für aktive Admin-Konten/);
});

test("requires the secondary password for reading and manual entries", async () => {
  const operations = await readFile(new URL("app/operations-log.tsx", root), "utf8");
  const sql = await readFile(new URL("supabase/LoewenAss_V35_Betriebstagebuch.sql", root), "utf8");

  assert.match(operations, /rpc\("la_verify_operations_log_password_v35"/);
  assert.match(operations, /rpc\("la_get_operations_log_v35"[\s\S]*p_password: activePassword/);
  assert.match(operations, /rpc\("la_add_operations_log_entry_v35"[\s\S]*p_password: password/);
  assert.match(sql, /revoke all on table public\.la_operations_log_v35 from anon, authenticated/);
  assert.doesNotMatch(sql, /grant select on table public\.la_operations_log_v35 to authenticated/);
  assert.match(sql, /la_get_operations_log_v35[\s\S]*la_verify_operations_log_password_v35\(p_password\)/);
  assert.doesNotMatch(sql, /LöwenAss-BT-admin4711!/);
});

test("makes entries immutable and records relevant changes without field values", async () => {
  const sql = await readFile(new URL("supabase/LoewenAss_V35_Betriebstagebuch.sql", root), "utf8");
  const operations = await readFile(new URL("app/operations-log.tsx", root), "utf8");

  assert.match(sql, /before update or delete on public\.la_operations_log_v35/);
  assert.match(sql, /Betriebstagebuch-Eintraege sind unveraenderbar/);
  assert.match(sql, /Nur Feldnamen, niemals sensible alte oder neue Feldwerte/);
  assert.match(sql, /private\.is_staff\(\)/);
  assert.match(sql, /profile\.role in \('admin', 'backoffice'\)/);
  assert.match(sql, /la_v35_audit_change after insert or update or delete/);
  assert.match(operations, /<TableHead>Ereignis<\/TableHead><TableHead>Durch wen<\/TableHead><TableHead>Zeitpunkt<\/TableHead><TableHead>Bereich<\/TableHead>/);
  assert.doesNotMatch(operations, /Eintrag (?:bearbeiten|löschen)/i);
});

test("records downloads, app installation, and server-side account changes", async () => {
  const auditClient = await readFile(new URL("app/audit-client.ts", root), "utf8");
  const accountApi = await readFile(new URL("supabase/functions/user-management/admin-api.ts", root), "utf8");
  const offboarding = await readFile(new URL("supabase/functions/customer-offboarding/handler.mjs", root), "utf8");
  const sources = await Promise.all([
    "app/account-deletion.tsx",
    "app/consultation-notes.tsx",
    "app/contract-documents.tsx",
    "app/customer-data.tsx",
    "app/install-app.tsx",
    "app/page.tsx",
  ].map((file) => readFile(new URL(file, root), "utf8")));
  const joined = sources.join("\n");

  for (const event of [
    "contract_document_downloaded",
    "mandate_document_downloaded",
    "consultation_note_pdf_downloaded",
    "consultation_attachment_downloaded",
    "app_installed",
  ]) {
    assert.match(auditClient, new RegExp(event));
    assert.match(joined, new RegExp(event));
  }
  assert.match(accountApi, /la_record_staff_action_v35/);
  assert.match(accountApi, /customer_invited/);
  assert.match(accountApi, /staff_account_deleted/);
  for(const event of ['archive_package_download_v62','archive_document_download_v61'])assert.match(offboarding,new RegExp(event));
  assert.match(offboarding,/la_record_staff_action_v35/);
});
