-- LoewenAss V39: Investment-Speicherung und weitere Anlagearten.
-- Im BESTEHENDEN Supabase-Projekt als NEUE Query mit Rolle postgres ausfuehren.
-- GESAMTEN Inhalt ausfuehren. KEINE alten Queries, Tabellen oder Daten loeschen.
-- Wiederholbar. Authentication, profiles, staff_access und Storage bleiben unveraendert.
begin;
set local lock_timeout = '5s';
set local statement_timeout = '30s';
do $$
begin
  if current_user <> 'postgres' then
    raise exception 'V39: Im SQL-Editor Rolle postgres waehlen und die gesamte Query ausfuehren.';
  end if;
  if to_regclass('public.contracts') is null or to_regclass('public.investment_accounts') is null
    or to_regclass('public.investment_allocations') is null or to_regclass('public.investment_snapshots') is null then
    raise exception 'V39: Die bestehende Vertrags-/Investment-Grundlage fehlt. Keine Aenderung vorgenommen.';
  end if;
end $$;

-- V15 hatte model_tax_rate_pct noch nicht; die Oberflaeche sendete das Feld bereits.
alter table public.investment_accounts
  add column if not exists model_tax_rate_pct numeric(6,3) not null default 30 check (model_tax_rate_pct between 0 and 100),
  add column if not exists product_details jsonb not null default '{}'::jsonb,
  add column if not exists valuation_mode text not null default 'funds' check (valuation_mode in ('funds','manual'));
alter table public.contracts
  add column if not exists investment_kind text,
  add column if not exists current_value_cents bigint check (current_value_cents >= 0),
  add column if not exists total_contributions_cents bigint check (total_contributions_cents >= 0),
  add column if not exists agreed_contribution_sum_cents bigint check (agreed_contribution_sum_cents >= 0),
  add column if not exists valuation_date date;

-- Erweitert ausschliesslich den bisherigen Einzelspalten-Check fuer tax_model.
do $$
declare c record; a smallint;
begin
  select attnum into a from pg_attribute where attrelid='public.investment_accounts'::regclass and attname='tax_model';
  for c in select conname from pg_constraint where conrelid='public.investment_accounts'::regclass
    and contype='c' and conkey=array[a] loop
    execute format('alter table public.investment_accounts drop constraint %I', c.conname);
  end loop;
  alter table public.investment_accounts add constraint investment_accounts_tax_model_check
    check (tax_model in ('insurance','depot','building_savings','retirement_depot','other'));
end $$;

create or replace function private.apply_standard_investment_assumptions()
returns trigger language plpgsql set search_path='' as $$
begin
  if new.tax_model='insurance' then
    new.acquisition_cost_pct:=2.5; new.acquisition_cost_months:=60;
    new.contribution_admin_cost_pct:=9.5;
    new.asset_admin_contractual_monthly_per_10000_cents:=208;
    new.asset_admin_monthly_per_10000_cents:=125;
    new.fund_cost_pct:=0.77; new.effective_cost_pct:=1.88;
    new.insurance_investment_exemption_pct:=15; new.expected_return_pct:=6; new.model_tax_rate_pct:=30;
  else
    new.acquisition_cost_pct:=0; new.acquisition_cost_months:=60;
    new.contribution_admin_cost_pct:=0;
    new.asset_admin_contractual_monthly_per_10000_cents:=0;
    new.asset_admin_monthly_per_10000_cents:=0;
    new.fund_cost_pct:=0; new.effective_cost_pct:=0;
    new.insurance_investment_exemption_pct:=0; new.expected_return_pct:=0; new.model_tax_rate_pct:=0;
    new.valuation_mode:='manual';
  end if;
  return new;
end $$;
revoke all on function private.apply_standard_investment_assumptions() from public;
drop trigger if exists investment_accounts_apply_standard_assumptions on public.investment_accounts;
create trigger investment_accounts_apply_standard_assumptions before insert or update on public.investment_accounts
for each row execute function private.apply_standard_investment_assumptions();

