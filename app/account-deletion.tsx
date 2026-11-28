"use client";

import type { FormEvent } from "react";
import { useCallback, useEffect, useMemo, useState } from "react";
import {
  CheckCircle2,
  Clock3,
  Download,
  FileDown,
  FileText,
  LoaderCircle,
  Search,
  ShieldAlert,
  UserRoundCog,
  XCircle,
} from "lucide-react";
import { toast } from "sonner";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Textarea } from "@/components/ui/textarea";
import type { AppProfile } from "./auth-gate";
import { getSupabaseClient } from "./supabase";
import OffboardingManagement from "./offboarding-management";
import { DeletionDocumentation } from "./deletion-documentation";
import { deletionScheduleHint } from "@/lib/deletion-schedule.mjs";

type ClosureSchedule = { request_id: string; due_at: string | null; scheduled: boolean; close_state: string | null };

type RequestType = "app_only" | "app_and_mandate";
type RequestStatus = "requested" | "approved" | "declined" | "cancelled" | "processing" | "completed" | "failed";

type DeletionRequestRow = {
  id: string;
  customer_id: string;
  request_type: RequestType;
  status: RequestStatus;
  customer_name_snapshot: string;
  customer_email_snapshot: string;
  requested_at: string;
  reviewed_at: string | null;
  review_note: string | null;
  mandate_cancelled_at: string | null;
  deletion_due_at: string | null;
  completed_at: string | null;
  failure_message: string | null;
};

const dateTime = new Intl.DateTimeFormat("de-DE", { dateStyle: "medium", timeStyle: "short", timeZone: "Europe/Berlin" });

