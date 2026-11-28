-- ============================================================================
-- LOEWENASS V28: INTERNE KUNDENNOTIZEN, BERATERVERZEICHNIS UND ZUORDNUNG
-- ============================================================================
-- Als NEUES Query im Supabase SQL Editor ausfuehren.
-- Vorher oben rechts die Rolle "postgres" auswaehlen.
-- Das Skript loescht keine vorhandenen Kunden-, Vertrags- oder Zugangsdaten.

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
  if to_regclass('public.staff_access') is null then
    missing_objects := array_append(missing_objects, 'public.staff_access');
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
      message = 'V28-VORAUSSETZUNGEN FEHLEN: ' || array_to_string(missing_objects, ', ');
  end if;
end;
$$;

-- Das bestehende Mitarbeiterverzeichnis wird um die Kontaktdaten erweitert,
-- die Kunden bei einer Beraterzuordnung sehen duerfen.
alter table public.staff_access
  add column if not exists mobile text,
  add column if not exists is_customer_advisor boolean not null default false;

create or replace function private.normalize_staff_access()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.email := lower(trim(new.email));
  new.full_name := nullif(trim(coalesce(new.full_name, '')), '');
  new.mobile := nullif(trim(coalesce(new.mobile, '')), '');
  new.updated_at := now();

  if new.email = '' or new.email !~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$' then
    raise exception 'invalid_staff_email';
  end if;

  if new.role = 'advisor' then
    new.is_customer_advisor := true;
  end if;

  if new.email = 'info@loewenass.de' then
    new.role := 'admin';
    new.is_active := true;
  end if;

  return new;
end;
$$;

revoke all on function private.normalize_staff_access() from public;

update public.staff_access
set full_name = 'Alexander Pillig',
    mobile = '+49 160 91715903',
    is_customer_advisor = true
where email = 'info@loewenass.de';

update public.staff_access
set is_customer_advisor = true
where role = 'advisor';

