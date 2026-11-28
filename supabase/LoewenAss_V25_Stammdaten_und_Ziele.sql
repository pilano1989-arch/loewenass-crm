-- ============================================================================
-- LOEWENASS V25: GESCHUETZTE KUNDENSTAMMDATEN UND BERATUNGSZIELE
-- ============================================================================
-- Als NEUES Query im Supabase SQL Editor ausfuehren.
-- Vorher oben rechts die Rolle "postgres" auswaehlen.
-- Das Skript loescht und veraendert keine vorhandenen Kundendaten.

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
  if to_regprocedure('private.is_active_user()') is null then
    missing_objects := array_append(missing_objects, 'private.is_active_user()');
  end if;
  if to_regprocedure('private.is_staff()') is null then
    missing_objects := array_append(missing_objects, 'private.is_staff()');
  end if;

  if cardinality(missing_objects) > 0 then
    raise exception using
      errcode = '55000',
      message = 'V25-VORAUSSETZUNGEN FEHLEN: ' || array_to_string(missing_objects, ', ');
  end if;
end;
$$;

create table if not exists public.la_customer_master_data_v25 (
  customer_id uuid primary key references public.profiles(id) on delete cascade,
  first_name text,
  last_name text,
  street text,
  house_number text,
  postal_code text,
  city text,
  phone text,
  mobile text,
  iban text,
  bic text,
  bank_name text,
  marital_status text
    check (
      marital_status is null
      or marital_status in (
        'single',
        'married',
        'registered_partnership',
        'separated',
        'divorced',
        'widowed'
      )
    ),
  employment_status text
    check (
      employment_status is null
      or employment_status in (
        'self_employed',
        'public_service',
        'employed',
        'not_employed'
      )
    ),
  employer text,
  occupation text,
  goals text[] not null default '{}',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint la_customer_master_data_v25_goals_allowed check (
    goals <@ array[
      'Freizeit',
      'Gesundheit und Absicherung von Unfällen',
      'Erwerb eines Eigenheims',
      'Sicherstellung des Lebensstandards im Alter',
      'Vermögensaufbau',
      'Schutz gegen Einkommensausfall',
      'Flexible Auszahlung',
      'Hochzeit',
      'Gesicherte Ausbildung und Vorsorge für Ihre Kinder',
      'Absicherung der Familie',
      'Absicherung von Hab und Gut',
      'Steuervorteile und staatliche Förderungen'
    ]::text[]
  )
);

comment on table public.la_customer_master_data_v25 is
  'Geschuetzte erweiterte Kundenstammdaten und im Erstgespraech dokumentierte Ziele.';
comment on column public.la_customer_master_data_v25.iban is
  'IBAN ohne Leerzeichen; Zugriff ausschliesslich fuer den Kunden selbst sowie aktive Verwaltungskonten.';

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
  new.employer := nullif(trim(coalesce(new.employer, '')), '');
  new.occupation := nullif(trim(coalesce(new.occupation, '')), '');
  new.updated_at := now();
  return new;
end;
$$;

revoke all on function private.la_customer_master_data_updated_at_v25()
  from public;

drop trigger if exists la_customer_master_data_normalize_v25
  on public.la_customer_master_data_v25;
create trigger la_customer_master_data_normalize_v25
before insert or update on public.la_customer_master_data_v25
for each row execute function private.la_customer_master_data_updated_at_v25();

-- Bestehende Namen und Telefonnummern werden einmalig als Ausgangswert
-- uebernommen. Bereits vorhandene V25-Datensaetze bleiben unveraendert.
insert into public.la_customer_master_data_v25 (
  customer_id,
  first_name,
  last_name,
  phone
)
select
  p.id,
  nullif(split_part(trim(coalesce(p.full_name, '')), ' ', 1), ''),
  nullif(
    trim(
      substr(
        trim(coalesce(p.full_name, '')),
        length(split_part(trim(coalesce(p.full_name, '')), ' ', 1)) + 1
      )
    ),
    ''
  ),
  p.phone
from public.profiles p
where p.role = 'customer'
on conflict (customer_id) do nothing;

alter table public.la_customer_master_data_v25 enable row level security;

revoke all on table public.la_customer_master_data_v25
  from anon, authenticated;
grant select, insert, update on table public.la_customer_master_data_v25
  to authenticated;

drop policy if exists la_customer_master_data_own_select_v25
  on public.la_customer_master_data_v25;
create policy la_customer_master_data_own_select_v25
on public.la_customer_master_data_v25
for select to authenticated
using (
  customer_id = (select auth.uid())
  and (select private.is_active_user())
);

drop policy if exists la_customer_master_data_staff_select_v25
  on public.la_customer_master_data_v25;
create policy la_customer_master_data_staff_select_v25
on public.la_customer_master_data_v25
for select to authenticated
using ((select private.is_staff()));

drop policy if exists la_customer_master_data_own_insert_v25
  on public.la_customer_master_data_v25;
create policy la_customer_master_data_own_insert_v25
on public.la_customer_master_data_v25
for insert to authenticated
with check (
  customer_id = (select auth.uid())
  and (select private.is_active_user())
);

drop policy if exists la_customer_master_data_staff_insert_v25
  on public.la_customer_master_data_v25;
create policy la_customer_master_data_staff_insert_v25
on public.la_customer_master_data_v25
for insert to authenticated
with check ((select private.is_staff()));

drop policy if exists la_customer_master_data_own_update_v25
  on public.la_customer_master_data_v25;
create policy la_customer_master_data_own_update_v25
on public.la_customer_master_data_v25
for update to authenticated
using (
  customer_id = (select auth.uid())
  and (select private.is_active_user())
)
with check (
  customer_id = (select auth.uid())
  and (select private.is_active_user())
);

drop policy if exists la_customer_master_data_staff_update_v25
  on public.la_customer_master_data_v25;
create policy la_customer_master_data_staff_update_v25
on public.la_customer_master_data_v25
for update to authenticated
using ((select private.is_staff()))
with check ((select private.is_staff()));

commit;

select
  'loewenass_v25_stammdaten_und_ziele_erfolgreich' as result,
  to_regclass('public.la_customer_master_data_v25') is not null as table_ready,
  (select count(*) from public.la_customer_master_data_v25) as migrated_customer_count;
