-- LöwenAss Kundenapp – EINMALIGER KOMPLETTER NEUAUFBAU V15
-- Stand: 09.09.2026
--
-- Enthalten:
--   1. Anmeldung, feste Hauptadmin-Zuordnung und Kundenkonten
--   2. Maklermandatsvorlagen, Mandate, Audit-Protokoll und privater PDF-Speicher
--   3. Kundenvertraege
--   4. Fondsgebundene Versicherungen, Fondsaufteilung, Monatswerte und Ziele
--   5. Kundeneinladungen, Zugangssperren, Empfehlungen und Prämienverwaltung
--
-- Nicht enthalten: SEPA, allgemeiner Dokumentenupload, CRM-Anbindung und Chat.
--
-- WICHTIG:
--   * Dieses Skript loescht alle bisherigen LoewenAss-DATENBANKDATEN unwiderruflich.
--   * Geloescht werden Profile, Vertraege, Mandate, Empfehlungen, Investments
--     und Praemienstatus. Der private Storage-Bucket und vorhandene Dateien
--     bleiben bestehen, weil Supabase deren direkte Loeschung per SQL verbietet.
--   * Supabase-Authentication-Konten bleiben bestehen und werden danach neu
--     in public.profiles uebernommen. So bleibt ein vorhandener Admin-Login erhalten.
--   * Dieses Reset-Skript nur EINMAL fuer den gewuenschten Neustart ausfuehren.
--   * Im Supabase SQL Editor in einem NEUEN Query-Fenster vollstaendig ausfuehren.
--   * Danach keine alten LoewenAss-SQL-Dateien mehr ausfuehren.

begin;

-- =============================================================================
-- RESET: alte LoewenAss-Datenbankstruktur und Trigger entfernen
-- =============================================================================

-- Zuerst zwingend den alten Auth-Trigger entfernen. Andernfalls kann eine
-- fruehere handle_new_user()-Version waehrend des Neuaufbaus erneut ein Profil
-- ohne referral_code erzeugen.
drop trigger if exists on_auth_user_created on auth.users;
drop function if exists public.handle_new_user() cascade;

-- Diese erste Transaktion bewusst sofort festschreiben. Falls der spaetere
-- Neuaufbau irgendwo abbricht, kann der fehlerhafte Alt-Trigger dadurch nicht
-- erneut zurueckgerollt und aktiviert werden.
commit;

begin;

-- Nur die von LoewenAss angelegten Storage-Regeln neu aufbauen.
-- WICHTIG: storage.objects und storage.buckets duerfen in Supabase nicht direkt
-- per SQL geleert werden. Der vorhandene private Bucket wird unten weiterverwendet.
drop policy if exists mandate_files_authenticated_select on storage.objects;
drop policy if exists mandate_template_files_staff_insert on storage.objects;
drop policy if exists mandate_template_files_staff_update on storage.objects;
drop policy if exists mandate_template_files_staff_delete on storage.objects;

-- Alte oeffentliche App-Funktionen entfernen.
drop function if exists public.submit_referral(text, text, text, text, text, text, boolean) cascade;
drop function if exists public.close_investment_month(date) cascade;
drop function if exists public.admin_delete_customer_completely(uuid, uuid) cascade;

-- Alle 15 LoewenAss-App-Tabellen samt Daten, Triggern, Policies und Indizes loeschen.
drop table if exists
  public.investment_snapshots,
  public.investment_allocations,
  public.fund_values,
  public.investment_accounts,
  public.investment_funds,
  public.referral_reward_claims,
  public.referral_contacts,
  public.referrals,
  public.referral_reward_levels,
  public.contracts,
  public.mandate_audit_events,
  public.mandates,
  public.mandate_templates,
  public.staff_access,
  public.profiles
cascade;

-- Private Hilfsfunktionen ebenfalls vollstaendig neu aufbauen.
drop schema if exists private cascade;

-- =============================================================================
-- TEIL 1: Nutzerprofile und gemeinsame Sicherheitsfunktionen
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. Interne Hilfsfunktionen und Nutzerprofile
-- -----------------------------------------------------------------------------

create schema if not exists private;
revoke all on schema private from public;

