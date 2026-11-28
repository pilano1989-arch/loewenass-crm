-- ============================================================================
-- LOEWENASS V31: INVESTMENTS, KORREKTE FONDSKLASSEN UND IDENTIFIKATION
-- ============================================================================
-- Als NEUES Query im Supabase SQL Editor ausfuehren.
-- Oben rechts MUSS die Rolle "postgres" ausgewaehlt sein.
-- Das Skript ist additiv, mehrfach ausfuehrbar und loescht keine Kundenkonten.

begin;

do $$
begin
  if current_user <> 'postgres' then
    raise exception using
      errcode = '42501',
      message = format(
        'FALSCHE SQL-EDITOR-ROLLE: aktuell "%s", erforderlich "postgres". Oben rechts im Rollenmenue postgres auswaehlen und das gesamte Query erneut ausfuehren.',
        current_user
      );
  end if;
end;
$$;

do $$
declare
  missing_objects text[] := array[]::text[];
begin
  if to_regclass('public.profiles') is null then
    missing_objects := array_append(missing_objects, 'public.profiles');
  end if;
  if to_regclass('public.la_customer_master_data_v25') is null then
    missing_objects := array_append(missing_objects, 'public.la_customer_master_data_v25');
  end if;
  if to_regclass('public.investment_funds') is null then
    missing_objects := array_append(missing_objects, 'public.investment_funds');
  end if;
  if to_regclass('public.fund_values') is null then
    missing_objects := array_append(missing_objects, 'public.fund_values');
  end if;
  if to_regclass('public.investment_accounts') is null then
    missing_objects := array_append(missing_objects, 'public.investment_accounts');
  end if;
  if to_regclass('public.investment_allocations') is null then
    missing_objects := array_append(missing_objects, 'public.investment_allocations');
  end if;
  if to_regclass('public.investment_snapshots') is null then
    missing_objects := array_append(missing_objects, 'public.investment_snapshots');
  end if;
  if to_regprocedure('private.is_active_user()') is null then
    missing_objects := array_append(missing_objects, 'private.is_active_user()');
  end if;
  if to_regprocedure('private.is_staff()') is null then
    missing_objects := array_append(missing_objects, 'private.is_staff()');
  end if;

  if cardinality(missing_objects) > 0 then
    raise exception using
      errcode = '55000',
      message = 'V31-VORAUSSETZUNGEN FEHLEN: ' || array_to_string(missing_objects, ', ');
  end if;
end;
$$;

-- ---------------------------------------------------------------------------
-- 1. Ergaenzte, weiterhin durch die bestehenden V25-RLS-Regeln geschuetzte
--    Kundenstammdaten
-- ---------------------------------------------------------------------------

alter table public.la_customer_master_data_v25
  add column if not exists birth_date date,
  add column if not exists birth_place text,
  add column if not exists identity_document_type text,
  add column if not exists identity_document_number text;

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'la_customer_master_data_v31_birth_date_valid'
      and conrelid = 'public.la_customer_master_data_v25'::regclass
  ) then
    alter table public.la_customer_master_data_v25
      add constraint la_customer_master_data_v31_birth_date_valid
      check (birth_date is null or birth_date between date '1900-01-01' and current_date);
  end if;

  if not exists (
    select 1 from pg_constraint
    where conname = 'la_customer_master_data_v31_identity_type_allowed'
      and conrelid = 'public.la_customer_master_data_v25'::regclass
  ) then
    alter table public.la_customer_master_data_v25
      add constraint la_customer_master_data_v31_identity_type_allowed
      check (
        identity_document_type is null
        or identity_document_type in ('identity_card', 'passport', 'residence_permit')
      );
  end if;

  if not exists (
    select 1 from pg_constraint
    where conname = 'la_customer_master_data_v31_identity_complete'
      and conrelid = 'public.la_customer_master_data_v25'::regclass
  ) then
    alter table public.la_customer_master_data_v25
      add constraint la_customer_master_data_v31_identity_complete
      check (
        (identity_document_type is null and identity_document_number is null)
        or (identity_document_type is not null and identity_document_number is not null)
      );
  end if;
end;
$$;

comment on column public.la_customer_master_data_v25.birth_date is
  'Geburtsdatum; Zugriff ausschliesslich ueber die geschuetzte Kundenstammdatenzeile.';
comment on column public.la_customer_master_data_v25.birth_place is
  'Geburtsort; Zugriff ausschliesslich ueber die geschuetzte Kundenstammdatenzeile.';
