import type { EmailOtpType, Session, SupabaseClient } from "@supabase/supabase-js";

type AuthLinkResult = {
  session: Session | null;
  previousSession: Session | null;
  linkPresent: boolean;
  error: string | null;
  emailChange?: boolean;
  pendingEmailChange?: boolean;
};

const allowedOtpTypes: EmailOtpType[] = [
  "signup",
  "invite",
  "recovery",
  "email_change",
  "email",
  "magiclink",
];

/**
 * Completes every link format Supabase can send (code, token hash or implicit
 * access token). This keeps confirmation, invitation and password-reset links
 * working even when Supabase changes the selected auth flow.
 */
export async function completeSupabaseAuthLink(client: SupabaseClient): Promise<AuthLinkResult> {
  const url = new URL(window.location.href);
  const { data: storedSessionData } = await client.auth.getSession();
  const previousSession = storedSessionData.session;
  const hash = new URLSearchParams(url.hash.replace(/^#/, ""));
  const type = (hash.get("type") ?? url.searchParams.get("type")) as EmailOtpType | null;
  const reportedError = url.searchParams.get("error_description") ?? url.searchParams.get("error") ?? hash.get("error_description") ?? hash.get("error");
  if (reportedError) return { session: null, previousSession, linkPresent: true, error: reportedError };

  // The first link of secure double confirmation deliberately has no session.
  // URL text is only a hint to show further steps, never proof of completion.
  const providerMessage = url.searchParams.get("message") ?? hash.get("message");
  if (providerMessage === "Confirmation link accepted. Please proceed to confirm link sent to the other email") {
    clearAuthParameters(url);
    return { session: null, previousSession, linkPresent: true, error: null, emailChange: true, pendingEmailChange: true };
  }
  const code = url.searchParams.get("code");
  if (code) {
    const { data, error } = await client.auth.exchangeCodeForSession(code);
    if (!error && data.session) {
      clearAuthParameters(url);
      return { session: data.session, previousSession, linkPresent: true, error: null, emailChange: type === "email_change" };
    }
    return { session: null, previousSession, linkPresent: true, error: error?.message ?? "invalid_or_expired_link" };
  }

  const tokenHash = hash.get("token_hash") ?? url.searchParams.get("token_hash");
  if (tokenHash && type && allowedOtpTypes.includes(type)) {
    const { data, error } = await client.auth.verifyOtp({ token_hash: tokenHash, type });
    if (!error && !data.session && type === "email_change") {
      clearAuthParameters(url);
      return { session: null, previousSession, linkPresent: true, error: null, emailChange: true, pendingEmailChange: true };
    }
    if (!error && data.session) {
      clearAuthParameters(url);
      return { session: data.session, previousSession, linkPresent: true, error: null, emailChange: type === "email_change" };
    }
    return { session: null, previousSession, linkPresent: true, error: error?.message ?? "invalid_or_expired_link" };
  }

  const accessToken = hash.get("access_token");
  const refreshToken = hash.get("refresh_token");
  if (accessToken && refreshToken) {
    const { data, error } = await client.auth.setSession({
      access_token: accessToken,
      refresh_token: refreshToken,
    });
    if (!error && data.session) {
      clearAuthParameters(url);
      return { session: data.session, previousSession, linkPresent: true, error: null, emailChange: type === "email_change" };
    }
    return { session: null, previousSession, linkPresent: true, error: error?.message ?? "invalid_or_expired_link" };
  }

  // Eine bereits vorhandene Sitzung ist kein Beleg dafür, dass der aufgerufene
  // E-Mail-Link gültig war. Ohne Linkparameter wird deshalb nie Erfolg gemeldet.
  return { session: null, previousSession, linkPresent: false, error: "missing_auth_link" };
}

function clearAuthParameters(url: URL) {
  window.history.replaceState({}, document.title, url.pathname);
}
