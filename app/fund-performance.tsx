"use client";

import { useEffect, useState } from "react";
import { ArrowDownRight, ArrowUpRight, ExternalLink, LoaderCircle, RefreshCw } from "lucide-react";
import { CartesianGrid, Line, LineChart, ReferenceLine, XAxis, YAxis } from "recharts";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { ChartContainer, ChartTooltip, ChartTooltipContent } from "@/components/ui/chart";
import { confirmedFunds } from "./fund-catalog";
import { berlinToday, fundPeriods, periodBounds, periodHistory, validHistory, type FundHistory, type FundPeriod } from "./fund-history";

const percent = new Intl.NumberFormat("de-DE", { minimumFractionDigits: 2, maximumFractionDigits: 2, signDisplay: "exceptZero" });
const date = (value: string) => new Intl.DateTimeFormat("de-DE", { timeZone: "UTC", day: "2-digit", month: "2-digit", year: "numeric" }).format(new Date(`${value}T12:00:00Z`));
const inception: Record<string, string> = { IE00BGV5VN51: "2019-01-29" };

export function FundPerformance() {
  return <section aria-label="Entwicklung der vier Fonds" className="space-y-5">
    <div className="px-1 py-2">
      <h2 className="text-2xl font-bold tracking-tight text-[#092e5d]">Deine Fonds im Zeitverlauf</h2>

    </div>
    {confirmedFunds.map((fund, index) => <FundPerformanceCard key={fund.isin} fund={fund} index={index} />)}
    <p className="px-1 text-sm leading-5 text-[#718195]">Fondsentwicklung vor Vertragskosten.</p>
  </section>;
}

