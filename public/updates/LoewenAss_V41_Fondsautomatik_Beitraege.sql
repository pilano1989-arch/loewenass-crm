-- LoewenAss V41: Monatsautomatik, Beitragsverlauf und persoenliche Zielbilder.
-- BESTEHENDES Projekt: als NEUE Query im SQL-Editor vollstaendig ausfuehren.
-- Rolle postgres. Keine alten Queries, Tabellen, Benutzer oder Dateien loeschen.
-- Voraussetzung: bereits vorhandene V39-Investment-Erweiterung.
-- Wiederholbar; vorhandene Guthaben und Abschluesse werden nicht zurueckgesetzt.
reset role;
begin;
set local lock_timeout='5s';
set local statement_timeout='60s';
do $$ begin
  if current_user<>'postgres' then raise exception 'V41: SQL-Editor mit Rolle postgres verwenden.'; end if;
  if to_regprocedure('public.la_investment_storage_v39()') is null then
    raise exception 'V41: Zuerst die vorhandene V39_Investment_Speicherung.sql ausfuehren. Keine Aenderung vorgenommen.';
  end if;
  if not exists(select 1 from pg_class where oid='public.investment_accounts'::regclass and relowner=(select oid from pg_roles where rolname=current_user)) then
    raise exception 'V41: Die Investmenttabelle gehoert nicht der aktuellen Datenbankrolle. Keine Aenderung vorgenommen.';
  end if;
end $$;

-- BEGIN HOSTED EXTENSIONS (Supabase: keine zusaetzlichen Konten oder API-Schluessel)
create extension if not exists pg_cron;
create extension if not exists pg_net;
-- END HOSTED EXTENSIONS

create table if not exists private.la_payment_bases_v41 (
  investment_id uuid primary key references public.investment_accounts(id) on delete cascade,
  effective_from date not null, end_date date not null,
  amount_cents bigint not null check(amount_cents between 0 and 1000000000000),
  payment_frequency text not null check(payment_frequency in ('monthly','quarterly','semiannual','annual','single')),
  one_off_cents bigint not null default 0 check(one_off_cents>=0),
  created_at timestamptz not null default now()
);
create table if not exists private.la_payment_changes_v41 (
  id uuid primary key, investment_id uuid not null references public.investment_accounts(id) on delete cascade,
  effective_from date not null, amount_cents bigint not null check(amount_cents between 0 and 1000000000000),
  payment_frequency text not null check(payment_frequency in ('monthly','quarterly','semiannual','annual','single')),
  created_by uuid, created_at timestamptz not null default now(), unique(investment_id,effective_from)
);
create table if not exists private.la_fund_batches_v41 (
  month_end date primary key, manifest jsonb not null, result jsonb not null,
  created_at timestamptz not null default now()
);
create table if not exists private.la_investment_closures_v41 (
  investment_id uuid not null references public.investment_accounts(id) on delete cascade,
  month_end date not null, contributions_cents bigint not null, before_value_cents bigint not null,
  after_value_cents bigint not null, costs_cents bigint not null, source_month date not null,
  created_at timestamptz not null default now(), primary key(investment_id,month_end)
);
create table if not exists private.la_fund_job_v41 (
  id boolean primary key default true check(id), first_month date not null,
  request_id bigint, requested_at timestamptz, last_completed_month date,
  state text not null default 'waiting', message text, processed integer not null default 0,
  skipped integer not null default 0, updated_at timestamptz not null default now()
);
insert into private.la_fund_job_v41(id,first_month,message)
values(true,'2026-09-01'::date,'Erster geplanter Monatsabschluss: September 2026. Wartet auf gepruefte Monatskurse.') on conflict(id) do nothing;
revoke all on private.la_payment_bases_v41,private.la_payment_changes_v41,private.la_fund_batches_v41,private.la_investment_closures_v41,private.la_fund_job_v41 from public,anon,authenticated;

