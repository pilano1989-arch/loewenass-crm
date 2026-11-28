"use client";

import type { FormEvent } from "react";
import { useState } from "react";
import Image from "next/image";
import { useParams } from "next/navigation";
import { ArrowRight, CalendarDays, CheckCircle2, FileText, Handshake, HeartHandshake, Lightbulb, LineChart, LoaderCircle, Mail, MessageCircle, Phone, ShieldCheck } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import LegalLinks from "../../legal-links";
import { getSupabaseClient } from "../../supabase";

const processSteps = [
  { number: "01", icon: Lightbulb, image: "/process-strategy-original.jpg", imageAlt: "Persönliches Strategiegespräch", title: "Strategiegespräch", duration: "ca. 45–60 Minuten", text: "Wir klären gemeinsam, worauf es dir wirklich ankommt, welche Ziele und Wünsche du hast und wie du sie erreichen möchtest.", points: ["Klare Definition deiner Bedürfnisse", "Persönlicher Ansprechpartner", "Kein Vorwissen erforderlich"] },
  { number: "02", icon: LineChart, image: "/process-advice-original.jpg", imageAlt: "Transparente Beratung zu einem individuellen Konzept", title: "Beratungsgespräch", duration: "dein individuelles Konzept", text: "Auf Basis deiner Ziele entwickeln wir eine passende Strategie und stimmen Planung sowie Umsetzung transparent mit dir ab.", points: ["Nachvollziehbare Empfehlungen", "Alles verständlich erklärt", "Entscheidungen bleiben bei dir"] },
  { number: "03", icon: Handshake, image: "/process-partnership-original.jpg", imageAlt: "Langfristige persönliche Betreuung", title: "Umsetzung & Partnerschaft", duration: "langfristig an deiner Seite", text: "Nach deiner Entscheidung kümmern wir uns um die abgestimmte Umsetzung und begleiten deine Verträge dauerhaft.", points: ["Vertragsbetreuung durch LöwenAss", "Regelmäßige Updates", "Anpassungen bei neuen Lebenszielen"] },
] as const;

