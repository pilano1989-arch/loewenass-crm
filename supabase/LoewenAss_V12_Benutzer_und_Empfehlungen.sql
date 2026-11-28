-- LöwenAss Kundenapp – UPDATE auf Benutzer- und Empfehlungsverwaltung
-- Stand: 04.09.2026
-- Dieses Skript ist fuer ein bereits eingerichtetes Projekt gedacht.
-- Es ist datenerhaltend und kann mehrfach ausgefuehrt werden.

begin;

create schema if not exists private;
revoke all on schema private from public;

alter table public.profiles add column if not exists is_active boolean not null default true;
alter table public.profiles add column if not exists deactivated_at timestamptz;
alter table public.profiles add column if not exists referral_code text;

create or replace function private.referral_code_for(p_user_id uuid)
returns text language sql immutable set search_path = ''
as $$ select 'LA-' || upper(substr(replace(p_user_id::text, '-', ''), 1, 10)); $$;
revoke all on function private.referral_code_for(uuid) from public;

update public.profiles set referral_code = private.referral_code_for(id)
where referral_code is null or trim(referral_code) = '';
alter table public.profiles alter column referral_code set not null;
create unique index if not exists profiles_referral_code_unique on public.profiles (upper(referral_code));

create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = ''
as $$
begin
  insert into public.profiles (id, email, full_name, phone, referral_code)
  values (
    new.id,
    coalesce(new.email, ''),
    nullif(trim(coalesce(new.raw_user_meta_data ->> 'full_name', '')), ''),
    nullif(trim(coalesce(new.raw_user_meta_data ->> 'phone', '')), ''),
    private.referral_code_for(new.id)
  )
  on conflict (id) do update set
    email = excluded.email,
    full_name = coalesce(public.profiles.full_name, excluded.full_name),
    phone = coalesce(public.profiles.phone, excluded.phone);
  return new;
end;
$$;
revoke all on function public.handle_new_user() from public, anon, authenticated;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created after insert or update of email on auth.users
for each row execute function public.handle_new_user();

create or replace function private.is_active_user()
returns boolean language sql stable security definer set search_path = ''
as $$ select exists (select 1 from public.profiles p where p.id = (select auth.uid()) and p.is_active); $$;
revoke all on function private.is_active_user() from public;
grant usage on schema private to authenticated;
grant execute on function private.is_active_user() to authenticated;

create or replace function private.is_staff()
returns boolean language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.profiles p
    where p.id = (select auth.uid()) and p.role in ('admin', 'backoffice') and p.is_active
  );
$$;
revoke all on function private.is_staff() from public;
grant execute on function private.is_staff() to authenticated;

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
create trigger referral_reward_levels_set_updated_at before update on public.referral_reward_levels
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
on conflict (milestone) do update set title = excluded.title, description = excluded.description, alternative_note = excluded.alternative_note;