create or replace function private.la_capture_payment_base_v41(p_id uuid)
returns void language plpgsql security definer set search_path='' as $$
declare a public.investment_accounts; c public.contracts; f text; amount bigint;
begin
  if exists(select 1 from private.la_payment_bases_v41 where investment_id=p_id) then return; end if;
  select * into a from public.investment_accounts where id=p_id;
  select * into c from public.contracts where id=a.contract_id;
  f:=coalesce(a.product_details->>'planned_payment_frequency',c.payment_frequency,'monthly');
  amount:=coalesce(nullif(a.product_details->>'planned_payment_cents','')::bigint,c.contribution_cents,a.monthly_contribution_cents);
  if a.contract_start_date is null or a.planned_payout_date is null or a.planned_payout_date<=a.contract_start_date
    or a.planned_payout_date>a.contract_start_date+interval '120 years' or amount is null
    or f not in ('monthly','quarterly','semiannual','annual','single') then return; end if;
  insert into private.la_payment_bases_v41(investment_id,effective_from,end_date,amount_cents,payment_frequency,one_off_cents)
  values(p_id,a.contract_start_date,a.planned_payout_date,amount,f,coalesce(nullif(a.product_details->>'planned_one_off_cents','')::bigint,0)) on conflict do nothing;
end $$;
-- Kalendergenaue Faelligkeiten. Jeder neue Abschnitt beginnt am Gültig-ab-Datum.
create or replace function private.la_payments_v41(p_id uuid,p_after date,p_until date)
returns table(due_date date,amount_cents bigint) language sql stable security definer set search_path='' as $$
  with raw as (
    select effective_from,amount_cents,payment_frequency from private.la_payment_bases_v41 where investment_id=p_id
    union all select effective_from,amount_cents,payment_frequency from private.la_payment_changes_v41 where investment_id=p_id
  ), segments as (
    select *,lead(effective_from) over(order by effective_from) as next_from,
      case payment_frequency when 'monthly' then 1 when 'quarterly' then 3 when 'semiannual' then 6 when 'annual' then 12 else 0 end as step
    from raw
  ), scheduled as (
    select (s.effective_from+make_interval(months=>i*s.step))::date as due,s.amount_cents,s.next_from
    from segments s cross join lateral generate_series(0,case when s.step=0 then 0 else 1440/s.step end) i
    union all select effective_from,one_off_cents,null::date from private.la_payment_bases_v41 where investment_id=p_id and one_off_cents>0
  ) select due,s.amount_cents from scheduled s cross join private.la_payment_bases_v41 b
    where b.investment_id=p_id and due>p_after and due<=p_until and due<b.end_date and (s.next_from is null or due<s.next_from)
    order by due;
$$;

create or replace function public.la_contribution_history_v41(p_account_id uuid)
returns jsonb language plpgsql security definer set search_path='' as $$
declare a public.investment_accounts; b private.la_payment_bases_v41;
begin
  if not private.is_staff() then raise exception 'LA41_ACCESS'; end if;
  select * into a from public.investment_accounts where id=p_account_id;
  if not found then raise exception 'LA41_ACCESS'; end if;
  perform private.la_capture_payment_base_v41(p_account_id);
  select * into b from private.la_payment_bases_v41 where investment_id=p_account_id;
  if not found then raise exception 'LA41_BASELINE'; end if;
  return jsonb_build_object('base',to_jsonb(b),'last_valuation_date',a.last_valuation_date,'changes',
    coalesce((select jsonb_agg(to_jsonb(c) order by effective_from) from private.la_payment_changes_v41 c where investment_id=p_account_id),'[]'::jsonb));