create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  email text not null,
  full_name text,
  phone text,
  role text not null default 'customer'
    check (role in ('customer', 'admin', 'backoffice', 'advisor')),
  advisor_id uuid references public.profiles(id) on delete set null,
  is_active boolean not null default true,
  deactivated_at timestamptz,
  referral_code text not null
    default ('LA-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 10))),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create or replace function private.referral_code_for(p_user_id uuid)
returns text
language sql
immutable
set search_path = ''
as $$
  select 'LA-' || upper(substr(replace(p_user_id::text, '-', ''), 1, 10));
$$;

revoke all on function private.referral_code_for(uuid) from public;

update public.profiles
set referral_code = private.referral_code_for(id)
where referral_code is null or trim(referral_code) = '';

-- Dieses Verzeichnis ist die verbindliche Zuordnung fuer Mitarbeiterkonten.
-- Sobald unter Authentication ein Nutzer mit einer hier hinterlegten E-Mail-Adresse
-- angelegt wird, erhaelt dessen Profil automatisch die richtige Rolle.
create table if not exists public.staff_access (
  email text primary key,
  full_name text,
  role text not null check (role in ('admin', 'backoffice', 'advisor')),
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create or replace function private.normalize_staff_access()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.email := lower(trim(new.email));
  new.full_name := nullif(trim(coalesce(new.full_name, '')), '');
  new.updated_at := now();

  if new.email = '' or new.email !~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$' then
    raise exception 'invalid_staff_email';
  end if;

  if new.email = 'info@loewenass.de' then
    new.role := 'admin';
    new.is_active := true;
  end if;

  return new;
end;
$$;

revoke all on function private.normalize_staff_access() from public;

drop trigger if exists staff_access_normalize on public.staff_access;
create trigger staff_access_normalize
before insert or update on public.staff_access
for each row execute function private.normalize_staff_access();

-- Feste Startrolle. Weitere Mitarbeiter werden erst später über die
-- Mitarbeiterverwaltung mit ihrer dann festgelegten E-Mail-Adresse ergänzt.
insert into public.staff_access (email, full_name, role, is_active)
values
  ('info@loewenass.de', 'Löwen Assurance Administration', 'admin', true)
on conflict (email) do update
set full_name = excluded.full_name,
    role = excluded.role,
    is_active = excluded.is_active;

create or replace function private.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

revoke all on function private.set_updated_at() from public;

drop trigger if exists profiles_set_updated_at on public.profiles;
create trigger profiles_set_updated_at
before update on public.profiles
for each row execute function private.set_updated_at();

create or replace function private.sync_staff_access_profile()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'DELETE' then
    update public.profiles
    set role = 'customer',
        is_active = false,
        deactivated_at = now()
    where lower(trim(email)) = old.email
      and role in ('admin', 'backoffice', 'advisor');
    return old;
  end if;

  if tg_op = 'UPDATE' and old.email <> new.email then
    update public.profiles
    set role = 'customer',
        is_active = false,
        deactivated_at = now()
    where lower(trim(email)) = old.email
      and role in ('admin', 'backoffice', 'advisor');
  end if;

  update public.profiles
  set role = new.role,
      is_active = new.is_active,
      deactivated_at = case when new.is_active then null else now() end
  where lower(trim(email)) = new.email;

  return new;
end;
$$;

revoke all on function private.sync_staff_access_profile() from public;

drop trigger if exists staff_access_sync_profile on public.staff_access;
create trigger staff_access_sync_profile
after insert or update or delete on public.staff_access
for each row execute function private.sync_staff_access_profile();

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  assigned_role text := 'customer';
  assigned_active boolean := true;
  staff_name text;
begin
  select s.role, s.is_active, s.full_name
  into assigned_role, assigned_active, staff_name
  from public.staff_access s
  where s.email = lower(trim(coalesce(new.email, '')));

  if not found then
    assigned_role := 'customer';
    assigned_active := true;
    staff_name := null;
  end if;

  insert into public.profiles (
    id,
    email,
    full_name,
    phone,
    role,
    is_active,
    deactivated_at,
    referral_code
  )
  values (
    new.id,
    coalesce(new.email, ''),
    coalesce(
      nullif(trim(coalesce(new.raw_user_meta_data ->> 'full_name', '')), ''),
      staff_name
    ),
    nullif(trim(coalesce(new.raw_user_meta_data ->> 'phone', '')), ''),
    assigned_role,
    assigned_active,
    case when assigned_active then null else now() end,
    private.referral_code_for(new.id)
  )
  on conflict (id) do update
    set email = excluded.email,
        full_name = coalesce(public.profiles.full_name, excluded.full_name),
        phone = coalesce(public.profiles.phone, excluded.phone),
        role = case
          when assigned_role in ('admin', 'backoffice', 'advisor') then assigned_role
          when public.profiles.role in ('admin', 'backoffice', 'advisor') then 'customer'
          else public.profiles.role
        end,
        is_active = case
          when assigned_role in ('admin', 'backoffice', 'advisor') then assigned_active
          else public.profiles.is_active
        end,
        deactivated_at = case
          when assigned_role in ('admin', 'backoffice', 'advisor') and assigned_active then null
          when assigned_role in ('admin', 'backoffice', 'advisor') then now()
          else public.profiles.deactivated_at
        end,
        referral_code = coalesce(
          nullif(trim(public.profiles.referral_code), ''),
          excluded.referral_code
        );

  return new;
end;
$$;

revoke all on function public.handle_new_user() from public, anon, authenticated;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
after insert or update of email on auth.users
for each row execute function public.handle_new_user();

-- Bereits vorhandene Auth-Nutzer erhalten ebenfalls ein Profil.
insert into public.profiles (id, email, full_name, phone, referral_code)
select
  u.id,
  coalesce(u.email, ''),
  nullif(trim(coalesce(u.raw_user_meta_data ->> 'full_name', '')), ''),
  nullif(trim(coalesce(u.raw_user_meta_data ->> 'phone', '')), ''),
  private.referral_code_for(u.id)
from auth.users u
on conflict (id) do update
  set email = excluded.email,
      full_name = coalesce(public.profiles.full_name, excluded.full_name),
      phone = coalesce(public.profiles.phone, excluded.phone),
      referral_code = coalesce(
        nullif(trim(public.profiles.referral_code), ''),
        excluded.referral_code
      );

-- Erst nachdem der aktuelle Trigger installiert und alle Auth-Nutzer
-- abgeglichen wurden, wird die Pflichtbedingung wieder aktiviert.
update public.profiles
set referral_code = private.referral_code_for(id)
where referral_code is null or trim(referral_code) = '';

alter table public.profiles alter column referral_code set not null;
create unique index if not exists profiles_referral_code_unique
  on public.profiles (upper(referral_code));

-- Bereits vorhandene Konten mit den beiden Mitarbeiteradressen werden sofort
-- freigeschaltet und korrekt als Admin bzw. Backoffice eingestuft.
update public.profiles p
set role = s.role,
    is_active = s.is_active,
    deactivated_at = case when s.is_active then null else now() end
from public.staff_access s
where lower(trim(p.email)) = s.email;

create or replace function private.is_active_user()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.profiles p
    where p.id = (select auth.uid()) and p.is_active
  );
$$;

revoke all on function private.is_active_user() from public;

create or replace function private.is_staff()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.profiles p
    where p.id = (select auth.uid())
      and p.role in ('admin', 'backoffice')
      and p.is_active
  );