comment on column public.la_customer_master_data_v25.identity_document_type is
  'Identifikationsart: Personalausweis, Reisepass oder Aufenthaltstitel/-erlaubnis.';
comment on column public.la_customer_master_data_v25.identity_document_number is
  'Sensible Ausweisnummer; nicht fuer Listen, Suche oder Benachrichtigungstexte verwenden.';

create or replace function private.la_customer_master_data_updated_at_v25()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.first_name := nullif(trim(coalesce(new.first_name, '')), '');
  new.last_name := nullif(trim(coalesce(new.last_name, '')), '');
  new.street := nullif(trim(coalesce(new.street, '')), '');
  new.house_number := nullif(trim(coalesce(new.house_number, '')), '');
  new.postal_code := nullif(trim(coalesce(new.postal_code, '')), '');
  new.city := nullif(trim(coalesce(new.city, '')), '');
  new.phone := nullif(trim(coalesce(new.phone, '')), '');
  new.mobile := nullif(trim(coalesce(new.mobile, '')), '');
  new.iban := nullif(upper(regexp_replace(coalesce(new.iban, ''), '[[:space:]]', '', 'g')), '');
  new.bic := nullif(upper(regexp_replace(coalesce(new.bic, ''), '[[:space:]]', '', 'g')), '');
  new.bank_name := nullif(trim(coalesce(new.bank_name, '')), '');
  new.birth_place := nullif(trim(coalesce(new.birth_place, '')), '');
  new.identity_document_type := nullif(trim(coalesce(new.identity_document_type, '')), '');
  new.identity_document_number := nullif(
    upper(regexp_replace(coalesce(new.identity_document_number, ''), '[[:space:]]', '', 'g')),
    ''
  );
  new.employer := nullif(trim(coalesce(new.employer, '')), '');
  new.occupation := nullif(trim(coalesce(new.occupation, '')), '');
  new.updated_at := now();
  return new;
end;
$$;

revoke all on function private.la_customer_master_data_updated_at_v25() from public;

-- ---------------------------------------------------------------------------
-- 2. Vom Auftraggeber bestaetigte Fonds-/Anteilsklassen
-- ---------------------------------------------------------------------------

insert into public.investment_funds
  (name, short_name, isin, provider, share_class, currency, sort_order, is_active)
values
  ('Fidelity Funds – Global Technology Fund', 'Global Technology', 'LU0099574567', 'Fidelity International', 'A (EUR)', 'EUR', 10, true),
  ('BGF World Healthscience Fund', 'Healthscience', 'LU0122379950', 'BlackRock', 'A2 EUR', 'EUR', 20, true),
  ('BGF World Mining Fund', 'World Mining', 'LU0172157280', 'BlackRock', 'A2 EUR', 'EUR', 30, true),
  ('Xtrackers Artificial Intelligence & Big Data UCITS ETF', 'Artificial Intelligence', 'IE00BGV5VN51', 'DWS / Xtrackers', '1C', 'EUR', 40, true)
on conflict (isin) do update set
  name = excluded.name,
  short_name = excluded.short_name,
  provider = excluded.provider,
  share_class = excluded.share_class,
  currency = excluded.currency,
  sort_order = excluded.sort_order,
  is_active = true,
  updated_at = now();

-- Bereits angelegte Aufteilungen werden von den zuvor verwendeten, abweichenden
-- Anteilsklassen auf die vom Auftraggeber bestaetigten ISINs umgehaengt.
insert into public.investment_allocations as target
  (investment_id, fund_id, allocation_pct)
select
  allocation.investment_id,
  correct_fund.id,
  allocation.allocation_pct
from public.investment_allocations allocation
join public.investment_funds old_fund
  on old_fund.id = allocation.fund_id
join (
  values
    ('LU1642889601'::text, 'LU0099574567'::text),
    ('LU1960219571'::text, 'LU0122379950'::text),
    ('LU0368236583'::text, 'LU0172157280'::text)
) mapping(old_isin, correct_isin)
  on mapping.old_isin = old_fund.isin
join public.investment_funds correct_fund
  on correct_fund.isin = mapping.correct_isin
on conflict (investment_id, fund_id) do update
set allocation_pct = least(100, target.allocation_pct + excluded.allocation_pct),
    updated_at = now();

delete from public.investment_allocations allocation
using public.investment_funds old_fund
where allocation.fund_id = old_fund.id
  and old_fund.isin in ('LU1642889601', 'LU1960219571', 'LU0368236583');