end $$;
create or replace function public.la_change_contribution_v41(p_account_id uuid,p_request_id uuid,p_from date,p_amount bigint,p_frequency text)
returns uuid language plpgsql security definer set search_path='' as $$
declare a public.investment_accounts; b private.la_payment_bases_v41; old private.la_payment_changes_v41; last_date date;
begin
  if not private.is_staff() then raise exception 'LA41_ACCESS'; end if;
  select * into a from public.investment_accounts where id=p_account_id for update;
  if not found then raise exception 'LA41_ACCESS'; end if;
  select * into old from private.la_payment_changes_v41 where id=p_request_id;
  if found then
    if old.investment_id=p_account_id and old.effective_from=p_from and old.amount_cents=p_amount and old.payment_frequency=p_frequency then return old.id; end if;
    raise exception 'LA41_VALUES';
  end if;
  if p_request_id is null or p_from is null or p_amount is null or p_amount<0 or p_amount>1000000000000
    or p_frequency is null or p_frequency not in ('monthly','quarterly','semiannual','annual','single') then raise exception 'LA41_VALUES'; end if;
  perform private.la_capture_payment_base_v41(p_account_id);
  select * into b from private.la_payment_bases_v41 where investment_id=p_account_id;
  if not found then raise exception 'LA41_BASELINE'; end if;
  select greatest(a.last_valuation_date,max(value_date)) into last_date from public.investment_snapshots where investment_id=p_account_id;
  if p_from<=coalesce(last_date,b.effective_from) then raise exception 'LA41_CLOSED'; end if;
  if p_from<b.effective_from or p_from>=b.end_date then raise exception 'LA41_VALUES'; end if;
  if exists(select 1 from private.la_payment_changes_v41 where investment_id=p_account_id and effective_from=p_from) then raise exception 'LA41_DUPLICATE_DATE'; end if;
  insert into private.la_payment_changes_v41(id,investment_id,effective_from,amount_cents,payment_frequency,created_by)
  values(p_request_id,p_account_id,p_from,p_amount,p_frequency,auth.uid());
  -- Bestehende Systemmeldungs- und Betriebstagebuch-Trigger erfassen diese Aenderung mit Akteur.
  update public.investment_accounts set product_details=product_details||jsonb_build_object('payment_change_v41',jsonb_build_object('from',p_from,'amount_cents',p_amount,'frequency',p_frequency)),updated_by=auth.uid()
  where id=p_account_id;
  return p_request_id;
end $$;

create or replace function public.la_set_investment_goal_v41(p_account_id uuid,p_goal text,p_amount bigint)
returns void language plpgsql security definer set search_path='' as $$
begin
  if auth.uid() is null or not private.is_active_user() then raise exception 'LA41_ACCESS'; end if;
  if p_goal is null or p_goal not in ('retirement','car','home','travel') or p_amount is null or p_amount<=0 or p_amount>1000000000000 then raise exception 'LA41_VALUES'; end if;
  update public.investment_accounts set goal_type=p_goal,goal_amount_cents=p_amount,updated_by=auth.uid()
    where id=p_account_id and (customer_id=auth.uid() or private.is_staff());
  if not found then raise exception 'LA41_ACCESS'; end if;
end $$;
-- Zusaetzliche serverseitige Grenze: Kunden koennen bestehende Finanzangaben nicht manipulieren.
create or replace function private.la_protect_customer_investment_v41()
returns trigger language plpgsql set search_path='' as $$
begin
  if current_user not in ('postgres','supabase_admin','service_role') and not private.is_staff() and
    (to_jsonb(new)-array['goal_type','goal_amount_cents','goal_target_date','updated_at','updated_by']) is distinct from
    (to_jsonb(old)-array['goal_type','goal_amount_cents','goal_target_date','updated_at','updated_by']) then
    raise exception 'LA41_ACCESS: Finanzangaben nur durch Admin oder Backoffice aenderbar.';
  end if;
  return new;
end $$;
drop trigger if exists la_protect_customer_investment_v41 on public.investment_accounts;
create trigger la_protect_customer_investment_v41 before update on public.investment_accounts for each row execute function private.la_protect_customer_investment_v41();

