"use client";

import {investmentGoals,type InvestmentGoal} from './investment-goals';

import type { FormEvent, ReactNode } from "react";
import { useEffect, useState } from "react";
import {
  BadgeCheck,
  Banknote,
  BriefcaseBusiness,
  ContactRound,
  Landmark,
  LoaderCircle,
  MailCheck,
  MapPin,
  Save,
  ShieldCheck,
  Target,
  UserRound,
  UserRoundCheck,
  UserRoundX,
} from "lucide-react";
import { toast } from "sonner";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Separator } from "@/components/ui/separator";
import type { AppProfile } from "./auth-gate";
import { getSupabaseClient } from "./supabase";

import { adminRequest } from "./admin-user-client";
import { CustomerDeletionAction } from "./customer-deletion-action";

type MasterDataDraft = {
  firstName: string;
  lastName: string;
  street: string;
  houseNumber: string;
  postalCode: string;
  city: string;
  phone: string;
  mobile: string;
  iban: string;
  bic: string;
  bankName: string;
  maritalStatus: string;
  employmentStatus: string;
  employer: string;
  occupation: string;
  birthDate: string;
  birthPlace: string;
  identityDocumentType: string;
  identityDocumentNumber: string;
};

type MasterDataRow = {
  customer_id: string;
  first_name: string | null;
  last_name: string | null;
  street: string | null;
  house_number: string | null;
  postal_code: string | null;
  city: string | null;
  phone: string | null;
  mobile: string | null;
  iban: string | null;
  bic: string | null;
  bank_name: string | null;
  marital_status: string | null;
  employment_status: string | null;
  employer: string | null;
  occupation: string | null;
  birth_date: string | null;
  birth_place: string | null;
  identity_document_type: string | null;
  identity_document_number: string | null;
};

type AuthAccountStatus = {
  exists: boolean;
  emailConfirmed: boolean;
  invitedAt: string | null;
  lastSignInAt: string | null;
  createdAt: string | null;
};

type BankDirectory = {
  validFrom: string;
  validUntil: string;
  banks: Record<string, [string, string]>;
};

type BankLookupState = "idle" | "incomplete" | "checking" | "found" | "not_found" | "invalid" | "foreign";

type BankLookupResult = {
  iban: string;
  state: "found" | "not_found";
  period: string;
};

export const CUSTOMER_GOALS = [
  "Freizeit",
  "Gesundheit und Absicherung von Unfällen",
  "Erwerb eines Eigenheims",
  "Sicherstellung des Lebensstandards im Alter",
  "Vermögensaufbau",
  "Schutz gegen Einkommensausfall",
  "Flexible Auszahlung",
  "Hochzeit",
  "Gesicherte Ausbildung und Vorsorge für Ihre Kinder",
  "Absicherung der Familie",
  "Absicherung von Hab und Gut",
  "Steuervorteile und staatliche Förderungen",
] as const;

let bankDirectoryPromise: Promise<BankDirectory> | null = null;

function loadBankDirectory() {
  bankDirectoryPromise ??= fetch("/bank-codes-2026-09.json", { cache: "force-cache" }).then(async (response) => {
    if (!response.ok) throw new Error("bank_directory_unavailable");
    return response.json() as Promise<BankDirectory>;
  });
  return bankDirectoryPromise;
}

function emptyDraft(profile: AppProfile): MasterDataDraft {
  const fullName = profile.full_name?.trim() ?? "";
  const [firstName = "", ...lastNameParts] = fullName.split(/\s+/).filter(Boolean);
  return {
    firstName,
    lastName: lastNameParts.join(" "),
    street: "",
    houseNumber: "",
    postalCode: "",
    city: "",
    phone: profile.phone ?? "",
    mobile: "",
    iban: "",
    bic: "",
    bankName: "",
    maritalStatus: "",
    employmentStatus: "",
    employer: "",
    occupation: "",
    birthDate: "",
    birthPlace: "",
    identityDocumentType: "",
    identityDocumentNumber: "",
  };
}