update public.investment_funds
set is_active = false,
    updated_at = now()
where isin not in ('LU0099574567', 'LU0122379950', 'LU0172157280', 'IE00BGV5VN51');

-- Fondswerte verschiedener Anteilsklassen werden bewusst nicht kopiert. Fuer die
-- bestaetigten ISINs werden ein sauberer Ausgangswert und danach Monatswerte erfasst.

-- Wenn ein historischer Anteilspreis korrigiert wird, werden alle spaeteren
-- Monatsveraenderungen derselben ISIN in Datumsreihenfolge neu berechnet.
create or replace function private.la_recalculate_later_fund_changes_v31()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  later_value record;
  previous_price numeric(18,6);
begin
  if pg_trigger_depth() > 1 then
    return null;
  end if;

  for later_value in
    select fv.id, fv.value_date, fv.unit_price
    from public.fund_values fv
    where fv.fund_id = new.fund_id
      and fv.value_date > new.value_date
    order by fv.value_date
  loop
    select fv.unit_price
    into previous_price
    from public.fund_values fv
    where fv.fund_id = new.fund_id
      and fv.value_date < later_value.value_date
    order by fv.value_date desc
    limit 1;

    update public.fund_values
    set monthly_change_pct = case
      when previous_price is null or previous_price = 0 then null
      else round(((later_value.unit_price / previous_price) - 1) * 100, 4)
    end
    where id = later_value.id;
  end loop;

  return null;
end;
$$;

revoke all on function private.la_recalculate_later_fund_changes_v31() from public;

drop trigger if exists fund_values_recalculate_later_v31 on public.fund_values;
create trigger fund_values_recalculate_later_v31
after insert or update of unit_price, value_date on public.fund_values
for each row execute function private.la_recalculate_later_fund_changes_v31();

-- Ein bereits auf Kundenkonten angewendeter Monatsstand darf nicht unbemerkt
-- geaendert werden. Korrekturen abgeschlossener Monate benoetigen spaeter einen
-- ausdruecklichen, protokollierten Neuaufbau und erfolgen nicht im Pilot-Dialog.
create or replace function private.la_protect_closed_fund_value_v31()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  protected_date date := old.value_date;
begin
  if exists (
    select 1
    from public.investment_snapshots snapshot
    where date_trunc('month', snapshot.value_date) = date_trunc('month', protected_date)
      and snapshot.note like 'Monatsfortschreibung%'
  ) then
    raise exception using
      errcode = '55000',
      message = 'INVESTMENT_MONAT_BEREITS_ABGESCHLOSSEN';
  end if;

  if tg_op = 'UPDATE'
    and date_trunc('month', new.value_date) <> date_trunc('month', old.value_date)
    and exists (
      select 1
      from public.investment_snapshots snapshot
      where date_trunc('month', snapshot.value_date) = date_trunc('month', new.value_date)
        and snapshot.note like 'Monatsfortschreibung%'
    )
  then
    raise exception using
      errcode = '55000',
      message = 'INVESTMENT_ZIELMONAT_BEREITS_ABGESCHLOSSEN';
  end if;

  if tg_op = 'DELETE' then
    return old;
  end if;
  return new;
end;
$$;

revoke all on function private.la_protect_closed_fund_value_v31() from public;

drop trigger if exists fund_values_protect_closed_month_v31 on public.fund_values;
create trigger fund_values_protect_closed_month_v31
before update of unit_price, value_date or delete on public.fund_values
for each row execute function private.la_protect_closed_fund_value_v31();

-- ---------------------------------------------------------------------------
-- 3. Einheitliche, nicht editierbare Modellannahmen
-- ---------------------------------------------------------------------------

alter table public.investment_accounts
  add column if not exists model_tax_rate_pct numeric(6,3) not null default 30
    check (model_tax_rate_pct between 0 and 100);

-- SQL-Editor-Läufe besitzen keine auth.uid(). In diesem Fall bleiben bestehende
-- Bearbeiterangaben erhalten, statt versehentlich auf NULL gesetzt zu werden.
create or replace function private.set_investment_actor()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  actor_id uuid := (select auth.uid());
begin
  if actor_id is not null then
    if tg_op = 'INSERT' then
      new.created_by := actor_id;
    end if;
    new.updated_by := actor_id;
  end if;
  return new;
end;
$$;

