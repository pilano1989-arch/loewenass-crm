"use client";

import { useEffect, useState } from "react";

import { getSupabaseClient } from "./supabase";

export type AssignedAdvisor = {
  full_name: string;
  email: string;
  mobile: string | null;
  photo?: string | null;
};

export function useAssignedAdvisor() {
  const [advisor, setAdvisor] = useState<AssignedAdvisor | null>(null);
  const [loading, setLoading] = useState(true);
  const [unavailable, setUnavailable] = useState(false);

  useEffect(() => {
    let active = true;

    getSupabaseClient()
      .then((client) => client.rpc('la_advisor_contact_v123',{p_action:'customer_contact'}))
      .then(({ data, error }) => {
        if (!active) return;
        if (error) {
          setUnavailable(true);
          return;
        }
        const first = Array.isArray(data) ? data[0] : data;
        setAdvisor(first ? first as AssignedAdvisor : null);
      })
      .catch(() => {
        if (active) setUnavailable(true);
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, []);

  return { advisor, loading, unavailable };
}
