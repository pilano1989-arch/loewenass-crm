"use client";

import { useEffect, useMemo, useState } from "react";
import {
  Award,
  BriefcaseBusiness,
  CheckCircle2,
  Clipboard,
  Gift,
  HeartHandshake,
  Home,
  LoaderCircle,
  Mail,
  MessageCircle,
  Share2,
  ShieldCheck,
  Sparkles,
  UsersRound,
} from "lucide-react";
import { toast } from "sonner";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import type { AppProfile } from "./auth-gate";
import { getSupabaseClient } from "./supabase";

type RewardLevel = { id: string; milestone: number; title: string; description: string; alternative_note: string | null };
type ReferralRow = {
  id: string;
  referrer_id: string;
  referred_first_name: string;
  status: "submitted" | "contacted" | "appointment" | "customer" | "declined" | "withdrawn";
  created_at: string;
  became_customer_at: string | null;
};
type ReferralContact = { referral_id: string; last_name: string | null; email: string | null; phone: string | null; preferred_contact: "email" | "phone" | "whatsapp" | "either" };
type RewardClaim = { id: string; referrer_id: string; reward_level_id: string; status: "earned" | "confirmed" | "ordered" | "sent" | "paid" | "delivered"; earned_at: string; fulfilled_at: string | null; note: string | null };

const audienceCards = [
  { icon: ShieldCheck, title: "Beamte & Blaulicht-Familie", text: "Erfahrung und fundierte Kenntnisse rund um den öffentlichen Dienst, Anwärter und Einsatzkräfte." },
  { icon: UsersRound, title: "Menschen aus deinem Umfeld", text: "Für alle, die ihre Finanzen professionell ordnen, Möglichkeiten besser nutzen und früh selbstbestimmt planen möchten." },
  { icon: BriefcaseBusiness, title: "Existenzgründer & Selbstständige", text: "Ein klarer Fahrplan für Absicherung, Steuern, Mitarbeiterbindung und langfristigen Vermögensaufbau." },
  { icon: Home, title: "Junge Familien mit Zielen", text: "Struktur für Absicherung, Eigenheim, Kinder und große finanzielle Vorhaben – verständlich und persönlich." },
] as const;

export default function Referrals({ profile }: { profile: AppProfile }) {
  return profile.role === "admin" || profile.role === "backoffice" ? <ReferralAdmin /> : <ReferralCustomer profile={profile} />;
}