$$;

revoke all on function private.is_staff() from public;

create or replace function private.is_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.profiles p
    where p.id = (select auth.uid())
      and p.role = 'admin'
      and p.is_active
  );
$$;

revoke all on function private.is_admin() from public;
grant usage on schema private to authenticated;
grant execute on function private.is_staff() to authenticated;
grant execute on function private.is_active_user() to authenticated;
grant execute on function private.is_admin() to authenticated;

-- -----------------------------------------------------------------------------
-- 2. Mandatsvorlagen, Mandate und Ereignisprotokoll
-- -----------------------------------------------------------------------------

create table if not exists public.mandate_templates (
  id uuid primary key default gen_random_uuid(),
  version_label text not null unique,
  title text not null,
  storage_path text not null unique,
  document_sha256 text
    check (document_sha256 is null or document_sha256 ~ '^[0-9a-fA-F]{64}$'),
  is_active boolean not null default false,
  activated_at timestamptz,
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint active_template_is_complete check (
    not is_active or (activated_at is not null and document_sha256 is not null)
  )
);

create unique index if not exists mandate_templates_one_active
  on public.mandate_templates ((is_active))
  where is_active = true;

drop trigger if exists mandate_templates_set_updated_at
  on public.mandate_templates;
create trigger mandate_templates_set_updated_at
before update on public.mandate_templates
for each row execute function private.set_updated_at();

create table if not exists public.mandates (
  id uuid primary key default gen_random_uuid(),
  customer_id uuid not null references public.profiles(id) on delete restrict,
  template_id uuid not null references public.mandate_templates(id) on delete restrict,
  status text not null default 'draft'
    check (status in ('draft', 'signed', 'revoked')),

  customer_name_snapshot text not null,
  customer_email_snapshot text not null,
  street_snapshot text,
  postal_code_snapshot text,
  city_snapshot text,

  confirms_maklerauftrag boolean not null default false,
  confirms_maklervollmacht boolean not null default false,
  confirms_datenschutz boolean not null default false,

  signature_method text
    check (signature_method is null or signature_method in ('typed', 'drawn', 'external')),
  signed_at timestamptz,
  revoked_at timestamptz,
  signed_pdf_path text unique,
  document_sha256 text
    check (document_sha256 is null or document_sha256 ~ '^[0-9a-fA-F]{64}$'),
  evidence_sha256 text
    check (evidence_sha256 is null or evidence_sha256 ~ '^[0-9a-fA-F]{64}$'),
  ip_address_hash text,
  user_agent_hash text,

  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),

  constraint signed_mandate_is_complete check (
    status not in ('signed', 'revoked')
    or (
      confirms_maklerauftrag
      and confirms_maklervollmacht
      and confirms_datenschutz
      and signature_method is not null
      and signed_at is not null
      and signed_pdf_path is not null
      and document_sha256 is not null
      and evidence_sha256 is not null
    )
  ),
  constraint revoked_mandate_has_date check (
    status <> 'revoked' or revoked_at is not null
  )
);

create index if not exists mandates_customer_id_idx
  on public.mandates(customer_id);
create index if not exists mandates_status_idx
  on public.mandates(status);
create index if not exists mandates_created_at_idx
  on public.mandates(created_at desc);

drop trigger if exists mandates_set_updated_at on public.mandates;
create trigger mandates_set_updated_at
before update on public.mandates
for each row execute function private.set_updated_at();

-- Nach der Signatur bleiben Inhalt und Nachweise unveraenderbar.
-- Erlaubt ist nur die spaetere Kennzeichnung als widerrufen.
create or replace function private.protect_final_mandate()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if old.status = 'signed' then
    if new.status = 'revoked'
       and new.revoked_at is not null
       and (to_jsonb(new) - array['status', 'revoked_at', 'updated_at'])
           = (to_jsonb(old) - array['status', 'revoked_at', 'updated_at']) then
      return new;
    end if;

    raise exception 'Ein signiertes Mandat darf nicht mehr veraendert werden.';
  end if;

  if old.status = 'revoked' then
    raise exception 'Ein widerrufenes Mandat darf nicht mehr veraendert werden.';
  end if;

  return new;
end;
$$;

revoke all on function private.protect_final_mandate() from public;

drop trigger if exists mandates_protect_final on public.mandates;
create trigger mandates_protect_final
before update on public.mandates
for each row execute function private.protect_final_mandate();

create table if not exists public.mandate_audit_events (
  id uuid primary key default gen_random_uuid(),
  mandate_id uuid not null references public.mandates(id) on delete restrict,
  actor_id uuid references public.profiles(id) on delete set null,
  event_type text not null,
  event_at timestamptz not null default now(),
  metadata jsonb not null default '{}'::jsonb
);

create index if not exists mandate_audit_events_mandate_idx
  on public.mandate_audit_events(mandate_id, event_at);

-- -----------------------------------------------------------------------------
-- 3. Empfehlungen und Prämien
-- -----------------------------------------------------------------------------

