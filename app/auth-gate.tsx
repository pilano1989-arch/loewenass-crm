"use client";
import {hasCustomerPause,finishCustomerPause} from './customer-pause';
import {disableDocumentPush} from './document-push-client';

import type { FormEvent, ReactNode } from "react";
import { useEffect, useRef, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import {usePathname} from "next/navigation";
import CrmPin, {verifyCrmPin} from "./crm-pin";
import CrmRestBoundary from './crm-rest';
import {crmRestRequest,crmRestMessage} from './crm-rest-client';
import {restMetadataKeys} from '../lib/crm-rest-model.mjs';
import {isCrmPath,workspaceDestination,CRM_LOGIN_PATH,CUSTOMER_LOGIN_PATH,CUSTOMER_REGISTRATION_PATH} from "./crm-routing.mjs";
import type { Session, SupabaseClient } from "@supabase/supabase-js";
import { CheckCircle2, Eye, EyeOff, KeyRound, LoaderCircle, LockKeyhole, Mail, ShieldCheck } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import InstallApp from "./install-app";
import LegalLinks from "./legal-links";
import { getSupabaseClient } from "./supabase";

const APP_ORIGIN = "https://loewenass.pillig-koeln.de";

export type AppProfile = {
  id: string;
  email: string;
  full_name: string | null;
  phone: string | null;
  role: "customer" | "admin" | "backoffice" | "advisor";
  is_active: boolean;
  referral_code: string | null;
};

type AuthContext = {
  profile: AppProfile;
  signOut: () => Promise<void>;
};

export default function AuthGate({ children }: { children: (context: AuthContext) => ReactNode }) {
  const [client, setClient] = useState<SupabaseClient | null>(null);
  const [session, setSession] = useState<Session | null>(null);
  const [profile, setProfile] = useState<AppProfile | null>(null);
  const [initializing, setInitializing] = useState(true);
  const [profileLoading, setProfileLoading] = useState(false);
  const [connectionError, setConnectionError] = useState("");
  const currentUserId = useRef<string | null>(null);
  const crmRoute=isCrmPath(usePathname());
  const [pinUser,setPinUser]=useState<string|null>(null);
  const [loginPending,setLoginPending]=useState(false);
  const internal=Boolean(profile&&profile.role!=='customer');
  useEffect(()=>{
    if(!profile||loginPending)return;
    const destination=workspaceDestination(profile.role,window.location.pathname,window.location.search);
    if(destination)window.location.replace(destination);
  },[profile,internal,crmRoute,loginPending]);

  useEffect(() => {
    let active = true;
    let unsubscribe: (() => void) | undefined;

    getSupabaseClient()
      .then(async (supabase) => {
        if (!active) return;
        setClient(supabase);
        const { data, error } = await supabase.auth.getSession();
        if (error) throw error;
        if (!active) return;
        currentUserId.current = data.session?.user.id ?? null;
        setProfileLoading(Boolean(data.session));
        setSession(data.session);

        const subscription = supabase.auth.onAuthStateChange((_event, nextSession) => {
          if (active) {
            const nextUserId = nextSession?.user.id ?? null;
            const userChanged = currentUserId.current !== nextUserId;
            currentUserId.current = nextUserId;

            // Ein reiner Token-Refresh beim Wechsel des Browser-Tabs darf das
            // Portal nicht aushängen und den geöffneten Bereich zurücksetzen.
            if (userChanged) {
              setPinUser(null);
              setProfileLoading(Boolean(nextSession));
              if (!nextSession) setProfile(null);
            }
            setSession(nextSession);
          }
        });
        unsubscribe = () => subscription.data.subscription.unsubscribe();
      })
      .catch(() => {
        if (active) setConnectionError("Die Verbindung zum Kundenbereich konnte nicht aufgebaut werden.");
      })
      .finally(() => {
        if (active) setInitializing(false);
      });

    return () => {
      active = false;
      unsubscribe?.();
    };
  }, []);

  useEffect(() => {
    let active = true;

    const userId = session?.user.id;
    if (!client || !userId) {
      return;
    }

    Promise.resolve(client
      .from("profiles")
      .select("id,email,full_name,phone,role,is_active,referral_code")
      .eq("id", userId)
      .single())
      .then(({ data, error }) => {
        if (!active) return;
        if (error || !data) {
          setConnectionError("Das Kundenprofil konnte nicht geladen werden.");
          setProfile(null);
          return;
        }
        const nextProfile = data as AppProfile;
        if (!nextProfile.is_active) {
          setConnectionError("Dieser Zugang ist derzeit gesperrt. Bitte wende dich an Löwen Assurance.");
          setProfile(null);
          void client.auth.signOut();
          return;
        }
        setConnectionError("");
        setProfile(nextProfile);
      })
      .finally(() => {
        if (active) setProfileLoading(false);
      });

    return () => {
      active = false;
    };
  }, [client, session?.user.id, session?.user.email]);

  if (initializing || (profileLoading&&!loginPending)) return <LoadingScreen />;

  if (loginPending || !session || !profile || (!crmRoute && profile.role === "customer" && hasCustomerPause())) {
    return <LoginScreen client={client} connectionError={connectionError} crmRoute={crmRoute} onPinVerified={setPinUser} onPending={setLoginPending} />;
  }
  if(internal!==crmRoute)return <LoadingScreen/>;
  if(internal&&pinUser!==profile.id&&client)return <CrmPin client={client} onUnlocked={()=>setPinUser(profile.id)} onSignOut={()=>{setPinUser(null);void client.auth.signOut({scope:'local'});}}/>;

  const signOut=async()=>{
    try{await Promise.race([disableDocumentPush().catch(()=>{}),new Promise(resolve=>setTimeout(resolve,1500))]);await client?.auth.signOut({scope:'local'});}finally{
      setSession(null);setProfile(null);setPinUser(null);
      window.history.replaceState({},'',crmRoute?CRM_LOGIN_PATH:CUSTOMER_LOGIN_PATH);
    }
  };
  const content=children({
    profile,
    signOut,
  });
  return internal&&client?<CrmRestBoundary key={profile.id} client={client} profile={profile} onSignOut={signOut}>{content}</CrmRestBoundary>:content;
}

function LoadingScreen() {
  return (
    <main className="auth-screen grid min-h-dvh place-items-center p-6">
      <div className="text-center">
        <Image unoptimized src="/loewenass-logo-negativ.png" width={420} height={214} alt="LöwenAss" className="mx-auto h-auto w-52" priority />
        <LoaderCircle className="mx-auto mt-8 size-7 animate-spin text-[#a8c0dc]" />
        <p className="mt-3 text-sm text-white/65">Kundenbereich wird sicher geladen …</p>
      </div>
    </main>
  );
}

function LoginScreen({ client, connectionError,crmRoute,onPinVerified,onPending }: { client: SupabaseClient | null; connectionError: string;crmRoute:boolean;onPinVerified:(id:string)=>void;onPending:(pending:boolean)=>void }) {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [pin,setPin]=useState("");
  const [pinRepeat,setPinRepeat]=useState(''),[pinReset,setPinReset]=useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const [paused, setPaused] = useState(false);
  useEffect(()=>{setPaused(!crmRoute && hasCustomerPause());},[crmRoute]);
  const [resetMode, setResetMode] = useState(false);
  const [resetSent, setResetSent] = useState(false);

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!client) return;
    setSubmitting(true);
    setError("");

    onPending(true);
    try {
      const {data,error:signInError}=await client.auth.signInWithPassword({email:email.trim().toLowerCase(),password});
      if(signInError||!data.user){setError("E-Mail-Adresse oder Passwort ist nicht korrekt.");return;}
      if(!crmRoute)finishCustomerPause(data.user.id);
      if(crmRoute){
        if(pinReset&&(pin.length!==4||pin!==pinRepeat)){setError('Bitte dieselbe vierstellige PIN zweimal eingeben.');await client.auth.signOut({scope:'local'});return;}
        let result;
        if(pinReset){const status=await crmRestRequest(client,'status');const reset=await crmRestRequest(client,status.pin_configured?'reset_pin':'set_pin',pin);result={ok:reset.ok,error:reset.ok?'':crmRestMessage(reset)};}
        else result=await verifyCrmPin(client,pin);
        setPin("");
        setPinRepeat('');
        if(!result.ok){await client.auth.signOut({scope:'local'});setError(result.error);return;}
        try{sessionStorage.removeItem(restMetadataKeys(data.user.id).tab);}catch{}
        onPinVerified(data.user.id);
      }
    }catch{setError("Die Anmeldung konnte nicht abgeschlossen werden. Bitte erneut versuchen.");}
    finally{setPassword('');setSubmitting(false);onPending(false);}
  };

  const requestPasswordReset = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!client) return;
    setSubmitting(true);
    setError("");
    const { error: resetError } = await client.auth.resetPasswordForEmail(email.trim().toLowerCase(), {
      redirectTo: `${APP_ORIGIN}/passwort-neu`,
    });
    if (resetError) setError("Die E-Mail konnte nicht versendet werden. Bitte versuche es später erneut oder kontaktiere uns.");
    else setResetSent(true);
    setSubmitting(false);
  };

  return (
    <main className="auth-screen min-h-dvh p-4 sm:p-8">
      <div className="mx-auto flex w-full max-w-6xl items-center justify-between">
        <Image unoptimized src="/loewenass-logo-negativ.png" width={420} height={214} alt="LöwenAss – Dein Konzeptmakler im Rheinland" className="h-auto w-48 sm:w-56" priority />
        <InstallApp />
      </div>

      <div className="mx-auto grid min-h-[calc(100dvh-9rem)] w-full max-w-6xl items-center gap-10 py-10 lg:grid-cols-[1.05fr_.75fr]">
        <section className="brand-login-intro hidden max-w-xl text-white lg:block">
          <span className="inline-flex items-center gap-2 rounded-full border border-white/15 bg-white/8 px-4 py-2 text-sm text-white/75">
            <ShieldCheck className="size-4 text-[#a8c0dc]" /> {crmRoute?"Interner CRM-Zugang":"Geschützter Kundenbereich"}
          </span>
          <h1 className="mt-6 text-5xl font-bold leading-[1.08] tracking-tight">{crmRoute?<>Kunden begleiten.<br/>Gemeinsam arbeiten.</>:<>Deine Finanzen.<br/>Klar im Blick.</>}</h1>
          <p className="mt-5 max-w-lg text-lg leading-8 text-white/62">{crmRoute?"Ein gemeinsamer Zugang für Kundenverwaltung, Team und interne Abläufe.":"Persönlicher Zugang zu deinem Maklermandat, dem Investmentrechner und deinen Ansprechpartnern."}</p>
        </section>

        <section className="brand-login-form rounded-[1.6rem] border border-white/12 bg-white p-6 shadow-[0_28px_80px_rgba(0,16,40,.35)] sm:p-9">
          <div className="mb-7">
            <p className="text-sm font-bold uppercase tracking-[.16em] text-[#2c4b73]">{crmRoute?"Löwen Assurance · CRM":"LöwenAss-App"}</p>
            <h2 className="mt-2 text-3xl font-bold tracking-tight text-[#092e5d]">{resetMode ? "Passwort zurücksetzen" : paused ? "Ruhemodus beenden" : "Anmelden"}</h2>
            <p className="mt-2 text-sm leading-6 text-[#718195]">{resetMode ? "Wir senden dir einen einmalig nutzbaren Link zum Festlegen eines neuen Passworts." : paused?"Melde dich erneut an, um zu deinem Bereich zurückzukehren.": crmRoute?"Nutze dein bestehendes App-Mitarbeiterkonto und die zusätzliche CRM-PIN.":"Nutze die Zugangsdaten, die du von Löwen Assurance erhalten hast."}</p>
          </div>

          {resetSent ? (
            <div className="rounded-2xl border border-[#c2d2e6] bg-[#eef3f9] p-5 text-sm leading-6 text-[#2c4b73]">
              <CheckCircle2 className="mb-3 size-6 text-[#2c4b73]" />
              <p className="font-bold">E-Mail wurde angefordert</p>
              <p className="mt-1">Prüfe deinen Posteingang und den Spam-Ordner.</p>
              <Button type="button" variant="outline" onClick={() => { setResetMode(false); setResetSent(false); }} className="mt-4">Zur Anmeldung</Button>
            </div>
          ) : <form onSubmit={resetMode ? requestPasswordReset : submit} className="space-y-5">
            <label className="field-label text-sm">
              E-Mail-Adresse
              <span className="relative block">
                <Mail className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-[#8393a2]" />
                <Input type="email" autoComplete="email" value={email} onChange={(event) => setEmail(event.target.value)} className="h-12 pl-10" required />
              </span>
            </label>
            {!resetMode && <label className="field-label text-sm">
              Passwort
              <span className="relative block">
                <LockKeyhole className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-[#8393a2]" />
                <Input type={showPassword ? "text" : "password"} autoComplete="current-password" value={password} onChange={(event) => setPassword(event.target.value)} className="h-12 px-10" required />
                <button type="button" onClick={() => setShowPassword((value) => !value)} className="absolute right-3 top-1/2 -translate-y-1/2 text-[#718195]" aria-label={showPassword ? "Passwort verbergen" : "Passwort anzeigen"}>
                  {showPassword ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
                </button>
              </span>
            </label>}

            {crmRoute&&!resetMode&&<><label className="field-label text-sm">{pinReset?'Neue persönliche CRM-PIN':'CRM-PIN'}<Input type="password" inputMode="numeric" pattern="[0-9]{4}" minLength={4} maxLength={4} value={pin} onChange={event=>setPin(event.target.value.replace(/\D/g,''))} autoComplete={pinReset?'new-password':'off'} className="h-12" required/></label>{pinReset&&<label className="field-label text-sm">Persönliche PIN wiederholen<Input type="password" inputMode="numeric" pattern="[0-9]{4}" minLength={4} maxLength={4} value={pinRepeat} onChange={event=>setPinRepeat(event.target.value.replace(/\D/g,''))} autoComplete="new-password" className="h-12" required/></label>}<button type="button" className="text-sm font-semibold text-[#2c4b73]" onClick={()=>{setPinReset(value=>!value);setPin('');setPinRepeat('');setError('');}}>{pinReset?'Zur Anmeldung mit bestehender PIN':'Persönliche PIN vergessen?'}</button></>}

            {(error || connectionError) && <p role="alert" className="rounded-xl border border-[#f0cccc] bg-[#fff4f4] px-4 py-3 text-sm text-[#9a343d]">{error || connectionError}</p>}

            <Button type="submit" disabled={!client || submitting} className="h-12 w-full bg-brand-action font-bold text-[#052d58] hover:bg-brand-action-hover">
              {submitting ? <><LoaderCircle className="animate-spin" /> Bitte warten …</> : resetMode ? <><KeyRound /> Link anfordern</> : pinReset?'PIN zurücksetzen und anmelden':"Sicher anmelden"}
            </Button>
            <button type="button" onClick={() => { setResetMode((value) => !value); setError(""); }} className="w-full text-center text-sm font-semibold text-[#2c4b73] hover:underline">
              {resetMode ? "Zurück zur Anmeldung" : "Passwort vergessen?"}
            </button>
          </form>}

          {!crmRoute&&<div className="mt-6 border-t border-[#e3e9ed] pt-5 text-center text-xs leading-5 text-[#7e8c9a]">
            <p>Noch keinen Zugang?</p>
            <Button asChild variant="outline" className="mt-3 w-full border-[#c2d2e6] font-semibold text-[#2c4b73] hover:bg-[#eef3f9]"><Link href={CUSTOMER_REGISTRATION_PATH}>Kundenkonto anlegen</Link></Button>
          </div>}
        </section>
      </div>

      <footer className="mx-auto flex w-full max-w-6xl flex-col gap-3 border-t border-white/12 py-5 text-xs text-white/58 sm:flex-row sm:items-center sm:justify-between">
        <p>© 2026 Löwen Assurance GmbH</p>
        <LegalLinks />
      </footer>
    </main>
  );
}