function ReferralCustomer({ profile }: { profile: AppProfile }) {
  const [levels, setLevels] = useState<RewardLevel[]>([]);
  const [referrals, setReferrals] = useState<ReferralRow[]>([]);
  const [claims, setClaims] = useState<RewardClaim[]>([]);
  const [loading, setLoading] = useState(true);
  const shareUrl = typeof window === "undefined" || !profile.referral_code ? "" : new URL(`/empfehlung/${encodeURIComponent(profile.referral_code)}`, window.location.origin).href;

  useEffect(() => {
    let active = true;
    void getSupabaseClient().then(async (client) => {
      const [levelResult, referralResult, claimResult] = await Promise.all([
        client.from("referral_reward_levels").select("id,milestone,title,description,alternative_note").eq("is_active", true).order("milestone"),
        client.from("referrals").select("id,referrer_id,referred_first_name,status,created_at,became_customer_at").order("created_at", { ascending: false }),
        client.from("referral_reward_claims").select("id,referrer_id,reward_level_id,status,earned_at,fulfilled_at,note").order("earned_at", { ascending: false }),
      ]);
      if (!active) return;
      if (levelResult.error || referralResult.error || claimResult.error) toast.error("Die Empfehlungsübersicht konnte nicht vollständig geladen werden.");
      setLevels((levelResult.data as RewardLevel[] | null) ?? []);
      setReferrals((referralResult.data as ReferralRow[] | null) ?? []);
      setClaims((claimResult.data as RewardClaim[] | null) ?? []);
      setLoading(false);
    });
    return () => { active = false; };
  }, []);

  const customerCount = referrals.filter((referral) => referral.status === "customer").length;
  const nextLevel = levels.find((level) => level.milestone > customerCount) ?? null;
  const progress = nextLevel ? Math.min(100, Math.round(customerCount / nextLevel.milestone * 100)) : 100;

  const copy = async () => {
    if (!shareUrl) return toast.error("Für dein Konto wurde noch kein Empfehlungslink erstellt.");
    await navigator.clipboard.writeText(shareUrl);
    toast.success("Persönlicher Empfehlungslink kopiert.");
  };
  const share = async () => {
    if (!shareUrl) return toast.error("Für dein Konto wurde noch kein Empfehlungslink erstellt.");
    if (navigator.share) {
      await navigator.share({ title: "Meine Empfehlung: LöwenAss", text: "Ich möchte dir Löwen Assurance empfehlen. Wenn du Interesse hast, kannst du dich hier selbst und unverbindlich eintragen:", url: shareUrl }).catch(() => undefined);
    } else await copy();
  };

  return (
    <div className="space-y-6">
      <section className="referral-hero">
        <div className="relative z-10 max-w-2xl">
          <Badge className="border-0 bg-white/12 text-white hover:bg-white/12"><Sparkles className="size-3.5" /> LöwenAss Empfehlungen</Badge>
          <h2 className="mt-4 text-3xl font-bold tracking-tight text-white sm:text-4xl">Gute Beratung darf man teilen.</h2>
          <p className="mt-3 max-w-xl text-sm leading-6 text-white/72 sm:text-base">Teile deinen persönlichen Empfehlungslink.</p>
          <div className="mt-6 flex flex-wrap gap-3"><Button onClick={() => void share()} className="bg-[#a8c0dc] font-bold text-[#052d58] hover:bg-brand-action-hover"><Share2 /> Empfehlung teilen</Button><Button onClick={() => void copy()} variant="outline" className="border-white/30 bg-white/8 text-white hover:bg-white/15 hover:text-white"><Clipboard /> Link kopieren</Button></div>
        </div>
        <div className="reward-medallion" aria-hidden="true"><Gift className="size-12" /></div>
      </section>

      <section className="grid gap-5 xl:grid-cols-[.82fr_1.18fr]">
        <Card className="border-0 shadow-[0_10px_36px_rgba(18,59,105,.09)]">
          <CardHeader><CardTitle className="flex items-center gap-2 text-[#092e5d]"><Award className="text-[#2c4b73]" /> Dein nächstes Dankeschön</CardTitle><CardDescription>Bestätigte Neukunden zählen.</CardDescription></CardHeader>
          <CardContent>
            {loading ? <Loading /> : nextLevel ? <>
              <p className="text-2xl font-bold text-[#173b64]">{nextLevel.title}</p><p className="mt-2 text-sm leading-6 text-[#718195]">{nextLevel.description}</p>
              <div className="mt-6 h-3 overflow-hidden rounded-full bg-[#e7eef1]"><div className="reward-progress h-full rounded-full bg-brand-action" style={{ width: `${progress}%` }} /></div>
              <div className="mt-2 flex justify-between text-xs font-semibold text-[#708091]"><span>{customerCount} bestätigt</span><span>{nextLevel.milestone - customerCount} bis zum Ziel</span></div>
            </> : <div className="rounded-2xl bg-[#eef3f9] p-5 text-[#2c4b73]"><CheckCircle2 className="size-7" /><p className="mt-3 font-bold">Alle aktuellen Meilensteine erreicht</p><p className="mt-1 text-sm">Das Backoffice meldet sich zu deinen Prämien.</p></div>}
          </CardContent>
        </Card>

        <Card className="border-0 shadow-[0_10px_36px_rgba(18,59,105,.09)]">
          <CardHeader><CardTitle className="text-[#092e5d]">Prämien-Meilensteine</CardTitle><CardDescription>Deine erreichten Prämien bleiben dauerhaft nachvollziehbar.</CardDescription></CardHeader>
          <CardContent className="grid gap-3 sm:grid-cols-2">
            {loading ? <Loading /> : levels.map((level) => {
              const claim = claims.find((item) => item.reward_level_id === level.id);
              const reached = Boolean(claim) || customerCount >= level.milestone;
              return <div key={level.id} className={`rounded-2xl border p-4 ${reached ? "border-[#c2d2e6] bg-[#eef3f9]" : "border-[#e1e8ec] bg-[#f8fafb]"}`}><div className="flex items-start justify-between gap-3"><span className={`grid size-9 place-items-center rounded-xl font-bold ${reached ? "bg-brand-action text-[#052d58]" : "bg-[#e7edf0] text-[#6e7d8b]"}`}>{level.milestone}</span>{claim && <Badge className="border-0 bg-[#dce5f1] text-[#2c4b73]">{claimLabel(claim.status)}</Badge>}</div><p className="mt-3 font-bold text-[#173b64]">{level.title}</p><p className="mt-1 text-sm leading-5 text-[#718195]">{level.description}</p>{level.alternative_note && <p className="mt-2 text-[11px] text-[#7e8b98]">{level.alternative_note}</p>}</div>;
            })}
          </CardContent>
        </Card>
      </section>

      <Card className="border-0 shadow-[0_8px_30px_rgba(18,59,105,.08)]">
        <CardHeader><CardTitle className="text-[#092e5d]">Deine Empfehlungen</CardTitle><CardDescription>Status ohne vertrauliche Beratungsinhalte.</CardDescription></CardHeader>
        <CardContent>
          {loading ? <Loading /> : referrals.length === 0 ? <div className="grid min-h-44 place-items-center rounded-2xl border border-dashed border-[#cbd8df] bg-[#f7fafb] p-6 text-center"><HeartHandshake className="size-9 text-[#2c4b73]" /><p className="mt-3 font-bold text-[#173b64]">Noch keine Empfehlung eingegangen</p><p className="mt-1 max-w-md text-sm text-[#718195]">Die empfohlene Person trägt ihre Daten selbst ein.</p></div> : <div className="grid gap-3">{referrals.map((referral) => <div key={referral.id} className="flex flex-col gap-3 rounded-2xl border border-[#e1e8ec] p-4 sm:flex-row sm:items-center"><span className="grid size-10 shrink-0 place-items-center rounded-full bg-[#eef3f9] font-bold text-[#2c4b73]">{referral.referred_first_name[0]?.toUpperCase()}</span><div className="min-w-0 flex-1"><p className="font-bold text-[#173b64]">{referral.referred_first_name}</p><p className="mt-1 text-xs text-[#7b8998]">Eingegangen am {formatDate(referral.created_at)}</p></div><Badge className={statusBadge(referral.status)}>{statusLabel(referral.status)}</Badge></div>)}</div>}
        </CardContent>
      </Card>

      <section><p className="text-xs font-bold uppercase tracking-[.15em] text-[#2c4b73]">Wem wir besonders helfen können</p><h3 className="mt-1 text-2xl font-bold text-[#092e5d]">Menschen mit Plänen und Verantwortung</h3><div className="mt-4 grid gap-4 md:grid-cols-2 xl:grid-cols-4">{audienceCards.map(({ icon: Icon, title, text }) => <Card key={title} className="border-0 shadow-[0_8px_26px_rgba(18,59,105,.07)]"><CardContent className="p-5"><span className="grid size-11 place-items-center rounded-2xl bg-[#eef3f9] text-[#2c4b73]"><Icon /></span><p className="mt-4 font-bold text-[#173b64]">{title}</p><p className="mt-2 text-sm leading-6 text-[#718195]">{text}</p></CardContent></Card>)}</div></section>

      <p className="rounded-2xl border border-[#d9e4e8] bg-white px-4 py-3 text-sm leading-5 text-[#718195]">Prämien nach bestätigtem Kundenstatus gemäß Teilnahmebedingungen.</p>
    </div>
  );
}

