import initialHistory from "../data/fund-history.json";
import type { FundHistory } from "../app/fund-history";
import { validHistory } from "../app/fund-history";
import { fetchFundHistory, historySources, type HistoryIsin } from "./fund-history-source";

type HistoryCache = Pick<Cache, "match" | "put">;
const inFlight = new Map<string, Promise<Response>>();

export async function fundHistoryApi(request: Request, cache?: HistoryCache, fetchHistory = fetchFundHistory): Promise<Response> {
  const headers = { "cache-control": "no-store" };
  if (request.method !== "GET") return Response.json({ error: "Nur GET ist erlaubt." }, { status: 405, headers: { ...headers, allow: "GET" } });
  const url = new URL(request.url);
  const isin = url.searchParams.get("isin") ?? "";
  if (!Object.hasOwn(historySources, isin)) return Response.json({ error: "Unbekannter Fonds." }, { status: 400, headers });
  const cacheKey = new Request(`${url.origin}/api/fund-history?isin=${isin}&schema=42`);
  const cached = await cache?.match(cacheKey).catch(() => undefined);
  if (cached) return cached;
  const existing = inFlight.get(isin);
  if (existing) return (await existing).clone();
  const pending = (async () => {
    let history: FundHistory;
    try {
      history = await fetchHistory(isin as HistoryIsin);
    } catch {
      const fallback: unknown = (initialHistory as Record<string, unknown>)[isin];
      if (!validHistory(fallback, isin)) return Response.json({ error: "Der Fondsverlauf konnte nicht geladen werden." }, { status: 503, headers });
      history = { ...fallback, fallback: true };
    }
    const result = Response.json(history, { headers: { "cache-control": `public, max-age=${history.fallback ? 300 : 21_600}`, "x-content-type-options": "nosniff" } });
    await cache?.put(cacheKey, result.clone()).catch(() => undefined);
    return result;
  })();
  inFlight.set(isin, pending);
  try { return (await pending).clone(); }
  finally { inFlight.delete(isin); }
}
