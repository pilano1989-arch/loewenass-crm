"use client";

import { useEffect, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { CheckCircle2, LoaderCircle, LogOut, MailCheck, ShieldCheck } from "lucide-react";

import { Button } from "@/components/ui/button";
import { completeSupabaseAuthLink } from "../../auth-link";
import LegalLinks from "../../legal-links";
import { getSupabaseClient } from "../../supabase";

type LinkState = "loading" | "success" | "pending" | "error";

type ConfirmationDetails = {
  activeEmail: string;
  previousEmail: string;
  switchedAccount: boolean;
};

export default function ConfirmAccountPage() {
  const [state, setState] = useState<LinkState>("loading");
  const [emailChange, setEmailChange] = useState(false);
  const [details, setDetails] = useState<ConfirmationDetails | null>(null);

  useEffect(() => {
    let active = true;

    getSupabaseClient()
      .then((client) => completeSupabaseAuthLink(client))
      .then(({ session, previousSession, emailChange, pendingEmailChange }) => {
        if (!active) return;
        setEmailChange(Boolean(emailChange));
        if (pendingEmailChange) { setState("pending"); return; }
        if (!session) {
          setDetails({
            activeEmail: "",
            previousEmail: previousSession?.user.email ?? "",
            switchedAccount: false,
          });
          setState("error");
          return;
        }

        const previousEmail = previousSession?.user.email ?? "";
        setDetails({
          activeEmail: session.user.email ?? "",
          previousEmail,
          switchedAccount: Boolean(previousSession && previousSession.user.id !== session.user.id),
        });
        setState("success");
      })
      .catch(() => {
        if (active) setState("error");
      });

    return () => {
      active = false;
    };
  }, []);

  return (
    <main className="auth-screen min-h-dvh p-4 sm:p-8">
      <div className="mx-auto flex w-full max-w-5xl items-center justify-between">
        <Image unoptimized src="/loewenass-logo-negativ.png" width={420} height={214} alt="LöwenAss" className="h-auto w-48 sm:w-56" priority />
        <span className="hidden items-center gap-2 rounded-full border border-white/15 bg-white/8 px-4 py-2 text-sm text-white/75 sm:inline-flex"><ShieldCheck className="size-4 text-[#a8c0dc]" /> Sicherer Zugang</span>
      </div>

      <div className="mx-auto grid min-h-[calc(100dvh-9rem)] w-full max-w-lg place-items-center py-10">
        <section className="w-full rounded-[1.6rem] border border-white/12 bg-white p-6 text-center shadow-[0_28px_80px_rgba(0,16,40,.35)] sm:p-9">
          {state === "loading" ? (
            <>
              <LoaderCircle className="mx-auto size-10 animate-spin text-[#2c4b73]" />
              <h1 className="mt-5 text-2xl font-bold text-[#092e5d]">E-Mail-Adresse wird bestätigt</h1>
              <p className="mt-3 text-sm leading-6 text-[#718195]">Bitte schließe diese Seite noch nicht.</p>
            </>
          ) : state === "pending" ? (
            <>
              <MailCheck className="mx-auto size-11 text-[#2c4b73]" />
              <h1 className="mt-5 text-2xl font-bold text-[#092e5d]">Weitere Bestätigung erforderlich</h1>
              <p className="mt-3 text-sm leading-6 text-[#718195]">Bestätigung im zweiten Postfach noch offen.</p>
              <Button asChild className="mt-6 w-full bg-brand-action text-[#052d58]"><Link href="/app/login?page=privacy">Zum Kundenkonto</Link></Button>
            </>
          ) : state === "success" ? (
            <>
              <CheckCircle2 className="mx-auto size-12 text-[#2c4b73]" />
              <h1 className="mt-5 text-2xl font-bold text-[#092e5d]">{emailChange ? "E-Mail-Adresse bestätigt" : "Konto erfolgreich bestätigt"}</h1>
              <p className="mt-3 text-sm leading-6 text-[#718195]">Dein Zugang{details?.activeEmail ? <> für <strong className="text-[#173b64]">{details.activeEmail}</strong></> : null} ist aktiv. Du kannst die LöwenAss-App jetzt öffnen.</p>
              {details?.switchedAccount && (
                <div className="mt-5 rounded-2xl border border-[#c2d2e6] bg-[#eef3f9] p-4 text-left text-sm leading-6 text-[#2c4b73]">
                  <p className="font-bold text-[#2c4b73]">Konto wurde gewechselt</p>
                  <p className="mt-1">Die vorherige Sitzung{details.previousEmail ? <> von <strong>{details.previousEmail}</strong></> : null} wurde durch das bestätigte Kundenkonto ersetzt.</p>
                </div>
              )}
              <Button asChild className="mt-6 w-full bg-brand-action font-bold text-[#052d58] hover:bg-brand-action-hover"><Link href={emailChange?'/app/login?page=privacy':'/app/login?page=welcome'}>{emailChange?'App öffnen':'App einrichten'}</Link></Button>
            </>
          ) : (
            <>
              <MailCheck className="mx-auto size-11 text-[#2c4b73]" />
              <h1 className="mt-5 text-2xl font-bold text-[#092e5d]">Bestätigungslink nicht gültig</h1>
              <p className="mt-3 text-sm leading-6 text-[#718195]">Link ungültig oder abgelaufen. Neuen Link anfordern.</p>
              {details?.previousEmail && (
                <p className="mt-4 rounded-xl border border-[#dbe5e9] bg-[#f7fafb] px-4 py-3 text-sm text-[#526b82]">In diesem Browser ist derzeit <strong>{details.previousEmail}</strong> angemeldet.</p>
              )}
              <div className="mt-6 grid gap-3 sm:grid-cols-2">
                <Button asChild variant="outline"><Link href="/app/login?page=privacy">Zum Kundenkonto</Link></Button>
                <Button asChild className="bg-brand-action font-bold text-[#052d58] hover:bg-brand-action-hover"><Link href="/app/login"><LogOut /> Konto wechseln</Link></Button>
              </div>
            </>
          )}
        </section>
      </div>

      <footer className="mx-auto flex w-full max-w-5xl flex-col gap-3 border-t border-white/12 py-5 text-xs text-white/58 sm:flex-row sm:items-center sm:justify-between"><p>© 2026 Löwen Assurance GmbH</p><LegalLinks /></footer>
    </main>
  );
}
