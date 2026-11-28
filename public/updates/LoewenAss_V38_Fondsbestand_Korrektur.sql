-- LoewenAss V38: gezielte Fonds-Korrektur, KEIN Neuaufbau.
-- Als NEUE Query im bestehenden Supabase-Projekt ausfuehren, Rolle postgres.
-- Den GESAMTEN Inhalt ausfuehren. Alte Queries/Tabellen NICHT loeschen.
-- Keine Aenderung an profiles, Authentication, Rollen, Storage oder Rechten.
-- Alte Fondszeilen und saemtliche Kurse/Snapshots bleiben erhalten.
-- Es werden keine Kurse zwischen verschiedenen ISINs kopiert/umgerechnet.
-- Bei mehrdeutigen oder bereits bewerteten Zuordnungen: atomarer Abbruch.
-- Wiederholbar: bereits korrigierte Daten bleiben unveraendert.

begin;
set local lock_timeout = '5s';
set local statement_timeout = '30s';

do $loewenass_v38$
declare
  item record;
  old_id uuid;
  target_id uuid;
  missing_tables text;
begin
  if current_user <> 'postgres' then
    raise exception 'V38: Im SQL-Editor die Ausfuehrungsrolle postgres auswaehlen und die gesamte Query erneut ausfuehren. Keine Rechte vergeben oder Tabellen loeschen.';
  end if;

  select string_agg(table_name, ', ') into missing_tables
  from (values ('public.investment_funds'), ('public.investment_allocations'),
               ('public.fund_values'), ('public.investment_snapshots')) required(table_name)
  where to_regclass(table_name) is null;
  if missing_tables is not null then
    raise exception 'V38: Vorhandene Investment-Grundlage unvollstaendig: %. Keine Aenderung durchgefuehrt.', missing_tables;
  end if;

  -- Kurze exklusive Sperre auch gegen Leser: ein paralleler Monatsabschluss
  -- darf nicht mit alter Aufteilung rechnen und erst nach der Korrektur schreiben.
  -- Bereits laufende Lese-/Schreibtransaktionen muessen zuerst beendet sein.
  lock table public.investment_funds, public.investment_allocations,
    public.fund_values, public.investment_snapshots in access exclusive mode;

  if exists (
    select 1 from public.investment_funds where is_active
    and isin not in ('LU1642889601','LU1960219571','LU0368236583',
                     'LU0099574567','LU0122379950','LU0172157280','IE00BGV5VN51')
  ) then
    raise exception 'V38: Weitere aktive Fonds gefunden. Die Korrektur wurde ohne Aenderung gestoppt, damit keine unbekannten Fonds deaktiviert werden.';
  end if;

  for item in select * from (values
    ('LU1642889601'::text, 'LU0099574567'::text, 'Global Technology'::text),
    ('LU1960219571'::text, 'LU0122379950'::text, 'Healthscience'::text),
    ('LU0368236583'::text, 'LU0172157280'::text, 'World Mining'::text)
  ) mapping(old_isin, target_isin, label)
  loop
    select id into old_id from public.investment_funds where isin = item.old_isin;
    select id into target_id from public.investment_funds where isin = item.target_isin;

    if old_id is not null and target_id is not null and exists (
      select 1 from public.investment_allocations old_allocation
      join public.investment_allocations target_allocation
        on target_allocation.investment_id = old_allocation.investment_id
      where old_allocation.fund_id = old_id and target_allocation.fund_id = target_id
    ) then
      raise exception 'V38: % ist in mindestens einem Investment mit alter UND neuer Anteilsklasse zugeordnet. Keine Zusammenlegung oder Aenderung durchgefuehrt; Aufteilung zuerst einzeln pruefen.', item.label;
    end if;

    if old_id is not null and exists (
      select 1 from public.investment_allocations a
      where a.fund_id = old_id and (
        exists (select 1 from public.fund_values v where v.fund_id = old_id)
        or exists (select 1 from public.investment_snapshots s
          where s.investment_id = a.investment_id
          and (s.note is null or s.note <> 'Startwert'))
      )
    ) then
      raise exception 'V38: % hat bereits bewertete Kunden-Zuordnungen. Keine Aenderung durchgefuehrt. Bestehende Kurse/Verlaeufe muessen vor einer Umstellung einzeln geprueft werden.', item.label;
    end if;
  end loop;

  -- Existierende Ziel-IDs bleiben bestehen; fehlende Zielklassen werden ergaenzt.
  -- Healthscience LU0122379950 ist A2 USD (nicht A2 EUR).
  -- Der Xtrackers-Fonds hat USD als Fondswahrung; EUR-Handel ist davon getrennt.
  insert into public.investment_funds as existing
    (name, short_name, isin, provider, share_class, currency, sort_order, is_active)
  values
    ('Fidelity Funds – Global Technology Fund', 'Global Technology', 'LU0099574567', 'Fidelity International', 'A (EUR)', 'EUR', 10, true),
    ('BGF World Healthscience Fund', 'Healthscience', 'LU0122379950', 'BlackRock', 'A2 USD', 'USD', 20, true),
    ('BGF World Mining Fund', 'World Mining', 'LU0172157280', 'BlackRock', 'A2 EUR', 'EUR', 30, true),
    ('Xtrackers Artificial Intelligence & Big Data UCITS ETF', 'Artificial Intelligence', 'IE00BGV5VN51', 'DWS / Xtrackers', '1C', 'USD', 40, true)
  on conflict (isin) do update set
    name = excluded.name, short_name = excluded.short_name, provider = excluded.provider,
    share_class = excluded.share_class, currency = excluded.currency,
    sort_order = excluded.sort_order, is_active = true, updated_at = now()
  where (existing.name, existing.short_name, existing.provider, existing.share_class,
         existing.currency, existing.sort_order, existing.is_active)
    is distinct from
        (excluded.name, excluded.short_name, excluded.provider, excluded.share_class,
         excluded.currency, excluded.sort_order, true);

  -- Nur ungeprueft angelegte Pilot-Zuordnungen ohne Bewertungsverlauf korrigieren.
  -- Investment, Gewichtung und Startwert bleiben unveraendert.
  for item in select * from (values
    ('LU1642889601'::text, 'LU0099574567'::text),
    ('LU1960219571'::text, 'LU0122379950'::text),
    ('LU0368236583'::text, 'LU0172157280'::text)
  ) mapping(old_isin, target_isin)
  loop
    select id into old_id from public.investment_funds where isin = item.old_isin;
    select id into target_id from public.investment_funds where isin = item.target_isin;
    if old_id is not null then
      update public.investment_allocations
      set fund_id = target_id, updated_at = now()
      where fund_id = old_id;
      update public.investment_funds set is_active = false, updated_at = now()
      where id = old_id and is_active;
    end if;
  end loop;

  if (select count(*) from public.investment_funds where is_active
      and isin in ('LU0099574567','LU0122379950','LU0172157280','IE00BGV5VN51')) <> 4
    or exists (
      select 1 from public.investment_allocations a
      join public.investment_funds f on f.id = a.fund_id
      where f.isin in ('LU1642889601','LU1960219571','LU0368236583')
    ) then
    raise exception 'V38: Abschlusspruefung fehlgeschlagen. Alle Aenderungen werden zurueckgerollt.';
  end if;
end;
$loewenass_v38$;

commit;

-- Vier Ergebniszeilen: genau diese ISINs und Waehrungen kontrollieren.
select 'loewenass_v38_fondsbestand_erfolgreich' as result,
  f.short_name as fonds, f.isin, f.share_class as anteilsklasse, f.currency as waehrung,
  (select count(*) from public.fund_values v where v.fund_id = f.id) as vorhandene_monatswerte
from public.investment_funds f
where f.is_active and f.isin in ('LU0099574567','LU0122379950','LU0172157280','IE00BGV5VN51')
order by f.sort_order;
