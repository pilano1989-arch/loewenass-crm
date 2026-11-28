"use client";

import type { FormEvent } from "react";
import { useEffect, useMemo, useState } from "react";
import type { LucideIcon } from "lucide-react";
import {
  BookLock,
  CheckCircle2,
  ClipboardList,
  FilePlus2,
  Filter,
  LoaderCircle,
  LockKeyhole,
  Plus,
  RefreshCw,
  Search,
  ShieldCheck,
} from "lucide-react";
import { toast } from "sonner";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Textarea } from "@/components/ui/textarea";
import { getSupabaseClient } from "./supabase";
import {useJournalAccess} from "./journal-access";
import {eventWorkspace} from "./operations-model.mjs";
import {parseQmEntry} from "./crm-quality-model.mjs";

export type OperationsEntry = {
  id: string;
  occurred_at: string;
  event_category: string;
  event_type: string;
  event_label: string;
  actor_id: string | null;
  actor_name: string;
  actor_email: string | null;
  actor_role: string;
  customer_id: string | null;
  subject_type: string;
  subject_id: string | null;
  changed_fields: string[];
  details: string | null;
};

const PAGE_SIZE = 100;

export default function OperationsLog({onReview}:{onReview?:(entry:OperationsEntry)=>void}) {
  const access=useJournalAccess();
  const [password, setPassword] = useState(access.password);
  const unlocked=Boolean(access.password);
  const [unlocking, setUnlocking] = useState(false);
  const [setupMissing, setSetupMissing] = useState(false);
  const [entries, setEntries] = useState<OperationsEntry[]>([]);
  const [total, setTotal] = useState(0);
  const [limit, setLimit] = useState(PAGE_SIZE);
  const [loading, setLoading] = useState(false);
  const [search, setSearch] = useState("");
  const [category, setCategory] = useState("all");
  const [workspace,setWorkspace]=useState("all");
  const [loadError,setLoadError]=useState("");
  const [manualOpen, setManualOpen] = useState(false);
  const [manualCategory, setManualCategory] = useState("betrieb");
  const [manualTitle, setManualTitle] = useState("");
  const [manualDetails, setManualDetails] = useState("");
  const [savingManual, setSavingManual] = useState(false);

  useEffect(()=>{
    setPassword(access.password);
    if(access.password)void load(PAGE_SIZE,access.password);
    else{setEntries([]);setTotal(0);setManualOpen(false);}
  },[access.password]);

  const load = async (nextLimit = PAGE_SIZE, activePassword = password, offset = 0) => {
    setLoading(true);
    setLoadError("");
    try {
    const client = await getSupabaseClient();
    const { data, error } = await client.rpc("la_get_operations_log_v35", {
      p_password: activePassword,
      p_limit: nextLimit,
      p_offset: offset,
    });
    setLoading(false);
    if (error) {
      setSetupMissing(isMissingSetup(error));
      setLoadError("Das Betriebstagebuch konnte nicht geladen werden. Bitte erneut aktualisieren.");
      return;
    }
    const rows = (data as Array<OperationsEntry & { total_count: number }> | null) ?? [];
    setEntries(previous=>offset?[...new Map([...previous,...rows].map(entry=>[entry.id,entry])).values()]:rows);
    setTotal(previous=>Number(rows[0]?.total_count ?? (offset?previous:0)));
    setLimit(offset+rows.length);
    } catch {setLoadError("Das Betriebstagebuch konnte nicht geladen werden. Bitte erneut aktualisieren.");}
    finally {setLoading(false);}
  };

  const unlock = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!password) return;
    setUnlocking(true);
    const client = await getSupabaseClient();
    const { data, error } = await client.rpc("la_verify_operations_log_password_v35", { p_password: password });
    setUnlocking(false);
    if (error) {
      setSetupMissing(isMissingSetup(error));
      return toast.error(isMissingSetup(error) ? "Das V35-Datenbank-Query fehlt noch." : "Das Betriebstagebuch konnte nicht entsperrt werden.");
    }
    if (data !== true) return toast.error("Die PIN ist nicht korrekt. Nach 5 Fehlversuchen ist die PIN 15 Minuten gesperrt.");
    access.remember(password);
  };

  const saveManual = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const title = manualTitle.trim();
    const details = manualDetails.trim();
    if (title.length < 3) return toast.error("Bitte eine aussagekräftige Überschrift eingeben.");
    setSavingManual(true);
    const client = await getSupabaseClient();
    const { data, error } = await client.rpc("la_add_operations_log_entry_v35", {
      p_password: password,
      p_category: manualCategory,
      p_title: title,
      p_details: details || null,
    });
    setSavingManual(false);
    if (error || !data) return toast.error("Der Eintrag konnte nicht gespeichert werden. Bitte das Betriebstagebuch erneut mit der PIN entsperren.");
    setManualOpen(false);
    setManualCategory("betrieb");
    setManualTitle("");
    setManualDetails("");
    await load();
    toast.success("Eintrag unveränderbar im Betriebstagebuch gespeichert.");
  };

  const categories = useMemo(() => [...new Set(entries.map((entry) => entry.event_category))].sort(), [entries]);
  const filtered = useMemo(() => {
    const needle = search.trim().toLocaleLowerCase("de");
    return entries.filter((entry) => {
      if (category !== "all" && entry.event_category !== category) return false;
      if (workspace!=="all" && eventWorkspace(entry).key!==workspace) return false;
      if (!needle) return true;
      return [entry.event_label, entry.actor_name, entry.actor_email, entry.details, ...entry.changed_fields]
        .filter(Boolean)
        .join(" ")
        .toLocaleLowerCase("de")
        .includes(needle);
    });
  }, [category, entries, search, workspace]);

  if (!unlocked) {
    return (
      <div className="mx-auto max-w-2xl space-y-5">
        <div>
          <p className="text-xs font-bold uppercase tracking-[0.15em] text-[#2c4b73]">Interne Verwaltung</p>
          <h2 className="mt-1 text-2xl font-bold tracking-tight text-[#092e5d]">Betriebstagebuch</h2>
          <p className="mt-2 text-sm leading-6 text-[#718195]">Nur Admin · Freigabe mit deiner persönlichen CRM-PIN.</p>
        </div>
        <Card className="overflow-hidden border-0 shadow-[0_14px_44px_rgba(18,59,105,.12)]">
          <div className="h-2 bg-gradient-to-r from-[#092e5d] via-[#176b86] to-[#40638d]" />
          <CardHeader className="items-center text-center">
            <span className="grid size-14 place-items-center rounded-2xl bg-[#eef3f9] text-[#2c4b73]"><BookLock className="size-7" /></span>
            <CardTitle className="mt-2 text-[#092e5d]">Betriebstagebuch entsperren</CardTitle>
            <CardDescription>Gib deine persönliche CRM-PIN erneut ein.</CardDescription>
          </CardHeader>
          <CardContent>
            {setupMissing && <p role="alert" className="mb-4 rounded-xl border border-[#f0d4a3] bg-[#fff8e9] px-4 py-3 text-sm leading-6 text-[#7c5a1c]">Betriebstagebuch derzeit nicht verfügbar.</p>}
            <form onSubmit={unlock} className="grid gap-4">
              <label className="field-label">Persönliche CRM-PIN<Input type="password" inputMode="numeric" pattern="[0-9]{4}" maxLength={4} value={password} onChange={(event) => setPassword(event.target.value.replace(/\D/g, "").slice(0, 4))} autoComplete="off" required /></label>
              <Button type="submit" disabled={unlocking || password.length !== 4} className="bg-[#092e5d] font-bold hover:bg-[#16477c]">{unlocking ? <LoaderCircle className="animate-spin" /> : <LockKeyhole />} Entsperren</Button>
            </form>
          </CardContent>
        </Card>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-xs font-bold uppercase tracking-[0.15em] text-[#2c4b73]">Interne Verwaltung</p>
          <h2 className="mt-1 text-2xl font-bold tracking-tight text-[#092e5d]">Betriebstagebuch</h2>

        </div>
        <div className="flex flex-col gap-2 min-[420px]:flex-row">
          <Button type="button" variant="outline" onClick={() => void load()} disabled={loading}><RefreshCw className={loading ? "animate-spin" : ""} /> Aktualisieren</Button>
          <Button type="button" onClick={() => setManualOpen(true)} className="bg-brand-action font-bold text-[#052d58] hover:bg-brand-action-hover"><Plus /> Eintrag hinzufügen</Button>
          <Button type="button" variant="outline" onClick={access.lock}><LockKeyhole /> Journal sperren</Button>
        </div>
      </div>

      <section className="grid gap-3 sm:grid-cols-3">
        <Stat icon={ClipboardList} label="Gespeicherte Vorgänge" value={total.toLocaleString("de-DE")} />
        <Stat icon={CheckCircle2} label="Geladene Einträge" value={entries.length.toLocaleString("de-DE")} />
        <Stat icon={ShieldCheck} label="Änderungsschutz" value="Aktiv" />
      </section>

      <Card className="border-0 shadow-[0_8px_30px_rgba(18,59,105,.08)]">
        <CardHeader>
          <CardTitle className="text-[#092e5d]">Protokolleinträge</CardTitle>
          <CardDescription>Unveränderliche Einträge zu CRM und Kunden-App.</CardDescription>
        </CardHeader>
        <CardContent>
          <div className="mb-4 grid gap-3 sm:grid-cols-[minmax(0,1fr)_190px_190px]">
            <label className="relative"><Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-[#81909e]" /><Input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Ereignis oder Nutzer suchen" className="pl-9" /></label>
            <label className="relative"><Filter className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-[#81909e]" /><select className="form-select w-full pl-9" value={category} onChange={(event) => setCategory(event.target.value)}><option value="all">Alle Bereiche</option>{categories.map((item) => <option key={item} value={item}>{categoryLabel(item)}</option>)}</select></label>
            <label className="sr-only" htmlFor="journal-workspace">Arbeitsbereich filtern</label><select id="journal-workspace" className="form-select w-full" value={workspace} onChange={event=>setWorkspace(event.target.value)}><option value="all">CRM & Kunden-App</option><option value="crm">CRM</option><option value="customer">Kunden-App</option><option value="system">System / nicht zugeordnet</option></select>
          </div>
          <p className="mb-4 text-sm leading-5 text-[#718195]">Suche in geladenen Einträgen.</p>
          {loadError&&<p role="alert" className="mb-4 rounded-xl bg-red-50 p-4 text-sm text-red-800">{loadError}</p>}

          {loading && entries.length === 0 ? (
            <div className="flex items-center gap-2 py-10 text-sm text-[#718195]"><LoaderCircle className="size-4 animate-spin" /> Betriebstagebuch wird geladen …</div>
          ) : filtered.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-[#cddbe2] bg-[#f7fafb] px-5 py-10 text-center text-sm text-[#718195]">Keine passenden Einträge vorhanden.</div>
          ) : (
            <>
              <div className="hidden overflow-hidden rounded-2xl border border-[#dfe8ed] lg:block">
                <Table>
                  <TableHeader className="bg-[#f3f7f9]"><TableRow><TableHead>Ereignis</TableHead><TableHead>Durch wen</TableHead><TableHead>Zeitpunkt</TableHead><TableHead>Bereich</TableHead></TableRow></TableHeader>
                  <TableBody>{filtered.map((entry) => <EntryRow key={entry.id} entry={entry} onReview={onReview} />)}</TableBody>
                </Table>
              </div>
              <div className="grid gap-3 lg:hidden">{filtered.map((entry) => <EntryCard key={entry.id} entry={entry} onReview={onReview} />)}</div>
            </>
          )}

          {entries.length < total && (
            <div className="mt-5 flex justify-center"><Button type="button" variant="outline" disabled={loading} onClick={() => void load(PAGE_SIZE,password,limit)}>{loading && <LoaderCircle className="animate-spin" />} Weitere 100 Einträge laden</Button></div>
          )}
        </CardContent>
      </Card>

      <Dialog open={manualOpen} onOpenChange={setManualOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-[#092e5d]"><FilePlus2 className="size-5 text-[#2c4b73]" /> Eintrag hinzufügen</DialogTitle>
            <DialogDescription>Speichert einen unveränderlichen Eintrag.</DialogDescription>
          </DialogHeader>
          <form onSubmit={saveManual} className="grid gap-4">
            <label className="field-label">Bereich<select className="form-select" value={manualCategory} onChange={(event) => setManualCategory(event.target.value)}><option value="betrieb">Betrieb</option><option value="kundenservice">Kundenservice</option><option value="compliance">Compliance</option><option value="technik">Technik</option><option value="sonstiges">Sonstiges</option></select></label>
            <label className="field-label">Überschrift<Input value={manualTitle} onChange={(event) => setManualTitle(event.target.value)} maxLength={240} placeholder="Was wurde dokumentiert?" required /></label>
            <label className="field-label">Beschreibung (optional)<Textarea value={manualDetails} onChange={(event) => setManualDetails(event.target.value)} maxLength={5000} rows={7} placeholder="Hintergrund, Entscheidung oder weiterer Hinweis …" /></label>
            <DialogFooter><Button type="button" variant="outline" onClick={() => setManualOpen(false)}>Abbrechen</Button><Button type="submit" disabled={savingManual} className="bg-[#092e5d] hover:bg-[#16477c]">{savingManual ? <LoaderCircle className="animate-spin" /> : <ShieldCheck />} Unveränderbar speichern</Button></DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}

type EntryProps={entry:OperationsEntry;onReview?:(entry:OperationsEntry)=>void};
function EntryRow({ entry,onReview }: EntryProps) {
  return <TableRow><TableCell className="max-w-[520px] align-top"><EventDetails entry={entry} onReview={onReview} /></TableCell><TableCell className="align-top"><Actor entry={entry} /></TableCell><TableCell className="whitespace-nowrap align-top text-sm text-[#526b82]">{formatDateTime(entry.occurred_at)}</TableCell><TableCell className="align-top"><Badge variant="outline" className="whitespace-nowrap border-[#dce5f1] text-[#2c4b73]">{categoryLabel(entry.event_category)}</Badge></TableCell></TableRow>;
}

function EntryCard({ entry,onReview }: EntryProps) {
  return <article className="rounded-2xl border border-[#dfe8ed] bg-white p-4"><div className="flex flex-wrap items-center justify-between gap-2"><Badge variant="outline" className="border-[#dce5f1] text-[#2c4b73]">{categoryLabel(entry.event_category)}</Badge><span className="text-xs text-[#718195]">{formatDateTime(entry.occurred_at)}</span></div><div className="mt-3"><EventDetails entry={entry} onReview={onReview} /></div><div className="mt-4 border-t border-[#e4eaee] pt-3"><Actor entry={entry} /></div></article>;
}

function EventDetails({entry,onReview}:EntryProps) {
  const check=parseQmEntry(entry);
  return <div><div className="mb-2"><Badge variant="outline" className="text-[10px] text-[#526b82]">{eventWorkspace(entry).label}</Badge></div><p className="font-bold leading-6 text-[#173b64]">{entry.event_label}</p>{check?<div className="mt-2 space-y-1 text-sm leading-6 text-[#526b82]"><p>{check.result}{check.checkedOn?` · Geprüft am ${check.checkedOn.split('-').reverse().join('.')}`:''}</p><p>{check.scope}</p>{check.action&&<p>Maßnahme: {check.action}{check.responsible?` · Verantwortlich: ${check.responsible}`:''}</p>}</div>:entry.details&&<p className="mt-1 whitespace-pre-wrap text-sm leading-6 text-[#526b82]">{entry.details}</p>}{entry.changed_fields.length>0&&<p className="mt-2 text-xs leading-5 text-[#7b8998]">Geänderte Felder: {entry.changed_fields.map(fieldLabel).join(", ")}</p>}<p className="mt-1 text-[11px] text-[#9aa5af]">{subjectLabel(entry.subject_type)}{entry.subject_id?` · ${shortId(entry.subject_id)}`:''}</p>{onReview&&<Button type="button" variant="link" className="h-auto px-0 pt-2 text-xs text-[#2c4b73]" onClick={()=>onReview(entry)}><ClipboardList/>{check?'QM-Vermerk öffnen':'Stichprobe dazu erfassen'}</Button>}</div>;
}

function Actor({ entry }: { entry: OperationsEntry }) {
  return <div><p className="font-semibold text-[#173b64]">{entry.actor_name}</p>{entry.actor_email && <p className="mt-0.5 max-w-[240px] truncate text-sm text-[#718195]">{entry.actor_email}</p>}<p className="mt-1 text-[11px] font-medium uppercase tracking-[.08em] text-[#2c4b73]">{roleLabel(entry.actor_role)}</p></div>;
}

function Stat({ icon: Icon, label, value }: { icon: LucideIcon; label: string; value: string }) {
  return <Card className="border-0 shadow-[0_8px_26px_rgba(18,59,105,.07)]"><CardContent className="flex items-center gap-4 p-5"><span className="grid size-10 place-items-center rounded-xl bg-[#eef3f9] text-[#2c4b73]"><Icon className="size-5" /></span><div><p className="text-sm font-bold uppercase tracking-[.1em] text-[#7c8b9b]">{label}</p><p className="mt-1 text-2xl font-bold text-[#092e5d]">{value}</p></div></CardContent></Card>;
}

function categoryLabel(value: string) {
  const labels: Record<string, string> = { member_id: "Ausscheidendes Teammitglied", vp_name: "Ausscheidender VP", vp_email: "E-Mail des ausscheidenden VP", left_on: "Ausscheiden am", target_on: "Zieltermin Neuzuordnung", interim_id: "Vorläufig zuständige Person", interim_email: "Vorläufig zuständige E-Mail", customer_ids: "Kunden der Übergabe", case_ids: "Vorgänge der Übergabe", action_ids: "Interne Maßnahmen der Übergabe", request_ids: "Kundenanliegen der Übergabe", successor_id: "Neuer VP", successor_email: "E-Mail des neuen VP", assigned_at: "Neuzuordnung bestätigt am", assigned_by: "Neuzuordnung bestätigt durch", assignment_counts: "Bestätigter Umfang der Neuzuordnung", deadline_detected_at: "Fristüberschreitung automatisch erkannt am", deadline_occurrences: "Erkannte Fristen", deadline_review_result: "Ergebnis der Fristenprüfung", deadline_customer_effects: "Bewertete Kundenfolgen", accounts: "Konten", customer_data: "Kundenvorgänge & Stammdaten", contracts: "Verträge", documents: "Dokumente", investments: "Investments", mandates: "Mandate", referrals: "Empfehlungen", communication: "Kommunikation", deletion: "Löschverwaltung", staff: "Mitarbeiter", system: "System", betrieb: "Betrieb", kundenservice: "Kundenservice", compliance: "Qualität & Compliance", technik: "Technik", sonstiges: "Sonstiges" };
  return labels[value] ?? value;
}

function roleLabel(value: string) {
  if (value === "admin") return "Administrator";
  if (value === "backoffice") return "Backoffice";
  if (value === "advisor") return "Beratung";
  if (value === "customer") return "Kunde";
  return "Systemprozess";
}

function subjectLabel(value: string) {
  const labels: Record<string, string> = { la_avd_enquiries_v144: "AVD-Beratungsanfrage", la_vp_exit_checks_v148: "VP-Austritt · Rückgaben und Zugänge", la_vp_handovers_v143: "VP-Ausscheiden und Betreuungsübergabe", la_order_forms_v108: "Bestellformular-Konfiguration", la_material_orders_v108: "Materialbestellung", la_onboarding_orders_v106: "Onboarding · Materialbestellung", la_iso_reviews_v100: "ISO-Gesprächspunkt", la_qm_actions_v100: "QM-Maßnahme", la_document_controls_v100: "Dokumentenlenkung", la_crm_learning_v99: "Persönlicher CRM-Lernstand", la_hq_categories_v97: "HQ-Bereich", la_hq_items_v97: "Inventar", la_team_keys_v96: "Schlüsselbestand", la_team_key_assignments_v96: "Schlüsselausgabe / Rückgabe", la_team_key_exemptions_v96: "Schlüsselübergabe im Onboarding", customer_family: "Angehörige / Mitarbeiter", la_workflow_cases_v91: "Vorgang", la_workflow_files_v91: "Vorgangsunterlage", la_workflow_ratings_v91: "Kundenbewertung", la_workflow_quality_v91: "Qualitätsprüfung", la_workspace_grants_v93: "Zugriffsberechtigung", la_workflow_settings_v91: "Prozessvorlagen", account: "Nutzerkonto", customer_data: "Stammdaten", contract: "Vertrag", contract_document: "Vertragsdokument", investment: "Investment", fund_value: "Fondswert", mandate: "Maklermandat", referral: "Empfehlung", reward: "Prämie", chat: "Nachricht", deletion_request: "Löschantrag", consultation_note: "Beratungsnotiz", consultation_file: "Gesprächsunterlage", staff_access: "Mitarbeiterzugang", manual: "Manueller Eintrag", app: "App" };
  return labels[value] ?? value;
}

function fieldLabel(value: string) {
  const labels: Record<string, string> = { payload: "Übermittelte Angaben und Modellrechnung", form_text: "Anfrageformular", consent_version: "Übermittlungsbestätigung", mail_key: "Versandzuordnung", requester_id: "Bestellende Person", requester_name: "Name der bestellenden Person", requester_email: "E-Mail der bestellenden Person", requester_role: "Rolle bei Weitergabe", form_version: "Bestellformularfassung", form_fields: "Verwendete Formularfelder", answers: "Bestellinhalt", backoffice_on: "Weitergabe an Backoffice am", admin_on: "Weitergabe zur Geschäftsführung am", ordered_on: "Tatsächliches Bestelldatum", order_reference: "Bestellnachweis", onboarding_case_id: "Zugehörige Einarbeitungsakte", fields: "Formularfelder", contract_requested_on: "Tatsächliches Vertragsanforderungsdatum", contract_reference: "Versandverweis der Vertragsanforderung", contract_confirmed_by: "Vertragsanforderung bestätigt durch", order_status: "Bestellstand", order_items: "Bestellbedarf", exception_reason: "Entfallbegründung", order_recorded_by: "Bestellung dokumentiert durch", change_reason: "Korrekturgrund", point_id: "ISO-Prüfpunkt", evidence: "Prüfnachweis", due_on: "Fälligkeitsdatum", checked_on: "Tatsächliches Prüfdatum", checked_by: "Prüfende Person", description: "Auftrag / Feststellung", reference: "Fundstelle", iso_point: "ISO-Zuordnung", proof_id: "Ausgangsprüfvermerk", last_proof_id: "Letzter Folgevermerk", responsible_email: "Verantwortliche Person", cause: "Ursache", correction: "Tatsächliche Umsetzung", success_criterion: "Erfolgskriterium", effect_evidence: "Wirksamkeitsnachweis", document_id: "Dokument-ID", version: "Dokumentenfassung", fingerprint: "Dateifassung", source_reference: "Dokumentenfundstelle", authority: "Freigabestelle", approval_evidence: "Freigabenachweis", valid_from: "Geltungsbeginn", approved_by: "Freigegeben durch", approved_at: "Freigabezeitpunkt", completed: "Selbst geübte CRM-Themen", welcome_dismissed: "Einstiegshinweis ausgeblendet", course_role: "Kursrolle", course_version: "Kursfassung", user_id: "Nutzerzuordnung", parent_id: "Übergeordneter Bereich", category_id: "Inventarbereich", sort_order: "Reihenfolge", inventory_no: "Inventarnummer", quantity: "Menge", unit: "Einheit", location: "Standort / Lagerplatz", assigned_to: "Verantwortung / Zuordnung", manufacturer: "Hersteller", model: "Modell", serial_no: "Seriennummer", purchased_on: "Anschaffungsdatum", purchase_value_cents: "Anschaffungswert je Einheit", min_quantity: "Mindestbestand", next_check: "Nächster Prüftermin", link_url: "Verknüpfter Link", extra_fields: "Eigene Felder", archived_at: "Archivierung", key_number: "Schlüssel- / Transpondernummer", key_id: "Schlüsselzuordnung", area: "Zugang / Bereich", state: "Bestandsstatus", recipient_user_id: "Empfängerkonto", recipient_name: "Empfängername", recipient_email: "Empfänger-E-Mail", issued_on: "Ausgabedatum", issued_by: "Ausgegeben durch", issued_by_name: "Name der ausgebenden Person", returned_by_name: "Name der zurücknehmenden Person", issue_note: "Übergabenotiz", returned_on: "Rückgabedatum", returned_at: "Rückgabe dokumentiert am", returned_by: "Zurückgenommen durch", return_note: "Rückgabenotiz", reason: "Begründung", label: "Bezeichnung", context: "Zuordnung", kind: "Art", relationship: "Verwandtschaft / Funktion", linked_person_key: "Verknüpfte Kundenakte", name: "Name", email: "E-Mail", notes: "Notizen", steps: "Maßnahmen und Prozessstatus", phase_index: "Prozessschritt", lifecycle: "Vorgangsstatus", next_action: "Nächster Schritt", due_at: "Wiedervorlage / Frist", owner_email: "Verantwortliche Person", person_name: "Kontaktname", person_email: "Kontakt-E-Mail", person_key: "Kontaktzuordnung", customer_id: "Kundenzuordnung", case_id: "Vorgangszuordnung", claim_data: "Schadendaten", restricted: "Eingeschränkter Zugriff", access: "Zugriffsart", score: "Bewertung", rated_on: "Bewertungsdatum", feedback: "Kundenfeedback", source: "Quelle", template: "Prozessvorlage", templates: "Prozessvorlagen", calendly_url: "Calendly-Link", provenexpert_url: "Bewertungslink", title: "Bezeichnung", step_id: "Prozessschritt", measure_id: "Maßnahme", confirmed: "Unterlage bestätigt", supersedes: "Vorversion der Unterlage", full_name: "Name", phone: "Telefon", is_active: "Zugangsstatus", role: "Rolle", advisor_id: "Berater", first_name: "Vorname", last_name: "Nachname", street: "Straße", house_number: "Hausnummer", postal_code: "PLZ", city: "Stadt", mobile: "Handynummer", iban: "IBAN", bic: "BIC", bank_name: "Bank", marital_status: "Familienstand", employment_status: "Berufssituation", employer: "Arbeitgeber", occupation: "Beruf", birth_date: "Geburtsdatum", birth_place: "Geburtsort", identity_document_type: "Ausweisart", identity_document_number: "Ausweisnummer", goals: "Ziele", status: "Status", provider: "Anbieter", product_name: "Produkt", contract_number: "Vertragsnummer", contribution_cents: "Beitrag", payment_frequency: "Zahlungsweise", start_date: "Beginn", end_date: "Ablauf", note: "Notiz", advisor_email: "zuständiger Berater", display_name: "Dokumentname", file_name: "Dateiname", current_value_cents: "aktueller Wert", monthly_contribution_cents: "Monatsbeitrag", allocation_pct: "Fondsaufteilung", unit_price: "Anteilspreis" };
  return labels[value] ?? value.replaceAll("_", " ");
}

function shortId(value: string) {
  return value.length > 18 ? `${value.slice(0, 8)}…${value.slice(-4)}` : value;
}

function formatDateTime(value: string) {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? value : new Intl.DateTimeFormat("de-DE", { dateStyle: "medium", timeStyle: "short",timeZone:"Europe/Berlin" }).format(date);
}

function isMissingSetup(error: { code?: string; message?: string } | null | undefined) {
  return error?.code === "42883" || error?.code === "42P01" || error?.code === "PGRST202" || error?.code === "PGRST205" || /la_operations_log_v35|la_(verify_operations_log_password|get_operations_log)_v35|schema cache|function.*does not exist/i.test(error?.message ?? "");
}