export default function ReferralLandingPage() {
  const params = useParams<{ code: string }>();
  const code = decodeURIComponent(params.code ?? "");
  const [firstName, setFirstName] = useState("");
  const [lastName, setLastName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [preferred, setPreferred] = useState<"email" | "phone" | "whatsapp" | "either">("either");
  const [consent, setConsent] = useState(false);
  const [website, setWebsite] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [complete, setComplete] = useState(false);
  const [error, setError] = useState("");
  const whatsappHref = `https://wa.me/4916091715903?text=${encodeURIComponent("Hallo Alex, ich habe eine persönliche Empfehlung für Löwen Assurance erhalten und möchte euch unverbindlich kennenlernen.")}`;
  const emailHref = `mailto:info@loewenass.de?subject=${encodeURIComponent("Persönliche Empfehlung – Kennenlernen")}&body=${encodeURIComponent("Hallo Alex,\n\nich habe eine persönliche Empfehlung für Löwen Assurance erhalten und möchte euch unverbindlich kennenlernen.\n\nViele Grüße")}`;

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (website) return setComplete(true);
    if (!email.trim() && !phone.trim()) return setError("Bitte gib eine E-Mail-Adresse oder Telefonnummer an.");
    if (preferred === "whatsapp" && !phone.trim()) return setError("Für eine Kontaktaufnahme per WhatsApp benötigen wir deine Mobilnummer.");
    if (!consent) return setError("Bitte bestätige, dass Löwen Assurance dich kontaktieren darf.");
    setSubmitting(true); setError("");
    const client = await getSupabaseClient();
    const { error: rpcError } = await client.rpc("submit_referral", { p_referral_code: code, p_first_name: firstName.trim(), p_last_name: lastName.trim(), p_email: email.trim() || null, p_phone: phone.trim() || null, p_preferred_contact: preferred, p_consent: consent });
    setSubmitting(false);
    if (rpcError) return setError(rpcError.message.includes("rate_limit") ? "Über diesen Link sind heute bereits mehrere Anfragen eingegangen. Bitte kontaktiere uns direkt." : "Die Anfrage konnte nicht gespeichert werden. Bitte prüfe den Link oder kontaktiere uns direkt.");
    setComplete(true);
  };

  return (
    <main className="auth-screen min-h-dvh">
      <div className="px-4 pt-4 sm:px-8 sm:pt-8"><div className="mx-auto flex w-full max-w-6xl items-center justify-between"><Image unoptimized src="/loewenass-logo-negativ.png" width={420} height={214} alt="LöwenAss" className="h-auto w-48 sm:w-56" priority /><span className="hidden items-center gap-2 rounded-full border border-white/15 bg-white/8 px-4 py-2 text-sm text-white/75 sm:inline-flex"><ShieldCheck className="size-4 text-[#a8c0dc]" /> Persönlich empfohlen</span></div></div>

      <section className="px-4 py-12 sm:px-8 sm:py-16"><div className="mx-auto grid w-full max-w-6xl gap-8 lg:grid-cols-[.85fr_1.15fr] lg:items-center">
        <div className="text-white"><HeartHandshake className="size-10 text-[#a8c0dc]" /><p className="mt-5 text-xs font-bold uppercase tracking-[.16em] text-[#a8c0dc]">Eine persönliche Empfehlung</p><h1 className="mt-3 text-4xl font-bold leading-tight tracking-tight sm:text-5xl">Deine Ziele verdienen einen klaren Plan.</h1><p className="mt-5 max-w-xl text-base leading-7 text-white/68">Dein persönlicher Finanzfahrplan beginnt hier.</p><div className="mt-7 grid gap-3 sm:grid-cols-2 lg:grid-cols-1 xl:grid-cols-2"><Button asChild className="h-12 bg-brand-action font-bold text-[#052d58] hover:bg-brand-action-hover"><a href={whatsappHref} target="_blank" rel="noreferrer"><MessageCircle /> Über WhatsApp schreiben</a></Button><Button asChild variant="outline" className="h-12 border-white/25 bg-white/8 text-white hover:bg-white/15 hover:text-white"><a href={emailHref}><Mail /> E-Mail schreiben</a></Button></div></div>
        <section className="w-full rounded-[1.6rem] border border-white/12 bg-white p-6 shadow-[0_28px_80px_rgba(0,16,40,.35)] sm:p-9">{complete ? <SuccessState /> : <><p className="text-xs font-bold uppercase tracking-[.16em] text-[#2c4b73]">Rückruf oder E-Mail</p><h2 className="mt-2 text-3xl font-bold tracking-tight text-[#092e5d]">Kontakt anfragen</h2><p className="mt-2 text-sm leading-6 text-[#718195]">Dein Empfehlungsgeber sieht den Status, keine Beratungsinhalte.</p><form onSubmit={submit} className="mt-7 grid gap-4 sm:grid-cols-2"><label className="field-label">Vorname<Input value={firstName} onChange={(event) => setFirstName(event.target.value)} autoComplete="given-name" required /></label><label className="field-label">Nachname<Input value={lastName} onChange={(event) => setLastName(event.target.value)} autoComplete="family-name" /></label><label className="field-label"><span className="flex items-center gap-2"><Mail className="size-3.5" /> E-Mail</span><Input type="email" value={email} onChange={(event) => setEmail(event.target.value)} autoComplete="email" /></label><label className="field-label"><span className="flex items-center gap-2"><Phone className="size-3.5" /> Mobilnummer</span><Input value={phone} onChange={(event) => setPhone(event.target.value)} autoComplete="tel" /></label><label className="field-label sm:col-span-2">Wie dürfen wir dich kontaktieren?<select className="form-select" value={preferred} onChange={(event) => setPreferred(event.target.value as typeof preferred)}><option value="either">WhatsApp, E-Mail oder Telefon</option><option value="whatsapp">WhatsApp</option><option value="email">E-Mail</option><option value="phone">Telefon</option></select></label><label className="sr-only" aria-hidden="true">Website<Input tabIndex={-1} autoComplete="off" value={website} onChange={(event) => setWebsite(event.target.value)} /></label><label className="flex items-start gap-3 rounded-xl border border-[#dbe5e9] bg-[#f7fafb] p-4 text-xs leading-5 text-[#526b82] sm:col-span-2"><input type="checkbox" checked={consent} onChange={(event) => setConsent(event.target.checked)} className="mt-1 size-4 accent-[#2c4b73]" /><span>Ich wünsche eine Kontaktaufnahme durch die Löwen Assurance GmbH über den ausgewählten Weg. Mir ist bekannt, dass ich diese Einwilligung jederzeit mit Wirkung für die Zukunft widerrufen kann. Hinweise zur Datenverarbeitung finde ich in der Datenschutzerklärung.</span></label>{error && <p role="alert" className="rounded-xl border border-[#f0cccc] bg-[#fff4f4] px-4 py-3 text-sm text-[#9a343d] sm:col-span-2">{error}</p>}<Button type="submit" disabled={submitting || !code} className="h-12 bg-brand-action font-bold text-[#052d58] hover:bg-brand-action-hover sm:col-span-2">{submitting ? <><LoaderCircle className="animate-spin" /> Wird sicher gesendet …</> : <>Unverbindlich Kontakt anfragen <ArrowRight /></>}</Button></form></>}</section>
      </div></section>

      <section className="bg-[#f3f6f8] px-4 py-16 sm:px-8 sm:py-20"><div className="mx-auto max-w-6xl"><div className="max-w-2xl"><p className="text-xs font-bold uppercase tracking-[.16em] text-[#2c4b73]">Dein Weg zur Wunsch-Strategie</p><h2 className="mt-2 text-3xl font-bold tracking-tight text-[#092e5d] sm:text-4xl">Drei klare Schritte. Ein persönlicher Plan.</h2><p className="mt-4 text-sm leading-6 text-[#718195]">Klarer Ablauf vom Kennenlernen bis zur Betreuung.</p></div><div className="mt-9 grid gap-5 lg:grid-cols-3">{processSteps.map(({ number, icon: Icon, image, imageAlt, title, duration, text, points }) => <article key={number} className="process-card p-0"><div className="relative h-48 overflow-hidden"><Image unoptimized src={image} alt={imageAlt} fill sizes="(max-width: 1024px) 100vw, 33vw" className="object-cover" /><span className="absolute bottom-4 left-4 grid size-11 place-items-center rounded-2xl bg-white text-[#2c4b73] shadow-lg"><Icon /></span><span className="absolute right-4 top-4 rounded-xl bg-[#092e5d]/88 px-3 py-2 text-lg font-black text-white">{number}</span></div><div className="p-6"><h3 className="text-xl font-bold text-[#092e5d]">{title}</h3><p className="mt-1 text-sm font-bold uppercase tracking-[.1em] text-[#2c4b73]">{duration}</p><p className="mt-4 text-sm leading-6 text-[#718195]">{text}</p><ul className="mt-5 grid gap-2">{points.map((point) => <li key={point} className="flex items-start gap-2 text-sm text-[#45627c]"><CheckCircle2 className="mt-0.5 size-4 shrink-0 text-[#40638d]" />{point}</li>)}</ul></div></article>)}</div></div></section>

      <section className="bg-white px-4 py-16 sm:px-8 sm:py-20"><div className="mx-auto grid max-w-6xl overflow-hidden rounded-[1.8rem] bg-[#092e5d] shadow-[0_22px_70px_rgba(9,46,93,.2)] lg:grid-cols-[.92fr_1.08fr]"><div className="p-7 text-white sm:p-10 lg:p-12"><p className="text-xs font-bold uppercase tracking-[.16em] text-[#a8c0dc]">Danach immer an deiner Seite</p><h2 className="mt-3 text-3xl font-bold tracking-tight sm:text-4xl">Deine Kunden-App für Überblick und kurze Wege.</h2><p className="mt-4 text-sm leading-7 text-white/68">App direkt auf dem Smartphone installieren.</p><div className="mt-7 grid gap-3">{[{ icon: FileText, text: "Verträge, Beiträge und Laufzeiten im Blick" },{ icon: LineChart, text: "Investmentziele und Entwicklung nachvollziehen" },{ icon: MessageCircle, text: "Direkter Kontakt zu Alex und dem Backoffice" },{ icon: CalendarDays, text: "Termine unkompliziert über Calendly buchen" }].map(({ icon: Icon, text }) => <div key={text} className="flex items-center gap-3 rounded-xl border border-white/10 bg-white/6 p-3 text-sm"><Icon className="size-4 shrink-0 text-[#a8c0dc]" />{text}</div>)}</div></div><div className="relative min-h-[360px] overflow-hidden lg:min-h-[540px]"><Image unoptimized src="/loewenass-app-mockup.webp" alt="Smartphone mit einer Vorschau der LöwenAss Kunden-App" fill sizes="(max-width: 1024px) 100vw, 54vw" className="object-cover object-center" /></div></div></section>

      <section className="bg-[#eef4f6] px-4 py-12 sm:px-8"><div className="mx-auto flex max-w-6xl flex-col items-start justify-between gap-5 rounded-2xl border border-[#d5e3e6] bg-white p-6 sm:flex-row sm:items-center"><div><p className="font-bold text-[#092e5d]">Du möchtest direkt starten?</p><p className="mt-1 text-sm text-[#718195]">Schreib uns oder wähle selbst einen Termin aus.</p></div><div className="flex flex-wrap gap-2"><Button asChild variant="outline"><a href={whatsappHref} target="_blank" rel="noreferrer"><MessageCircle /> WhatsApp</a></Button><Button asChild variant="outline"><a href={emailHref}><Mail /> E-Mail</a></Button><Button asChild className="bg-brand-action font-bold text-[#052d58] hover:bg-brand-action-hover"><a href="https://calendly.com/loewen-ass" target="_blank" rel="noreferrer"><CalendarDays /> Termin wählen</a></Button></div></div></section>
      <footer className="border-t border-white/10 bg-[#061f41] px-4 py-7 text-xs text-white/58 sm:px-8"><div className="mx-auto flex w-full max-w-6xl flex-col gap-3 sm:flex-row sm:items-center sm:justify-between"><p>© 2026 Löwen Assurance GmbH</p><LegalLinks /></div></footer>
    </main>
  );
}

function SuccessState() {
  return <div className="text-center"><CheckCircle2 className="mx-auto size-12 text-[#2c4b73]" /><h2 className="mt-5 text-3xl font-bold text-[#092e5d]">Vielen Dank für dein Vertrauen</h2><p className="mt-3 text-sm leading-6 text-[#718195]">Anfrage eingegangen. Wir melden uns bei dir.</p><Button asChild className="mt-6 bg-brand-action font-bold text-[#052d58] hover:bg-brand-action-hover"><a href="https://calendly.com/loewen-ass" target="_blank" rel="noreferrer"><CalendarDays /> Direkt Termin auswählen</a></Button></div>;
}