export function CustomerAccountDeletion({ profile, navigate }: { profile: AppProfile; navigate: (page: "contracts" | "mandates") => void }) {
  const [request, setRequest] = useState<DeletionRequestRow | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [requestType, setRequestType] = useState<RequestType>("app_only");
  const [confirmApp, setConfirmApp] = useState(false);
  const [confirmMandate, setConfirmMandate] = useState(false);
  const [now, setNow] = useState(() => Date.now());
  const [closure, setClosure] = useState<{due_at:string|null;scheduled:boolean;notice_sent:boolean;expires_at:string;released:boolean}|null>(null);

  const load = useCallback(async () => {
    const client = await getSupabaseClient();
    const { data, error } = await client
      .from("la_deletion_requests_v17")
      .select("id,customer_id,request_type,status,customer_name_snapshot,customer_email_snapshot,requested_at,reviewed_at,review_note,mandate_cancelled_at,deletion_due_at,completed_at,failure_message")
      .eq("customer_id", profile.id)
      .order("requested_at", { ascending: false })
      .limit(1)
      .maybeSingle();
    if (error) toast.error(deletionSetupError(error.message));
    setRequest((data as DeletionRequestRow | null) ?? null);
    const status = await client.rpc("la_my_offboarding_status_v57");
    if (!status.error) setClosure(status.data);
    setLoading(false);
  }, [profile.id]);

  useEffect(() => {
    // Initial database synchronization starts after the authenticated profile is available.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load();
  }, [load]);

  useEffect(() => {
    if (request?.status !== "approved") return;
    const timer = window.setInterval(() => { setNow(Date.now()); void load(); }, 30_000);
    return () => window.clearInterval(timer);
  }, [request?.status, load]);

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!confirmApp || (requestType === "app_and_mandate" && !confirmMandate)) {
      return toast.error("Bitte bestätige die ausgewählten Erklärungen vollständig.");
    }
    setSaving(true);
    const client = await getSupabaseClient();
    const { error } = await client.rpc("la_request_deletion_v17", {
      p_request_type: requestType,
      p_confirm_app_deletion: confirmApp,
      p_confirm_mandate_cancel: requestType === "app_and_mandate" && confirmMandate,
    });
    setSaving(false);
    if (error) return toast.error(deletionSetupError(error.message));
    toast.success("Dein Antrag wurde sicher an Löwen Assurance übermittelt.");
    await load();
  };

  const cancel = async () => {
    if (!request) return;
    setSaving(true);
    const client = await getSupabaseClient();
    const { error } = await client.rpc("la_cancel_deletion_v17", { p_request_id: request.id });
    setSaving(false);
    if (error) return toast.error("Der Antrag konnte nicht zurückgenommen werden.");
    toast.success("Dein Löschantrag wurde zurückgenommen.");
    await load();
  };

  if (loading) return <Loading label="Löschanträge werden geladen …" />;

  const openRequest = request && ["requested", "approved", "processing"].includes(request.status);
  if (openRequest) {
    const remaining = closure?.due_at ? remainingTime(new Date(closure.due_at).getTime() - now) : null;
    return (
      <div className="space-y-5">
        <SectionIntro />
        <Card className="border-0 shadow-[0_10px_36px_rgba(18,59,105,.09)]">
          <CardHeader>
            <div className="flex flex-wrap items-start justify-between gap-3">
              <span className="grid size-12 place-items-center rounded-2xl bg-[#eef3f9] text-[#2c4b73]"><Clock3 /></span>
              <Badge className={statusMeta(request.status).className}>{statusMeta(request.status).label}</Badge>
            </div>
            <CardTitle className="pt-3 text-[#092e5d]">{requestTypeLabel(request.request_type)}</CardTitle>
            <CardDescription>Antrag vom {formatDate(request.requested_at)}</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            {request.status === "requested" ? (
              <div className="rounded-2xl border border-[#dce5f1] bg-[#eef3f9] p-4 text-sm leading-6 text-[#2c4b73]">Dein Antrag liegt Löwen Assurance zur Prüfung vor. Bis zur Freigabe bleibt dein Konto unverändert nutzbar.</div>
            ) : (
              <div className="rounded-2xl border border-[#efd9aa] bg-[#fff9ec] p-4 text-sm leading-6 text-[#705923]">
                <p className="font-bold">{closure?.notice_sent?'Dein Zugangsende ist geplant':'Dein Antrag wird bearbeitet'}</p>
                {closure?.notice_sent?<p className="mt-1">Dein App-Zugang wird ab {formatDate(closure.due_at)} Uhr (deutscher Zeit) automatisch gesperrt{remaining ? ` – noch ${remaining}` : ''}. Bis dahin kannst du ihn nutzen. Bei technischen Verzögerungen erfolgt die Sperrung später.</p>:<p className="mt-1">Zugangssperre frühestens 24 Stunden nach der Benachrichtigung per E-Mail.</p>}
                {closure?.released&&<p className="mt-2">Deine Unterlagen bleiben über den Link aus unserer E-Mail bis {formatDate(closure.expires_at)} Uhr (deutscher Zeit) abrufbar – auch nach der Zugangssperre.</p>}
                <p className="mt-2">{request.request_type === "app_only" ? "Dein Maklermandat bleibt bestehen." : "Dein Maklermandat wurde entsprechend deiner Auswahl gekündigt."}</p>
              </div>
            )}
            <div className="grid gap-2 sm:flex sm:flex-wrap">
              <Button variant="outline" onClick={() => navigate("contracts")}><FileText /> Verträge ansehen</Button>
              <Button variant="outline" onClick={() => navigate("mandates")}><Download /> Maklermandat herunterladen</Button>
              {request.status === "requested" && <Button variant="outline" disabled={saving} onClick={() => void cancel()} className="text-[#a23c45]"><XCircle /> Antrag zurücknehmen</Button>}
            </div>
            <p className="text-sm leading-5 text-[#718195]">Dein Unterlagenpaket erhältst du über einen geschützten E-Mail-Link.</p>
          </CardContent>
        </Card>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <SectionIntro />
      {request && ["declined", "cancelled", "failed"].includes(request.status) && (
        <div className="rounded-2xl border border-[#dbe4e9] bg-white p-4 text-sm leading-6 text-[#526b82]">Letzter Antrag: <strong>{statusMeta(request.status).label}</strong>{request.review_note ? ` – ${request.review_note}` : ""}</div>
      )}
      <Card className="border-0 shadow-[0_10px_36px_rgba(18,59,105,.09)]">
        <CardHeader>
          <CardTitle className="text-[#092e5d]">Was möchtest du beenden?</CardTitle>
          <CardDescription>Mandatskündigung nur bei ausdrücklicher Auswahl.</CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={submit} className="space-y-6">
            <RadioGroup value={requestType} onValueChange={(value) => { setRequestType(value as RequestType); if (value === "app_only") setConfirmMandate(false); }} className="grid gap-3">
              <ChoiceCard value="app_only" selected={requestType === "app_only"} title="Nur die LöwenAss-App löschen" text="Der App-Zugang wird entfernt. Dein Maklermandat und die laufende Betreuung bleiben bestehen." />
              <ChoiceCard value="app_and_mandate" selected={requestType === "app_and_mandate"} title="App löschen und Maklermandat kündigen" text="Der App-Zugang wird entfernt und dein bestehendes Maklermandat ausdrücklich gekündigt." warning />
            </RadioGroup>

            <div className="space-y-3 rounded-2xl bg-[#f4f8fa] p-4">
              <CheckRow checked={confirmApp} onCheckedChange={setConfirmApp} text="Ich beantrage verbindlich die Löschung meines LöwenAss-App-Zugangs." />
              {requestType === "app_and_mandate" && <CheckRow checked={confirmMandate} onCheckedChange={setConfirmMandate} text="Ich kündige ausdrücklich mein bestehendes Maklermandat bei der Löwen Assurance GmbH." danger />}
            </div>

            <div className="rounded-2xl border border-[#efd9aa] bg-[#fff9ec] p-4 text-sm leading-6 text-[#705923]">
              Unterlagen und Fristinformation erhältst du per E-Mail. Die Zugangssperre folgt frühestens 24 Stunden nach Versand; den Termin siehst du hier.
            </div>

            <Button type="submit" disabled={saving || !confirmApp || (requestType === "app_and_mandate" && !confirmMandate)} className="w-full bg-[#092e5d] hover:bg-[#16477c] sm:w-auto">
              {saving ? <LoaderCircle className="animate-spin" /> : <ShieldAlert />} Löschantrag verbindlich senden
            </Button>
          </form>
        </CardContent>
      </Card>
    </div>
  );
}