-- SECURITY INVOKER: bestehende RLS und Rollen bleiben fuer JEDE Operation aktiv.
-- Vertrag, Investment, Fondsaufteilung und Bewertungsstand sind eine Transaktion.
create or replace function public.la_save_investment_v39(
  p_customer_id uuid, p_account_id uuid, p_contract_id uuid,
  p_new_contract jsonb, p_values jsonb, p_allocations jsonb
) returns uuid language plpgsql security invoker set search_path='' as $$
declare
  actor uuid := (select auth.uid());
  old_account public.investment_accounts%rowtype;
  linked_contract public.contracts%rowtype;
  account_exists boolean;
  contract_id uuid := p_contract_id;
  kind text := p_values->>'tax_model';
  amount bigint; paid bigint; monthly bigint; agreed bigint; goal bigint;
  start_at date; payout_at date; valued_at date; payout_age smallint;
  details jsonb := coalesce(p_values->'product_details','{}'::jsonb);
  fund_total numeric; fund_count integer; valid_count integer;
  current_snapshot public.investment_snapshots%rowtype;
  financial_change boolean;
  detail_key text;
begin
  if actor is null or not ((select private.is_staff()) or
     (actor=p_customer_id and (select private.is_active_user()))) then
    raise exception using errcode='42501', message='LA39_ACCESS';
  end if;
  if p_account_id is null or p_customer_id is null then raise exception 'LA39_VALUES'; end if;
  -- Serialisiert Wiederholungen auch bevor der Datensatz existiert.
  perform pg_advisory_xact_lock(hashtextextended(p_account_id::text,39));
  select * into old_account from public.investment_accounts where id=p_account_id for update;
  account_exists:=found;
  if account_exists and old_account.customer_id<>p_customer_id then raise exception 'LA39_ACCESS'; end if;
  if account_exists and p_new_contract is not null then
    -- Derselbe Speicherversuch nach verlorener HTTP-Antwort: kein zweiter Vertrag.
    return old_account.id;
  end if;
  if kind is null or kind not in ('insurance','depot','building_savings','retirement_depot','other')
    or nullif(trim(p_values->>'title'),'') is null or jsonb_typeof(details)<>'object' then raise exception 'LA39_VALUES'; end if;
  foreach detail_key in array array['forecast_rate_pct','annual_cost_pct','loan_interest_pct','savings_target_pct','acquisition_fee_pct'] loop
    if details->>detail_key is not null and (details->>detail_key)::numeric not between 0 and 100 then raise exception 'LA39_VALUES'; end if;
  end loop;
  foreach detail_key in array array['annual_fixed_cost','building_sum','valuation_number','grants_received','assessed_annual_grant'] loop
    if details->>detail_key is not null and (details->>detail_key)::numeric<0 then raise exception 'LA39_VALUES'; end if;
  end loop;
  amount:=(p_values->>'current_value_cents')::bigint;
  paid:=(p_values->>'total_contributions_cents')::bigint;
  monthly:=(p_values->>'monthly_contribution_cents')::bigint;
  agreed:=coalesce((p_values->>'agreed_contribution_sum_cents')::bigint,0);
  goal:=(p_values->>'goal_amount_cents')::bigint;
  start_at:=nullif(p_values->>'contract_start_date','')::date;
  payout_at:=nullif(p_values->>'planned_payout_date','')::date;
  valued_at:=nullif(p_values->>'valuation_date','')::date;
  payout_age:=nullif(p_values->>'planned_payout_age','')::smallint;
  if amount is null or paid is null or monthly is null or goal is null or valued_at is null
    or least(amount,paid,monthly,agreed)<0 or goal<=0 or valued_at>current_date
    or (start_at is not null and payout_at<start_at)
    or (payout_age is not null and payout_age not between 18 and 120)
    or (kind='insurance' and (start_at is null or payout_at is null or payout_age is null)) then
    raise exception 'LA39_VALUES';
  end if;
  if account_exists and greatest(old_account.last_valuation_date,
    (select max(s.value_date) from public.investment_snapshots s where s.investment_id=p_account_id))>valued_at then raise exception 'LA39_STALE'; end if;
  if kind='retirement_depot' then
    if start_at is null or start_at<date '2027-01-01'
      or coalesce((details->>'funding_year')::int,0)<2027
      or coalesce((details->>'annual_own')::numeric,0) not between 0 and 6840
      or coalesce((details->>'eligible_children')::int,0) not between 0 and 30
      or coalesce((details->>'initial_lump_sum_pct')::numeric,0) not between 0 and 30
      or (payout_age is not null and (payout_age>70 or (payout_age<65 and coalesce(details->>'early_payout_exception','false')<>'true')))
      or (details->>'payout_form'='drawdown' and coalesce((details->>'payout_end_age')::int,0)<85)
      or (details->>'product_variant'='standard' and (details->>'annual_cost_pct')::numeric>1) then
      raise exception 'LA39_RETIREMENT';
    end if;
  end if;
  if kind='insurance' then
    if jsonb_typeof(p_allocations)<>'array' then raise exception 'LA39_ALLOCATION'; end if;
    select count(*),coalesce(sum((a->>'allocation_pct')::numeric),0),count(f.id)
    into fund_count,fund_total,valid_count
    from jsonb_array_elements(p_allocations) a
    left join public.investment_funds f on f.id=(a->>'fund_id')::uuid and f.is_active;
    if fund_count=0 or fund_count<>valid_count or abs(fund_total-100)>0.001
      or exists (select 1 from jsonb_array_elements(p_allocations) a where (a->>'allocation_pct')::numeric<=0)
      or (select count(distinct a->>'fund_id') from jsonb_array_elements(p_allocations) a)<>fund_count then
      raise exception 'LA39_ALLOCATION';
    end if;
  end if;
  if p_new_contract is not null then
    if nullif(trim(p_new_contract->>'provider'),'') is null or nullif(trim(p_new_contract->>'product_name'),'') is null then
      raise exception 'LA39_CONTRACT';
    end if;
    insert into public.contracts(customer_id,category,provider,product_name,contract_number,status,
      start_date,end_date,contribution_cents,payment_frequency,investment_kind)
    values(p_customer_id,case kind when 'insurance' then 'Versicherung' when 'building_savings' then 'Bausparen' else 'Investment' end,
      trim(p_new_contract->>'provider'),trim(p_new_contract->>'product_name'),nullif(trim(p_new_contract->>'contract_number'),''),
      case when start_at>current_date then 'pending' else 'active' end,start_at,payout_at,
      nullif(p_new_contract->>'contribution_cents','')::bigint,coalesce(p_new_contract->>'payment_frequency','unknown'),kind)
    returning id into contract_id;
  end if;
  if contract_id is null then raise exception 'LA39_CONTRACT'; end if;
  select * into linked_contract from public.contracts where id=contract_id for update;
  if not found or linked_contract.customer_id<>p_customer_id then raise exception 'LA39_CONTRACT'; end if;
  if exists(select 1 from public.investment_accounts a where a.contract_id=linked_contract.id and a.id<>p_account_id) then
    raise exception 'LA39_LINKED';
  end if;
  select * into current_snapshot from public.investment_snapshots where investment_id=p_account_id and value_date=valued_at;
  financial_change := not account_exists or old_account.current_value_cents<>amount or old_account.total_contributions_cents<>paid
    or (old_account.last_valuation_date is distinct from valued_at and not
      (old_account.last_valuation_date is null and current_snapshot.id is not null
       and current_snapshot.value_cents=amount and current_snapshot.contributions_cents=paid));
  if current_snapshot.id is not null and financial_change and coalesce(current_snapshot.note,'') like 'Monatsfortschreibung%' then raise exception 'LA39_HISTORY'; end if;
  -- Der initiale Startwert ist auch fuer Kunden erlaubt; spaetere Finanzstaende verwaltet das Backoffice.
  if account_exists and financial_change and not (select private.is_staff()) then raise exception 'LA39_ACCESS'; end if;
  insert into public.investment_accounts as target(id,customer_id,contract_id,title,tax_model,
    current_value_cents,total_contributions_cents,monthly_contribution_cents,agreed_contribution_sum_cents,
    contract_start_date,planned_payout_date,planned_payout_age,goal_type,goal_amount_cents,goal_target_date,
    last_valuation_date,product_details,valuation_mode,status,created_by,updated_by)
  values(p_account_id,p_customer_id,contract_id,trim(p_values->>'title'),kind,amount,paid,monthly,agreed,
    start_at,payout_at,payout_age,p_values->>'goal_type',goal,nullif(p_values->>'goal_target_date','')::date,
    valued_at,details,case when kind='insurance' then 'funds' else 'manual' end,
    case when start_at>current_date then 'paused' else coalesce(p_values->>'status','active') end,actor,actor)
  on conflict(id) do update set contract_id=excluded.contract_id,title=excluded.title,tax_model=excluded.tax_model,
    current_value_cents=excluded.current_value_cents,total_contributions_cents=excluded.total_contributions_cents,
    monthly_contribution_cents=excluded.monthly_contribution_cents,agreed_contribution_sum_cents=excluded.agreed_contribution_sum_cents,
    contract_start_date=excluded.contract_start_date,planned_payout_date=excluded.planned_payout_date,planned_payout_age=excluded.planned_payout_age,
    goal_type=excluded.goal_type,goal_amount_cents=excluded.goal_amount_cents,goal_target_date=excluded.goal_target_date,
    last_valuation_date=excluded.last_valuation_date,product_details=excluded.product_details,valuation_mode=excluded.valuation_mode,
    status=excluded.status,updated_by=actor,updated_at=now();
  delete from public.investment_allocations existing where existing.investment_id=p_account_id
    and (kind<>'insurance' or not exists(select 1 from jsonb_array_elements(p_allocations) a where (a->>'fund_id')::uuid=existing.fund_id));
  if kind='insurance' then
    insert into public.investment_allocations as target(investment_id,fund_id,allocation_pct)
    select p_account_id,(a->>'fund_id')::uuid,(a->>'allocation_pct')::numeric from jsonb_array_elements(p_allocations) a
    on conflict(investment_id,fund_id) do update set allocation_pct=excluded.allocation_pct
    where target.allocation_pct is distinct from excluded.allocation_pct;
  end if;
  if financial_change then
    if current_snapshot.id is not null then
      update public.investment_snapshots set value_cents=amount,contributions_cents=paid,
        note=case when account_exists then 'Manueller Stand laut Abrechnung' else 'Startwert' end
      where id=current_snapshot.id;
    else
      insert into public.investment_snapshots(investment_id,value_date,value_cents,contributions_cents,note)
      values(p_account_id,valued_at,amount,paid,case when account_exists then 'Manueller Stand laut Abrechnung' else 'Startwert' end);
    end if;
  end if;
  -- Rueckgabe belegter Werte an den verknuepften Vertrag, ohne dessen Zahlungsweise umzuschreiben.
  update public.contracts set investment_kind=kind,current_value_cents=amount,total_contributions_cents=paid,
    agreed_contribution_sum_cents=agreed,valuation_date=valued_at where id=contract_id;
  return p_account_id;