-- Ein Paket enthaelt ausschliesslich oeffentliche Kurse, keine Kunden- oder Zugangsdaten.
create or replace function private.la_validate_fund_manifest_v41(p jsonb,p_end date)
returns void language plpgsql set search_path='' as $$
declare q jsonb; d date; fx_date date; n numeric; f public.investment_funds;
begin
  if p is null or p->>'schema_version' is distinct from '1' or p->>'status' is distinct from 'ready'
    or p->>'month_end' is distinct from p_end::text or jsonb_typeof(p->'quotes') is distinct from 'array'
    or jsonb_array_length(p->'quotes')<>4 then raise exception 'LA41_INCOMPLETE'; end if;
  if (select count(distinct x->>'isin') from jsonb_array_elements(p->'quotes') x)<>4 then raise exception 'LA41_ISIN'; end if;
  for q in select value from jsonb_array_elements(p->'quotes') loop
    if q->>'isin' is null or q->>'isin' not in ('LU0099574567','LU0122379950','LU0172157280','IE00BGV5VN51') then raise exception 'LA41_ISIN'; end if;
    if q->>'currency' is distinct from (case when q->>'isin' in ('LU0122379950','IE00BGV5VN51') then 'USD' else 'EUR' end) then raise exception 'LA41_CURRENCY'; end if;
    select * into f from public.investment_funds where isin=q->>'isin' and is_active=true;
    if not found or f.currency is distinct from q->>'currency' then raise exception 'LA41_CATALOG'; end if;
    d:=(q->>'quote_date')::date;n:=(q->>'unit_price')::numeric;
    if d is null or d>p_end or d<p_end-7 or n is null or n<=0 or n>10000000 or n::text in ('NaN','Infinity','-Infinity') then raise exception 'LA41_QUOTE'; end if;
    if coalesce(q->>'source_url','') !~ '^https://([a-z0-9-]+\.)*(fondsweb\.(com|de)|fidelity\.(de|lu)|fidelityinternational\.com|blackrock\.com|ishares\.com|dws\.com|morningstar\.com|ft\.com)/' then raise exception 'LA41_SOURCE'; end if;
    if q->>'corporate_actions_checked' is distinct from 'true' or q->>'corporate_actions' is distinct from 'none' then raise exception 'LA41_ACTION_REVIEW'; end if;
    -- Ausschuettungen, Splits oder Anteilsklassenwechsel werden nicht als Kursverlust verbucht.
    if q->>'currency'='USD' then
      n:=(q->'fx'->>'usd_per_eur')::numeric;fx_date:=(q->'fx'->>'date')::date;
      if n is null or n<0.5 or n>2.5 or n::text in ('NaN','Infinity','-Infinity') or fx_date is null or fx_date>d or fx_date<d-5
        or coalesce(q->'fx'->>'source_url','') !~ '^https://([a-z0-9-]+\.)*(ecb\.europa\.eu|bundesbank\.de)/' then raise exception 'LA41_FX'; end if;
    end if;
  end loop;
end $$;

create or replace function private.la_apply_fund_manifest_v41(p jsonb,p_end date)
returns jsonb language plpgsql security definer set search_path='' as $$
declare q jsonb; a public.investment_accounts; f_id uuid; price numeric; prev numeric; weighted numeric;
  allocation_total numeric; alloc_count integer; price_count integer; previous_date date; days integer; fraction numeric;
  payment record; contribution bigint; payment_value numeric; acquisition numeric; admin_cost numeric; asset_cost numeric;
  next_value bigint; elapsed integer; processed integer:=0; skipped integer:=0; result jsonb;
  current_payment record; current_monthly bigint; reason text;