-- Interne Notizen stehen bewusst in einer eigenen Tabelle. Kunden erhalten
-- weder Tabellenrechte noch eine Funktion, mit der diese Notizen lesbar waeren.
create table if not exists public.la_customer_notes_v28 (
  customer_id uuid primary key references public.profiles(id) on delete cascade,
  note text not null default '' check (char_length(note) <= 5000),
  updated_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

comment on table public.la_customer_notes_v28 is
  'Ausschliesslich intern sichtbare Kundennotizen fuer Administration und Backoffice.';

-- Die Zuordnung referenziert das Mitarbeiterverzeichnis per E-Mail. Dadurch
-- kann ein Beraterkontakt bereits gepflegt werden, bevor ein Portalzugang besteht.
create table if not exists public.la_customer_advisors_v28 (
  customer_id uuid primary key references public.profiles(id) on delete cascade,
  advisor_email text references public.staff_access(email) on update cascade on delete set null,
  updated_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists la_customer_advisors_v28_email_idx
  on public.la_customer_advisors_v28 (advisor_email);

create or replace function private.la_v28_set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

revoke all on function private.la_v28_set_updated_at() from public;

drop trigger if exists la_customer_notes_updated_at_v28
  on public.la_customer_notes_v28;
create trigger la_customer_notes_updated_at_v28
before update on public.la_customer_notes_v28
for each row execute function private.la_v28_set_updated_at();

drop trigger if exists la_customer_advisors_updated_at_v28
  on public.la_customer_advisors_v28;
create trigger la_customer_advisors_updated_at_v28
before update on public.la_customer_advisors_v28
for each row execute function private.la_v28_set_updated_at();

-- Berater werden ausschliesslich manuell durch Administration oder Backoffice
-- zugeordnet. Eine fruehere automatische V28-Zuordnung wird vollstaendig entfernt.
drop trigger if exists profiles_assign_default_advisor_v28 on public.profiles;
drop function if exists private.la_assign_default_advisor_v28();

-- V28 hatte bestehende Kunden einmalig automatisch dem Hauptkontakt zugeordnet.
-- Diese einmalige Bereinigung wird protokolliert, damit ein spaeteres erneutes
-- Ausfuehren des Queries keine inzwischen manuell gepflegten Zuordnungen loescht.
create table if not exists private.la_app_migrations (
  migration_key text primary key,
  applied_at timestamptz not null default now()
);

do $$
begin
  if not exists (
    select 1
    from private.la_app_migrations
    where migration_key = 'v28_manual_advisor_assignment'
  ) then
    delete from public.la_customer_advisors_v28;

    insert into private.la_app_migrations (migration_key)
    values ('v28_manual_advisor_assignment');
  end if;
end;
$$;

alter table public.la_customer_notes_v28 enable row level security;
alter table public.la_customer_advisors_v28 enable row level security;

revoke all on table public.la_customer_notes_v28 from anon, authenticated;
revoke all on table public.la_customer_advisors_v28 from anon, authenticated;

grant select, insert, update on table public.la_customer_notes_v28 to authenticated;
grant select, insert, update on table public.la_customer_advisors_v28 to authenticated;

grant select on table public.staff_access to authenticated;
grant insert (email, full_name, mobile, role, is_active, is_customer_advisor)
  on table public.staff_access to authenticated;
grant update (full_name, mobile, is_customer_advisor)
  on table public.staff_access to authenticated;

drop policy if exists la_customer_notes_staff_select_v28
  on public.la_customer_notes_v28;
create policy la_customer_notes_staff_select_v28
on public.la_customer_notes_v28 for select to authenticated
using ((select private.is_staff()));

drop policy if exists la_customer_notes_staff_insert_v28
  on public.la_customer_notes_v28;
create policy la_customer_notes_staff_insert_v28
on public.la_customer_notes_v28 for insert to authenticated
with check ((select private.is_staff()));

drop policy if exists la_customer_notes_staff_update_v28
  on public.la_customer_notes_v28;
create policy la_customer_notes_staff_update_v28
on public.la_customer_notes_v28 for update to authenticated
using ((select private.is_staff()))
with check ((select private.is_staff()));

drop policy if exists la_customer_advisors_staff_select_v28
  on public.la_customer_advisors_v28;
create policy la_customer_advisors_staff_select_v28
on public.la_customer_advisors_v28 for select to authenticated
using ((select private.is_staff()));

drop policy if exists la_customer_advisors_staff_insert_v28
  on public.la_customer_advisors_v28;
create policy la_customer_advisors_staff_insert_v28
on public.la_customer_advisors_v28 for insert to authenticated
with check ((select private.is_staff()));

drop policy if exists la_customer_advisors_staff_update_v28
  on public.la_customer_advisors_v28;
create policy la_customer_advisors_staff_update_v28
on public.la_customer_advisors_v28 for update to authenticated
using ((select private.is_staff()))
with check ((select private.is_staff()));

-- Die bestehende Normalisierung schuetzt das Hauptkonto weiterhin: Rolle und
-- Aktivstatus von info@loewenass.de werden bei jeder Aenderung festgesetzt.
drop policy if exists staff_access_contact_update_v28
  on public.staff_access;
create policy staff_access_contact_update_v28
on public.staff_access for update to authenticated
using ((select private.is_staff()))
with check ((select private.is_staff()));

-- Kunden erhalten nur genau den freigegebenen Kontakt ihres eigenen Beraters.
create or replace function public.la_my_advisor_v28()
returns table (
  full_name text,
  email text,
  mobile text
)
language sql
stable
security definer
set search_path = ''
as $$
  select
    coalesce(s.full_name, s.email) as full_name,
    s.email,
    s.mobile
  from public.profiles p
  join public.la_customer_advisors_v28 a on a.customer_id = p.id
  join public.staff_access s on s.email = a.advisor_email
  where p.id = (select auth.uid())
    and p.is_active
    and s.is_active
    and s.is_customer_advisor
  limit 1;
$$;

revoke all on function public.la_my_advisor_v28() from public, anon;
grant execute on function public.la_my_advisor_v28() to authenticated;

commit;

select
  'loewenass_v28_notizen_berater_erfolgreich' as result,
  to_regclass('public.la_customer_notes_v28') is not null as notes_ready,
  to_regclass('public.la_customer_advisors_v28') is not null as assignments_ready,
  (select count(*) from public.staff_access where is_customer_advisor) as advisor_count,
  (select count(*) from public.la_customer_advisors_v28 where advisor_email is not null) as assigned_customer_count;