export function DeletionManagement({ onOpenCustomer }: { onOpenCustomer: (customerId: string) => void }) {
  const [requests, setRequests] = useState<DeletionRequestRow[]>([]);
  const [schedules, setSchedules] = useState<Record<string, ClosureSchedule>>({});
  const [scheduleState, setScheduleState] = useState<"loading" | "ready" | "failed">("loading");
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [selected, setSelected] = useState<DeletionRequestRow | null>(null);
  const [highlightedId, setHighlightedId] = useState("");
  const [decision, setDecision] = useState<"approve" | "decline">("approve");
  const [note, setNote] = useState("");
  const [saving, setSaving] = useState(false);
  const [offboardingId, setOffboardingId] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    const client = await getSupabaseClient();
    const requestResult = await client.from("la_deletion_requests_v17")
      .select("id,customer_id,request_type,status,customer_name_snapshot,customer_email_snapshot,requested_at,reviewed_at,review_note,mandate_cancelled_at,deletion_due_at,completed_at,failure_message")
      .in("status", ["requested", "approved", "processing", "failed"])
      .is("completed_at", null)
      .order("requested_at", { ascending: false });
    if (requestResult.error) {
      toast.error(deletionSetupError(requestResult.error.message));
      setLoading(false);
      return;
    }
    const nextRequests = (requestResult.data as DeletionRequestRow[] | null) ?? [];
    setRequests(nextRequests);
    if (nextRequests.length) {
      const result = await client.rpc("la_deletion_schedules_v70");
      setSchedules(result.error ? {} : Object.fromEntries(((result.data ?? []) as ClosureSchedule[]).map(row => [row.request_id, row])));
      setScheduleState(result.error ? "failed" : "ready");
    } else {
      setSchedules({});
      setScheduleState("ready");
    }
    const requestedId = new URLSearchParams(window.location.search).get("request");
    setHighlightedId(requestedId && nextRequests.some((item) => item.id === requestedId) ? requestedId : "");
    // Old notification links to completed requests lead to the single archive view.
    if (requestedId && !nextRequests.some((item) => item.id === requestedId)) {
      const closed = await client.from("la_deletion_requests_v17")
        .select("customer_id").eq("id", requestedId).eq("status", "completed").maybeSingle();
      if (!closed.error && closed.data) {
        window.location.replace("/?page=archive&customer=" + encodeURIComponent(closed.data.customer_id));
        return;
      }
    }
    setLoading(false);
  }, []);

  useEffect(() => {
    // Initial database synchronization starts after the admin view is mounted.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load();
  }, [load]);

  useEffect(() => {
    if (!highlightedId || loading) return;
    document.getElementById(`deletion-request-${highlightedId}`)?.scrollIntoView({ behavior: "smooth", block: "center" });
  }, [highlightedId, loading]);

  const visible = useMemo(() => {
    const needle = search.trim().toLocaleLowerCase("de");
    if (!needle) return requests;
    return requests.filter((item) => `${item.customer_name_snapshot} ${item.customer_email_snapshot}`.toLocaleLowerCase("de").includes(needle));
  }, [requests, search]);

  const openDecision = (item: DeletionRequestRow, nextDecision: "approve" | "decline") => {
    setSelected(item);
    setDecision(nextDecision);
    setNote("");
  };

  const review = async () => {
    if (!selected) return;
    setSaving(true);
    const client = await getSupabaseClient();
    const { error } = await client.rpc("la_review_deletion_v17", { p_request_id: selected.id, p_decision: decision, p_review_note: note.trim() || null });
    setSaving(false);
    if (error) return toast.error(deletionSetupError(error.message));
    toast.success(decision === "approve" ? "Antrag bestätigt. Die Unterlagenprüfung wird geöffnet." : "Antrag wurde abgelehnt.");
    const approvedId = selected.id;
    setSelected(null);
    await load();
    if (decision === "approve") setOffboardingId(approvedId);
  };

  return (
    <div className="space-y-5">
      <div><p className="text-xs font-bold uppercase tracking-[0.15em] text-[#2c4b73]">Administration</p><h2 className="mt-1 text-2xl font-bold tracking-tight text-[#092e5d]">Löschanträge</h2></div>

      <section className="grid gap-3 sm:grid-cols-2">
        <Stat label="Offen" value={requests.filter((item) => item.status === "requested").length} />
        <Stat label="In Bearbeitung" value={requests.filter((item) => ["approved", "processing", "failed"].includes(item.status)).length} />
      </section>

      <Card className="border-0 shadow-[0_8px_30px_rgba(18,59,105,.08)]">
        <CardHeader><CardTitle className="text-[#092e5d]">Antragsübersicht</CardTitle><CardDescription>Bearbeitung und Dokumentation im Backoffice.</CardDescription></CardHeader>
        <CardContent>
          <label className="relative mb-4 block max-w-md"><Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-[#81909e]" /><Input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Name oder E-Mail" className="pl-9" /></label>
          {loading ? <Loading label="Löschanträge werden geladen …" /> : visible.length === 0 ? <div className="rounded-2xl bg-[#f4f8fa] p-5 text-sm text-[#718195]">Keine offenen oder laufenden Löschanträge gefunden.</div> : (
            <div className="grid gap-3">
              {visible.map((item) => {
                return (
                  <article id={`deletion-request-${item.id}`} key={item.id} className={`grid gap-4 rounded-2xl border p-4 transition lg:grid-cols-[1fr_220px_auto] lg:items-center ${highlightedId === item.id ? "border-[#40638d] bg-[#eef3f9] ring-2 ring-[#40638d]/20" : "border-[#e0e8ec]"}`}>
                    <div className="min-w-0"><div className="flex flex-wrap items-center gap-2"><p className="truncate font-bold text-[#173b64]">{item.customer_name_snapshot}</p><Badge className={statusMeta(item.status).className}>{statusMeta(item.status).label}</Badge></div><p className="mt-1 truncate text-sm text-[#718195]">{item.customer_email_snapshot}</p><p className="mt-2 text-xs text-[#718195]">Beantragt {formatDate(item.requested_at)}</p></div>
                    <div><p className="text-sm font-semibold text-[#173b64]">{requestTypeLabel(item.request_type)}</p>{item.reviewed_at && <p className="mt-1 text-xs text-[#8b6a28]">Antrag bestätigt: {formatDate(item.reviewed_at)}</p>}<p className="mt-1 whitespace-pre-line text-sm leading-5 text-[#526b82]">{deletionScheduleHint(schedules[item.id], {loading: scheduleState === "loading", failed: scheduleState === "failed"})}</p></div>
                    <div className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap lg:justify-end">
                      <Button variant="outline" onClick={() => onOpenCustomer(item.customer_id)}><UserRoundCog /> Kunde</Button>
                      <DeletionDocumentation requestId={item.id} />
                      {item.status === "requested" && <><Button onClick={() => openDecision(item, "approve")} className="bg-brand-action text-[#052d58] hover:bg-brand-action-hover"><CheckCircle2 /> Bestätigen</Button><Button variant="outline" onClick={() => openDecision(item, "decline")} className="col-span-2 text-[#a23c45] sm:col-span-1"><XCircle /> Ablehnen</Button></>}
                      {item.status === "approved" && <Button variant="outline" onClick={() => setOffboardingId(item.id)}><FileDown /> Unterlagen prüfen & versenden</Button>}
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </CardContent>
      </Card>

      {offboardingId && <OffboardingManagement requestId={offboardingId} onClose={() => setOffboardingId(null)} onChanged={() => void load()} />}

      <Dialog open={Boolean(selected)} onOpenChange={(open) => { if (!open) setSelected(null); }}>
        <DialogContent>
          <DialogHeader><DialogTitle className="text-[#092e5d]">{decision === "approve" ? "Löschantrag bestätigen?" : "Löschantrag ablehnen?"}</DialogTitle><DialogDescription>{decision === "approve" ? "Danach öffnet sich die Unterlagenprüfung. Der Zugang bleibt bis zum späteren Abschluss aktiv. Bei der kombinierten Auswahl wird das Maklermandat jetzt als gekündigt markiert." : "Der App-Zugang bleibt bestehen. Eine kurze interne Begründung ist sinnvoll."}</DialogDescription></DialogHeader>
          <div className="rounded-xl bg-[#f4f8fa] p-3 text-sm text-[#526b82]"><strong>{selected?.customer_name_snapshot}</strong><br />{selected && requestTypeLabel(selected.request_type)}</div>
          <label className="field-label">Interne Notiz (optional)<Textarea value={note} onChange={(event) => setNote(event.target.value)} rows={3} /></label>
          <DialogFooter><Button variant="outline" onClick={() => setSelected(null)}>Abbrechen</Button><Button disabled={saving} onClick={() => void review()} className={decision === "approve" ? "bg-brand-action text-[#052d58] hover:bg-brand-action-hover" : "bg-[#b33d47] text-white hover:bg-[#97323b]"}>{saving && <LoaderCircle className="animate-spin" />}{decision === "approve" ? "Bestätigen & Unterlagen prüfen" : "Antrag ablehnen"}</Button></DialogFooter>
        </DialogContent>
      </Dialog>


    </div>
  );
}

function ChoiceCard({ value, selected, title, text, warning = false }: { value: RequestType; selected: boolean; title: string; text: string; warning?: boolean }) {
  return <label className={`flex cursor-pointer items-start gap-3 rounded-2xl border p-4 transition ${selected ? warning ? "border-[#c95962] bg-[#fff6f6]" : "border-[#40638d] bg-[#eef3f9]" : "border-[#dfe6eb] bg-white hover:border-[#c2d2e6]"}`}><RadioGroupItem value={value} className="mt-1" /><span><strong className="block text-[#173b64]">{title}</strong><span className="mt-1 block text-sm leading-6 text-[#718195]">{text}</span></span></label>;
}

function CheckRow({ checked, onCheckedChange, text, danger = false }: { checked: boolean; onCheckedChange: (checked: boolean) => void; text: string; danger?: boolean }) {
  return <label className="flex cursor-pointer items-start gap-3 text-sm leading-6"><Checkbox checked={checked} onCheckedChange={(value) => onCheckedChange(value === true)} className="mt-1" /><span className={danger ? "font-semibold text-[#9a343d]" : "text-[#526b82]"}>{text}</span></label>;
}

function SectionIntro() {
  return <div><p className="text-xs font-bold uppercase tracking-[0.15em] text-[#2c4b73]">Zugang beenden</p><h2 className="mt-1 text-2xl font-bold tracking-tight text-[#092e5d]">App-Zugang löschen</h2><p className="mt-2 max-w-3xl text-sm leading-6 text-[#718195]">App-Zugang und Maklermandat getrennt auswählen.</p></div>;
}

function Stat({ label, value }: { label: string; value: number }) {
  return <Card className="border-0 shadow-[0_8px_26px_rgba(18,59,105,.07)]"><CardContent className="p-5"><p className="text-sm font-bold uppercase tracking-[.1em] text-[#7c8b9b]">{label}</p><p className="mt-2 text-3xl font-bold text-[#092e5d]">{value}</p></CardContent></Card>;
}

function Loading({ label }: { label: string }) {
  return <div className="flex items-center gap-2 rounded-2xl bg-[#f4f8fa] p-5 text-sm text-[#718195]"><LoaderCircle className="size-4 animate-spin" /> {label}</div>;
}

function requestTypeLabel(type: RequestType) {
  return type === "app_only" ? "Nur App-Konto löschen" : "App löschen & Maklermandat kündigen";
}

function statusMeta(status: RequestStatus) {
  if (status === "requested") return { label: "Prüfung offen", className: "border-0 bg-[#fff0ce] text-[#7a5b1f]" };
  if (status === "approved") return { label: "In Bearbeitung", className: "border-0 bg-[#eef3f9] text-[#2c4b73]" };
  if (status === "processing") return { label: "Wird deaktiviert", className: "border-0 bg-[#e7eef6] text-[#315a83]" };
  if (status === "completed") return { label: "Zugang deaktiviert", className: "border-0 bg-[#dce5f1] text-[#2c4b73]" };
  if (status === "declined") return { label: "Abgelehnt", className: "border-0 bg-[#fde7e8] text-[#9a343d]" };
  if (status === "cancelled") return { label: "Zurückgenommen", className: "border-0 bg-[#eef2f4] text-[#5e6c78]" };
  return { label: "Prüfung erforderlich", className: "border-0 bg-[#fde7e8] text-[#9a343d]" };
}

function deletionSetupError(message: string) {
  return /la_deletion|schema cache|relation|function/i.test(message)
    ? "Der neue Löschantragsbereich ist noch nicht freigeschaltet. Bitte zuerst das SQL-Update V17 ausführen."
    : "Der Vorgang konnte nicht geladen oder gespeichert werden.";
}

function remainingTime(milliseconds: number) {
  if (milliseconds <= 0) return "weniger als eine Minute";
  const hours = Math.floor(milliseconds / 3_600_000);
  const minutes = Math.floor((milliseconds % 3_600_000) / 60_000);
  return `${hours} Std. ${minutes} Min.`;
}

function formatDate(value?: string | null) {
  return value ? dateTime.format(new Date(value)) : "–";
}