revoke all on function private.set_investment_actor() from public;

update public.investment_accounts
set acquisition_cost_pct = 2.5,
    acquisition_cost_months = 60,
    contribution_admin_cost_pct = 9.5,
    asset_admin_contractual_monthly_per_10000_cents = 208,
    asset_admin_monthly_per_10000_cents = 125,
    fund_cost_pct = 0.77,
    effective_cost_pct = 1.88,
    insurance_investment_exemption_pct = 15,
    expected_return_pct = 6,
    model_tax_rate_pct = 30;

create or replace function private.apply_standard_investment_assumptions()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.acquisition_cost_pct := 2.5;
  new.acquisition_cost_months := 60;
  new.contribution_admin_cost_pct := 9.5;
  new.asset_admin_contractual_monthly_per_10000_cents := 208;
  new.asset_admin_monthly_per_10000_cents := 125;
  new.fund_cost_pct := 0.77;
  new.effective_cost_pct := 1.88;
  new.insurance_investment_exemption_pct := 15;
  new.expected_return_pct := 6;
  new.model_tax_rate_pct := 30;
  return new;
end;
$$;

revoke all on function private.apply_standard_investment_assumptions() from public;

drop trigger if exists investment_accounts_apply_standard_assumptions
  on public.investment_accounts;
create trigger investment_accounts_apply_standard_assumptions
before insert or update on public.investment_accounts
for each row execute function private.apply_standard_investment_assumptions();

-- ---------------------------------------------------------------------------
-- 4. Kunden duerfen ihren automatisch angelegten Startwert erzeugen und danach
--    den Monatsverlauf nur noch lesen. Admin und Backoffice verwalten den Verlauf.
-- ---------------------------------------------------------------------------

create or replace function private.la_can_insert_initial_snapshot_v31(
  target_investment_id uuid,
  target_value_cents bigint,
  target_contributions_cents bigint,
  target_note text
)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.investment_accounts account
    where account.id = target_investment_id
      and account.customer_id = (select auth.uid())
      and account.current_value_cents = target_value_cents
      and account.total_contributions_cents = target_contributions_cents
      and coalesce(target_note, '') = 'Startwert'
      and not exists (
        select 1
        from public.investment_snapshots snapshot
        where snapshot.investment_id = target_investment_id
      )
  );
$$;

revoke all on function private.la_can_insert_initial_snapshot_v31(uuid, bigint, bigint, text) from public;
grant execute on function private.la_can_insert_initial_snapshot_v31(uuid, bigint, bigint, text) to authenticated;

drop policy if exists investment_snapshots_access on public.investment_snapshots;
drop policy if exists investment_snapshots_customer_select_v31 on public.investment_snapshots;
drop policy if exists investment_snapshots_customer_insert_initial_v31 on public.investment_snapshots;
drop policy if exists investment_snapshots_staff_all_v31 on public.investment_snapshots;

create policy investment_snapshots_customer_select_v31
on public.investment_snapshots for select to authenticated
using ((select private.can_access_investment(investment_id)));

create policy investment_snapshots_customer_insert_initial_v31
on public.investment_snapshots for insert to authenticated
with check (
  (select private.la_can_insert_initial_snapshot_v31(
    investment_id,
    value_cents,
    contributions_cents,
    note
  ))
);

create policy investment_snapshots_staff_all_v31
on public.investment_snapshots for all to authenticated
using ((select private.is_staff()))
with check ((select private.is_staff()));

-- ---------------------------------------------------------------------------
-- 5. Nachvollziehbarer Monatsabschluss mit aussagekraeftigem Ergebnis
-- ---------------------------------------------------------------------------

create or replace function public.close_investment_month(p_value_date date)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  account_row record;
  allocation_total numeric;
  allocation_count integer;
  value_count integer;
  weighted_change numeric;
  elapsed_months integer;
  acquisition_cost numeric;
  contribution_admin_cost numeric;
  asset_admin_cost numeric;
  net_contribution numeric;
  next_value bigint;
  total_active_count integer := 0;
  already_closed_count integer := 0;
  processed_count integer := 0;
  skipped_count integer := 0;