function rowToDraft(row: MasterDataRow, profile: AppProfile): MasterDataDraft {
  const fallback = emptyDraft(profile);
  return {
    firstName: row.first_name ?? fallback.firstName,
    lastName: row.last_name ?? fallback.lastName,
    street: row.street ?? "",
    houseNumber: row.house_number ?? "",
    postalCode: row.postal_code ?? "",
    city: row.city ?? "",
    phone: row.phone ?? profile.phone ?? "",
    mobile: row.mobile ?? "",
    iban: formatIban(row.iban ?? ""),
    bic: row.bic ?? "",
    bankName: row.bank_name ?? "",
    maritalStatus: row.marital_status ?? "",
    employmentStatus: row.employment_status ?? "",
    employer: row.employer ?? "",
    occupation: row.occupation ?? "",
    birthDate: row.birth_date ?? "",
    birthPlace: row.birth_place ?? "",
    identityDocumentType: row.identity_document_type ?? "",
    identityDocumentNumber: row.identity_document_number ?? "",
  };
}

export function CustomerMasterData({
  profile,
  canManageAccess = false,
  standalone = false,
  accessOnly = false,
  onProfileSaved,
  onCustomerDeleted,
}: {
  profile: AppProfile;
  canManageAccess?: boolean;
  standalone?: boolean;
  accessOnly?: boolean;
  onProfileSaved?: (profile: AppProfile) => void;
  onCustomerDeleted?: () => void;
}) {
  const [draft, setDraft] = useState<MasterDataDraft>(() => emptyDraft(profile));
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [setupMissing, setSetupMissing] = useState(false);
  const [bankLookupResult, setBankLookupResult] = useState<BankLookupResult | null>(null);
  const [authStatus, setAuthStatus] = useState<AuthAccountStatus | null>(null);
  const [authStatusLoading, setAuthStatusLoading] = useState(canManageAccess);
  const [authStatusError, setAuthStatusError] = useState(false);
  const [accessLoading, setAccessLoading] = useState(false);

  useEffect(() => {
    let active = true;
    void getSupabaseClient()
      .then((client) => client
        .from("la_customer_master_data_v25")
        .select("customer_id,first_name,last_name,street,house_number,postal_code,city,phone,mobile,iban,bic,bank_name,marital_status,employment_status,employer,occupation,birth_date,birth_place,identity_document_type,identity_document_number")
        .eq("customer_id", profile.id)
        .maybeSingle())
      .then(({ data, error }) => {
        if (!active) return;
        if (error) {
          setSetupMissing(isMissingMasterDataTable(error));
          if (!isMissingMasterDataTable(error)) toast.error("Die Stammdaten konnten nicht geladen werden.");
          setDraft(emptyDraft(profile));
          return;
        }
        setDraft(data ? rowToDraft(data as MasterDataRow, profile) : emptyDraft(profile));
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => { active = false; };
  }, [profile]);

  useEffect(() => {
    if (!canManageAccess) return;
    let active = true;
    void getSupabaseClient()
      .then((client) => client.rpc("la_admin_auth_status_v26", { target_user_id: profile.id }))
      .then(({ data, error }) => {
        if (!active) return;
        const status = Array.isArray(data) ? data[0] : null;
        if (error || !status) {
          setAuthStatusError(true);
          return;
        }
        setAuthStatus({
          exists: Boolean(status.account_exists),
          emailConfirmed: Boolean(status.email_confirmed),
          invitedAt: typeof status.invited_at === "string" ? status.invited_at : null,
          lastSignInAt: typeof status.last_sign_in_at === "string" ? status.last_sign_in_at : null,
          createdAt: typeof status.account_created_at === "string" ? status.account_created_at : null,
        });
      })
      .catch(() => {
        if (active) setAuthStatusError(true);
      })
      .finally(() => {
        if (active) setAuthStatusLoading(false);
      });
    return () => { active = false; };
  }, [canManageAccess, profile.id]);

  useEffect(() => {
    const normalized = normalizeIban(draft.iban);
    if (!isCompleteValidGermanIban(normalized)) return;

    let active = true;
    void loadBankDirectory()
      .then((directory) => {
        if (!active) return;
        const bank = directory.banks[normalized.slice(4, 12)];
        const period = formatDirectoryPeriod(directory.validFrom, directory.validUntil);
        if (!bank) {
          setBankLookupResult({ iban: normalized, state: "not_found", period });
          return;
        }
        setDraft((current) => ({ ...current, bankName: bank[0], bic: bank[1] }));
        setBankLookupResult({ iban: normalized, state: "found", period });
      })
      .catch(() => {
        if (active) setBankLookupResult({ iban: normalized, state: "not_found", period: "" });
      });
    return () => { active = false; };
  }, [draft.iban]);

  const normalizedIban = normalizeIban(draft.iban);
  const bankLookup = bankLookupState(normalizedIban, bankLookupResult);
  const bankDirectoryPeriod = bankLookupResult?.iban === normalizedIban ? bankLookupResult.period : "";

  const setField = (field: keyof MasterDataDraft, value: string) => {
    setDraft((current) => ({ ...current, [field]: value }));
  };

  const save = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (setupMissing) return;

    const iban = normalizeIban(draft.iban);
    const bic = draft.bic.replace(/\s+/g, "").toUpperCase();
    if (iban && !isValidIban(iban)) {
      toast.error("Bitte prüfe die IBAN. Die Prüfsumme ist nicht gültig.");
      return;
    }
    if (bic && !/^[A-Z]{6}[A-Z0-9]{2}([A-Z0-9]{3})?$/.test(bic)) {
      toast.error("Bitte prüfe den BIC. Er muss aus 8 oder 11 Zeichen bestehen.");
      return;
    }
    if (draft.birthDate && draft.birthDate > new Date().toISOString().slice(0, 10)) {
      toast.error("Das Geburtsdatum darf nicht in der Zukunft liegen.");
      return;
    }
    if (Boolean(draft.identityDocumentType) !== Boolean(draft.identityDocumentNumber.trim())) {
      toast.error("Bitte Identifikationsart und Ausweisnummer gemeinsam ausfüllen oder beide Felder leer lassen.");
      return;
    }

    setSaving(true);
    const client = await getSupabaseClient();
    const payload = {
      customer_id: profile.id,
      first_name: clean(draft.firstName),
      last_name: clean(draft.lastName),
      street: clean(draft.street),
      house_number: clean(draft.houseNumber),
      postal_code: clean(draft.postalCode),
      city: clean(draft.city),
      phone: clean(draft.phone),
      mobile: clean(draft.mobile),
      iban: iban || null,
      bic: bic || null,
      bank_name: clean(draft.bankName),
      marital_status: draft.maritalStatus || null,
      employment_status: draft.employmentStatus || null,
      employer: clean(draft.employer),
      occupation: clean(draft.occupation),
      birth_date: draft.birthDate || null,
      birth_place: clean(draft.birthPlace),
      identity_document_type: draft.identityDocumentType || null,
      identity_document_number: clean(draft.identityDocumentNumber.toUpperCase().replace(/\s+/g, "")),
    };
    const { error } = await client.from("la_customer_master_data_v25").upsert(payload, { onConflict: "customer_id" });
    if (error) {
      setSaving(false);
      setSetupMissing(isMissingMasterDataTable(error));
      toast.error("Die Stammdaten konnten nicht gespeichert werden.");
      return;
    }

    if (canManageAccess) {
      const fullName = [draft.firstName.trim(), draft.lastName.trim()].filter(Boolean).join(" ");
      const contactPhone = draft.mobile.trim() || draft.phone.trim() || null;
      const { error: profileError } = await client
        .from("profiles")
        .update({ full_name: fullName || null, phone: contactPhone })
        .eq("id", profile.id);
      if (profileError) {
        toast.warning("Die Stammdaten sind gespeichert, aber die Kundenliste konnte nicht aktualisiert werden.");
      } else {
        onProfileSaved?.({ ...profile, full_name: fullName || null, phone: contactPhone });
      }
    }

    setSaving(false);
    toast.success("Stammdaten gespeichert.");
  };

  const toggleAccess = async () => {
    setAccessLoading(true);
    try {
      const client = await getSupabaseClient();
      const nextActive = !profile.is_active;
      const { data, error } = await client
        .from("profiles")
        .update({ is_active: nextActive, deactivated_at: nextActive ? null : new Date().toISOString() })
        .eq("id", profile.id)
        .eq("role", "customer")
        .select("id,is_active")
        .maybeSingle();
      if (error || !data || data.is_active !== nextActive) throw new Error("access_update_failed");
      onProfileSaved?.({ ...profile, is_active: nextActive });
      toast.success(nextActive ? "Kundenzugang freigeschaltet." : "Kundenzugang gesperrt.");
    } catch {
      toast.error("Der Zugangsstatus konnte nicht geändert werden.");
    } finally {
      setAccessLoading(false);
    }
  };

  const resendAccessLink = async () => {
    setAccessLoading(true);
    try {
      const result = await adminRequest("/api/admin/users/send-access-link", { email: profile.email });
      if (!result.ok) throw new Error(result.error);
      toast.success("Der neue Zugangslink wurde vom Mailserver angenommen.");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Der Zugangslink konnte nicht gesendet werden.");
    } finally {
      setAccessLoading(false);
    }
  };

  return (
    <div className="space-y-5">
      {standalone && <SectionHeading eyebrow="Mein Konto" title="Stammdaten" description="Persönliche Daten, berufliche Angaben und Bankverbindung sicher an einem Ort verwalten." />}

      {canManageAccess && <div className="flex flex-wrap items-center gap-3 text-sm text-[#526b82]">
        <span>Stammdaten &amp; Zugang</span>
        <Button variant="link" type="button" onClick={() => { const section = document.getElementById("customer-account-access"); section?.scrollIntoView({ behavior: "smooth", block: "start" }); section?.focus({ preventScroll: true }); }}>Zum Anmeldekonto &amp; Zugriff</Button>
      </div>}
      <Card className={accessOnly?"hidden":"border-0 shadow-[0_8px_30px_rgba(18,59,105,.08)]"}>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-[#092e5d]"><UserRound className="size-5 text-[#2c4b73]" /> Kundenstammdaten</CardTitle>
          <CardDescription>Anmeldeadresse über die Benutzerverwaltung ändern.</CardDescription>
        </CardHeader>
        <CardContent>
          {setupMissing && <SetupNotice />}
          {loading ? (
            <div className="flex items-center gap-2 py-8 text-sm text-[#718195]"><LoaderCircle className="size-4 animate-spin" /> Stammdaten werden geladen …</div>
          ) : (
            <form onSubmit={save} className="space-y-7">
              <FormSection icon={UserRound} title="Persönliche Angaben">
                <label className="field-label">Vorname<Input value={draft.firstName} onChange={(event) => setField("firstName", event.target.value)} autoComplete="given-name" maxLength={100} /></label>
                <label className="field-label">Nachname<Input value={draft.lastName} onChange={(event) => setField("lastName", event.target.value)} autoComplete="family-name" maxLength={100} /></label>
                <label className="field-label">Geburtsdatum<Input type="date" value={draft.birthDate} onChange={(event) => setField("birthDate", event.target.value)} max={new Date().toISOString().slice(0, 10)} autoComplete="bday" /></label>
                <label className="field-label">Geburtsort<Input value={draft.birthPlace} onChange={(event) => setField("birthPlace", event.target.value)} maxLength={120} /></label>
                <label className="field-label sm:col-span-2">E-Mail-Adresse<Input value={profile.email} disabled /></label>
                <label className="field-label">Telefonnummer<Input type="tel" value={draft.phone} onChange={(event) => setField("phone", event.target.value)} autoComplete="tel" maxLength={40} /></label>
                <label className="field-label">Handynummer<Input type="tel" value={draft.mobile} onChange={(event) => setField("mobile", event.target.value)} autoComplete="tel" maxLength={40} /></label>
                <label className="field-label sm:col-span-2">Familienstand
                  <Select value={draft.maritalStatus || "not_specified"} onValueChange={(value) => setField("maritalStatus", value === "not_specified" ? "" : value)}>
                    <SelectTrigger className="w-full"><SelectValue /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="not_specified">Bitte auswählen</SelectItem>
                      <SelectItem value="single">Ledig</SelectItem>
                      <SelectItem value="married">Verheiratet</SelectItem>
                      <SelectItem value="registered_partnership">Eingetragene Lebenspartnerschaft</SelectItem>
                      <SelectItem value="separated">Getrennt lebend</SelectItem>
                      <SelectItem value="divorced">Geschieden</SelectItem>
                      <SelectItem value="widowed">Verwitwet</SelectItem>
                    </SelectContent>
                  </Select>
                </label>
              </FormSection>

              <Separator />

              <FormSection icon={ContactRound} title="Identifikation">
                <label className="field-label">Identifikationsart
                  <Select value={draft.identityDocumentType || "not_specified"} onValueChange={(value) => setField("identityDocumentType", value === "not_specified" ? "" : value)}>
                    <SelectTrigger className="w-full"><SelectValue /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="not_specified">Bitte auswählen</SelectItem>
                      <SelectItem value="identity_card">Personalausweis</SelectItem>
                      <SelectItem value="passport">Reisepass</SelectItem>
                      <SelectItem value="residence_permit">Aufenthaltstitel/-erlaubnis</SelectItem>
                    </SelectContent>
                  </Select>
                </label>
                <label className="field-label">Ausweisnummer<Input value={draft.identityDocumentNumber} onChange={(event) => setField("identityDocumentNumber", event.target.value.toUpperCase())} autoComplete="off" spellCheck={false} maxLength={80} /></label>
                <div className="flex items-start gap-3 rounded-xl border border-[#dce5f1] bg-[#eef3f9] p-4 text-xs leading-5 text-[#2c4b73] sm:col-span-2">
                  <ShieldCheck className="mt-0.5 size-4 shrink-0 text-[#2c4b73]" />
                  <span>Identifikationsdaten: nur im Kundenkonto sowie für Admin und Backoffice.</span>
                </div>
              </FormSection>

              <Separator />

              <FormSection icon={MapPin} title="Anschrift">
                <label className="field-label">Straße<Input value={draft.street} onChange={(event) => setField("street", event.target.value)} autoComplete="address-line1" maxLength={120} /></label>
                <label className="field-label">Hausnummer<Input value={draft.houseNumber} onChange={(event) => setField("houseNumber", event.target.value)} maxLength={20} /></label>
                <label className="field-label">PLZ<Input value={draft.postalCode} onChange={(event) => setField("postalCode", event.target.value)} autoComplete="postal-code" inputMode="numeric" maxLength={12} /></label>
                <label className="field-label">Stadt<Input value={draft.city} onChange={(event) => setField("city", event.target.value)} autoComplete="address-level2" maxLength={120} /></label>
              </FormSection>

              <Separator />

              <FormSection icon={BriefcaseBusiness} title="Berufliche Situation">
                <label className="field-label sm:col-span-2">Beschäftigungsstatus
                  <Select value={draft.employmentStatus || "not_specified"} onValueChange={(value) => setField("employmentStatus", value === "not_specified" ? "" : value)}>
                    <SelectTrigger className="w-full"><SelectValue /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="not_specified">Bitte auswählen</SelectItem>
                      <SelectItem value="self_employed">Selbstständig</SelectItem>
                      <SelectItem value="public_service">Beamter/Öffentlicher Dienst</SelectItem>
                      <SelectItem value="employed">Angestellt</SelectItem>
                      <SelectItem value="not_employed">Ohne Arbeitsverhältnis</SelectItem>
                    </SelectContent>
                  </Select>
                </label>
                <label className="field-label">Arbeitgeber<Input value={draft.employer} onChange={(event) => setField("employer", event.target.value)} autoComplete="organization" maxLength={160} /></label>
                <label className="field-label">Beruf<Input value={draft.occupation} onChange={(event) => setField("occupation", event.target.value)} autoComplete="organization-title" maxLength={160} /></label>
              </FormSection>

              <Separator />

              <FormSection icon={Landmark} title="Kontoverbindung">
                <label className="field-label sm:col-span-2">IBAN
                  <Input value={draft.iban} onChange={(event) => setField("iban", formatIban(event.target.value))} autoComplete="off" inputMode="text" maxLength={42} placeholder="DE00 0000 0000 0000 0000 00" />
                  <BankLookupHint state={bankLookup} period={bankDirectoryPeriod} />
                </label>
                <label className="field-label">BIC<Input value={draft.bic} onChange={(event) => setField("bic", event.target.value.toUpperCase())} autoComplete="off" maxLength={11} /></label>
                <label className="field-label">Name der Bank<Input value={draft.bankName} onChange={(event) => setField("bankName", event.target.value)} autoComplete="off" maxLength={180} /></label>
                <div className="flex items-start gap-3 rounded-xl border border-[#dce5f1] bg-[#eef3f9] p-4 text-xs leading-5 text-[#2c4b73] sm:col-span-2">
                  <Banknote className="mt-0.5 size-4 shrink-0 text-[#2c4b73]" />
                  <span>Bei einer gültigen deutschen IBAN werden Bank und BIC lokal aus dem Bundesbank-Verzeichnis ergänzt. Die IBAN wird dafür nicht an einen fremden Prüfdienst übertragen.</span>
                </div>
              </FormSection>

              <Button type="submit" disabled={saving || setupMissing} className="w-full bg-[#092e5d] font-bold hover:bg-[#16477c] sm:w-auto">
                {saving ? <LoaderCircle className="animate-spin" /> : <Save />} Stammdaten speichern
              </Button>
            </form>
          )}
        </CardContent>
      </Card>

      {canManageAccess && (
        <Card id="customer-account-access" tabIndex={-1} className="scroll-mt-20 border border-[#c2d2e6] bg-[#eef3f9] shadow-[0_8px_30px_rgba(18,59,105,.06)]">
          <CardHeader>
            <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
              <div>
                <CardTitle className="flex items-center gap-2 text-[#092e5d]"><ShieldCheck className="size-5 text-[#2c4b73]" /> Anmeldekonto & Zugriff</CardTitle>
                <CardDescription className="mt-2">
                  {authStatus?.lastSignInAt ? "Letzte Anmeldung: " + formatDateTime(authStatus.lastSignInAt) : "Noch keine Anmeldung gespeichert."}
                </CardDescription>
              </div>
              <div className="flex flex-wrap gap-2">
                <Badge className={authStatus?.emailConfirmed ? "border-0 bg-[#dce5f1] text-[#2c4b73]" : "border-0 bg-[#fff0d6] text-[#8a5b12]"}>
                  {authStatusLoading ? "Aktivierung wird geprüft …" : authStatusError ? "Status nicht verfügbar" : !authStatus?.exists ? "Auth-Konto fehlt" : authStatus.emailConfirmed ? "E-Mail aktiviert" : "Einladung offen"}
                </Badge>
                <Badge className={profile.is_active ? "border-0 bg-[#dce5f1] text-[#2c4b73]" : "border-0 bg-[#fde7e8] text-[#9a343d]"}>
                  {profile.is_active ? "Portalzugang aktiv" : "Portalzugang gesperrt"}
                </Badge>
              </div>
            </div>
          </CardHeader>
          <CardContent className="flex flex-col gap-2 sm:flex-row sm:flex-wrap">
            {authStatusError && <p className="w-full rounded-xl border border-[#f0d4a3] bg-[#fff8e9] px-4 py-3 text-sm text-[#7c5a1c]">Anmeldestatus nicht verfügbar. Bitte erneut öffnen.</p>}
            <Button type="button" variant="outline" disabled={accessLoading || !profile.is_active} onClick={() => void resendAccessLink()}><MailCheck /> Neuen Zugangslink senden</Button>
            <Button type="button" variant="outline" disabled={accessLoading} onClick={() => void toggleAccess()}>
              {profile.is_active ? <UserRoundX /> : <UserRoundCheck />}
              {profile.is_active ? "Zugang sperren" : "Zugang freischalten"}
            </Button>
            {onCustomerDeleted && <CustomerDeletionAction profile={profile} onDeleted={onCustomerDeleted} />}
          </CardContent>
        </Card>
      )}
    </div>
  );
}

export function CustomerGoals({ profile, standalone = false,onSaved }: { profile: AppProfile; standalone?: boolean;onSaved?:()=>void }) {
  const [goals, setGoals] = useState<string[]>([]);
  const [pictures,setPictures]=useState<InvestmentGoal[]>([]);
  const [loaded,setLoaded]=useState(false);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [setupMissing, setSetupMissing] = useState(false);

  useEffect(() => {
    let active = true;setLoaded(false);setLoading(true);setGoals([]);setPictures([]);
    void getSupabaseClient()
      .then((client) => client.from("la_customer_master_data_v25").select("goals,home_goal_images").eq("customer_id", profile.id).maybeSingle())
      .then(({ data, error }) => {
        if (!active) return;
        if (error) {
          setSetupMissing(isMissingMasterDataTable(error));
          if (!isMissingMasterDataTable(error)) toast.error("Die Ziele konnten nicht geladen werden.");
          return;
        }
        setGoals(Array.isArray(data?.goals) ? data.goals : []);
        setPictures((data?.home_goal_images||[]).filter((id:string)=>Object.hasOwn(investmentGoals,id)));setLoaded(true);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => { active = false; };
  }, [profile.id]);

  const toggleGoal = (goal: string, checked: boolean) => {
    setGoals((current) => checked ? [...new Set([...current, goal])] : current.filter((item) => item !== goal));
  };

  const save = async () => {
    if (setupMissing||!loaded) return;
    setSaving(true);
    const client = await getSupabaseClient();
    const { error } = await client
      .from("la_customer_master_data_v25")
      .upsert({ customer_id: profile.id, goals,home_goal_images:pictures }, { onConflict: "customer_id" });
    setSaving(false);
    if (error) {
      setSetupMissing(isMissingMasterDataTable(error));
      toast.error("Die Ziele konnten nicht gespeichert werden.");
      return;
    }
    toast.success("Gesprächsziele gespeichert.");
    onSaved?.();
  };

  return (
    <div className="space-y-5">
      {standalone && <SectionHeading eyebrow="Meine Planung" title="Ziele" description="Diese Ziele bilden die Grundlage für die gemeinsame Finanzstrategie und können jederzeit ergänzt werden." />}
      <Card className="border-0 shadow-[0_8px_30px_rgba(18,59,105,.08)]">
        <CardHeader>
          <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
            <div>
              <CardTitle className="flex items-center gap-2 text-[#092e5d]"><Target className="size-5 text-[#2c4b73]" /> Ziele aus dem Erstgespräch</CardTitle>
              <CardDescription className="mt-2">Beratungsziele auswählen.</CardDescription>
            </div>
            <Badge className="w-fit border-0 bg-[#eef3f9] text-[#2c4b73]">{goals.length} ausgewählt</Badge>
          </div>
        </CardHeader>
        <CardContent>
          {setupMissing && <SetupNotice />}
          {loading ? (
            <div className="flex items-center gap-2 py-8 text-sm text-[#718195]"><LoaderCircle className="size-4 animate-spin" /> Ziele werden geladen …</div>
          ) : (
            <>
              <fieldset className="mb-6" disabled={!loaded||saving}><legend className="mb-3 font-semibold text-[#173b64]">Deine Zielbilder für die Startseite</legend><div className="grid grid-cols-2 gap-3">{Object.entries(investmentGoals).map(([key,goal])=><label key={key} className={'cursor-pointer overflow-hidden rounded-xl border-2 '+(pictures.includes(key as InvestmentGoal)?'border-[#40638d] bg-[#eef3f9]':'border-[#e1e8ed] bg-white')}><img src={goal.image} alt="" className="h-24 w-full object-cover sm:h-28" loading="lazy"/><span className="flex min-h-14 items-center gap-2 p-3 text-sm font-semibold"><input type="checkbox" checked={pictures.includes(key as InvestmentGoal)} onChange={e=>setPictures(current=>e.target.checked?[...new Set([...current,key as InvestmentGoal])]:current.filter(v=>v!==key))}/>{goal.label}</span></label>)}</div></fieldset><div className="grid gap-3 md:grid-cols-2">
                {CUSTOMER_GOALS.map((goal) => {
                  const checked = goals.includes(goal);
                  const id = "goal-" + goal.toLowerCase().replace(/[^a-z0-9]+/g, "-");
                  return (
                    <label key={goal} htmlFor={id} className={"flex cursor-pointer items-start gap-3 rounded-2xl border p-4 transition " + (checked ? "border-[#40638d] bg-[#eef3f9]" : "border-[#e0e8ec] bg-white hover:border-[#c2d2e6]")}>
                      <Checkbox id={id} checked={checked} onCheckedChange={(value) => toggleGoal(goal, value === true)} className="mt-0.5" />
                      <span className="text-sm font-medium leading-6 text-[#294a6d]">{goal}</span>
                    </label>
                  );
                })}
              </div>
              <Button type="button" onClick={() => void save()} disabled={saving || setupMissing || !loaded} className="mt-6 w-full bg-[#092e5d] font-bold hover:bg-[#16477c] sm:w-auto">
                {saving ? <LoaderCircle className="animate-spin" /> : <BadgeCheck />} Ziele speichern
              </Button>
            </>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

function FormSection({ icon: Icon, title, children }: { icon: typeof UserRound; title: string; children: ReactNode }) {
  return (
    <section>
      <h3 className="mb-4 flex items-center gap-2 text-sm font-bold uppercase tracking-[0.08em] text-[#173b64]"><Icon className="size-4 text-[#2c4b73]" /> {title}</h3>
      <div className="grid gap-5 sm:grid-cols-[1fr_1fr]">{children}</div>
    </section>
  );
}

function SectionHeading({ eyebrow, title, description }: { eyebrow: string; title: string; description: string }) {
  return (
    <div>
      <p className="text-sm font-bold uppercase tracking-[0.15em] text-[#2c4b73]">{eyebrow}</p>
      <h2 className="mt-1 text-2xl font-bold tracking-tight text-[#092e5d]">{title}</h2>
      <p className="mt-2 max-w-3xl text-sm leading-6 text-[#718195]">{description}</p>
    </div>
  );
}

function SetupNotice() {
  return <p role="alert" className="mb-5 rounded-xl border border-[#f0d4a3] bg-[#fff8e9] px-4 py-3 text-sm leading-6 text-[#7c5a1c]">Identifikationsfelder derzeit nicht verfügbar.</p>;
}

function BankLookupHint({ state, period }: { state: BankLookupState; period: string }) {
  if (state === "checking") return <span className="mt-1.5 flex items-center gap-1.5 text-xs text-[#718195]"><LoaderCircle className="size-3 animate-spin" /> Bank wird erkannt …</span>;
  if (state === "found") return <span className="mt-1.5 flex items-center gap-1.5 text-xs font-medium text-[#2c4b73]"><BadgeCheck className="size-3.5" /> Bank und BIC erkannt{period ? " · Verzeichnis " + period : ""}</span>;
  if (state === "invalid") return <span className="mt-1.5 text-xs font-medium text-[#a23c45]">Die deutsche IBAN ist nicht gültig.</span>;
  if (state === "not_found") return <span className="mt-1.5 text-xs text-[#8a641f]">Die Bank konnte nicht automatisch zugeordnet werden. BIC und Bankname können manuell ergänzt werden.</span>;
  if (state === "foreign") return <span className="mt-1.5 text-xs text-[#718195]">Bei ausländischen IBANs bitte BIC und Bankname manuell ergänzen.</span>;
  if (state === "incomplete") return <span className="mt-1.5 text-xs text-[#718195]">Nach vollständiger Eingabe wird die deutsche IBAN geprüft.</span>;
  return null;
}

function normalizeIban(value: string) {
  return value.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 34);
}

function formatIban(value: string) {
  return normalizeIban(value).replace(/(.{4})/g, "$1 ").trim();
}

function isValidIban(value: string) {
  const iban = normalizeIban(value);
  if (!/^[A-Z]{2}[0-9]{2}[A-Z0-9]{11,30}$/.test(iban)) return false;
  if (iban.startsWith("DE") && iban.length !== 22) return false;
  const rearranged = iban.slice(4) + iban.slice(0, 4);
  let remainder = 0;
  for (const character of rearranged) {
    const numeric = character >= "A" && character <= "Z" ? String(character.charCodeAt(0) - 55) : character;
    for (const digit of numeric) remainder = (remainder * 10 + Number(digit)) % 97;
  }
  return remainder === 1;
}

function isCompleteValidGermanIban(iban: string) {
  return iban.startsWith("DE") && iban.length === 22 && isValidIban(iban);
}

function bankLookupState(iban: string, result: BankLookupResult | null): BankLookupState {
  if (!iban) return "idle";
  if (!iban.startsWith("DE")) return "foreign";
  if (iban.length < 22) return "incomplete";
  if (!isCompleteValidGermanIban(iban)) return "invalid";
  if (result?.iban !== iban) return "checking";
  return result.state;
}

function clean(value: string) {
  return value.trim() || null;
}

function formatDateTime(value: string) {
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? value
    : new Intl.DateTimeFormat("de-DE", { dateStyle: "medium", timeStyle: "short" }).format(date);
}

function formatDirectoryPeriod(validFrom: string, validUntil: string) {
  const formatter = new Intl.DateTimeFormat("de-DE");
  return formatter.format(new Date(validFrom + "T12:00:00")) + "–" + formatter.format(new Date(validUntil + "T12:00:00"));
}

function isMissingMasterDataTable(error: { code?: string; message?: string }) {
  return error.code === "42P01"
    || error.code === "42703"
    || error.code === "PGRST204"
    || error.code === "PGRST205"
    || /column .* does not exist|schema cache|relation .* does not exist/i.test(error.message ?? "");
}