function ReferralAdmin() {
  const [referrals, setReferrals] = useState<ReferralRow[]>([]);
  const [contacts, setContacts] = useState<ReferralContact[]>([]);
  const [profiles, setProfiles] = useState<Array<Pick<AppProfile, "id" | "full_name" | "email">>>([]);
  const [levels, setLevels] = useState<RewardLevel[]>([]);
  const [claims, setClaims] = useState<RewardClaim[]>([]);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState<"all" | ReferralRow["status"]>("all");

  const load = async () => {
    const client = await getSupabaseClient();
    const [referralResult, contactResult, profileResult, levelResult, claimResult] = await Promise.all([
      client.from("referrals").select("id,referrer_id,referred_first_name,status,created_at,became_customer_at").order("created_at", { ascending: false }),
      client.from("referral_contacts").select("referral_id,last_name,email,phone,preferred_contact"),
      client.from("profiles").select("id,full_name,email").order("full_name"),
      client.from("referral_reward_levels").select("id,milestone,title,description,alternative_note").order("milestone"),
      client.from("referral_reward_claims").select("id,referrer_id,reward_level_id,status,earned_at,fulfilled_at,note").order("earned_at", { ascending: false }),
    ]);
    if (referralResult.error || contactResult.error || claimResult.error) toast.error("Die Empfehlungsverwaltung konnte nicht vollständig geladen werden.");
    setReferrals((referralResult.data as ReferralRow[] | null) ?? []); setContacts((contactResult.data as ReferralContact[] | null) ?? []); setProfiles((profileResult.data as Array<Pick<AppProfile, "id" | "full_name" | "email">> | null) ?? []); setLevels((levelResult.data as RewardLevel[] | null) ?? []); setClaims((claimResult.data as RewardClaim[] | null) ?? []); setLoading(false);
  };
  useEffect(() => {
    let active = true;
    void getSupabaseClient().then(async (client) => {
      const [referralResult, contactResult, profileResult, levelResult, claimResult] = await Promise.all([
        client.from("referrals").select("id,referrer_id,referred_first_name,status,created_at,became_customer_at").order("created_at", { ascending: false }),
        client.from("referral_contacts").select("referral_id,last_name,email,phone,preferred_contact"),
        client.from("profiles").select("id,full_name,email").order("full_name"),
        client.from("referral_reward_levels").select("id,milestone,title,description,alternative_note").order("milestone"),
        client.from("referral_reward_claims").select("id,referrer_id,reward_level_id,status,earned_at,fulfilled_at,note").order("earned_at", { ascending: false }),
      ]);
      if (!active) return;
      if (referralResult.error || contactResult.error || claimResult.error) toast.error("Die Empfehlungsverwaltung konnte nicht vollständig geladen werden.");
      setReferrals((referralResult.data as ReferralRow[] | null) ?? []);
      setContacts((contactResult.data as ReferralContact[] | null) ?? []);
      setProfiles((profileResult.data as Array<Pick<AppProfile, "id" | "full_name" | "email">> | null) ?? []);
      setLevels((levelResult.data as RewardLevel[] | null) ?? []);
      setClaims((claimResult.data as RewardClaim[] | null) ?? []);
      setLoading(false);
    });
    return () => { active = false; };
  }, []);
  const visible = useMemo(() => filter === "all" ? referrals : referrals.filter((item) => item.status === filter), [filter, referrals]);

  const updateReferral = async (id: string, status: ReferralRow["status"]) => {
    const client = await getSupabaseClient();
    const { error } = await client.from("referrals").update({ status, became_customer_at: status === "customer" ? new Date().toISOString() : null }).eq("id", id);
    if (error) return toast.error("Der Status konnte nicht gespeichert werden.");
    toast.success("Empfehlungsstatus gespeichert."); await load();
  };
  const updateClaim = async (id: string, status: RewardClaim["status"]) => {
    const client = await getSupabaseClient();
    const fulfilled = status === "sent" || status === "paid" || status === "delivered";
    const { error } = await client.from("referral_reward_claims").update({ status, fulfilled_at: fulfilled ? new Date().toISOString() : null }).eq("id", id);
    if (error) return toast.error("Der Prämienstatus konnte nicht gespeichert werden.");
    toast.success("Prämienstatus gespeichert."); await load();
  };

  return <div className="space-y-6">
    <div><p className="text-xs font-bold uppercase tracking-[.15em] text-[#2c4b73]">Backoffice</p><h2 className="mt-1 text-2xl font-bold text-[#092e5d]">Empfehlungen & Prämien</h2></div>
    <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4"><AdminStat label="Neue Empfehlungen" value={referrals.filter((item) => item.status === "submitted").length} /><AdminStat label="Termine" value={referrals.filter((item) => item.status === "appointment").length} /><AdminStat label="Neue Kunden" value={referrals.filter((item) => item.status === "customer").length} /><AdminStat label="Offene Prämien" value={claims.filter((item) => !["sent", "paid", "delivered"].includes(item.status)).length} /></section>
    <Card className="border-0 shadow-[0_8px_30px_rgba(18,59,105,.08)]"><CardHeader><div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between"><div><CardTitle className="text-[#092e5d]">Empfehlungseingang</CardTitle><CardDescription>Kontaktdaten nur für Admin und Backoffice.</CardDescription></div><select className="form-select w-full sm:w-52" value={filter} onChange={(event) => setFilter(event.target.value as typeof filter)}><option value="all">Alle Status</option>{(["submitted","contacted","appointment","customer","declined","withdrawn"] as const).map((status) => <option key={status} value={status}>{statusLabel(status)}</option>)}</select></div></CardHeader><CardContent>{loading ? <Loading /> : visible.length === 0 ? <p className="rounded-xl bg-[#f4f8fa] p-4 text-sm text-[#718195]">Keine Empfehlungen in dieser Auswahl.</p> : <div className="grid gap-3">{visible.map((referral) => { const contact = contacts.find((item) => item.referral_id === referral.id); const referrer = profiles.find((item) => item.id === referral.referrer_id); return <div key={referral.id} className="grid gap-4 rounded-2xl border border-[#e1e8ec] p-4 lg:grid-cols-[1fr_1fr_220px] lg:items-center"><div><p className="font-bold text-[#173b64]">{referral.referred_first_name} {contact?.last_name ?? ""}</p><p className="mt-1 text-xs text-[#718195]">Empfohlen von {referrer?.full_name || referrer?.email || "Unbekannt"}</p></div><div className="grid gap-1 text-sm text-[#526b82]">{contact?.email && <a href={`mailto:${contact.email}`} className="flex items-center gap-2 hover:underline"><Mail className="size-3.5" />{contact.email}</a>}{contact?.phone && <div className="flex flex-wrap gap-x-3 gap-y-1"><a href={`tel:${contact.phone}`} className="hover:underline">Telefon: {contact.phone}</a><a href={`https://wa.me/${whatsappNumber(contact.phone)}`} target="_blank" rel="noreferrer" className="flex items-center gap-1 font-semibold text-[#2c4b73] hover:underline"><MessageCircle className="size-3.5" />WhatsApp</a></div>}<span className="text-xs text-[#7b8998]">Wunschkontakt: {contactMethodLabel(contact?.preferred_contact)}</span></div><select className="form-select" value={referral.status} onChange={(event) => void updateReferral(referral.id, event.target.value as ReferralRow["status"])}>{(["submitted","contacted","appointment","customer","declined","withdrawn"] as const).map((status) => <option key={status} value={status}>{statusLabel(status)}</option>)}</select></div>; })}</div>}</CardContent></Card>
    <Card className="border-0 shadow-[0_8px_30px_rgba(18,59,105,.08)]"><CardHeader><CardTitle className="text-[#092e5d]">Prämienausgabe</CardTitle><CardDescription>Prämie bei erreichtem Neukunden-Meilenstein.</CardDescription></CardHeader><CardContent>{claims.length === 0 ? <p className="rounded-xl bg-[#f4f8fa] p-4 text-sm text-[#718195]">Noch keine Prämienansprüche vorhanden.</p> : <div className="grid gap-3">{claims.map((claim) => { const owner = profiles.find((item) => item.id === claim.referrer_id); const level = levels.find((item) => item.id === claim.reward_level_id); return <div key={claim.id} className="grid gap-3 rounded-2xl border border-[#e1e8ec] p-4 sm:grid-cols-[1fr_1fr_200px] sm:items-center"><div><p className="font-bold text-[#173b64]">{owner?.full_name || owner?.email}</p><p className="mt-1 text-xs text-[#718195]">Erreicht am {formatDate(claim.earned_at)}</p>{claim.fulfilled_at && <p className="mt-1 text-xs font-semibold text-[#2c4b73]">Erledigt am {formatDate(claim.fulfilled_at)}</p>}</div><div><p className="font-semibold text-[#173b64]">{level?.title}</p><p className="mt-1 text-xs text-[#718195]">Meilenstein: {level?.milestone} Neukunden</p></div><select className="form-select" value={claim.status} onChange={(event) => void updateClaim(claim.id, event.target.value as RewardClaim["status"])}>{(["earned","confirmed","ordered","sent","paid","delivered"] as const).map((status) => <option key={status} value={status}>{claimLabel(status)}</option>)}</select></div>; })}</div>}</CardContent></Card>
    <Card className="border-0 shadow-[0_8px_30px_rgba(18,59,105,.08)]"><CardHeader><CardTitle className="text-[#092e5d]">Prämienkatalog pflegen</CardTitle><CardDescription>Meilenstein bleibt bestehen; Texte sind anpassbar.</CardDescription></CardHeader><CardContent className="grid gap-4 lg:grid-cols-2">{levels.map((level) => <RewardLevelEditor key={level.id} level={level} onSaved={() => void load()} />)}</CardContent></Card>
  </div>;
}

function RewardLevelEditor({ level, onSaved }: { level: RewardLevel; onSaved: () => void }) {
  const [title, setTitle] = useState(level.title);
  const [description, setDescription] = useState(level.description);
  const [alternative, setAlternative] = useState(level.alternative_note ?? "");
  const [saving, setSaving] = useState(false);
  const save = async () => {
    setSaving(true);
    const client = await getSupabaseClient();
    const { error } = await client.from("referral_reward_levels").update({ title: title.trim(), description: description.trim(), alternative_note: alternative.trim() || null }).eq("id", level.id);
    setSaving(false);
    if (error) return toast.error("Die Prämie konnte nicht gespeichert werden.");
    toast.success("Prämientext gespeichert."); onSaved();
  };
  return <div className="rounded-2xl border border-[#e1e8ec] p-4"><div className="mb-3 flex items-center gap-3"><span className="grid size-9 place-items-center rounded-xl bg-[#eef3f9] font-bold text-[#2c4b73]">{level.milestone}</span><p className="text-xs font-bold uppercase tracking-[.1em] text-[#718195]">bestätigte Neukunden</p></div><div className="grid gap-3"><label className="field-label">Bezeichnung<Input value={title} onChange={(event) => setTitle(event.target.value)} /></label><label className="field-label">Beschreibung<Textarea value={description} onChange={(event) => setDescription(event.target.value)} rows={2} /></label><label className="field-label">Alternative / Hinweis<Input value={alternative} onChange={(event) => setAlternative(event.target.value)} /></label><Button onClick={() => void save()} disabled={saving || !title.trim() || !description.trim()} variant="outline" className="justify-self-start">{saving && <LoaderCircle className="animate-spin" />} Speichern</Button></div></div>;
}

function AdminStat({ label, value }: { label: string; value: number }) { return <Card className="border-0 shadow-[0_8px_26px_rgba(18,59,105,.07)]"><CardContent className="p-5"><p className="text-sm font-bold uppercase tracking-[.1em] text-[#7c8b9b]">{label}</p><p className="mt-2 text-3xl font-bold text-[#092e5d]">{value}</p></CardContent></Card>; }
function Loading() { return <div className="flex items-center gap-2 rounded-xl bg-[#f4f8fa] p-4 text-sm text-[#718195]"><LoaderCircle className="size-4 animate-spin" /> Daten werden geladen …</div>; }
function formatDate(value: string) { return new Intl.DateTimeFormat("de-DE", { day: "2-digit", month: "2-digit", year: "numeric" }).format(new Date(value)); }
function statusLabel(status: ReferralRow["status"]) { return ({ submitted: "Neu eingegangen", contacted: "Kontakt aufgenommen", appointment: "Termin vereinbart", customer: "Kunde geworden", declined: "Kein Interesse", withdrawn: "Einwilligung widerrufen" })[status]; }
function statusBadge(status: ReferralRow["status"]) { if (status === "customer") return "border-0 bg-[#dce5f1] text-[#2c4b73]"; if (status === "declined" || status === "withdrawn") return "border-0 bg-[#f1f2f4] text-[#6f7c89]"; if (status === "appointment") return "border-0 bg-[#e5eef9] text-[#285b91]"; return "border-0 bg-[#fff4dd] text-[#8c6420]"; }
function claimLabel(status: RewardClaim["status"]) { return ({ earned: "Verdient", confirmed: "Bestätigt", ordered: "Bestellt", sent: "Verschickt", paid: "Ausgezahlt", delivered: "Persönlich übergeben" })[status]; }
function contactMethodLabel(value?: ReferralContact["preferred_contact"]) { if (value === "email") return "E-Mail"; if (value === "phone") return "Telefon"; if (value === "whatsapp") return "WhatsApp"; return "WhatsApp, E-Mail oder Telefon"; }
function whatsappNumber(value: string) { const digits = value.replace(/\D/g, ""); return digits.startsWith("0") ? `49${digits.slice(1)}` : digits; }