create table if not exists public.referral_reward_levels (
  id uuid primary key default gen_random_uuid(),
  milestone integer not null unique check (milestone > 0),
  title text not null,
  description text not null,
  alternative_note text,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

drop trigger if exists referral_reward_levels_set_updated_at on public.referral_reward_levels;
create trigger referral_reward_levels_set_updated_at
before update on public.referral_reward_levels
for each row execute function private.set_updated_at();

insert into public.referral_reward_levels (milestone, title, description, alternative_note)
values
  (1, '50 € Amazon-Gutschein', 'Ein Dankeschön für den ersten bestätigten Neukunden.', null),
  (3, 'Apple AirPods', 'Das nächste Technik-Dankeschön nach drei bestätigten Neukunden.', 'Auf Wunsch ist eine vergleichbare Nicht-Apple-Alternative möglich.'),
  (5, 'Restaurantbesuch für zwei', 'LöwenAss lädt dich und eine Begleitperson zu einem Restaurantbesuch ein.', null),
  (10, 'Freizeitpark für zwei', 'Ein gemeinsamer Tag im Freizeitpark für dich und eine Begleitperson.', null),
  (11, 'Trikot deines Lieblingsvereins', 'Dein Wunschtrikot als persönliches Dankeschön.', null),
  (15, 'Apple Watch SE', 'Ein besonderer Meilenstein für 15 bestätigte Neukunden.', 'Auf Wunsch ist eine vergleichbare Nicht-Apple-Alternative möglich.'),
  (20, 'Neues iPhone', 'Das Dankeschön für 20 bestätigte Neukunden.', 'Auf Wunsch ist eine vergleichbare Nicht-Apple-Alternative möglich.')
on conflict (milestone) do update set
  title = excluded.title,
  description = excluded.description,
  alternative_note = excluded.alternative_note;

create table if not exists public.referrals (
  id uuid primary key default gen_random_uuid(),
  referrer_id uuid not null references public.profiles(id) on delete restrict,
  referred_first_name text not null,
  status text not null default 'submitted'
    check (status in ('submitted', 'contacted', 'appointment', 'customer', 'declined', 'withdrawn')),
  became_customer_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists referrals_referrer_idx on public.referrals(referrer_id, created_at desc);
create index if not exists referrals_status_idx on public.referrals(status, created_at desc);
drop trigger if exists referrals_set_updated_at on public.referrals;
create trigger referrals_set_updated_at
before update on public.referrals
for each row execute function private.set_updated_at();

create table if not exists public.referral_contacts (
  referral_id uuid primary key references public.referrals(id) on delete restrict,
  last_name text,
  email text,
  phone text,
  preferred_contact text not null default 'either'
    constraint referral_contacts_preferred_contact_check check (preferred_contact in ('email', 'phone', 'whatsapp', 'either')),
  consent_text_version text not null default '2026-09-04',
  consent_at timestamptz not null,
  created_at timestamptz not null default now(),
  constraint referral_contact_present check (
    nullif(trim(coalesce(email, '')), '') is not null
    or nullif(trim(coalesce(phone, '')), '') is not null
  )
);

alter table public.referral_contacts drop constraint if exists referral_contacts_preferred_contact_check;
alter table public.referral_contacts add constraint referral_contacts_preferred_contact_check
  check (preferred_contact in ('email', 'phone', 'whatsapp', 'either'));

create table if not exists public.referral_reward_claims (
  id uuid primary key default gen_random_uuid(),
  referrer_id uuid not null references public.profiles(id) on delete restrict,
  reward_level_id uuid not null references public.referral_reward_levels(id) on delete restrict,
  status text not null default 'earned',
  earned_at timestamptz not null default now(),
  fulfilled_at timestamptz,
  note text,
  updated_at timestamptz not null default now(),
  unique (referrer_id, reward_level_id)
);

alter table public.referral_reward_claims add column if not exists fulfilled_at timestamptz;
alter table public.referral_reward_claims drop constraint if exists referral_reward_claims_status_check;
alter table public.referral_reward_claims add constraint referral_reward_claims_status_check
  check (status in ('earned', 'confirmed', 'ordered', 'sent', 'paid', 'delivered'));

drop trigger if exists referral_reward_claims_set_updated_at on public.referral_reward_claims;
create trigger referral_reward_claims_set_updated_at
before update on public.referral_reward_claims
for each row execute function private.set_updated_at();

create or replace function private.create_earned_referral_rewards()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  confirmed_count integer;
begin
  select count(*)::integer into confirmed_count
  from public.referrals r
  where r.referrer_id = new.referrer_id and r.status = 'customer';

  insert into public.referral_reward_claims (referrer_id, reward_level_id)
  select new.referrer_id, level.id
  from public.referral_reward_levels level
  where level.is_active and level.milestone <= confirmed_count
  on conflict (referrer_id, reward_level_id) do nothing;

  return new;
end;
$$;

revoke all on function private.create_earned_referral_rewards() from public;
drop trigger if exists referrals_create_rewards on public.referrals;
create trigger referrals_create_rewards
after insert or update of status on public.referrals
for each row execute function private.create_earned_referral_rewards();

create or replace function public.submit_referral(
  p_referral_code text,
  p_first_name text,
  p_last_name text,
  p_email text,
  p_phone text,
  p_preferred_contact text,
  p_consent boolean
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  target_referrer uuid;
  new_referral uuid;
  recent_count integer;
begin
  if p_consent is distinct from true then raise exception 'consent_required'; end if;
  if length(trim(coalesce(p_first_name, ''))) < 2 then raise exception 'invalid_first_name'; end if;
  if nullif(trim(coalesce(p_email, '')), '') is null and nullif(trim(coalesce(p_phone, '')), '') is null then raise exception 'contact_required'; end if;
  if p_preferred_contact is null or p_preferred_contact not in ('email', 'phone', 'whatsapp', 'either') then raise exception 'invalid_contact_method'; end if;
  if nullif(trim(coalesce(p_email, '')), '') is not null
     and (length(trim(p_email)) > 200 or trim(p_email) !~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$') then
    raise exception 'invalid_email';
  end if;
  if (p_preferred_contact = 'email' and nullif(trim(coalesce(p_email, '')), '') is null)
     or (p_preferred_contact in ('phone', 'whatsapp') and nullif(trim(coalesce(p_phone, '')), '') is null) then
    raise exception 'contact_required';
  end if;

  select p.id into target_referrer
  from public.profiles p
  where upper(p.referral_code) = upper(trim(p_referral_code)) and p.is_active
  for update;
  if target_referrer is null then raise exception 'invalid_referral_code'; end if;

  -- Serialize requests for this referral code. A repeated submit within 24 hours
  -- returns the existing receipt without creating another lead or reward.
  select r.id into new_referral
  from public.referrals r join public.referral_contacts c on c.referral_id = r.id
  where r.referrer_id = target_referrer and r.created_at >= now() - interval '24 hours'
    and ((nullif(trim(coalesce(p_email, '')), '') is not null and c.email = lower(trim(p_email)))
      or (nullif(trim(coalesce(p_phone, '')), '') is not null and c.phone = trim(p_phone)))
  order by r.created_at limit 1;
  if new_referral is not null then return new_referral; end if;

  select count(*)::integer into recent_count
  from public.referrals r
  where r.referrer_id = target_referrer and r.created_at >= now() - interval '24 hours';
  if recent_count >= 5 then raise exception 'rate_limit'; end if;

  insert into public.referrals (referrer_id, referred_first_name)
  values (target_referrer, left(trim(p_first_name), 80))
  returning id into new_referral;

  insert into public.referral_contacts
    (referral_id, last_name, email, phone, preferred_contact, consent_at)
  values
    (new_referral,
     nullif(left(trim(coalesce(p_last_name, '')), 100), ''),
     nullif(lower(left(trim(coalesce(p_email, '')), 200)), ''),
     nullif(left(trim(coalesce(p_phone, '')), 60), ''),
     p_preferred_contact,
     now());

  return new_referral;
end;
$$;

revoke all on function public.submit_referral(text, text, text, text, text, text, boolean) from public;
grant execute on function public.submit_referral(text, text, text, text, text, text, boolean) to anon, authenticated;

-- -----------------------------------------------------------------------------
-- 4. Rechte und Row Level Security
-- -----------------------------------------------------------------------------

alter table public.profiles enable row level security;
alter table public.staff_access enable row level security;
alter table public.mandate_templates enable row level security;
alter table public.mandates enable row level security;
alter table public.mandate_audit_events enable row level security;
alter table public.referral_reward_levels enable row level security;
alter table public.referrals enable row level security;
alter table public.referral_contacts enable row level security;
alter table public.referral_reward_claims enable row level security;

revoke all on table public.profiles from anon, authenticated;
revoke all on table public.staff_access from anon, authenticated;
revoke all on table public.mandate_templates from anon, authenticated;
revoke all on table public.mandates from anon, authenticated;
revoke all on table public.mandate_audit_events from anon, authenticated;
revoke all on table public.referral_reward_levels from anon, authenticated;
revoke all on table public.referrals from anon, authenticated;
revoke all on table public.referral_contacts from anon, authenticated;
revoke all on table public.referral_reward_claims from anon, authenticated;

-- Profile entstehen ausschliesslich ueber Supabase Authentication und den
-- geschuetzten Trigger. Mitarbeiter duerfen nur Kundendaten aktualisieren.
grant select on table public.profiles to authenticated;
grant update (full_name, phone, advisor_id, is_active, deactivated_at)
  on table public.profiles to authenticated;

-- Mitarbeiterverzeichnis: Admin und Backoffice duerfen es lesen. Nur Admins
-- duerfen weitere Mitarbeiterrollen vormerken oder bestehende Rollen aendern.
grant select on table public.staff_access to authenticated;
grant insert (email, full_name, role, is_active)
  on table public.staff_access to authenticated;
grant update (full_name, role, is_active)
  on table public.staff_access to authenticated;
grant select, insert, update on table public.mandate_templates to authenticated;
grant select, insert, update on table public.mandates to authenticated;
grant select on table public.mandate_audit_events to authenticated;
grant select, update on table public.referral_reward_levels to authenticated;
grant select, update on table public.referrals to authenticated;
grant select on table public.referral_contacts to authenticated;
grant select, update on table public.referral_reward_claims to authenticated;

drop policy if exists profiles_customer_own_select on public.profiles;
create policy profiles_customer_own_select
on public.profiles for select
to authenticated
using ((select auth.uid()) = id);

drop policy if exists profiles_staff_select_all on public.profiles;
create policy profiles_staff_select_all
on public.profiles for select
to authenticated
using ((select private.is_staff()));

drop policy if exists profiles_staff_insert on public.profiles;

drop policy if exists staff_access_staff_select on public.staff_access;
create policy staff_access_staff_select
on public.staff_access for select
to authenticated
using ((select private.is_staff()));

drop policy if exists staff_access_admin_insert on public.staff_access;
create policy staff_access_admin_insert
on public.staff_access for insert
to authenticated
with check ((select private.is_staff()));

drop policy if exists staff_access_admin_update on public.staff_access;
create policy staff_access_admin_update
on public.staff_access for update
to authenticated
using (
  (select private.is_staff())
  and email <> 'info@loewenass.de'
)
with check (
  (select private.is_staff())
  and email <> 'info@loewenass.de'
);

drop policy if exists referral_levels_authenticated_select on public.referral_reward_levels;
create policy referral_levels_authenticated_select
on public.referral_reward_levels for select to authenticated
using ((select private.is_active_user()));

drop policy if exists referral_levels_staff_update on public.referral_reward_levels;
create policy referral_levels_staff_update
on public.referral_reward_levels for update to authenticated
using ((select private.is_staff())) with check ((select private.is_staff()));

drop policy if exists referrals_customer_own_select on public.referrals;
create policy referrals_customer_own_select
on public.referrals for select to authenticated
using ((select auth.uid()) = referrer_id and (select private.is_active_user()));

drop policy if exists referrals_staff_select_all on public.referrals;
create policy referrals_staff_select_all
on public.referrals for select to authenticated
using ((select private.is_staff()));

drop policy if exists referrals_staff_update on public.referrals;
create policy referrals_staff_update
on public.referrals for update to authenticated
using ((select private.is_staff())) with check ((select private.is_staff()));

drop policy if exists referral_contacts_staff_select on public.referral_contacts;
create policy referral_contacts_staff_select
on public.referral_contacts for select to authenticated
using ((select private.is_staff()));

drop policy if exists referral_claims_customer_own_select on public.referral_reward_claims;
create policy referral_claims_customer_own_select
on public.referral_reward_claims for select to authenticated
using ((select auth.uid()) = referrer_id and (select private.is_active_user()));

drop policy if exists referral_claims_staff_select_all on public.referral_reward_claims;
create policy referral_claims_staff_select_all
on public.referral_reward_claims for select to authenticated
using ((select private.is_staff()));

drop policy if exists referral_claims_staff_update on public.referral_reward_claims;
create policy referral_claims_staff_update
on public.referral_reward_claims for update to authenticated
using ((select private.is_staff())) with check ((select private.is_staff()));

drop policy if exists profiles_staff_update on public.profiles;
drop policy if exists profiles_staff_update_customers on public.profiles;
create policy profiles_staff_update_customers
on public.profiles for update
to authenticated
using (
  (select private.is_staff())
  and role = 'customer'
)
with check (
  (select private.is_staff())
  and role = 'customer'
);

drop policy if exists templates_authenticated_active_select
  on public.mandate_templates;
create policy templates_authenticated_active_select
on public.mandate_templates for select
to authenticated
using (is_active = true);

drop policy if exists templates_staff_select_all
  on public.mandate_templates;
create policy templates_staff_select_all
on public.mandate_templates for select
to authenticated
using ((select private.is_staff()));

drop policy if exists templates_staff_insert
  on public.mandate_templates;
create policy templates_staff_insert
on public.mandate_templates for insert
to authenticated
with check ((select private.is_staff()));

drop policy if exists templates_staff_update
  on public.mandate_templates;
create policy templates_staff_update
on public.mandate_templates for update
to authenticated
using ((select private.is_staff()))
with check ((select private.is_staff()));

drop policy if exists mandates_customer_own_select on public.mandates;
create policy mandates_customer_own_select
on public.mandates for select
to authenticated
using ((select auth.uid()) = customer_id and (select private.is_active_user()));

drop policy if exists mandates_staff_select_all on public.mandates;
create policy mandates_staff_select_all
on public.mandates for select
to authenticated
using ((select private.is_staff()));

drop policy if exists mandates_staff_insert on public.mandates;
create policy mandates_staff_insert
on public.mandates for insert
to authenticated
with check ((select private.is_staff()));

drop policy if exists mandates_staff_update on public.mandates;
create policy mandates_staff_update
on public.mandates for update
to authenticated
using ((select private.is_staff()))
with check ((select private.is_staff()));

drop policy if exists audit_customer_own_select
  on public.mandate_audit_events;
create policy audit_customer_own_select
on public.mandate_audit_events for select
to authenticated
using (
  exists (
    select 1
    from public.mandates m
    where m.id = mandate_id
      and m.customer_id = (select auth.uid())
      and (select private.is_active_user())
  )
);

drop policy if exists audit_staff_select_all
  on public.mandate_audit_events;
create policy audit_staff_select_all
on public.mandate_audit_events for select
to authenticated
using ((select private.is_staff()));

-- -----------------------------------------------------------------------------
-- 4. Privater PDF-Speicher
-- -----------------------------------------------------------------------------

insert into storage.buckets (
  id,
  name,
  public,
  file_size_limit,
  allowed_mime_types
)
values (
  'loewenass-mandates',
  'loewenass-mandates',
  false,
  10485760,
  array['application/pdf']
)
on conflict (id) do update
set
  public = false,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

-- Ordnerstruktur:
-- templates/<version>.pdf
-- signed/<customer-uuid>/<mandate-uuid>.pdf

drop policy if exists mandate_files_authenticated_select on storage.objects;
create policy mandate_files_authenticated_select
on storage.objects for select
to authenticated
using (
  bucket_id = 'loewenass-mandates'
  and (
    (storage.foldername(name))[1] = 'templates'
    or (
      (storage.foldername(name))[1] = 'signed'
      and (storage.foldername(name))[2] = (select auth.uid())::text
      and (select private.is_active_user())
    )
    or (select private.is_staff())
  )
);

-- Mitarbeiter duerfen nur Vorlagen hochladen oder austauschen.
-- Signierte PDFs werden ausschliesslich serverseitig erzeugt und nie ueberschrieben.
drop policy if exists mandate_template_files_staff_insert on storage.objects;
create policy mandate_template_files_staff_insert
on storage.objects for insert
to authenticated
with check (
  bucket_id = 'loewenass-mandates'
  and (storage.foldername(name))[1] = 'templates'
  and (select private.is_staff())
);

drop policy if exists mandate_template_files_staff_update on storage.objects;
create policy mandate_template_files_staff_update
on storage.objects for update
to authenticated
using (
  bucket_id = 'loewenass-mandates'
  and (storage.foldername(name))[1] = 'templates'
  and (select private.is_staff())
)
with check (
  bucket_id = 'loewenass-mandates'
  and (storage.foldername(name))[1] = 'templates'
  and (select private.is_staff())
);

drop policy if exists mandate_template_files_staff_delete on storage.objects;
create policy mandate_template_files_staff_delete
on storage.objects for delete
to authenticated
using (
  bucket_id = 'loewenass-mandates'
  and (storage.foldername(name))[1] = 'templates'
  and (select private.is_staff())
);

-- =============================================================================
-- TEIL 2: Kundenvertraege
-- =============================================================================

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
using ((select auth.uid()) = customer_id and (select private.is_active_user()));

drop policy if exists contracts_customer_own_insert on public.contracts;
create policy contracts_customer_own_insert
on public.contracts for insert
to authenticated
with check ((select auth.uid()) = customer_id and (select private.is_active_user()));

drop policy if exists contracts_customer_own_update on public.contracts;
create policy contracts_customer_own_update
on public.contracts for update
to authenticated
using ((select auth.uid()) = customer_id and (select private.is_active_user()))
with check ((select auth.uid()) = customer_id and (select private.is_active_user()));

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

-- =============================================================================
-- TEIL 3: Fondsgebundene Investments und Monatsfortschreibung
-- =============================================================================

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

-- Im Pilot werden die Kosten- und Renditeannahmen bewusst zentral vorgegeben.
-- Dadurch muessen Kunden oder Backoffice keine versicherungsmathematischen
-- Eingaben pflegen und alle Modellrechnungen bleiben vergleichbar.
update public.investment_accounts
set acquisition_cost_pct = 2.5,
    acquisition_cost_months = 60,
    contribution_admin_cost_pct = 9.5,
    asset_admin_contractual_monthly_per_10000_cents = 208,
    asset_admin_monthly_per_10000_cents = 125,
    fund_cost_pct = 0.77,
    effective_cost_pct = 1.88,
    insurance_investment_exemption_pct = 15,
    expected_return_pct = 6
where acquisition_cost_pct <> 2.5
   or acquisition_cost_months <> 60
   or contribution_admin_cost_pct <> 9.5
   or asset_admin_contractual_monthly_per_10000_cents <> 208
   or asset_admin_monthly_per_10000_cents <> 125
   or fund_cost_pct <> 0.77
   or effective_cost_pct <> 1.88
   or insurance_investment_exemption_pct <> 15
   or expected_return_pct <> 6;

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
  return new;
end;
$$;

revoke all on function private.apply_standard_investment_assumptions() from public;

drop trigger if exists investment_accounts_apply_standard_assumptions
  on public.investment_accounts;
create trigger investment_accounts_apply_standard_assumptions
before insert or update on public.investment_accounts
for each row execute function private.apply_standard_investment_assumptions();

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
      and ((ia.customer_id = (select auth.uid()) and (select private.is_active_user())) or (select private.is_staff()))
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
on public.investment_funds for select to authenticated using ((select private.is_active_user()));

drop policy if exists investment_funds_staff_write on public.investment_funds;
create policy investment_funds_staff_write
on public.investment_funds for all to authenticated
using ((select private.is_staff()))
with check ((select private.is_staff()));

drop policy if exists fund_values_authenticated_select on public.fund_values;
create policy fund_values_authenticated_select
on public.fund_values for select to authenticated using ((select private.is_active_user()));

drop policy if exists fund_values_staff_write on public.fund_values;
create policy fund_values_staff_write
on public.fund_values for all to authenticated
using ((select private.is_staff()))
with check ((select private.is_staff()));

drop policy if exists investment_accounts_customer_select on public.investment_accounts;
create policy investment_accounts_customer_select
on public.investment_accounts for select to authenticated
using ((select auth.uid()) = customer_id and (select private.is_active_user()));

drop policy if exists investment_accounts_customer_insert on public.investment_accounts;
create policy investment_accounts_customer_insert
on public.investment_accounts for insert to authenticated
with check ((select auth.uid()) = customer_id and (select private.is_active_user()));

drop policy if exists investment_accounts_customer_update on public.investment_accounts;
create policy investment_accounts_customer_update
on public.investment_accounts for update to authenticated
using ((select auth.uid()) = customer_id and (select private.is_active_user()))
with check ((select auth.uid()) = customer_id and (select private.is_active_user()));

drop policy if exists investment_accounts_customer_delete on public.investment_accounts;
create policy investment_accounts_customer_delete
on public.investment_accounts for delete to authenticated
using ((select auth.uid()) = customer_id and (select private.is_active_user()));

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

-- =============================================================================
-- TEIL 4: Vollständige Kundenlöschung durch Admin oder Backoffice
-- =============================================================================
-- Die Funktion ist ausschließlich für den serverseitigen App-Endpunkt bestimmt.
-- Sie entfernt den Auth-Zugang und alle aktuell von der App geführten Datenbankdaten
-- in einer Datenbanktransaktion. Private Mandatsdateien entfernt der Server-Endpunkt
-- anschließend über die Storage-API. Vor der Nutzung sind gesetzliche Aufbewahrungs-
-- und Nachweispflichten außerhalb der App zu prüfen.

create or replace function public.admin_delete_customer_completely(
  p_actor_id uuid,
  p_customer_id uuid
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  actor_role text;
  target_role text;
  contract_count integer;
  mandate_count integer;
  investment_count integer;
  referral_count integer;
  auth_account_count integer;
begin
  select p.role into actor_role
  from public.profiles p
  where p.id = p_actor_id and p.is_active;

  if actor_role is null or actor_role not in ('admin', 'backoffice') then
    raise exception 'actor_not_authorized';
  end if;
  if p_actor_id = p_customer_id then
    raise exception 'self_delete_forbidden';
  end if;

  select p.role into target_role
  from public.profiles p
  where p.id = p_customer_id;

  if target_role is null or target_role <> 'customer' then
    raise exception 'target_not_customer';
  end if;

  select count(*)::integer into contract_count from public.contracts where customer_id = p_customer_id;
  select count(*)::integer into mandate_count from public.mandates where customer_id = p_customer_id;
  select count(*)::integer into investment_count from public.investment_accounts where customer_id = p_customer_id;
  select count(*)::integer into referral_count from public.referrals where referrer_id = p_customer_id;

  delete from public.referral_contacts contact
  using public.referrals referral
  where contact.referral_id = referral.id
    and referral.referrer_id = p_customer_id;
  delete from public.referral_reward_claims where referrer_id = p_customer_id;
  delete from public.referrals where referrer_id = p_customer_id;

  delete from public.mandate_audit_events event
  using public.mandates mandate
  where event.mandate_id = mandate.id
    and mandate.customer_id = p_customer_id;
  delete from public.mandates where customer_id = p_customer_id;

  -- Fondsaufteilungen und Monatsstände werden über ON DELETE CASCADE entfernt.
  delete from public.investment_accounts where customer_id = p_customer_id;
  delete from public.contracts where customer_id = p_customer_id;

  -- Das Profil und die Supabase-Identitäten werden über den Auth-Account entfernt.
  delete from auth.users where id = p_customer_id;
  get diagnostics auth_account_count = row_count;
  if auth_account_count = 0 then
    delete from public.profiles where id = p_customer_id;
  end if;

  return jsonb_build_object(
    'customer_id', p_customer_id,
    'contracts', contract_count,
    'mandates', mandate_count,
    'investments', investment_count,
    'referrals', referral_count,
    'deleted', true
  );
end;
$$;

revoke all on function public.admin_delete_customer_completely(uuid, uuid) from public, anon, authenticated;
grant execute on function public.admin_delete_customer_completely(uuid, uuid) to service_role;

commit;

-- =============================================================================
-- ERFOLGSKONTROLLE
-- Erwartet: result = loewenass_neuaufbau_v15_erfolgreich,
-- app_table_count = 15, private_bucket_count = 1,
-- active_fund_count = 4, active_reward_count = 7,
-- admin_registry_count = 1 und
-- profile_referral_code_mismatch_count = 0 sowie
-- investment_assumption_mismatch_count = 0.
-- admin_auth_status zeigt zusaetzlich, ob fuer die Hauptadmin-Adresse bereits
-- ein Authentication-Benutzer existiert.
-- =============================================================================

select
  'loewenass_neuaufbau_v15_erfolgreich' as result,
  (
    select count(*)
    from pg_tables
    where schemaname = 'public'
      and tablename in (
        'profiles',
        'staff_access',
        'mandate_templates',
        'mandates',
        'mandate_audit_events',
        'contracts',
        'referral_reward_levels',
        'referrals',
        'referral_contacts',
        'referral_reward_claims',
        'investment_funds',
        'fund_values',
        'investment_accounts',
        'investment_allocations',
        'investment_snapshots'
      )
  ) as app_table_count,
  (
    select count(*)
    from storage.buckets
    where id = 'loewenass-mandates'
      and public = false
  ) as private_bucket_count,
  (
    select count(*)
    from public.investment_funds
    where is_active
  ) as active_fund_count,
  (
    select count(*)
    from public.referral_reward_levels
    where is_active
  ) as active_reward_count,
  (
    select count(*)
    from public.staff_access
    where email = 'info@loewenass.de'
      and role = 'admin'
      and is_active
  ) as admin_registry_count,
  case
    when exists (
      select 1 from public.profiles
      where lower(trim(email)) = 'info@loewenass.de'
        and role = 'admin'
        and is_active
    ) then 'bereit'
    else 'authentication-benutzer-fehlt'
  end as admin_auth_status,
  (
    select count(*)
    from public.profiles
    where referral_code is null
       or trim(referral_code) = ''
  ) as profile_referral_code_mismatch_count,
  (
    select count(*)
    from public.investment_accounts
    where acquisition_cost_pct <> 2.5
       or acquisition_cost_months <> 60
       or contribution_admin_cost_pct <> 9.5
       or asset_admin_contractual_monthly_per_10000_cents <> 208
       or asset_admin_monthly_per_10000_cents <> 125
       or fund_cost_pct <> 0.77
       or effective_cost_pct <> 1.88
       or insurance_investment_exemption_pct <> 15
       or expected_return_pct <> 6
  ) as investment_assumption_mismatch_count;
