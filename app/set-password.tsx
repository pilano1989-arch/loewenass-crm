"use client";

import type { FormEvent } from "react";
import { useEffect, useRef, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import type { SupabaseClient } from "@supabase/supabase-js";
import { CheckCircle2, Eye, EyeOff, KeyRound, LoaderCircle, ShieldCheck } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import LegalLinks from "./legal-links";
import { completeSupabaseAuthLink } from "./auth-link";
import { getSupabaseClient } from "./supabase";
import {currentPasswordLinkUser,verifiedPasswordLinkUser} from './password-link-access.mjs';
import {CRM_LOGIN_PATH,CUSTOMER_LOGIN_PATH} from './crm-routing.mjs';

export default function SetPassword({ mode, audience="customer" }: { mode: "activation" | "recovery"; audience?:"customer"|"partner" }) {
  const partner=audience==='partner';
  const loginPath=partner?CRM_LOGIN_PATH:CUSTOMER_LOGIN_PATH;
  const linkUser=useRef<string|null>(null);
  const [client, setClient] = useState<SupabaseClient | null>(null);
  const [ready, setReady] = useState(false);
  const [validSession, setValidSession] = useState(false);
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [saving, setSaving] = useState(false);
  const [complete, setComplete] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    let unsubscribe: (() => void) | undefined;
    getSupabaseClient()
      .then(async (supabase) => {
        if (!active) return;
        setClient(supabase);
        const result = await completeSupabaseAuthLink(supabase);
        const linkedUser=await verifiedPasswordLinkUser(supabase,result,{partner});
        if(!active)return;
        linkUser.current=linkedUser;
        setValidSession(Boolean(linkedUser));
        const subscription = supabase.auth.onAuthStateChange((_event, session) => {
          if (active) setValidSession(Boolean(linkUser.current&&session?.user.id===linkUser.current));
        });
        unsubscribe = () => subscription.data.subscription.unsubscribe();
      })
      .catch(() => setError("Die sichere Verbindung konnte nicht aufgebaut werden."))
      .finally(() => { if (active) setReady(true); });
    return () => { active = false; unsubscribe?.(); };
  }, [partner]);

  const save = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!client||!validSession||!linkUser.current) return;
    if (password.length < 10) return setError("Das Passwort muss mindestens 10 Zeichen lang sein.");
    if (password !== confirmPassword) return setError("Die beiden Passwörter stimmen nicht überein.");
    setSaving(true);
    setError("");
    let updateError:unknown=null;
    try{
      const current=await currentPasswordLinkUser(client,linkUser.current,{partner});
      if(!current)throw new Error('link_not_valid');
      const result=await client.auth.updateUser({ password });
      updateError=result.error;
    }catch(e){updateError=e;}
    setSaving(false);
    if (updateError) return setError("Der Link ist abgelaufen oder wurde bereits verwendet. Bitte fordere einen neuen Link an.");
    setComplete(true);
  };

  const activation = mode === "activation";
  return (
    <main className="auth-screen min-h-dvh p-4 sm:p-8">
      <div className="mx-auto flex w-full max-w-5xl items-center justify-between">
        <Image unoptimized src="/loewenass-logo-negativ.png" width={420} height={214} alt="LöwenAss" className="h-auto w-48 sm:w-56" priority />
        <span className="hidden items-center gap-2 rounded-full border border-white/15 bg-white/8 px-4 py-2 text-sm text-white/75 sm:inline-flex"><ShieldCheck className="size-4 text-[#a8c0dc]" /> Sicherer Zugang</span>
      </div>
      <div className="mx-auto grid min-h-[calc(100dvh-9rem)] w-full max-w-lg place-items-center py-10">
        <section className="w-full rounded-[1.6rem] border border-white/12 bg-white p-6 shadow-[0_28px_80px_rgba(0,16,40,.35)] sm:p-9">
          {!ready ? (
            <div className="py-10 text-center"><LoaderCircle className="mx-auto size-7 animate-spin text-[#2c4b73]" /><p className="mt-3 text-sm text-[#718195]">Link wird geprüft …</p></div>
          ) : complete ? (
            <div className="text-center">
              <CheckCircle2 className="mx-auto size-12 text-[#2c4b73]" />
              <h1 className="mt-5 text-2xl font-bold text-[#092e5d]">{activation ? "Zugang aktiviert" : "Passwort gespeichert"}</h1>
              <p className="mt-3 text-sm leading-6 text-[#718195]">Jetzt mit E-Mail und neuem Passwort anmelden.</p>
              <Button asChild className="mt-6 w-full bg-brand-action font-bold text-[#052d58] hover:bg-brand-action-hover"><Link href={loginPath}>{partner?'Zum CRM':'Zur LöwenAss-App'}</Link></Button>
            </div>
          ) : !validSession ? (
            <div className="text-center">
              <KeyRound className="mx-auto size-10 text-[#2c4b73]" />
              <h1 className="mt-5 text-2xl font-bold text-[#092e5d]">{partner?'Persönliche Einladung erforderlich':'Link nicht mehr gültig'}</h1>
              <p className="mt-3 text-sm leading-6 text-[#718195]">{partner?'Dein Partnerkonto wird beim Kick-off angelegt und freigegeben. Öffne anschließend den persönlichen Link aus deiner Einladung. Wenn er abgelaufen ist, bitte Löwen Assurance um eine neue Einladung.':'Der Aktivierungslink ist abgelaufen oder wurde bereits verwendet. Bitte fordere bei Löwen Assurance eine neue Einladung beziehungsweise über die Anmeldung einen neuen Passwort-Link an.'}</p>
              <Button asChild variant="outline" className="mt-6 w-full"><Link href={loginPath}>Zur Anmeldung</Link></Button>
            </div>
          ) : (
            <>
              <p className="text-sm font-bold uppercase tracking-[.16em] text-[#2c4b73]">{partner?'LöwenAss · Partnerzugang':'LöwenAss-App'}</p>
              <h1 className="mt-2 text-3xl font-bold tracking-tight text-[#092e5d]">{activation ? "Zugang aktivieren" : "Neues Passwort"}</h1>
              <p className="mt-2 text-sm leading-6 text-[#718195]">{activation ? "Lege dein persönliches Passwort fest. Der Einladungslink kann danach nicht erneut verwendet werden." : "Lege ein neues persönliches Passwort für deinen Zugang fest."}</p>
              <form onSubmit={save} className="mt-7 space-y-5">
                <label className="field-label text-sm">Neues Passwort
                  <span className="relative block"><KeyRound className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-[#8393a2]" /><Input type={showPassword ? "text" : "password"} autoComplete="new-password" value={password} onChange={(event) => setPassword(event.target.value)} className="h-12 px-10" required /><button type="button" onClick={() => setShowPassword((value) => !value)} className="absolute right-3 top-1/2 -translate-y-1/2 text-[#718195]" aria-label={showPassword ? "Passwort verbergen" : "Passwort anzeigen"}>{showPassword ? <EyeOff className="size-4" /> : <Eye className="size-4" />}</button></span>
                </label>
                <label className="field-label text-sm">Passwort wiederholen<Input type={showPassword ? "text" : "password"} autoComplete="new-password" value={confirmPassword} onChange={(event) => setConfirmPassword(event.target.value)} className="h-12" required /></label>
                <p className="text-sm leading-5 text-[#7b8998]">Mindestens 10 Zeichen.</p>
                {error && <p role="alert" className="rounded-xl border border-[#f0cccc] bg-[#fff4f4] px-4 py-3 text-sm text-[#9a343d]">{error}</p>}
                <Button type="submit" disabled={saving} className="h-12 w-full bg-brand-action font-bold text-[#052d58] hover:bg-brand-action-hover">{saving ? <><LoaderCircle className="animate-spin" /> Speichern …</> : "Passwort festlegen"}</Button>
              </form>
            </>
          )}
        </section>
      </div>
      <footer className="mx-auto flex w-full max-w-5xl flex-col gap-3 border-t border-white/12 py-5 text-xs text-white/58 sm:flex-row sm:items-center sm:justify-between"><p>© 2026 Löwen Assurance GmbH</p><LegalLinks /></footer>
    </main>
  );
}
