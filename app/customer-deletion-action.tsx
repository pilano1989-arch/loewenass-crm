"use client";

import { useState } from "react";
import { LoaderCircle, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import type { AppProfile } from "./auth-gate";
import { getSupabaseClient } from "./supabase";

type Inspection = { canDeleteEmpty: boolean; requestId: string | null; requestStatus: string | null };
const errors: Record<string, string> = {
  actor_not_authorized: "Nur aktive Admin- und Backoffice-Zugänge dürfen Kunden löschen.",
  customer_not_eligible: "Dieses Konto kann hier nicht gelöscht werden. Bitte die Kundenliste neu laden.",
  email_confirmation_required: "Bitte die E-Mail-Adresse des ausgewählten Kunden vollständig eingeben.",
  reason_required: "Bitte einen Grund mit mindestens 10 Zeichen angeben.",
  offboarding_required: "Inzwischen sind weitere Kundendaten vorhanden. Bitte den Dialog neu öffnen und den geregelten Löschablauf verwenden.",
  auth_identity_mismatch: "Kundenprofil und Anmeldekonto stimmen nicht überein. Die Löschung wurde gestoppt.",
};
function message(error: unknown) {
  const text = typeof error === "object" && error && "message" in error ? String(error.message) : "";
  return Object.entries(errors).find(([key]) => text.includes(key))?.[1]
    || "Der Vorgang konnte nicht bestätigt werden. Bitte den Dialog neu öffnen und den aktuellen Status prüfen.";
}
function openRequest(id: string) {
  window.location.assign(`/?page=deletions&request=${encodeURIComponent(id)}`);
}

// Mounted only in the Admin/Backoffice workspace; the RPC independently checks
// current database roles, target identity, data dependencies and confirmation.
export function CustomerDeletionAction({ profile, onDeleted }: { profile: AppProfile; onDeleted: () => void }) {
  const [open, setOpen] = useState(false);
  const [inspection, setInspection] = useState<Inspection | null>(null);
  const [busy, setBusy] = useState(false);
  const [email, setEmail] = useState("");
  const [reason, setReason] = useState("");
  const [error, setError] = useState("");
  const inspect = async () => {
    setOpen(true); setInspection(null); setEmail(""); setReason(""); setError(""); setBusy(true);
    try {
      const client = await getSupabaseClient();
      const result = await client.rpc("la_manage_customer_deletion_v51", { p_customer_id: profile.id, p_action: "inspect" });
      if (result.error) throw result.error;
      setInspection(result.data as Inspection);
    } catch (failure) { setError(message(failure)); }
    finally { setBusy(false); }
  };
  const submit = async () => {
    if (!inspection || busy) return;
    if (inspection.requestId) return openRequest(inspection.requestId);
    setBusy(true); setError("");
    try {
      const client = await getSupabaseClient();
      const { data, error: failure } = await client.rpc("la_manage_customer_deletion_v51", {
        p_customer_id: profile.id,
        p_action: inspection.canDeleteEmpty ? "delete_empty" : "start_offboarding",
        p_email: email,
        p_reason: reason,
      });
      if (failure) throw failure;
      if (data?.status === "deleted") {
        setOpen(false);
        toast.success("Kundenkonto gelöscht und im Betriebstagebuch dokumentiert.");
        onDeleted();
      } else if (data?.requestId) {
        toast.success("Löschvorgang gespeichert und im Betriebstagebuch dokumentiert.");
        openRequest(data.requestId);
      } else throw new Error("unexpected_response");
    } catch (failure) { setError(message(failure)); }
    finally { setBusy(false); }
  };
  const confirmed = email.trim().toLowerCase() === profile.email.toLowerCase() && reason.trim().length >= 10;

  return <>
    <Button type="button" variant="outline" className="border-red-200 text-red-700 hover:bg-red-50 hover:text-red-800" onClick={() => void inspect()}><Trash2 /> Kunden löschen</Button>
    <Dialog open={open} onOpenChange={(value) => { if (!busy) setOpen(value); }}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Kunden löschen</DialogTitle>
          <DialogDescription>Löschumfang vor der Bestätigung prüfen.</DialogDescription>
        </DialogHeader>
        <div className="rounded-xl bg-slate-50 p-3 text-sm"><strong>{profile.full_name || "Kundenkonto"}</strong><br />{profile.email}</div>
        {busy && !inspection && <p role="status" className="flex items-center gap-2 text-sm"><LoaderCircle className="size-4 animate-spin" /> Konto und verknüpfte Daten werden geprüft …</p>}
        {error && <p role="alert" className="rounded-xl bg-red-50 p-3 text-sm text-red-800">{error}</p>}
        {inspection && <>
          <p className="text-sm leading-6 text-slate-600">{inspection.requestId
            ? "Für diesen Kunden besteht bereits ein Löschvorgang. Du kannst ihn öffnen und dort weiterbearbeiten. Es wird kein zweiter Vorgang angelegt."
            : inspection.canDeleteEmpty
              ? "Außer dem Anmeldekonto, Kundenprofil und der Zugangsverwaltung sind keine weiteren Kundendaten oder Dateien vorhanden. Das Konto wird endgültig entfernt; die E-Mail-Adresse wird für eine neue Registrierung frei. Bestehende Protokolle bleiben erhalten. Diese Aktion kann nicht rückgängig gemacht werden."
              : "Es sind Kundendaten, Unterlagen oder frühere Vorgänge vorhanden. Zuerst werden das Datenpaket, die Benachrichtigungen an Kunde und Berater sowie die Aufbewahrung geprüft. Jetzt wird der Löschvorgang angelegt; Daten werden noch nicht gelöscht und E-Mails erst nach gesonderter Freigabe versendet. Ein Maklermandat wird hierdurch nicht gekündigt."}</p>
          {!inspection.requestId && <>
            <label className="field-label">Zur Bestätigung die Kunden-E-Mail eingeben<Input value={email} onChange={(event) => setEmail(event.target.value)} type="email" autoComplete="off" /></label>
            <label className="field-label">Begründung für das Betriebstagebuch<Textarea value={reason} onChange={(event) => setReason(event.target.value)} minLength={10} maxLength={1000} placeholder="Zum Beispiel: Testkonto für eine erneute Registrierung entfernen." /><span className="text-xs font-normal text-slate-500">Mindestens 10 Zeichen. Keine sensiblen Vertrags- oder Gesundheitsangaben.</span></label>
          </>}
        </>}
        <DialogFooter>
          <Button type="button" variant="outline" disabled={busy} onClick={() => setOpen(false)}>Abbrechen</Button>
          <Button type="button" disabled={busy || !inspection || (!inspection.requestId && !confirmed)} onClick={() => void submit()} className="bg-red-700 text-white hover:bg-red-800">
            {busy && <LoaderCircle className="animate-spin" />}
            {inspection?.requestId ? "Löschvorgang öffnen" : inspection?.canDeleteEmpty ? "Kundenkonto endgültig löschen" : "Löschvorgang starten"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  </>;
}