create table if not exists public.referrals (
  id uuid primary key default gen_random_uuid(),
  referrer_id uuid not null references public.profiles(id) on delete restrict,
  referred_first_name text not null,
  status text not null default 'submitted' check (status in ('submitted', 'contacted', 'appointment', 'customer', 'declined', 'withdrawn')),
  became_customer_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists referrals_referrer_idx on public.referrals(referrer_id, created_at desc);
create index if not exists referrals_status_idx on public.referrals(status, created_at desc);
drop trigger if exists referrals_set_updated_at on public.referrals;
create trigger referrals_set_updated_at before update on public.referrals
for each row execute function private.set_updated_at();

create table if not exists public.referral_contacts (
  referral_id uuid primary key references public.referrals(id) on delete restrict,
  last_name text,
  email text,
  phone text,
  preferred_contact text not null default 'either' constraint referral_contacts_preferred_contact_check check (preferred_contact in ('email', 'phone', 'whatsapp', 'either')),
  consent_text_version text not null default '2026-09-04',
  consent_at timestamptz not null,
  created_at timestamptz not null default now(),
  constraint referral_contact_present check (
    nullif(trim(coalesce(email, '')), '') is not null or nullif(trim(coalesce(phone, '')), '') is not null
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
create trigger referral_reward_claims_set_updated_at before update on public.referral_reward_claims
for each row execute function private.set_updated_at();

create or replace function private.create_earned_referral_rewards()
returns trigger language plpgsql security definer set search_path = ''
as $$
declare confirmed_count integer;
begin
  select count(*)::integer into confirmed_count from public.referrals r
  where r.referrer_id = new.referrer_id and r.status = 'customer';
  insert into public.referral_reward_claims (referrer_id, reward_level_id)
  select new.referrer_id, level.id from public.referral_reward_levels level
  where level.is_active and level.milestone <= confirmed_count
  on conflict (referrer_id, reward_level_id) do nothing;
  return new;
end;
$$;
revoke all on function private.create_earned_referral_rewards() from public;
drop trigger if exists referrals_create_rewards on public.referrals;
create trigger referrals_create_rewards after insert or update of status on public.referrals
for each row execute function private.create_earned_referral_rewards();

create or replace function public.submit_referral(
  p_referral_code text, p_first_name text, p_last_name text, p_email text,
  p_phone text, p_preferred_contact text, p_consent boolean
)
returns uuid language plpgsql security definer set search_path = ''
as $$
declare target_referrer uuid; new_referral uuid; recent_count integer;
begin
  if not p_consent then raise exception 'consent_required'; end if;
  if length(trim(coalesce(p_first_name, ''))) < 2 then raise exception 'invalid_first_name'; end if;
  if nullif(trim(coalesce(p_email, '')), '') is null and nullif(trim(coalesce(p_phone, '')), '') is null then raise exception 'contact_required'; end if;
  if p_preferred_contact not in ('email', 'phone', 'whatsapp', 'either') then raise exception 'invalid_contact_method'; end if;
  select p.id into target_referrer from public.profiles p
  where upper(p.referral_code) = upper(trim(p_referral_code)) and p.is_active;
  if target_referrer is null then raise exception 'invalid_referral_code'; end if;
  select count(*)::integer into recent_count from public.referrals r
  where r.referrer_id = target_referrer and r.created_at >= now() - interval '24 hours';
  if recent_count >= 5 then raise exception 'rate_limit'; end if;
  insert into public.referrals (referrer_id, referred_first_name)
  values (target_referrer, left(trim(p_first_name), 80)) returning id into new_referral;
  insert into public.referral_contacts (referral_id, last_name, email, phone, preferred_contact, consent_at)
  values (new_referral, nullif(left(trim(coalesce(p_last_name, '')), 100), ''),
    nullif(lower(left(trim(coalesce(p_email, '')), 200)), ''),
    nullif(left(trim(coalesce(p_phone, '')), 60), ''), p_preferred_contact, now());
  return new_referral;
end;
$$;
revoke all on function public.submit_referral(text, text, text, text, text, text, boolean) from public;
grant execute on function public.submit_referral(text, text, text, text, text, text, boolean) to anon, authenticated;

alter table public.referral_reward_levels enable row level security;
alter table public.referrals enable row level security;
alter table public.referral_contacts enable row level security;
alter table public.referral_reward_claims enable row level security;
revoke all on table public.referral_reward_levels, public.referrals, public.referral_contacts, public.referral_reward_claims from anon, authenticated;
grant select, update on table public.referral_reward_levels to authenticated;
grant select, update on table public.referrals to authenticated;
grant select on table public.referral_contacts to authenticated;
grant select, update on table public.referral_reward_claims to authenticated;

drop policy if exists referral_levels_authenticated_select on public.referral_reward_levels;
create policy referral_levels_authenticated_select on public.referral_reward_levels for select to authenticated using ((select private.is_active_user()));
drop policy if exists referral_levels_staff_update on public.referral_reward_levels;
create policy referral_levels_staff_update on public.referral_reward_levels for update to authenticated using ((select private.is_staff())) with check ((select private.is_staff()));
drop policy if exists referrals_customer_own_select on public.referrals;
create policy referrals_customer_own_select on public.referrals for select to authenticated using ((select auth.uid()) = referrer_id and (select private.is_active_user()));
drop policy if exists referrals_staff_select_all on public.referrals;
create policy referrals_staff_select_all on public.referrals for select to authenticated using ((select private.is_staff()));
drop policy if exists referrals_staff_update on public.referrals;
create policy referrals_staff_update on public.referrals for update to authenticated using ((select private.is_staff())) with check ((select private.is_staff()));
drop policy if exists referral_contacts_staff_select on public.referral_contacts;
create policy referral_contacts_staff_select on public.referral_contacts for select to authenticated using ((select private.is_staff()));
drop policy if exists referral_claims_customer_own_select on public.referral_reward_claims;
create policy referral_claims_customer_own_select on public.referral_reward_claims for select to authenticated using ((select auth.uid()) = referrer_id and (select private.is_active_user()));
drop policy if exists referral_claims_staff_select_all on public.referral_reward_claims;
create policy referral_claims_staff_select_all on public.referral_reward_claims for select to authenticated using ((select private.is_staff()));
drop policy if exists referral_claims_staff_update on public.referral_reward_claims;
create policy referral_claims_staff_update on public.referral_reward_claims for update to authenticated using ((select private.is_staff())) with check ((select private.is_staff()));

-- Kunden mit gesperrtem Profil koennen keine Geschaeftsdaten mehr lesen oder aendern.
drop policy if exists mandates_customer_own_select on public.mandates;
create policy mandates_customer_own_select on public.mandates for select to authenticated using ((select auth.uid()) = customer_id and (select private.is_active_user()));
drop policy if exists contracts_customer_own_select on public.contracts;
create policy contracts_customer_own_select on public.contracts for select to authenticated using ((select auth.uid()) = customer_id and (select private.is_active_user()));
drop policy if exists contracts_customer_own_insert on public.contracts;
create policy contracts_customer_own_insert on public.contracts for insert to authenticated with check ((select auth.uid()) = customer_id and (select private.is_active_user()));
drop policy if exists contracts_customer_own_update on public.contracts;
create policy contracts_customer_own_update on public.contracts for update to authenticated using ((select auth.uid()) = customer_id and (select private.is_active_user())) with check ((select auth.uid()) = customer_id and (select private.is_active_user()));
drop policy if exists investment_accounts_customer_select on public.investment_accounts;
create policy investment_accounts_customer_select on public.investment_accounts for select to authenticated using ((select auth.uid()) = customer_id and (select private.is_active_user()));
drop policy if exists investment_accounts_customer_insert on public.investment_accounts;
create policy investment_accounts_customer_insert on public.investment_accounts for insert to authenticated with check ((select auth.uid()) = customer_id and (select private.is_active_user()));
drop policy if exists investment_accounts_customer_update on public.investment_accounts;
create policy investment_accounts_customer_update on public.investment_accounts for update to authenticated using ((select auth.uid()) = customer_id and (select private.is_active_user())) with check ((select auth.uid()) = customer_id and (select private.is_active_user()));
drop policy if exists investment_accounts_customer_delete on public.investment_accounts;
create policy investment_accounts_customer_delete on public.investment_accounts for delete to authenticated using ((select auth.uid()) = customer_id and (select private.is_active_user()));

create or replace function private.can_access_investment(target_investment_id uuid)
returns boolean language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.investment_accounts account
    where account.id = target_investment_id
      and (((select auth.uid()) = account.customer_id and (select private.is_active_user())) or (select private.is_staff()))
  );
$$;
revoke all on function private.can_access_investment(uuid) from public;
grant execute on function private.can_access_investment(uuid) to authenticated;

-- Vollständige Kundenlöschung für den sicheren serverseitigen App-Endpunkt.
-- Vor der Nutzung sind gesetzliche Aufbewahrungs- und Nachweispflichten zu prüfen.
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
  if actor_role is null or actor_role not in ('admin', 'backoffice') then raise exception 'actor_not_authorized'; end if;
  if p_actor_id = p_customer_id then raise exception 'self_delete_forbidden'; end if;

  select p.role into target_role from public.profiles p where p.id = p_customer_id;
  if target_role is null or target_role <> 'customer' then raise exception 'target_not_customer'; end if;

  select count(*)::integer into contract_count from public.contracts where customer_id = p_customer_id;
  select count(*)::integer into mandate_count from public.mandates where customer_id = p_customer_id;
  select count(*)::integer into investment_count from public.investment_accounts where customer_id = p_customer_id;
  select count(*)::integer into referral_count from public.referrals where referrer_id = p_customer_id;

  delete from public.referral_contacts contact using public.referrals referral
  where contact.referral_id = referral.id and referral.referrer_id = p_customer_id;
  delete from public.referral_reward_claims where referrer_id = p_customer_id;
  delete from public.referrals where referrer_id = p_customer_id;
  delete from public.mandate_audit_events event using public.mandates mandate
  where event.mandate_id = mandate.id and mandate.customer_id = p_customer_id;
  delete from public.mandates where customer_id = p_customer_id;
  delete from public.investment_accounts where customer_id = p_customer_id;
  delete from public.contracts where customer_id = p_customer_id;

  delete from auth.users where id = p_customer_id;
  get diagnostics auth_account_count = row_count;
  if auth_account_count = 0 then delete from public.profiles where id = p_customer_id; end if;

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

select
  'v12_update_erfolgreich' as result,
  (select count(*) from pg_tables where schemaname = 'public' and tablename in ('referral_reward_levels','referrals','referral_contacts','referral_reward_claims')) as referral_table_count,
  (select count(*) from public.referral_reward_levels where is_active) as active_reward_count,
  (select count(*) from public.profiles where referral_code is not null) as profile_code_count;