begin
  -- Transaction lock serialises automatic/manual attempts. All four prices and account writes commit together.
  perform pg_advisory_xact_lock(414141);
  if p_end is null or p_end<>(date_trunc('month',p_end)+interval '1 month - 1 day')::date
    or p_end>=(date_trunc('month',now() at time zone 'Europe/Berlin'))::date then raise exception 'LA41_MONTH'; end if;
  select b.result into result from private.la_fund_batches_v41 b where month_end=p_end;
  if found then return result||jsonb_build_object('already_applied',true); end if;
  perform private.la_validate_fund_manifest_v41(p,p_end);
  if exists(select 1 from public.investment_snapshots where value_date between date_trunc('month',p_end)::date and p_end and note like 'Monatsfortschreibung%') then
    raise exception 'LA41_LEGACY_CLOSED';
  end if;
  for q in select value from jsonb_array_elements(p->'quotes') loop
    select id into f_id from public.investment_funds where isin=q->>'isin' and is_active=true;
    price:=round((q->>'unit_price')::numeric/case when q->>'currency'='USD' then (q->'fx'->>'usd_per_eur')::numeric else 1 end,8);
    select unit_price into prev from public.fund_values where fund_id=f_id and value_date<p_end order by value_date desc limit 1;
    if prev>0 and abs(price/prev-1)>.35 then raise exception 'LA41_PRICE_REVIEW'; end if;
    insert into public.fund_values(fund_id,value_date,unit_price) values(f_id,p_end,price)
      on conflict(fund_id,value_date) do update set unit_price=excluded.unit_price;
  end loop;
  for a in select * from public.investment_accounts where status='active' and tax_model='insurance' and valuation_mode='funds' order by id for update loop
    if exists(select 1 from private.la_investment_closures_v41 where investment_id=a.id and month_end=p_end) then continue; end if;
    select greatest(a.last_valuation_date,max(value_date)) into previous_date from public.investment_snapshots where investment_id=a.id;
    -- Ein neuer Startstand innerhalb des Monats ist erlaubt; fehlende ganze Monate werden nicht uebersprungen.
    if previous_date is null or previous_date<(date_trunc('month',p_end)-interval '1 day')::date or previous_date>=p_end then
      skipped:=skipped+1;continue;
    end if;
    perform private.la_capture_payment_base_v41(a.id);
    if not exists(select 1 from private.la_payment_bases_v41 where investment_id=a.id) then skipped:=skipped+1;continue; end if;
    select sum(al.allocation_pct),count(*),count(old.unit_price),
      sum(al.allocation_pct/100*(new.unit_price/old.unit_price-1))
      into allocation_total,alloc_count,price_count,weighted
      from public.investment_allocations al
      join public.investment_funds f on f.id=al.fund_id and f.isin in ('LU0099574567','LU0122379950','LU0172157280','IE00BGV5VN51')
      left join public.fund_values new on new.fund_id=al.fund_id and new.value_date=p_end
      left join lateral (select v.unit_price from public.fund_values v where v.fund_id=al.fund_id and v.value_date<=previous_date and v.value_date>=previous_date-7 order by v.value_date desc limit 1) old on true
      where al.investment_id=a.id;
    if alloc_count=0 or alloc_count<>price_count or allocation_total is null or abs(allocation_total-100)>.001 or weighted is null or abs(weighted)>.35 then
      skipped:=skipped+1;continue;
    end if;
    days:=p_end-previous_date;fraction:=least(1,days/extract(day from p_end));
    contribution:=0;payment_value:=0;admin_cost:=0;
    for payment in select * from private.la_payments_v41(a.id,previous_date,p_end) loop
      contribution:=contribution+payment.amount_cents;
      admin_cost:=admin_cost+payment.amount_cents*a.contribution_admin_cost_pct/100;
      -- Monatliches Modell: zeitanteilige Rendite fuer neue Einzahlungen, keine Bank-Umsatzbehauptung.
      payment_value:=payment_value+(payment.amount_cents*(1-a.contribution_admin_cost_pct/100))*power(1+weighted,(p_end-payment.due_date)::numeric/greatest(1,days));
    end loop;
    -- Kosten ueber die Vertragsmonate verteilen, auch anteilig im ersten/letzten Kostenmonat.
    select coalesce(sum(greatest(0,
      least(p_end+1,(a.contract_start_date+make_interval(months=>i+1))::date)-
      greatest(previous_date+1,(a.contract_start_date+make_interval(months=>i))::date))::numeric /
      greatest(1,(a.contract_start_date+make_interval(months=>i+1))::date-(a.contract_start_date+make_interval(months=>i))::date)),0)
      *a.agreed_contribution_sum_cents*a.acquisition_cost_pct/100/greatest(1,a.acquisition_cost_months)
      into acquisition from generate_series(0,least(1440,a.acquisition_cost_months)-1) i;
    asset_cost:=a.current_value_cents/1000000.0*a.asset_admin_monthly_per_10000_cents*fraction;
    next_value:=greatest(0,round(a.current_value_cents*(1+weighted)+payment_value-acquisition-asset_cost));
    select * into current_payment from (
      select effective_from,amount_cents,payment_frequency from private.la_payment_bases_v41 where investment_id=a.id
      union all select effective_from,amount_cents,payment_frequency from private.la_payment_changes_v41 where investment_id=a.id
    ) s where effective_from<=p_end order by effective_from desc limit 1;
    current_monthly:=case current_payment.payment_frequency when 'monthly' then current_payment.amount_cents when 'quarterly' then round(current_payment.amount_cents/3.0) when 'semiannual' then round(current_payment.amount_cents/6.0) when 'annual' then round(current_payment.amount_cents/12.0) else 0 end;
    update public.investment_accounts set current_value_cents=next_value,total_contributions_cents=total_contributions_cents+contribution,
      monthly_contribution_cents=current_monthly,last_valuation_date=p_end,
      product_details=product_details||jsonb_build_object('contributions_assumed',true,'automatic_valuation_v41',p_end),updated_by=null where id=a.id;
    insert into public.investment_snapshots(investment_id,value_date,value_cents,contributions_cents,note)
      values(a.id,p_end,next_value,a.total_contributions_cents+contribution,'Monatsfortschreibung V41: planmaessige Beitraege angenommen; EUR-Fondskurse und Policenkosten, zeitanteiliges Monatsmodell');
    insert into private.la_investment_closures_v41(investment_id,month_end,contributions_cents,before_value_cents,after_value_cents,costs_cents,source_month)
      values(a.id,p_end,contribution,a.current_value_cents,next_value,round(admin_cost+acquisition+asset_cost),p_end);
    processed:=processed+1;
  end loop;
  result:=jsonb_build_object('processed',processed,'skipped',skipped,'month_end',p_end);
  insert into private.la_fund_batches_v41(month_end,manifest,result) values(p_end,p,result);
  return result;
