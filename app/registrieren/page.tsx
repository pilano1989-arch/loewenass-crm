"use client";

import type { FormEvent } from "react";
import { useEffect, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { CheckCircle2, Eye, EyeOff, LoaderCircle, LockKeyhole, LogOut, Mail, Phone, ShieldCheck, UserRound } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {NEWSLETTER_CONSENT_TEXT} from "../customer-newsletter";
import LegalLinks from "../legal-links";
import {CUSTOMER_LOGIN_PATH} from "../crm-routing.mjs";
import { getSupabaseClient } from "../supabase";

const APP_ORIGIN = "https://loewenass.pillig-koeln.de";

export default function RegistrationPage() {
  const [firstName, setFirstName] = useState("");
  const [lastName, setLastName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [newsletterRequested,setNewsletterRequested]=useState(false);
  const [privacyAccepted, setPrivacyAccepted] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [complete, setComplete] = useState(false);
  const [confirmationRequired, setConfirmationRequired] = useState(false);
  const [resendNotice, setResendNotice] = useState("");
  const [resendAfter, setResendAfter] = useState(0);
  const [error, setError] = useState("");
  const [sessionChecking, setSessionChecking] = useState(true);
  const [currentSessionEmail, setCurrentSessionEmail] = useState("");

  useEffect(() => {
    let active = true;
    getSupabaseClient()
      .then((client) => client.auth.getSession())
      .then(({ data }) => {
        if (active) setCurrentSessionEmail(data.session?.user.email ?? "");
      })
      .finally(() => {
        if (active) setSessionChecking(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const changeAccount = async () => {
    setSubmitting(true);
    setError("");
    try {
      const client = await getSupabaseClient();
      const { error: signOutError } = await client.auth.signOut({ scope: "local" });
      if (signOutError) throw signOutError;
      setCurrentSessionEmail("");
    } catch {
      setError("Das bisherige Konto konnte nicht abgemeldet werden. Bitte lade die Seite neu und versuche es erneut.");
    } finally {
      setSubmitting(false);
    }
  };

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError("");

    if (!firstName.trim() || !lastName.trim()) return setError("Bitte gib deinen Vor- und Nachnamen ein.");
    if (password.length < 10) return setError("Das Passwort muss mindestens 10 Zeichen lang sein.");
    if (password !== confirmPassword) return setError("Die beiden Passwörter stimmen nicht überein.");
    if (!privacyAccepted) return setError("Bitte bestätige die Datenschutzhinweise.");

    setSubmitting(true);
    try {
      const client = await getSupabaseClient();
      const { data, error: signUpError } = await client.auth.signUp({
        email: email.trim().toLowerCase(),
        password,
        options: {
          emailRedirectTo: `${APP_ORIGIN}/auth/bestaetigen`,
          data: {
            full_name: `${firstName.trim()} ${lastName.trim()}`,
            phone: phone.trim() || null,
            customer_welcome:true,
            newsletter_requested:newsletterRequested,
          },
        },
      });

      if (signUpError) {
        if (/already|registered|exists/i.test(signUpError.message)) {
          setError("Für diese E-Mail-Adresse besteht bereits ein Zugang. Bitte nutze die Anmeldung oder setze dein Passwort zurück.");
        } else {
          setError("Das Kundenkonto konnte nicht angelegt werden. Bitte prüfe deine Angaben oder kontaktiere Löwen Assurance.");
        }
        return;
      }

      setConfirmationRequired(!data.session);
      setComplete(true);
    } catch {
      setError("Die sichere Verbindung konnte nicht aufgebaut werden. Bitte versuche es später erneut.");
    } finally {
      setSubmitting(false);
    }
  };

  const resendConfirmation = async () => {
    if (submitting || Date.now() < resendAfter) return;
    setSubmitting(true);setResendNotice("");
    try {
      const client=await getSupabaseClient();
      const {error}=await client.auth.resend({type:"signup",email:email.trim().toLowerCase(),options:{emailRedirectTo:`${APP_ORIGIN}/auth/bestaetigen`}});
      if(error){setResendNotice(error.status===429?"Bitte warte etwas, bevor du eine weitere E-Mail anforderst.":"Die Bestätigungsmail konnte nicht angefordert werden. Bitte kontaktiere LöwenAss für einen neuen Zugangslink.");}
      else {setResendAfter(Date.now()+60000);setResendNotice("Falls dein Konto noch auf Bestätigung wartet, wird eine neue E-Mail angefordert. Bei einem bereits bestätigten Konto nutze bitte die Anmeldung. Warte vor einer weiteren Anfrage mindestens eine Minute.");}
    } catch {setResendNotice("Die Verbindung ist momentan nicht verfügbar. Bitte später erneut versuchen.");}
    finally {setSubmitting(false);}
  };

  return (
    <main className="auth-screen min-h-dvh p-4 sm:p-8">
      <div className="mx-auto flex w-full max-w-6xl items-center justify-between">
        <Link href={CUSTOMER_LOGIN_PATH} aria-label="Zur LöwenAss-Anmeldung">
          <Image unoptimized src="/loewenass-logo-negativ.png" width={420} height={214} alt="LöwenAss - Dein Konzeptmakler im Rheinland" className="h-auto w-48 sm:w-56" priority />
        </Link>
        <span className="hidden items-center gap-2 rounded-full border border-white/15 bg-white/8 px-4 py-2 text-sm text-white/75 sm:inline-flex"><ShieldCheck className="size-4 text-[#a8c0dc]" /> Geschützter Kundenbereich</span>
      </div>

      <div className="mx-auto grid min-h-[calc(100dvh-9rem)] w-full max-w-6xl items-center gap-10 py-10 lg:grid-cols-[.85fr_1.15fr]">
        <section className="hidden max-w-lg text-white lg:block">
          <p className="text-sm font-bold uppercase tracking-[.18em] text-[#a8c0dc]">LöwenAss-App</p>
          <h1 className="mt-5 text-5xl font-bold leading-[1.08] tracking-tight">In wenigen Minuten startklar.</h1>
          <p className="mt-5 text-lg leading-8 text-white/65">Deine Verträge, Ziele und Kontakte in einer App.</p>
          <div className="mt-8 grid gap-3 text-sm text-white/75">
            {["Persönlicher und geschützter Zugang", "Direkter Kontakt zu Löwen Assurance", "Auf Smartphone, Tablet und Computer nutzbar"].map((item) => <p key={item} className="flex items-center gap-3"><CheckCircle2 className="size-5 shrink-0 text-[#a8c0dc]" />{item}</p>)}
          </div>
        </section>

        <section className="rounded-[1.6rem] border border-white/12 bg-white p-6 shadow-[0_28px_80px_rgba(0,16,40,.35)] sm:p-9">
          {sessionChecking ? (
            <div className="py-10 text-center"><LoaderCircle className="mx-auto size-8 animate-spin text-[#2c4b73]" /><p className="mt-3 text-sm text-[#718195]">Kontostatus wird geprüft …</p></div>
          ) : currentSessionEmail ? (
            <div className="py-4 text-center">
              <UserRound className="mx-auto size-12 text-[#2c4b73]" />
              <h2 className="mt-5 text-3xl font-bold text-[#092e5d]">Anderes Konto erkannt</h2>
              <p className="mx-auto mt-3 max-w-lg text-sm leading-6 text-[#718195]">In diesem Browser ist bereits <strong className="text-[#173b64]">{currentSessionEmail}</strong> angemeldet. Melde dieses Konto ab, bevor du einen neuen Kundenzugang anlegst.</p>
              {error && <p role="alert" className="mt-5 rounded-xl border border-[#f0cccc] bg-[#fff4f4] px-4 py-3 text-sm text-[#9a343d]">{error}</p>}
              <Button type="button" onClick={() => void changeAccount()} disabled={submitting} className="mt-7 h-12 w-full bg-brand-action font-bold text-[#052d58] hover:bg-brand-action-hover"><LogOut /> {submitting ? "Konto wird abgemeldet …" : "Abmelden und Konto wechseln"}</Button>
              <Button asChild variant="outline" className="mt-3 h-12 w-full"><Link href={CUSTOMER_LOGIN_PATH}>Angemeldete App öffnen</Link></Button>
            </div>
          ) : complete ? (
            <div className="py-4 text-center">
              <CheckCircle2 className="mx-auto size-14 text-[#2c4b73]" />
              <h2 className="mt-5 text-3xl font-bold text-[#092e5d]">{confirmationRequired ? "Registrierung angefragt" : "Dein Zugang ist aktiv"}</h2>
              <p className="mx-auto mt-3 max-w-lg text-sm leading-6 text-[#718195]">{confirmationRequired ? "Für einen neuen Zugang erhältst du eine Bestätigungsmail. Prüfe bitte auch den Spamordner. Falls du mit dieser Adresse bereits registriert bist, melde dich mit deinem bisherigen Passwort an – eine erneute Registrierung erzeugt dann keine neue Bestätigungsmail." : "Du kannst die LöwenAss-App jetzt direkt öffnen."}</p>
              {confirmationRequired && <><Button type="button" variant="outline" disabled={submitting} onClick={()=>void resendConfirmation()} className="mt-5 w-full">{submitting?"Wird angefordert …":"Bestätigung erneut anfordern"}</Button><p aria-live="polite" className="mt-3 text-sm text-[#718195]">{resendNotice}</p><p className="mt-3 text-sm text-[#718195]">Passwort zurücksetzen oder Zugangslink anfordern.</p></>}
              <Button asChild className="mt-7 h-12 w-full bg-brand-action font-bold text-[#052d58] hover:bg-brand-action-hover"><Link href="/?page=welcome">App einrichten</Link></Button>
            </div>
          ) : (
            <>
              <p className="text-xs font-bold uppercase tracking-[.16em] text-[#2c4b73]">Kundenkonto</p>
              <h2 className="mt-2 text-3xl font-bold tracking-tight text-[#092e5d]">Zugang anlegen</h2>
              <p className="mt-2 text-sm leading-6 text-[#718195]">Angaben für deinen persönlichen Zugang.</p>

              <form onSubmit={submit} className="mt-7 grid gap-5 sm:grid-cols-2">
                <label className="field-label text-sm">Vorname
                  <span className="relative block"><UserRound className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-[#8393a2]" /><Input autoComplete="given-name" value={firstName} onChange={(event) => setFirstName(event.target.value)} className="h-12 pl-10" required /></span>
                </label>
                <label className="field-label text-sm">Nachname<Input autoComplete="family-name" value={lastName} onChange={(event) => setLastName(event.target.value)} className="h-12" required /></label>
                <label className="field-label text-sm sm:col-span-2">E-Mail-Adresse
                  <span className="relative block"><Mail className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-[#8393a2]" /><Input type="email" autoComplete="email" value={email} onChange={(event) => setEmail(event.target.value)} className="h-12 pl-10" required /></span>
                </label>
                <label className="field-label text-sm sm:col-span-2">Mobilnummer optional
                  <span className="relative block"><Phone className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-[#8393a2]" /><Input type="tel" autoComplete="tel" value={phone} onChange={(event) => setPhone(event.target.value)} className="h-12 pl-10" /></span>
                </label>
                <label className="field-label text-sm">Passwort
                  <span className="relative block"><LockKeyhole className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-[#8393a2]" /><Input type={showPassword ? "text" : "password"} autoComplete="new-password" value={password} onChange={(event) => setPassword(event.target.value)} className="h-12 px-10" required /><button type="button" onClick={() => setShowPassword((value) => !value)} className="absolute right-3 top-1/2 -translate-y-1/2 text-[#718195]" aria-label={showPassword ? "Passwort verbergen" : "Passwort anzeigen"}>{showPassword ? <EyeOff className="size-4" /> : <Eye className="size-4" />}</button></span>
                </label>
                <label className="field-label text-sm">Passwort wiederholen<Input type={showPassword ? "text" : "password"} autoComplete="new-password" value={confirmPassword} onChange={(event) => setConfirmPassword(event.target.value)} className="h-12" required /></label>
                <p className="text-sm leading-5 text-[#7b8998] sm:col-span-2">Mindestens 10 Zeichen.</p>

                <label className="flex items-start gap-3 rounded-xl border border-[#dbe5e9] bg-[#f7fafb] p-4 text-xs leading-5 text-[#526b82] sm:col-span-2">
                  <input type="checkbox" checked={privacyAccepted} onChange={(event) => setPrivacyAccepted(event.target.checked)} className="mt-1 size-4 shrink-0 accent-[#2c4b73]" required />
                  <span>Ich habe die <a href="https://loewenass.de/datenschutz/" target="_blank" rel="noreferrer" className="font-semibold text-[#2c4b73] underline">Datenschutzerklärung</a> gelesen und stimme der Verarbeitung meiner Angaben zur Einrichtung und Nutzung meines Kundenkontos zu.</span>
                </label>

                <label className="flex items-start gap-3 text-sm leading-6 sm:col-span-2"><input type="checkbox" checked={newsletterRequested} onChange={e=>setNewsletterRequested(e.target.checked)} className="mt-1 size-4 shrink-0"/><span>{NEWSLETTER_CONSENT_TEXT} <a className="underline" href="/newsletter" target="_blank" rel="noreferrer">Datenschutz zum Newsletter</a></span></label>

                {error && <p role="alert" className="rounded-xl border border-[#f0cccc] bg-[#fff4f4] px-4 py-3 text-sm text-[#9a343d] sm:col-span-2">{error}</p>}

                <Button type="submit" disabled={submitting} className="h-12 bg-brand-action font-bold text-[#052d58] hover:bg-brand-action-hover sm:col-span-2">{submitting ? <><LoaderCircle className="animate-spin" /> Konto wird angelegt …</> : "Kundenkonto sicher anlegen"}</Button>
                <p className="text-center text-sm text-[#718195] sm:col-span-2">Bereits registriert? <Link href={CUSTOMER_LOGIN_PATH} className="font-semibold text-[#2c4b73] hover:underline">Zur Anmeldung</Link></p>
              </form>
            </>
          )}
        </section>
      </div>

      <footer className="mx-auto flex w-full max-w-6xl flex-col gap-3 border-t border-white/12 py-5 text-xs text-white/58 sm:flex-row sm:items-center sm:justify-between"><p>© 2026 Löwen Assurance GmbH</p><LegalLinks /></footer>
    </main>
  );
}
