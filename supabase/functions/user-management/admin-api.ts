import { createClient } from '@supabase/supabase-js';
import {sendAuthLink,claimAuthMail} from './auth-mail.mjs';
import {checkCrmSession} from '../customer-offboarding/crm-session.mjs';
const APP_ORIGIN='https://loewenass.pillig-koeln.de';
type Env={SUPABASE_URL?:string;SUPABASE_SECRET_KEY?:string;SUPABASE_PUBLISHABLE_KEY?:string};
type Mailer={configured:()=>boolean;send:(to:string,message:{subject:string;text:string},key:string)=>Promise<string>};
type StaffProfile = {
  id: string;
  role: "admin" | "backoffice";
  is_active: boolean;
};

function json(data: unknown, status = 200) {
  return Response.json(data, { status, headers: { "cache-control": "no-store" } });
}

async function requestObject(request: Request): Promise<Record<string, unknown>> {
  const body: unknown = await request.json().catch(() => null);
  return body && typeof body === "object" && !Array.isArray(body) ? body as Record<string, unknown> : {};
}

function textField(body: Record<string, unknown>, key: string) {
  return typeof body[key] === "string" ? body[key].trim() : "";
}

function adminClient(env: Env) {
  if (!env.SUPABASE_URL || !env.SUPABASE_SECRET_KEY) return null;
  return createClient(env.SUPABASE_URL, env.SUPABASE_SECRET_KEY, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

async function requireStaff(request: Request, env: Env): Promise<{ client: ReturnType<typeof createClient>; profile: StaffProfile } | Response> {
  const client = adminClient(env);
  if (!client) return json({ error: "Die sichere Benutzerverwaltung ist noch nicht vollständig eingerichtet." }, 503);

  const authorization = request.headers.get("authorization") ?? "";
  const accessToken = authorization.startsWith("Bearer ") ? authorization.slice(7) : "";
  if (!accessToken) return json({ error: "Anmeldung erforderlich." }, 401);

  const { data: authData, error: authError } = await client.auth.getUser(accessToken);
  if (authError || !authData.user) return json({ error: "Die Sitzung ist nicht mehr gültig." }, 401);

  const { data, error } = await client
    .from("profiles")
    .select("id,role,is_active")
    .eq("id", authData.user.id)
    .single();
  const profile = data as StaffProfile | null;
  if (error || !profile?.is_active || !["admin", "backoffice"].includes(profile.role)) {
    return json({ error: "Keine Berechtigung für die Benutzerverwaltung." }, 403);
  }

  const crmSession=await checkCrmSession({url:env.SUPABASE_URL,publicKey:env.SUPABASE_PUBLISHABLE_KEY,token:accessToken});
  if(!crmSession.ok)return json({error:crmSession.status===503?'Die CRM-Sitzung konnte nicht geprüft werden. Bitte erneut versuchen.':'Bitte das CRM entsperren oder erneut anmelden.'},crmSession.status);
  return { client, profile };
}

async function recordStaffAction(
  client: ReturnType<typeof createClient>,
  input: {
    actorId: string;
    eventType: string;
    eventLabel: string;
    subjectType: "staff_access" | "customer_account";
    subjectId?: string | null;
    customerId?: string | null;
    changedFields?: string[];
  },
) {
  try {
    const auditClient = client as unknown as {
      rpc(name: string, parameters: Record<string, unknown>): PromiseLike<unknown>;
    };
    await auditClient.rpc("la_record_staff_action_v35", {
      p_actor_id: input.actorId,
      p_event_type: input.eventType,
      p_event_label: input.eventLabel,
      p_subject_type: input.subjectType,
      p_subject_id: input.subjectId ?? null,
      p_customer_id: input.customerId ?? null,
      p_changed_fields: input.changedFields ?? [],
      p_details: null,
    });
  } catch {
    // Die Benutzerverwaltung bleibt auch vor Ausführung des additiven V35-Queries nutzbar.
  }
}

export async function adminApi(request: Request, env: Env, url: URL, mailer: Mailer): Promise<Response | null> {
  if (!url.pathname.startsWith("/api/admin/users")) return null;
  if (request.method === "OPTIONS") return new Response(null, { status: 204 });

  const authorization = await requireStaff(request, env);
  if (authorization instanceof Response) return authorization;
  const { client, profile } = authorization;

  if (url.pathname === "/api/admin/users/update-staff" && request.method === "POST") {
    if (profile.role !== "admin") return json({error:"Nur Administratoren dürfen Mitarbeiter bearbeiten."},403);
    const body=await requestObject(request);
    const email=textField(body,"email").toLowerCase();
    const operationId=textField(body,"operationId");
    const changes=body.changes as Record<string,unknown>|undefined;
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(operationId)
      || !changes || Array.isArray(changes) || typeof changes.email!=="string"
      || !body.expected || typeof body.expected!=="object" || Array.isArray(body.expected)
      || (changes.email.trim().toLowerCase()!==email && body.emailConfirmed!==true))
      return json({error:"Bitte die Angaben und die neue E-Mail-Adresse bestätigen."},400);
    const prepared=await client.rpc("la_prepare_staff_edit_v55",{p_actor:profile.id,p_operation:operationId,p_email:email,p_expected:body.expected,p_changes:changes});
    if (prepared.error) {
      const code=prepared.error.message;
      const messages:Record<string,string>={
        staff_edit_stale:"Der Eintrag wurde zwischenzeitlich geändert. Bitte schließen, die Liste neu laden und erneut bearbeiten.",
        staff_edit_protected:"E-Mail, Rolle und Zugriff des Hauptadministrators oder des eigenen Zugangs sind geschützt.",
        staff_edit_email_taken:"Diese E-Mail-Adresse wird bereits von einem anderen Zugang verwendet.",
        staff_edit_busy:"Für diesen Mitarbeiter läuft bereits eine Änderung. Bitte die Liste neu laden oder nach zehn Minuten erneut versuchen.",
        staff_edit_expired:"Die Bearbeitung ist abgelaufen. Bitte schließen, die Liste neu laden und erneut bearbeiten.",
        staff_edit_forbidden:"Keine Administratorberechtigung mehr vorhanden.",
        staff_edit_invalid:"Bitte Name, E-Mail-Adresse, Rolle und Mobilnummer prüfen.",
        staff_edit_customer:"Ein Kundenzugang kann hier nicht in einen Mitarbeiter umgewandelt werden.",
        staff_edit_identity_mismatch:"Anmeldekonto und Mitarbeiterprofil stimmen nicht überein. Die Änderung wurde gestoppt.",
        staff_edit_last_admin:"Der letzte aktive Administrator darf nicht gesperrt oder herabgestuft werden.",
        staff_edit_operation_conflict:"Dieser Vorgang gehört zu anderen Angaben. Bitte die Bearbeitung neu öffnen.",
      };
      return json({error:messages[code]||"Die Mitarbeiterdaten konnten nicht gespeichert werden. Bitte die Liste neu laden und prüfen."},409);
    }
    if (prepared.data?.status==="completed") return json({ok:true});
    if (prepared.data?.status!=="pending" || !prepared.data.target_id) return json({error:"Die Änderung konnte nicht vorbereitet werden."},502);
    // Native Auth preserves the stable user identity. Its email trigger applies
    // the exact prepared staff edit and journal in the same DB transaction.
    try { await client.auth.admin.updateUserById(prepared.data.target_id,{email:prepared.data.new_email,email_confirm:true}); } catch { /* Resolve uncertain response by operation status. */ }
    const status=await client.rpc("la_staff_edit_status_v55",{p_actor:profile.id,p_operation:operationId});
    if (!status.error && status.data?.status==="completed") return json({ok:true});
    return json({error:"Die E-Mail-Änderung konnte nicht bestätigt werden. Bitte zuerst die Mitarbeiterliste prüfen. Bei unveränderten Angaben kannst du denselben Vorgang erneut speichern."},502);
  }

  if (url.pathname === "/api/admin/users/invite" && request.method === "POST") {
    const body = await requestObject(request);
    const email = textField(body, "email").toLowerCase();
    const fullName = textField(body, "fullName");
    const phone = textField(body, "phone");
    const advisorEmail = textField(body, "advisorEmail").toLowerCase();
    const role = body.role ?? "customer";
    if (!/^\S+@\S+\.\S+$/.test(email) || fullName.length < 2 || typeof role !== "string" || !["customer", "admin", "backoffice", "advisor"].includes(role)) {
      return json({ error: "Bitte Name und eine gültige E-Mail-Adresse angeben." }, 400);
    }
    if (role !== "customer" && profile.role !== "admin") {
      return json({ error: "Nur Administratoren dürfen Mitarbeiterzugänge verwalten." }, 403);
    }
    if (advisorEmail && (role !== "customer" || !/^\S+@\S+\.\S+$/.test(advisorEmail))) {
      return json({ error: "Die ausgewählte Beraterzuordnung ist ungültig." }, 400);
    }

    if (advisorEmail) {
      const { data: advisor, error: advisorError } = await client
        .from("staff_access")
        .select("email")
        .eq("email", advisorEmail)
        .eq("is_active", true)
        .eq("is_customer_advisor", true)
        .maybeSingle();
      if (advisorError || !advisor) {
        return json({ error: "Der ausgewählte Berater ist nicht mehr verfügbar." }, 400);
      }
    }

    if (!mailer.configured()) return json({error:"Der E-Mail-Versand ist noch nicht eingerichtet."},503);
    // A customer invitation must never modify or re-invite a staff account.
    const [existingProfile,existingStaff]=await Promise.all([
      client.from('profiles').select('id,role,is_active').eq('email',email).maybeSingle(),
      client.from('staff_access').select('email,role').eq('email',email).maybeSingle(),
    ]);
    if(existingProfile.error||existingStaff.error)return json({error:'Der bestehende Zugang konnte nicht geprüft werden.'},502);
    if(role==='customer'&&(existingStaff.data||existingProfile.data&&existingProfile.data.role!=='customer'))return json({error:'Diese Adresse gehört zu einem Mitarbeiterzugang.'},403);
    if(role==='customer'&&existingProfile.data)return json({error:'Für diese Adresse besteht bereits ein Kundenkonto. Bitte wähle den Kunden aus und nutze „Zugangslink senden“.'},409);
    if(!await claimAuthMail(client,profile.id,email))return json({error:'Bitte mindestens eine Minute warten. Maximal 20 Zugangs-E-Mails pro Stunde und Mitarbeiter.'},429);

    if (role !== "customer") {
      if (email === "info@loewenass.de" && role !== "admin") {
        return json({ error: "Der LöwenAss-Hauptadmin kann nicht auf eine andere Rolle geändert werden." }, 400);
      }
      const { error: staffError } = await client.from("staff_access").upsert({
        email,
        full_name: fullName,
        role,
        is_active: true,
      }, { onConflict: "email" });
      if (staffError) {
        return json({ error: "Die Mitarbeiterrolle konnte nicht gespeichert werden." }, 502);
      }
      await recordStaffAction(client, {
        actorId: profile.id,
        eventType: "staff_access_saved",
        eventLabel: `Mitarbeiterzugang gespeichert: ${fullName}`,
        subjectType: "staff_access",
        subjectId: email,
        changedFields: ["email", "full_name", "role", "is_active"],
      });
    }

    const { data, error } = await sendAuthLink(client,mailer,{
      type:'invite',email,data:{full_name:fullName,phone:phone||null},audience:role==='customer'?'customer':'partner',
    });
    if (error) {
      const duplicate = /already|registered|exists/i.test(error.message);
      if (duplicate && role !== "customer") {
        await recordStaffAction(client, {
          actorId: profile.id,
          eventType: "staff_existing_account_assigned",
          eventLabel: `Vorhandener Zugang als Mitarbeiter zugeordnet: ${fullName}`,
          subjectType: "staff_access",
          subjectId: email,
          changedFields: ["role", "is_active"],
        });
        return json({ ok: true, warning: "Der vorhandene Zugang wurde der gewählten Mitarbeiterrolle zugeordnet." });
      }
      return json({ error: duplicate ? "Für diese E-Mail-Adresse besteht bereits ein Zugang." : "Der Zugang wurde möglicherweise angelegt, aber der Mailversand nicht bestätigt. Bitte den Kundenstatus prüfen und den Zugangslink gezielt erneut anfordern." }, duplicate ? 409 : 502);
    }
    if (advisorEmail && data.user?.id) {
      const { error: assignmentError } = await client.from("la_customer_advisors_v28").upsert({
        customer_id: data.user.id,
        advisor_email: advisorEmail,
        updated_by: profile.id,
      }, { onConflict: "customer_id" });
      if (assignmentError) {
        return json({
          ok: true,
          warning: "Die Einladung wurde versendet. Die Beraterzuordnung muss anschließend in der Kundenverwaltung gespeichert werden.",
          userId: data.user.id,
        });
      }
    }
    await recordStaffAction(client, {
      actorId: profile.id,
      eventType: role === "customer" ? "customer_invited" : "staff_invited",
      eventLabel: role === "customer" ? `Kundenzugang eingeladen: ${fullName}` : `Mitarbeiterzugang eingeladen: ${fullName}`,
      subjectType: role === "customer" ? "customer_account" : "staff_access",
      subjectId: data.user?.id ?? email,
      customerId: role === "customer" ? data.user?.id ?? null : null,
      changedFields: role === "customer" ? ["email", "full_name", "phone", "advisor_email"] : ["email", "full_name", "role"],
    });
    return json({ ok: true, userId: data.user?.id });
  }

  if (url.pathname === "/api/admin/users/status" && request.method === "POST") {
    const body = await requestObject(request);
    const userId = textField(body, "userId");
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(userId)) {
      return json({ error: "Der ausgewählte Kundenzugang ist ungültig." }, 400);
    }

    const { data, error } = await client.auth.admin.getUserById(userId);
    if (error || !data.user) {
      const missing = /not found|does not exist/i.test(error?.message ?? "");
      if (missing) {
        return json({ ok: true, status: { exists: false, emailConfirmed: false, invitedAt: null, lastSignInAt: null, createdAt: null } });
      }
      return json({ error: "Der Aktivierungsstatus konnte nicht geprüft werden." }, 502);
    }

    return json({
      ok: true,
      status: {
        exists: true,
        emailConfirmed: Boolean(data.user.email_confirmed_at),
        invitedAt: data.user.invited_at ?? null,
        lastSignInAt: data.user.last_sign_in_at ?? null,
        createdAt: data.user.created_at ?? null,
      },
    });
  }

  if (url.pathname === "/api/admin/users/send-access-link" && request.method === "POST") {
    const body = await requestObject(request);
    const email = textField(body, "email").toLowerCase();
    if (!/^\S+@\S+\.\S+$/.test(email)) return json({ error: "Bitte einen gültigen Zugang auswählen." }, 400);

    const [profileResult, staffResult] = await Promise.all([
      client.from("profiles").select("id,role,is_active").eq("email", email).maybeSingle(),
      client.from("staff_access").select("email").eq("email", email).maybeSingle(),
    ]);
    if (profileResult.error || staffResult.error) return json({ error: "Der Zugang konnte nicht geprüft werden." }, 502);
    if (!profileResult.data && !staffResult.data) return json({ error: "Dieser Zugang wurde nicht gefunden." }, 404);
    if (profile.role !== "admin" && (staffResult.data || profileResult.data?.role !== "customer")) {
      return json({ error: "Nur Administratoren dürfen Mitarbeiterzugänge verwalten." }, 403);
    }

    if(profileResult.data?.is_active===false)return json({error:'Dieser Zugang ist deaktiviert. Bitte zuerst den Kontostatus klären.'},409);
    if(!mailer.configured())return json({error:'Der E-Mail-Versand ist noch nicht eingerichtet.'},503);
    if(!await claimAuthMail(client,profile.id,email))return json({error:'Bitte mindestens eine Minute warten. Maximal 20 Zugangs-E-Mails pro Stunde und Mitarbeiter.'},429);
    const { error } = await sendAuthLink(client,mailer,{type:'recovery',email});
    if(error)return json({error:'Der Zugangslink wurde nicht als versendet bestätigt. Bitte den Versandstatus prüfen.'},502);
    await recordStaffAction(client, {
      actorId: profile.id,
      eventType: "access_link_sent",
      eventLabel: `Neuen Zugangslink versendet: ${email}`,
      subjectType: profileResult.data ? "customer_account" : "staff_access",
      subjectId: profileResult.data?.id ?? email,
      customerId: profileResult.data?.id ?? null,
    });
    return json({ ok: true });
  }

  if (url.pathname === "/api/admin/users/delete-staff" && request.method === "POST") {
    if (profile.role !== "admin") return json({ error: "Nur Administratoren dürfen Mitarbeiterzugänge verwalten." }, 403);
    const body = await requestObject(request);
    const email = textField(body, "email").toLowerCase();
    if (!/^\S+@\S+\.\S+$/.test(email)) return json({ error: "Bitte einen gültigen Mitarbeiterzugang auswählen." }, 400);
    if (body.confirmation !== "LÖSCHEN") return json({ error: "Die Sicherheitsbestätigung fehlt." }, 400);
    if (email === "info@loewenass.de") return json({ error: "Der LöwenAss-Hauptadmin kann nicht gelöscht werden." }, 400);

    const { data: targetProfile, error: profileLookupError } = await client
      .from("profiles")
      .select("id,email,role")
      .eq("email", email)
      .maybeSingle();
    if (profileLookupError) return json({ error: "Der Mitarbeiterzugang konnte nicht geprüft werden." }, 502);
    if (targetProfile?.id === profile.id) return json({ error: "Der aktuell angemeldete Zugang kann nicht selbst gelöscht werden." }, 400);
    if (targetProfile?.role === "customer") return json({ error: "Kundenkonten müssen über den vorgesehenen Löschprozess bearbeitet werden." }, 400);

    const { data: deletedAccess, error: accessError } = await client
      .from("staff_access")
      .delete()
      .eq("email", email)
      .select("email")
      .maybeSingle();
    if (accessError) return json({ error: "Die Mitarbeiterrolle konnte nicht entfernt werden." }, 502);
    if (!deletedAccess && !targetProfile) return json({ error: "Dieser Mitarbeiterzugang wurde nicht gefunden." }, 404);

    if (targetProfile?.id) {
      const { error: authDeleteError } = await client.auth.admin.deleteUser(targetProfile.id);
      if (authDeleteError) {
        await recordStaffAction(client, {
          actorId: profile.id,
          eventType: "staff_role_removed",
          eventLabel: `Mitarbeiterrolle entfernt: ${email}`,
          subjectType: "staff_access",
          subjectId: email,
          changedFields: ["role", "is_active"],
        });
        return json({ ok: true, warning: "Die Verwaltungsrolle wurde entfernt. Das verbliebene Authentifizierungskonto muss noch in Supabase Authentication gelöscht werden." });
      }
    }

    await recordStaffAction(client, {
      actorId: profile.id,
      eventType: "staff_account_deleted",
      eventLabel: `Mitarbeiterzugang vollständig gelöscht: ${email}`,
      subjectType: "staff_access",
      subjectId: email,
      changedFields: ["role", "is_active", "auth_account"],
    });

    return json({ ok: true });
  }

  return json({ error: "Unbekannte Benutzeraktion." }, 404);
}

