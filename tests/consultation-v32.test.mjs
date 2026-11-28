import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

test("adds the internal consultation tab, PDF export, and confirmed note deletion", async () => {
  const customerManagement = await readFile(new URL("../app/customer-data.tsx", import.meta.url), "utf8");
  const consultationNotes = await readFile(new URL("../app/consultation-notes.tsx", import.meta.url), "utf8");

  assert.match(customerManagement, /Beratungs-\/Gesprächsnotiz/);
  assert.match(customerManagement, /<ConsultationNotes/);
  assert.match(consultationNotes, /Kunden können diesen Bereich nicht sehen/);
  assert.match(consultationNotes, /application\/pdf/);
  assert.match(consultationNotes, /Beratungsnotiz_.*\.pdf/);
  assert.match(consultationNotes, /Beratungsnotiz endgültig löschen/);
  assert.match(consultationNotes, /\.from\("la_consultation_notes_v32"\)[\s\S]*\.delete\(\)/);
  assert.match(consultationNotes, /loewenass-consultation-files/);
});

test("keeps notes and files staff-only and re-enables identification fields", async () => {
  const sql = await readFile(new URL("../supabase/LoewenAss_V32_Beratungsnotizen_und_Stammdatenfreigabe.sql", import.meta.url), "utf8");

  for (const column of ["birth_date", "birth_place", "identity_document_type", "identity_document_number"]) {
    assert.match(sql, new RegExp(`add column if not exists ${column}`));
  }
  assert.match(sql, /la_consultation_notes_staff_select_v32[\s\S]*private\.is_staff\(\)/);
  assert.match(sql, /grant select, insert, update, delete on table public\.la_consultation_notes_v32 to authenticated/);
  assert.match(sql, /la_consultation_notes_staff_delete_v32[\s\S]*for delete to authenticated[\s\S]*private\.is_staff\(\)/);
  assert.match(sql, /la_consultation_note_files_staff_select_v32[\s\S]*private\.is_staff\(\)/);
  assert.match(sql, /'loewenass-consultation-files'[\s\S]*false/);
  assert.doesNotMatch(sql, /delete\s+from\s+storage\.(objects|buckets)/i);
  assert.match(sql, /loewenass_v32_beratungsnotizen_und_stammdatenfreigabe_erfolgreich/);
});
