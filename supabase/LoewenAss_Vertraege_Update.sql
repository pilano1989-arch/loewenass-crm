-- LöwenAss Kundenapp – Vertragsübersicht für Kunden und Administration
-- Erweiterung zum Pilot-Setup, sicher mehrfach ausführbar

begin;

create table if not exists public.contracts (
  id uuid primary key default gen_random_uuid(),
  customer_id uuid not null references public.profiles(id) on delete restrict,
  category text not null,
  provider text not null,
  product_name text not null,
  contract_number text,
  status text not null default 'active'
    check (status in ('active', 'pending', 'ended', 'cancelled')),
  start_date date,
  end_date date,
  payment_frequency text not null default 'unknown'
    check (payment_frequency in ('monthly', 'quarterly', 'semiannual', 'annual', 'single', 'unknown')),
  contribution_cents bigint
    check (contribution_cents is null or contribution_cents >= 0),
  notes text,
  created_by uuid references public.profiles(id) on delete set null,
  updated_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint contracts_end_after_start check (
    end_date is null or start_date is null or end_date >= start_date
  )
);

create index if not exists contracts_customer_id_idx
  on public.contracts(customer_id);
create index if not exists contracts_status_idx
  on public.contracts(status);
create index if not exists contracts_created_at_idx
  on public.contracts(created_at desc);

drop trigger if exists contracts_set_updated_at on public.contracts;
create trigger contracts_set_updated_at
before update on public.contracts
for each row execute function private.set_updated_at();

create or replace function private.set_contract_actor()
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

revoke all on function private.set_contract_actor() from public;

drop trigger if exists contracts_set_actor on public.contracts;
create trigger contracts_set_actor
before insert or update on public.contracts
for each row execute function private.set_contract_actor();

alter table public.contracts enable row level security;

revoke all on table public.contracts from anon, authenticated;
grant select, insert, update, delete on table public.contracts to authenticated;

drop policy if exists contracts_customer_own_select on public.contracts;
create policy contracts_customer_own_select
on public.contracts for select
to authenticated
using ((select auth.uid()) = customer_id);

drop policy if exists contracts_customer_own_insert on public.contracts;
create policy contracts_customer_own_insert
on public.contracts for insert
to authenticated
with check ((select auth.uid()) = customer_id);

drop policy if exists contracts_customer_own_update on public.contracts;
create policy contracts_customer_own_update
on public.contracts for update
to authenticated
using ((select auth.uid()) = customer_id)
with check ((select auth.uid()) = customer_id);

drop policy if exists contracts_staff_select_all on public.contracts;
create policy contracts_staff_select_all
on public.contracts for select
to authenticated
using ((select private.is_staff()));

drop policy if exists contracts_staff_insert on public.contracts;
create policy contracts_staff_insert
on public.contracts for insert
to authenticated
with check ((select private.is_staff()));

drop policy if exists contracts_staff_update on public.contracts;
create policy contracts_staff_update
on public.contracts for update
to authenticated
using ((select private.is_staff()))
with check ((select private.is_staff()));

drop policy if exists contracts_staff_delete on public.contracts;
create policy contracts_staff_delete
on public.contracts for delete
to authenticated
using ((select private.is_staff()));

commit;

select
  'contracts_setup_complete' as result,
  (select count(*) from pg_tables where schemaname = 'public' and tablename = 'contracts') as contracts_table_count;