end $$;

-- Bereits automatisch verbuchte Kurse bleiben unveraenderbar, auch wenn noch kein Kunde zugeordnet war.
create or replace function private.la_protect_batch_prices_v41()
returns trigger language plpgsql security definer set search_path='' as $$
begin
  if exists(select 1 from private.la_fund_batches_v41 where month_end=date_trunc('month',old.value_date)::date+interval '1 month - 1 day') then raise exception 'LA41_CLOSED'; end if;
  if tg_op='UPDATE' and exists(select 1 from private.la_fund_batches_v41 where month_end=date_trunc('month',new.value_date)::date+interval '1 month - 1 day') then raise exception 'LA41_CLOSED'; end if;
  return case when tg_op='DELETE' then old else new end;
end $$;
drop trigger if exists la_protect_batch_prices_v41 on public.fund_values;
create trigger la_protect_batch_prices_v41 before update or delete on public.fund_values for each row execute function private.la_protect_batch_prices_v41();

-- Kein offener Schreib-Endpunkt und kein Secret im Browser: nur der private DB-Job liest den festen HTTPS-Kursfeed.
create or replace function private.la_fund_automation_tick_v41()
returns void language plpgsql security definer set search_path='' as $$
declare job private.la_fund_job_v41; response record; target date; payload jsonb; result jsonb; code text;
begin
  perform pg_advisory_xact_lock(414142);
  select * into job from private.la_fund_job_v41 where id=true for update;
  -- Fehlende Monate der Reihe nach nachholen; niemals eine Kursperiode ueberspringen.
  target:=case when job.last_completed_month is null
    then (date_trunc('month',job.first_month)+interval '1 month - 1 day')::date
    else (date_trunc('month',job.last_completed_month)+interval '2 months - 1 day')::date end;
  if target>=date_trunc('month',now() at time zone 'Europe/Berlin')::date then return; end if;
  if job.request_id is not null then
    select * into response from net._http_response where id=job.request_id;
    if not found and job.requested_at>now()-interval '10 minutes' then return; end if;
    if found and response.status_code=200 and not coalesce(response.timed_out,false) then
      begin
        payload:=response.content::jsonb;
        if payload->>'status'='ready' and payload->>'month_end'=target::text then
          result:=private.la_apply_fund_manifest_v41(payload,target);
          update private.la_fund_job_v41 set request_id=null,last_completed_month=target,state='completed',
            processed=(result->>'processed')::integer,skipped=(result->>'skipped')::integer,
            message='Monatskurse geprueft und uebernommen. Investments mit fehlender Ausgangsbewertung bleiben unveraendert.',updated_at=now() where id=true;
          return;
        end if;
        update private.la_fund_job_v41 set state='waiting',message='Wartet auf das vollstaendige Kurspaket fuer den abgeschlossenen Monat.',updated_at=now() where id=true;
      exception when others then
        code:=sqlerrm;
        update private.la_fund_job_v41 set state='needs_review',message=case
          when code like '%LA41_ACTION_REVIEW%' then 'Ausschuettung oder Kapitalmassnahme: Bewertung muss vor der Uebernahme geprueft werden.'
          when code like '%LA41_PRICE_REVIEW%' then 'Auffaellige Kursveraenderung: Quelle und Ausgangswerte pruefen.'
          when code like '%LA41_LEGACY_CLOSED%' then 'Dieser Monat wurde bereits manuell abgeschlossen. Keine doppelte Fortschreibung.'
          else 'Kurspaket nicht uebernommen: ISIN, Waehrung, Stichtag, Quellen oder Datenbankgrundlage pruefen.' end,updated_at=now() where id=true;
      end;
    else
      update private.la_fund_job_v41 set state='retry',message='Kursquelle voruebergehend nicht erreichbar. Der naechste Abruf erfolgt automatisch.',updated_at=now() where id=true;
    end if;
    update private.la_fund_job_v41 set request_id=null where id=true;
    return;
  end if;
  update private.la_fund_job_v41 set request_id=net.http_get(
    url:='https://pillig-koeln.de/fund-import/history/'||to_char(target,'YYYY-MM')||'.json',
    headers:='{"Accept":"application/json","Cache-Control":"no-cache"}'::jsonb,timeout_milliseconds:=10000),requested_at=now(),updated_at=now() where id=true;
