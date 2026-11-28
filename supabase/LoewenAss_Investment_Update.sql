-- LöwenAss Kundenapp – Investments, Fondsmonatswerte und Sparziele
-- Erweiterung zum Pilot-Setup, sicher mehrfach ausführbar

begin;

create table if not exists public.investment_funds (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  short_name text not null,
  isin text not null unique,
  provider text not null,
  share_class text not null,
  currency text not null default 'EUR' check (currency ~ '^[A-Z]{3}$'),
  sort_order integer not null default 0,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Frühere, nicht vom Auftraggeber bestaetigte Anteilsklassen bleiben erhalten,
-- werden aber nicht mehr zur Auswahl angeboten.
update public.investment_funds
set is_active = false, updated_at = now()
where isin in ('LU1642889601', 'LU1960219571', 'LU0368236583');

insert into public.investment_funds
  (name, short_name, isin, provider, share_class, currency, sort_order)
values
  ('Fidelity Funds – Global Technology Fund', 'Global Technology', 'LU0099574567', 'Fidelity International', 'A (EUR)', 'EUR', 10),
  ('BGF World Healthscience Fund', 'Healthscience', 'LU0122379950', 'BlackRock', 'A2 EUR', 'EUR', 20),
  ('BGF World Mining Fund', 'World Mining', 'LU0172157280', 'BlackRock', 'A2 EUR', 'EUR', 30),
  ('Xtrackers Artificial Intelligence & Big Data UCITS ETF', 'Artificial Intelligence', 'IE00BGV5VN51', 'DWS / Xtrackers', '1C', 'EUR', 40)
on conflict (isin) do update set
  name = excluded.name,
  short_name = excluded.short_name,
  provider = excluded.provider,
  share_class = excluded.share_class,
  currency = excluded.currency,
  sort_order = excluded.sort_order,
  is_active = true,
  updated_at = now();

create table if not exists public.fund_values (
  id uuid primary key default gen_random_uuid(),
  fund_id uuid not null references public.investment_funds(id) on delete cascade,
  value_date date not null,
  unit_price numeric(18,6) not null check (unit_price > 0),
  monthly_change_pct numeric(10,4),
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (fund_id, value_date)
);

create index if not exists fund_values_fund_date_idx
  on public.fund_values(fund_id, value_date desc);

create table if not exists public.investment_accounts (
  id uuid primary key default gen_random_uuid(),
  customer_id uuid not null references public.profiles(id) on delete restrict,
  contract_id uuid references public.contracts(id) on delete set null,
  title text not null,
  status text not null default 'active'
    check (status in ('active', 'paused', 'ended')),
  tax_model text not null default 'insurance'
    check (tax_model = 'insurance'),
  current_value_cents bigint not null default 0 check (current_value_cents >= 0),
  total_contributions_cents bigint not null default 0 check (total_contributions_cents >= 0),
  monthly_contribution_cents bigint not null default 0 check (monthly_contribution_cents >= 0),
  contract_start_date date,
  planned_payout_date date,
  planned_payout_age smallint check (planned_payout_age between 18 and 120),
  agreed_contribution_sum_cents bigint not null default 0 check (agreed_contribution_sum_cents >= 0),
  acquisition_cost_pct numeric(6,3) not null default 2.5 check (acquisition_cost_pct between 0 and 100),
  acquisition_cost_months smallint not null default 60 check (acquisition_cost_months between 1 and 600),
  contribution_admin_cost_pct numeric(6,3) not null default 9.5 check (contribution_admin_cost_pct between 0 and 100),
  asset_admin_contractual_monthly_per_10000_cents integer not null default 208 check (asset_admin_contractual_monthly_per_10000_cents >= 0),
  asset_admin_monthly_per_10000_cents integer not null default 125 check (asset_admin_monthly_per_10000_cents >= 0),
  fund_cost_pct numeric(6,3) not null default 0.77 check (fund_cost_pct between 0 and 100),
  effective_cost_pct numeric(6,3) not null default 1.88 check (effective_cost_pct between 0 and 100),
  insurance_investment_exemption_pct numeric(6,3) not null default 15 check (insurance_investment_exemption_pct between 0 and 100),
  expected_return_pct numeric(6,3) not null default 6
    check (expected_return_pct between 0 and 100),
  goal_type text not null default 'retirement'
    check (goal_type in ('retirement', 'car', 'home', 'travel')),
  goal_amount_cents bigint not null check (goal_amount_cents > 0),
  goal_target_date date,
  last_valuation_date date,
  created_by uuid references public.profiles(id) on delete set null,
  updated_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Ergänzt die Policenfelder auch dann, wenn eine frühere Pilotfassung bereits lief.
alter table public.investment_accounts
  add column if not exists contract_start_date date,
  add column if not exists planned_payout_date date,
  add column if not exists planned_payout_age smallint check (planned_payout_age between 18 and 120),
  add column if not exists agreed_contribution_sum_cents bigint not null default 0 check (agreed_contribution_sum_cents >= 0),
  add column if not exists acquisition_cost_pct numeric(6,3) not null default 2.5 check (acquisition_cost_pct between 0 and 100),
  add column if not exists acquisition_cost_months smallint not null default 60 check (acquisition_cost_months between 1 and 600),
  add column if not exists contribution_admin_cost_pct numeric(6,3) not null default 9.5 check (contribution_admin_cost_pct between 0 and 100),
  add column if not exists asset_admin_contractual_monthly_per_10000_cents integer not null default 208 check (asset_admin_contractual_monthly_per_10000_cents >= 0),
  add column if not exists asset_admin_monthly_per_10000_cents integer not null default 125 check (asset_admin_monthly_per_10000_cents >= 0),
  add column if not exists fund_cost_pct numeric(6,3) not null default 0.77 check (fund_cost_pct between 0 and 100),
  add column if not exists effective_cost_pct numeric(6,3) not null default 1.88 check (effective_cost_pct between 0 and 100),
  add column if not exists insurance_investment_exemption_pct numeric(6,3) not null default 15 check (insurance_investment_exemption_pct between 0 and 100);

create index if not exists investment_accounts_customer_idx
  on public.investment_accounts(customer_id);
create index if not exists investment_accounts_contract_idx
  on public.investment_accounts(contract_id);

create table if not exists public.investment_allocations (
  investment_id uuid not null references public.investment_accounts(id) on delete cascade,
  fund_id uuid not null references public.investment_funds(id) on delete restrict,
  allocation_pct numeric(6,3) not null check (allocation_pct > 0 and allocation_pct <= 100),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (investment_id, fund_id)
);

create table if not exists public.investment_snapshots (
  id uuid primary key default gen_random_uuid(),
  investment_id uuid not null references public.investment_accounts(id) on delete cascade,
  value_date date not null,
  value_cents bigint not null check (value_cents >= 0),
  contributions_cents bigint not null check (contributions_cents >= 0),
  note text,
  created_at timestamptz not null default now(),
  unique (investment_id, value_date)
);

create index if not exists investment_snapshots_account_date_idx
  on public.investment_snapshots(investment_id, value_date desc);

drop trigger if exists investment_funds_set_updated_at on public.investment_funds;
create trigger investment_funds_set_updated_at
before update on public.investment_funds
for each row execute function private.set_updated_at();

drop trigger if exists fund_values_set_updated_at on public.fund_values;
create trigger fund_values_set_updated_at
before update on public.fund_values
for each row execute function private.set_updated_at();

drop trigger if exists investment_accounts_set_updated_at on public.investment_accounts;
create trigger investment_accounts_set_updated_at
before update on public.investment_accounts
for each row execute function private.set_updated_at();

drop trigger if exists investment_allocations_set_updated_at on public.investment_allocations;
create trigger investment_allocations_set_updated_at
before update on public.investment_allocations
for each row execute function private.set_updated_at();

create or replace function private.set_investment_actor()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    new.created_by := (select auth.uid());
  end if;
  new.updated_by := (select auth.uid());
  return new;
end;
$$;

revoke all on function private.set_investment_actor() from public;

drop trigger if exists investment_accounts_set_actor on public.investment_accounts;
create trigger investment_accounts_set_actor
before insert or update on public.investment_accounts
for each row execute function private.set_investment_actor();

create or replace function private.set_fund_value_change()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  previous_price numeric(18,6);
begin
  select fv.unit_price
  into previous_price
  from public.fund_values fv
  where fv.fund_id = new.fund_id
    and fv.value_date < new.value_date
  order by fv.value_date desc
  limit 1;

  if previous_price is null or previous_price = 0 then
    new.monthly_change_pct := null;
  else
    new.monthly_change_pct := round(((new.unit_price / previous_price) - 1) * 100, 4);
  end if;

  if tg_op = 'INSERT' then
    new.created_by := (select auth.uid());
  end if;
  return new;
end;
$$;

revoke all on function private.set_fund_value_change() from public;

drop trigger if exists fund_values_calculate_change on public.fund_values;
create trigger fund_values_calculate_change
before insert or update on public.fund_values
for each row execute function private.set_fund_value_change();

create or replace function private.can_access_investment(target_investment_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.investment_accounts ia
    where ia.id = target_investment_id
      and (ia.customer_id = (select auth.uid()) or (select private.is_staff()))
  );
$$;

revoke all on function private.can_access_investment(uuid) from public;
grant execute on function private.can_access_investment(uuid) to authenticated;

alter table public.investment_funds enable row level security;
alter table public.fund_values enable row level security;
alter table public.investment_accounts enable row level security;
alter table public.investment_allocations enable row level security;
alter table public.investment_snapshots enable row level security;

revoke all on table public.investment_funds, public.fund_values,
  public.investment_accounts, public.investment_allocations,
  public.investment_snapshots from anon, authenticated;

grant select on table public.investment_funds, public.fund_values to authenticated;
grant select, insert, update, delete on table public.investment_accounts,
  public.investment_allocations, public.investment_snapshots to authenticated;
grant insert, update, delete on table public.investment_funds, public.fund_values to authenticated;

drop policy if exists investment_funds_authenticated_select on public.investment_funds;
create policy investment_funds_authenticated_select
on public.investment_funds for select to authenticated using (true);

drop policy if exists investment_funds_staff_write on public.investment_funds;
create policy investment_funds_staff_write
on public.investment_funds for all to authenticated
using ((select private.is_staff()))
with check ((select private.is_staff()));

drop policy if exists fund_values_authenticated_select on public.fund_values;
create policy fund_values_authenticated_select
on public.fund_values for select to authenticated using (true);

drop policy if exists fund_values_staff_write on public.fund_values;
create policy fund_values_staff_write
on public.fund_values for all to authenticated
using ((select private.is_staff()))
with check ((select private.is_staff()));

drop policy if exists investment_accounts_customer_select on public.investment_accounts;
create policy investment_accounts_customer_select
on public.investment_accounts for select to authenticated
using ((select auth.uid()) = customer_id);

drop policy if exists investment_accounts_customer_insert on public.investment_accounts;
create policy investment_accounts_customer_insert
on public.investment_accounts for insert to authenticated
with check ((select auth.uid()) = customer_id);

drop policy if exists investment_accounts_customer_update on public.investment_accounts;
create policy investment_accounts_customer_update
on public.investment_accounts for update to authenticated
using ((select auth.uid()) = customer_id)
with check ((select auth.uid()) = customer_id);

drop policy if exists investment_accounts_customer_delete on public.investment_accounts;
create policy investment_accounts_customer_delete
on public.investment_accounts for delete to authenticated
using ((select auth.uid()) = customer_id);

drop policy if exists investment_accounts_staff_all on public.investment_accounts;
create policy investment_accounts_staff_all
on public.investment_accounts for all to authenticated
using ((select private.is_staff()))
with check ((select private.is_staff()));

drop policy if exists investment_allocations_access on public.investment_allocations;
create policy investment_allocations_access
on public.investment_allocations for all to authenticated
using ((select private.can_access_investment(investment_id)))
with check ((select private.can_access_investment(investment_id)));

drop policy if exists investment_snapshots_access on public.investment_snapshots;
create policy investment_snapshots_access
on public.investment_snapshots for all to authenticated
using ((select private.can_access_investment(investment_id)))
with check ((select private.can_access_investment(investment_id)));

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
  processed_count integer := 0;
  skipped_count integer := 0;
begin
  if not (select private.is_staff()) then
    raise exception 'staff access required';
  end if;

  if p_value_date is null then
    raise exception 'value date required';
  end if;

  for account_row in
    select ia.*
    from public.investment_accounts ia
    where ia.status = 'active'
      and not exists (
        select 1 from public.investment_snapshots s
        where s.investment_id = ia.id
          and date_trunc('month', s.value_date) = date_trunc('month', p_value_date)
      )
  loop
    select
      coalesce(sum(a.allocation_pct), 0),
      count(a.fund_id)::integer,
      count(v.id)::integer,
      coalesce(sum((a.allocation_pct / 100) * (v.monthly_change_pct / 100)), 0)
    into allocation_total, allocation_count, value_count, weighted_change
    from public.investment_allocations a
    left join public.fund_values v
      on v.fund_id = a.fund_id and v.value_date = p_value_date
    where a.investment_id = account_row.id;

    if allocation_count = 0
      or allocation_count <> value_count
      or allocation_total < 99.5
      or allocation_total > 100.5
      or exists (
        select 1
        from public.investment_allocations a
        join public.fund_values v on v.fund_id = a.fund_id and v.value_date = p_value_date
        where a.investment_id = account_row.id and v.monthly_change_pct is null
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
      (account_row.id, p_value_date, next_value,
       account_row.total_contributions_cents + account_row.monthly_contribution_cents,
       'Monatsfortschreibung anhand der Fondsaufteilung und hinterlegten Versicherungskosten')
    on conflict (investment_id, value_date) do nothing;

    processed_count := processed_count + 1;
  end loop;

  return jsonb_build_object('processed', processed_count, 'skipped', skipped_count);
end;
$$;

revoke all on function public.close_investment_month(date) from public;
grant execute on function public.close_investment_month(date) to authenticated;

commit;

select
  'investment_setup_complete' as result,
  (select count(*) from public.investment_funds where is_active) as active_fund_count,
  (select count(*) from pg_tables where schemaname = 'public'
    and tablename in ('investment_funds', 'fund_values', 'investment_accounts', 'investment_allocations', 'investment_snapshots')) as app_table_count;
