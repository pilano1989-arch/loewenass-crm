"use client";

import { createClient, type SupabaseClient } from "@supabase/supabase-js";

type PublicSupabaseConfig = {
  url: string;
  publishableKey: string;
};

let clientPromise: Promise<SupabaseClient> | null = null;

export function getSupabaseClient(): Promise<SupabaseClient> {
  if (!clientPromise) {
    clientPromise = fetch("/api/supabase-config", { cache: "no-store" })
      .then(async (response) => {
        if (!response.ok) throw new Error("Die sichere Verbindung ist derzeit nicht verfügbar.");
        return response.json() as Promise<PublicSupabaseConfig>;
      })
      .then(({ url, publishableKey }) => {
        if (!url || !publishableKey) throw new Error("Die App-Verbindung ist unvollständig eingerichtet.");

        return createClient(url, publishableKey, {
          auth: {
            storageKey: "loewenass-pilot-auth",
            persistSession: true,
            autoRefreshToken: true,
            // Bestätigungs-, Einladungs- und Wiederherstellungslinks werden
            // ausschließlich auf den dafür vorgesehenen Seiten verarbeitet.
            // So kann eine bereits gespeicherte Admin-Sitzung nicht mit dem
            // Kundenkonto aus einem Aktivierungslink verwechselt werden.
            detectSessionInUrl: false,
          },
        });
      });
  }

  return clientPromise;
}
