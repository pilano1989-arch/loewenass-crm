import { getSupabaseClient } from "./supabase";

export async function adminRequest<T extends Record<string, unknown> = Record<string, never>>(path: string, body: Record<string, unknown>): Promise<{ ok: boolean; error?: string; warning?: string } & Partial<T>> {
  const client = await getSupabaseClient();
  const { data } = await client.auth.getSession();
  const token = data.session?.access_token;
  if (!token) return { ...({} as Partial<T>), ok: false, error: "Die Sitzung ist abgelaufen. Bitte erneut anmelden." };
  const response = await fetch(path, {
    method: "POST",
    headers: { "content-type": "application/json", authorization: `Bearer ${token}` },
    body: JSON.stringify(body),
  });
  const result = await response.json().catch(() => ({})) as Record<string, unknown>;
  return {
    ...result as Partial<T>,
    ok: response.ok,
    error: typeof result.error === "string" ? result.error : response.ok ? undefined : "Die Aktion konnte nicht abgeschlossen werden.",
    warning: typeof result.warning === "string" ? result.warning : undefined,
  };
}