end $$;

create or replace function public.la_fund_automation_status_v41()
returns jsonb language plpgsql security definer set search_path='' as $$
declare j private.la_fund_job_v41;
begin
  if not private.is_staff() then raise exception 'LA41_ACCESS'; end if;
  select * into j from private.la_fund_job_v41 where id=true;
  return jsonb_build_object('version',41,'enabled',exists(select 1 from cron.job where jobname='loewenass-funds-v41' and active),
    'target_month',(date_trunc('month',now() at time zone 'Europe/Berlin')-interval '1 day')::date,
    'last_completed_month',j.last_completed_month,'state',j.state,'message',j.message,'processed',j.processed,'skipped',j.skipped);
end $$;
-- Nach V41 darf der alte manuelle Abschluss keine andere Beitragslogik mehr anwenden.
create or replace function public.close_investment_month(p_value_date date)
returns jsonb language plpgsql security definer set search_path='' as $$
declare r jsonb;
begin
  if not private.is_staff() then raise exception 'LA41_ACCESS'; end if;
  select result into r from private.la_fund_batches_v41 where month_end=p_value_date;
  if found then return r||jsonb_build_object('already_applied',true); end if;
  raise exception 'LA41_AUTOMATIC_ONLY: Monatsabschluss ueber die gepruefte V41-Automatik. Einzelne Startwerte koennen weiter gespeichert werden.';
end $$;

revoke all on function private.la_capture_payment_base_v41(uuid),private.la_payments_v41(uuid,date,date),private.la_validate_fund_manifest_v41(jsonb,date),private.la_apply_fund_manifest_v41(jsonb,date),private.la_fund_automation_tick_v41(),private.la_protect_batch_prices_v41(),private.la_protect_customer_investment_v41() from public,anon,authenticated;
revoke all on function public.la_contribution_history_v41(uuid),public.la_change_contribution_v41(uuid,uuid,date,bigint,text),public.la_set_investment_goal_v41(uuid,text,bigint),public.la_fund_automation_status_v41(),public.close_investment_month(date) from public,anon,authenticated;
grant execute on function public.la_contribution_history_v41(uuid),public.la_change_contribution_v41(uuid,uuid,date,bigint,text),public.la_set_investment_goal_v41(uuid,text,bigint),public.la_fund_automation_status_v41(),public.close_investment_month(date) to authenticated;

-- Ausgangsplaene nur einmal erfassen. Wiederholung ueberschreibt keine Beitragsgeschichte.
select private.la_capture_payment_base_v41(id) from public.investment_accounts;
-- BEGIN HOSTED SCHEDULE
select cron.schedule('loewenass-funds-v41','5,10 * * * *','select private.la_fund_automation_tick_v41();');
-- END HOSTED SCHEDULE
notify pgrst,'reload schema';
commit;
select 'loewenass_v41_bereit' as result,
  to_regprocedure('public.la_set_investment_goal_v41(uuid,text,bigint)') is not null as goals_ready,
  to_regprocedure('public.la_change_contribution_v41(uuid,uuid,date,bigint,text)') is not null as contributions_ready,
  exists(select 1 from cron.job where jobname='loewenass-funds-v41' and active) as database_schedule_ready;