begin
  if not (select private.is_staff()) then
    raise exception 'staff access required';
  end if;

  if p_value_date is null then
    raise exception 'value date required';
  end if;

  select count(*)::integer
  into total_active_count
  from public.investment_accounts
  where status = 'active';

  select count(*)::integer
  into already_closed_count
  from public.investment_accounts account
  where account.status = 'active'
    and exists (
      select 1
      from public.investment_snapshots snapshot
      where snapshot.investment_id = account.id
        and date_trunc('month', snapshot.value_date) = date_trunc('month', p_value_date)
    );

  for account_row in
    select account.*
    from public.investment_accounts account
    where account.status = 'active'
      and not exists (
        select 1
        from public.investment_snapshots snapshot
        where snapshot.investment_id = account.id
          and date_trunc('month', snapshot.value_date) = date_trunc('month', p_value_date)
      )
  loop
    select
      coalesce(sum(allocation.allocation_pct), 0),
      count(allocation.fund_id)::integer,
      count(value.id)::integer,
      coalesce(sum((allocation.allocation_pct / 100) * (value.monthly_change_pct / 100)), 0)
    into allocation_total, allocation_count, value_count, weighted_change
    from public.investment_allocations allocation
    left join public.fund_values value
      on value.fund_id = allocation.fund_id
      and value.value_date = p_value_date
    where allocation.investment_id = account_row.id;

    if allocation_count = 0
      or allocation_count <> value_count
      or allocation_total < 99.5
      or allocation_total > 100.5
      or exists (
        select 1
        from public.investment_allocations allocation
        join public.fund_values value
          on value.fund_id = allocation.fund_id
          and value.value_date = p_value_date
        where allocation.investment_id = account_row.id
          and value.monthly_change_pct is null
      )
    then
      skipped_count := skipped_count + 1;
      continue;
    end if;

    elapsed_months := case
      when account_row.contract_start_date is null then account_row.acquisition_cost_months
      else greatest(
        0,
        (extract(year from age(p_value_date, account_row.contract_start_date))::integer * 12)
          + extract(month from age(p_value_date, account_row.contract_start_date))::integer
      )
    end;

    acquisition_cost := case
      when elapsed_months < account_row.acquisition_cost_months
        and account_row.acquisition_cost_months > 0
      then account_row.agreed_contribution_sum_cents
        * account_row.acquisition_cost_pct / 100
        / account_row.acquisition_cost_months
      else 0
    end;

    contribution_admin_cost := account_row.monthly_contribution_cents
      * account_row.contribution_admin_cost_pct / 100;
    asset_admin_cost := account_row.current_value_cents / 1000000.0
      * account_row.asset_admin_monthly_per_10000_cents;

    net_contribution := greatest(
      0,
      account_row.monthly_contribution_cents
        - acquisition_cost
        - contribution_admin_cost
    );

    next_value := greatest(
      0,
      round((account_row.current_value_cents + net_contribution - asset_admin_cost) * (1 + weighted_change))
    );

    update public.investment_accounts
    set current_value_cents = next_value,
        total_contributions_cents = total_contributions_cents + account_row.monthly_contribution_cents,
        last_valuation_date = p_value_date,
        updated_at = now()
    where id = account_row.id;

    insert into public.investment_snapshots
      (investment_id, value_date, value_cents, contributions_cents, note)
    values
      (
        account_row.id,
        p_value_date,
        next_value,
        account_row.total_contributions_cents + account_row.monthly_contribution_cents,
        'Monatsfortschreibung anhand der Fondsaufteilung und hinterlegten Versicherungskosten'
      )
    on conflict (investment_id, value_date) do nothing;

    processed_count := processed_count + 1;
  end loop;

  return jsonb_build_object(
    'total_active', total_active_count,
    'processed', processed_count,
    'skipped', skipped_count,
    'already_closed', already_closed_count
  );
end;
$$;

revoke all on function public.close_investment_month(date) from public;
grant execute on function public.close_investment_month(date) to authenticated;

commit;

select
  'loewenass_v31_investments_und_identifikation_erfolgreich' as result,
  (
    select count(*)
    from public.investment_funds
    where is_active
      and isin in ('LU0099574567', 'LU0122379950', 'LU0172157280', 'IE00BGV5VN51')
  ) as correct_active_fund_count,
  (
    select count(*)
    from information_schema.columns
    where table_schema = 'public'
      and table_name = 'la_customer_master_data_v25'
      and column_name in ('birth_date', 'birth_place', 'identity_document_type', 'identity_document_number')
  ) as new_master_data_column_count,
  (
    select count(*)
    from information_schema.columns
    where table_schema = 'public'
      and table_name = 'investment_accounts'
      and column_name = 'model_tax_rate_pct'
  ) as model_tax_column_count;