end $$;
revoke all on function public.la_save_investment_v39(uuid,uuid,uuid,jsonb,jsonb,jsonb) from public,anon;
grant execute on function public.la_save_investment_v39(uuid,uuid,uuid,jsonb,jsonb,jsonb) to authenticated;

create or replace function public.la_investment_storage_v39()
returns jsonb language sql stable security invoker set search_path='' as $$
  select jsonb_build_object('version',39,'ready',true);
$$;
revoke all on function public.la_investment_storage_v39() from public,anon;
grant execute on function public.la_investment_storage_v39() to authenticated;

-- Die bestehende Monatsfortschreibung ist ein Policenmodell. Andere Anlagearten
-- erhalten ausschliesslich manuelle Depot-/Bankstaende, niemals Policenkosten.
do $$
declare definition text;
begin
  if to_regprocedure('public.close_investment_month(date)') is not null then
    select pg_get_functiondef('public.close_investment_month(date)'::regprocedure) into definition;
    if position('/* LA39_INSURANCE_ONLY */' in definition)=0 then
      definition:=replace(definition,'where status = ''active''','where status = ''active'' and tax_model = ''insurance'' and valuation_mode = ''funds'' /* LA39_INSURANCE_ONLY */');
      definition:=replace(definition,'where account.status = ''active''','where account.status = ''active'' and account.tax_model = ''insurance'' and account.valuation_mode = ''funds'' /* LA39_INSURANCE_ONLY */');
      definition:=replace(definition,'where ia.status = ''active''','where ia.status = ''active'' and ia.tax_model = ''insurance'' and ia.valuation_mode = ''funds'' /* LA39_INSURANCE_ONLY */');
      if position('/* LA39_INSURANCE_ONLY */' in definition)=0 then
        raise exception 'V39: Monatsfunktion weicht vom dokumentierten Stand ab. Keine Aenderung vorgenommen.';
      end if;
      execute definition;
    end if;
  end if;
end $$;
notify pgrst,'reload schema';
commit;
select 'loewenass_v39_investments_erfolgreich' as result,
  to_regprocedure('public.la_save_investment_v39(uuid,uuid,uuid,jsonb,jsonb,jsonb)') is not null as saving_ready,
  true as contract_import_ready, 5 as investment_types;
