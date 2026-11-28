"use client";

import { useState } from "react";
import { Copy, Download, LoaderCircle, RefreshCw } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { fundRepairSqlPath, inspectFundCatalog, type CatalogFund } from "./fund-catalog";

export function FundCatalogNotice({ funds, allocatedFundIds, onRefresh }: { funds: CatalogFund[]; allocatedFundIds: string[]; onRefresh: () => void }) {
  const [copying, setCopying] = useState(false);
  const catalog = inspectFundCatalog(funds, allocatedFundIds);

  const copySql = async () => {
    setCopying(true);
    try {
      const response = await fetch(fundRepairSqlPath, { cache: "no-store" });
      if (!response.ok) throw new Error("download failed");
      const sql = await response.text();
      if (!sql.startsWith("-- LoewenAss V38:") || !sql.includes("loewenass_v38_fondsbestand_erfolgreich")) throw new Error("invalid file");
      await navigator.clipboard.writeText(sql);
      toast.success("Korrektur-SQL kopiert. Jetzt in Supabase als neue Query mit Rolle postgres ausführen.");
    } catch {
      toast.error("Kopieren nicht möglich. Bitte stattdessen die Korrektur-SQL herunterladen.");
    } finally {
      setCopying(false);
    }
  };

  if (catalog.ready) return <div role="status" className="mb-5 rounded-xl border border-[#c2d2e6] bg-[#eef3f9] px-5 py-4 text-sm text-[#2c4b73]"><strong>Fondszuordnung vollständig.</strong> Die vier vereinbarten Anteilsklassen und ihre Währungen sind in der Datenbank hinterlegt. Vorhandene EUR-Kurse und die Bewertung bleiben separat zu prüfen.</div>;

  return <section aria-label="Fondszuordnung korrigieren" className="mb-5 rounded-xl border border-[#f0d4a3] bg-[#fff8e9] p-5 text-sm leading-6 text-[#7c5a1c]">
    <h3 className="text-base font-bold">Fondszuordnung korrigieren</h3>
    <p className="mt-1">Fondsangaben prüfen, um Monatswerte zu speichern.</p>
    <div className="my-4 grid gap-3 sm:grid-cols-2">
      {catalog.rows.map(({ expected, actual, legacy, ready }) => (
        <div key={expected.isin} className="min-w-0 rounded-lg border border-[#ead7b5] bg-white/70 p-3">
          <p className="font-bold">{expected.short_name} · {ready ? "Passend" : "Korrektur offen"}</p>
          <p>Vereinbart: {expected.isin} · {expected.share_class} · {expected.currency}</p>
          <p className="mt-1">Gespeichert: {actual ? `${actual.isin} · ${actual.share_class} · ${actual.currency}${actual.is_active === false ? " (inaktiv)" : ""}` : "Ziel-Anteilsklasse fehlt"}</p>
          {legacy && <p>Frühere Klasse: {legacy.isin} · {legacy.share_class}{legacy.is_active === false ? " (inaktiv)" : " (noch aktiv)"}</p>}
          <a className="mt-1 inline-block underline underline-offset-2" href={expected.source} target="_blank" rel="noopener noreferrer">Anbieterquelle</a>
        </div>
      ))}
    </div>
    {(catalog.unknownActive.length > 0 || catalog.unknownAllocations.length > 0) && <p className="mb-3">Abweichende Fondszuordnungen zuerst klären.</p>}
    <p>Einrichtung durch Administration erforderlich.</p>
    <div className="mt-4 flex flex-col gap-2 sm:flex-row sm:flex-wrap">
      <Button onClick={() => void copySql()} disabled={copying}>{copying ? <LoaderCircle className="animate-spin" /> : <Copy />}Korrektur-SQL kopieren</Button>
      <Button variant="outline" asChild><a href={fundRepairSqlPath} download="LoewenAss_V38_Fondsbestand_Korrektur.sql"><Download />SQL herunterladen</a></Button>
      <Button variant="outline" onClick={onRefresh}><RefreshCw />Erneut prüfen</Button>
    </div>
    <p className="mt-3">Bei Konflikten erfolgt keine Änderung.</p>
  </section>;
}