function FundPerformanceCard({ fund, index }: { fund: typeof confirmedFunds[number]; index: number }) {
  const [period, setPeriod] = useState<FundPeriod>("year");
  const [history, setHistory] = useState<FundHistory | null>(null);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const [retry, setRetry] = useState(0);
  const [today, setToday] = useState(berlinToday);

  useEffect(() => {
    // Refresh the visible view after midnight, and after returning to the app.
    const update = () => { if (!document.hidden) setToday(berlinToday()); };
    const timer = window.setInterval(update, 60_000);
    document.addEventListener("visibilitychange", update);
    return () => { window.clearInterval(timer); document.removeEventListener("visibilitychange", update); };
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    const load = async () => {
      setLoading(true); setFailed(false);
      try {
        const response = await fetch(`/api/fund-history?isin=${fund.isin}`, { signal: controller.signal });
        if (!response.ok) throw new Error("history-unavailable");
        const data: unknown = await response.json();
        if (!validHistory(data, fund.isin)) throw new Error("invalid-history");
        if (!controller.signal.aborted) setHistory(data);
      } catch {
        if (!controller.signal.aborted) setFailed(true);
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    };
    void load();
    return () => controller.abort();
  }, [fund.isin, retry, today]);

  const selected = history ? periodHistory(history, period, today) : null;
  const positive = (selected?.change ?? 0) >= 0;
  const color = positive ? "#188b80" : "#b2464e";
  const TrendIcon = positive ? ArrowUpRight : ArrowDownRight;
  const sinceInception = inception[fund.isin] && inception[fund.isin] > periodBounds("ten-years", today).start;
  const latest = history?.points.at(-1)?.date;
  const stale = latest && Date.parse(`${today}T12:00:00Z`) - Date.parse(`${latest}T12:00:00Z`) > 5 * 86_400_000;
  const chartConfig = { change: { label: "Entwicklung", color } };

  return <Card className="overflow-hidden border-[#e3eaf0] shadow-[0_8px_28px_rgba(18,59,105,.05)]">
    <CardContent className="p-5 sm:p-7">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="flex min-w-0 items-start gap-3">
          <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-[#e9f3f5] text-sm font-bold text-[#173b64]">0{index + 1}</span>
          <div><h3 className="text-lg font-bold leading-6 text-[#092e5d]">{fund.name}</h3><p className="mt-1 text-xs leading-5 text-[#718195]">{fund.share_class} · {fund.currency} · {fund.isin}</p></div>
        </div>
        {selected?.available && <div className="ml-auto text-right" aria-live="polite">
          <p className="flex items-center justify-end gap-1 text-2xl font-bold tabular-nums" style={{ color }}><TrendIcon className="size-5" aria-hidden="true" />{percent.format(selected.change!)} %</p>
          <p className="mt-1 text-xs text-[#718195]">im gewählten Zeitraum</p>
        </div>}
      </div>

      {fund.isin === "LU0099574567" && <p className="mt-3 text-sm leading-5 text-[#557089]">Börsenkurs Stuttgart · ohne Wiederanlage von Ausschüttungen.</p>}

      <div role="group" aria-label={`Zeitraum für ${fund.short_name}`} className="mt-5 flex flex-wrap gap-2">
        {fundPeriods.map(item => <Button key={item.value} size="sm" variant={period === item.value ? "default" : "outline"} aria-pressed={period === item.value} onClick={() => setPeriod(item.value)} className={`h-auto min-h-9 whitespace-normal rounded-full px-3 py-2 text-xs ${period === item.value ? "bg-[#173b64] text-white" : "border-[#e3eaf0] text-[#557089]"}`}>
          {item.value === "ten-years" && sinceInception ? "Seit Auflegung" : item.label}
        </Button>)}
      </div>

      {loading && !history ? <div role="status" className="flex h-[240px] items-center justify-center gap-2 text-sm text-[#718195]"><LoaderCircle className="size-4 animate-spin" />Fondsverlauf wird geladen …</div>
        : selected?.available ? <>
          <ChartContainer config={chartConfig} className="mt-6 h-[240px] w-full aspect-auto sm:h-[270px]">
            <LineChart accessibilityLayer data={selected.points} margin={{ top: 12, right: 12, left: 0, bottom: 0 }}>
              <CartesianGrid vertical={false} strokeDasharray="3 5" stroke="#e8eef2" />
              <XAxis dataKey="time" type="number" domain={["dataMin", "dataMax"]} tickLine={false} axisLine={false} minTickGap={35} tickFormatter={value => new Intl.DateTimeFormat("de-DE", { timeZone: "UTC", ...(period === "five-years" || period === "ten-years" ? { month: "2-digit", year: "2-digit" } : { day: "2-digit", month: "2-digit" }) }).format(new Date(Number(value)))} />
              <YAxis tickLine={false} axisLine={false} width={58} tickFormatter={value => `${new Intl.NumberFormat("de-DE", { maximumFractionDigits: 1 }).format(Number(value))} %`} domain={["auto", "auto"]} />
              <ReferenceLine y={0} stroke="#b4c3ce" strokeDasharray="3 3" />
              <ChartTooltip content={<ChartTooltipContent labelFormatter={value => date(new Date(Number(value)).toISOString().slice(0, 10))} formatter={value => <span className="font-semibold tabular-nums" style={{ color }}>{percent.format(Number(value))} %</span>} />} />
              <Line type="linear" dataKey="change" stroke={color} strokeWidth={2.5} dot={false} activeDot={{ r: 4 }} isAnimationActive={false} />
            </LineChart>
          </ChartContainer>
          <div className="mt-3 flex flex-wrap justify-between gap-x-4 gap-y-2 text-xs text-[#718195]"><span>{date(selected.start!)} – {date(selected.end!)}</span><span>Datenstand: {date(latest!)}</span></div>
          {selected.limited && <p className="mt-2 text-sm text-[#718195]">{sinceInception ? `Verfügbar seit Auflegung am ${date(inception[fund.isin])}.` : `Verfügbarer Verlauf ab ${date(selected.start!)}.`}</p>}
          {selected.gap && <p className="mt-2 text-sm text-[#8b651e]">Kursreihe unvollständig.</p>}
        </> : <div role="status" className="mt-5 flex min-h-[150px] flex-col items-center justify-center gap-3 rounded-xl bg-[#f4f8fa] p-5 text-center text-sm text-[#718195]">
          <p>{history ? "Für diesen Zeitraum liegen noch nicht genügend veröffentlichte Daten vor." : "Der Fondsverlauf ist gerade nicht verfügbar."}</p>
          {!history && <Button size="sm" variant="outline" onClick={() => setRetry(value => value + 1)}><RefreshCw className="size-4" />Erneut laden</Button>}
        </div>}
      {(history?.fallback || stale || failed && history) && <p role="status" className="mt-3 text-xs leading-5 text-[#8b651e]">Die Aktualisierung ist derzeit verzögert. Du siehst den zuletzt verfügbaren Verlauf{latest ? ` mit Datenstand ${date(latest)}` : ""}.</p>}
      <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-[#edf1f4] pt-3 text-xs text-[#82909e]">
        <span>Tägliche {history?.basis === "exchange-price" ? "Schlusskurse" : "Fondsdaten"} · automatische Aktualisierung</span>
        <a href={history?.source ?? fund.source} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-[#557089] underline-offset-4 hover:underline">Quelle: {history?.sourceLabel ?? fund.provider}<ExternalLink className="size-3" aria-hidden="true" /></a>
      </div>
    </CardContent>
  </Card>;
}
