-- ============================================================================
-- LOEWENASS V17 OWNER SAFE
-- ============================================================================
-- Diese Datei ist absichtlich vollständig isoliert:
--   * KEIN ALTER TABLE an public.profiles
--   * KEIN DROP an vorhandenen Tabellen
--   * KEINE Fremdschlüssel auf vorhandene Tabellen
--   * KEINE E-Mail- oder Cron-Einrichtung
--   * KEINE Wiederverwendung älterer Löschfunktionsnamen
-- Sie kann als NEUES Query ausgeführt werden. V16 und ältere V17-Dateien nicht nutzen.

begin;

-- WICHTIG: Im Rollen-Dropdown des Supabase SQL Editors muss "postgres"
-- ausgewählt sein. Supabase Studio kann bei jedem neuen Run erneut eine dort
-- ausgewählte Testrolle wie "authenticated" setzen. Ein RESET ROLE im Skript
-- ist deshalb nicht als dauerhafte Absicherung geeignet.
do $$
begin
  if current_user <> 'postgres' then
    raise exception using
      errcode = '42501',
      message = format(
        'FALSCHE SQL-EDITOR-ROLLE: aktuell "%s", erforderlich "postgres". Oben rechts im Rollen-Dropdown postgres auswählen und das gesamte Query erneut ausführen.',
        current_user
      );
  end if;
end;
$$;

-- V17 erweitert gezielt den mit LoewenAss_Neuaufbau_V15.sql aufgebauten
-- Datenbestand. Bei einer fehlenden Voraussetzung wird vor jeder Änderung
-- mit einer eindeutigen Meldung abgebrochen.
do $$
declare
  missing_objects text[] := array[]::text[];
begin
  if to_regclass('public.profiles') is null then
    missing_objects := array_append(missing_objects, 'public.profiles');
  end if;
  if to_regclass('public.mandates') is null then
    missing_objects := array_append(missing_objects, 'public.mandates');
  end if;
  if to_regclass('public.mandate_audit_events') is null then
    missing_objects := array_append(missing_objects, 'public.mandate_audit_events');
  end if;
  if to_regclass('public.contracts') is null then
    missing_objects := array_append(missing_objects, 'public.contracts');
  end if;
  if to_regclass('public.investment_accounts') is null then
    missing_objects := array_append(missing_objects, 'public.investment_accounts');
  end if;
  if to_regclass('public.referrals') is null then
    missing_objects := array_append(missing_objects, 'public.referrals');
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
      message = 'V15-VORAUSSETZUNGEN FEHLEN: ' || array_to_string(missing_objects, ', ');
  end if;
end;
$$;

-- 1. Neue, eindeutig benannte V17-Tabellen -----------------------------------

create table if not exists public.la_deletion_requests_v17 (
  id uuid primary key default gen_random_uuid(),
  customer_id uuid not null,
  request_type text not null
    check (request_type in ('app_only', 'app_and_mandate')),
  status text not null default 'requested'
    check (status in ('requested', 'approved', 'declined', 'cancelled', 'processing', 'completed', 'failed')),
  customer_name_snapshot text not null,
  customer_email_snapshot text not null,
  customer_confirmed_app_deletion boolean not null,
  customer_confirmed_mandate_cancel boolean not null default false,
  requested_at timestamptz not null default now(),
  reviewed_by uuid,
  reviewed_at timestamptz,
  review_note text,
  mandate_cancelled_at timestamptz,
  deletion_due_at timestamptz,
  completed_at timestamptz,
  cancelled_at timestamptz,
  failure_message text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint la_v17_confirmation_complete check (
    customer_confirmed_app_deletion
    and (request_type = 'app_only' or customer_confirmed_mandate_cancel)
  ),
  constraint la_v17_deadline_complete check (
    status not in ('approved', 'processing', 'completed')
    or deletion_due_at is not null
  )
);

create unique index if not exists la_deletion_one_open_v17
  on public.la_deletion_requests_v17(customer_id)
  where status in ('requested', 'approved', 'processing');

create index if not exists la_deletion_status_due_v17
  on public.la_deletion_requests_v17(status, deletion_due_at);

create table if not exists public.la_deletion_archives_v17 (
  id uuid primary key default gen_random_uuid(),
  request_id uuid not null unique,
  customer_id uuid not null,
  customer_name_snapshot text not null,
  customer_email_snapshot text not null,
  request_type text not null
    check (request_type in ('app_only', 'app_and_mandate')),
  archive_data jsonb not null,
  mandate_file_paths text[] not null default '{}',
  created_at timestamptz not null default now()
);

-- 2. Zugriff ausschließlich über RLS und die Funktionen ----------------------

alter table public.la_deletion_requests_v17 enable row level security;
alter table public.la_deletion_archives_v17 enable row level security;

revoke all on table public.la_deletion_requests_v17 from anon, authenticated;
revoke all on table public.la_deletion_archives_v17 from anon, authenticated;

grant select on table public.la_deletion_requests_v17 to authenticated;
grant select on table public.la_deletion_archives_v17 to authenticated;

drop policy if exists la_deletion_customer_select_v17
  on public.la_deletion_requests_v17;
create policy la_deletion_customer_select_v17
on public.la_deletion_requests_v17
for select to authenticated
using (
  customer_id = (select auth.uid())
  and (select private.is_active_user())
);

drop policy if exists la_deletion_staff_select_v17
  on public.la_deletion_requests_v17;
create policy la_deletion_staff_select_v17
on public.la_deletion_requests_v17
for select to authenticated
using ((select private.is_staff()));

drop policy if exists la_deletion_archives_staff_select_v17
  on public.la_deletion_archives_v17;
create policy la_deletion_archives_staff_select_v17
on public.la_deletion_archives_v17
for select to authenticated
using ((select private.is_staff()));

-- 3. Antrag durch den Kunden --------------------------------------------------

create or replace function public.la_request_deletion_v17(
  p_request_type text,
  p_confirm_app_deletion boolean,
  p_confirm_mandate_cancel boolean default false
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  actor_id uuid := (select auth.uid());
  customer_name text;
  customer_email text;
  new_request_id uuid;
begin
  select p.full_name, p.email
  into customer_name, customer_email
  from public.profiles p
  where p.id = actor_id
    and p.role = 'customer'
    and p.is_active;

  if not found then
    raise exception 'customer_not_authorized';
  end if;

  if p_request_type is null or p_request_type not in ('app_only', 'app_and_mandate') then
    raise exception 'invalid_request_type';
  end if;

  if p_confirm_app_deletion is distinct from true then
    raise exception 'app_confirmation_required';
  end if;

  if p_request_type = 'app_and_mandate'
     and p_confirm_mandate_cancel is distinct from true then
    raise exception 'mandate_confirmation_required';
  end if;

  if exists (
    select 1
    from public.la_deletion_requests_v17 r
    where r.customer_id = actor_id
      and r.status in ('requested', 'approved', 'processing')
  ) then
    raise exception 'open_request_exists';
  end if;

  insert into public.la_deletion_requests_v17 (
    customer_id,
    request_type,
    customer_name_snapshot,
    customer_email_snapshot,
    customer_confirmed_app_deletion,
    customer_confirmed_mandate_cancel
  ) values (
    actor_id,
    p_request_type,
    coalesce(nullif(trim(customer_name), ''), customer_email),
    customer_email,
    true,
    p_request_type = 'app_and_mandate'
  )
  returning id into new_request_id;

  return jsonb_build_object(
    'id', new_request_id,
    'status', 'requested',
    'request_type', p_request_type
  );
end;
$$;

revoke all on function public.la_request_deletion_v17(text, boolean, boolean)
  from public, anon;
grant execute on function public.la_request_deletion_v17(text, boolean, boolean)
  to authenticated;

create or replace function public.la_cancel_deletion_v17(p_request_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  actor_id uuid := (select auth.uid());
begin
  if not exists (select 1 from public.profiles p
    where p.id = actor_id and p.role = 'customer' and p.is_active) then
    raise exception 'customer_not_authorized';
  end if;
  update public.la_deletion_requests_v17
  set status = 'cancelled',
      cancelled_at = now(),
      updated_at = now()
  where id = p_request_id
    and customer_id = actor_id
    and status = 'requested';

  if not found then
    raise exception 'request_not_cancellable';
  end if;

  return jsonb_build_object('id', p_request_id, 'status', 'cancelled');
end;
$$;

revoke all on function public.la_cancel_deletion_v17(uuid)
  from public, anon;
grant execute on function public.la_cancel_deletion_v17(uuid)
  to authenticated;

-- 4. Entscheidung durch Admin oder Backoffice --------------------------------

create or replace function public.la_review_deletion_v17(
  p_request_id uuid,
  p_decision text,
  p_review_note text default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  actor_id uuid := (select auth.uid());
  customer_id_value uuid;
  request_type_value text;
  deadline timestamptz;
begin
  if not exists (
    select 1
    from public.profiles p
    where p.id = actor_id
      and p.is_active
      and p.role in ('admin', 'backoffice')
  ) then
    raise exception 'actor_not_authorized';
  end if;

  if p_decision is null or p_decision not in ('approve', 'decline') then
    raise exception 'invalid_decision';
  end if;

  select r.customer_id, r.request_type
  into customer_id_value, request_type_value
  from public.la_deletion_requests_v17 r
  where r.id = p_request_id
    and r.status = 'requested'
  for update;

  if not found then
    raise exception 'request_not_reviewable';
  end if;

  if p_decision = 'decline' then
    update public.la_deletion_requests_v17
    set status = 'declined',
        reviewed_by = actor_id,
        reviewed_at = now(),
        review_note = nullif(trim(coalesce(p_review_note, '')), ''),
        updated_at = now()
    where id = p_request_id;

    return jsonb_build_object('id', p_request_id, 'status', 'declined');
  end if;

  deadline := now() + interval '24 hours';

  update public.la_deletion_requests_v17
  set status = 'approved',
      reviewed_by = actor_id,
      reviewed_at = now(),
      review_note = nullif(trim(coalesce(p_review_note, '')), ''),
      deletion_due_at = deadline,
      mandate_cancelled_at = case
        when request_type = 'app_and_mandate' then now()
        else null
      end,
      updated_at = now()
  where id = p_request_id;

  if request_type_value = 'app_and_mandate' then
    insert into public.mandate_audit_events (
      mandate_id, actor_id, event_type, metadata
    )
    select
      m.id,
      actor_id,
      'customer_termination_approved',
      jsonb_build_object('deletion_request_id', p_request_id)
    from public.mandates m
    where m.customer_id = customer_id_value
      and m.status = 'signed';

    update public.mandates
    set status = 'revoked',
        revoked_at = now()
    where customer_id = customer_id_value
      and status = 'signed';
  end if;

  return jsonb_build_object(
    'id', p_request_id,
    'status', 'approved',
    'request_type', request_type_value,
    'deletion_due_at', deadline
  );
end;
$$;

revoke all on function public.la_review_deletion_v17(uuid, text, text)
  from public, anon;
grant execute on function public.la_review_deletion_v17(uuid, text, text)
  to authenticated;

-- 5. Verarbeitung nach der 24-Stunden-Frist ----------------------------------
-- Nur bei der Verarbeitung eines bestätigten Antrags wird profiles per UPDATE
-- verwendet. Dafür sind keine Eigentümerrechte an der Tabelle erforderlich.

create or replace function public.la_process_due_deletions_v17()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  request_row public.la_deletion_requests_v17%rowtype;
  profile_snapshot jsonb;
  processed_count integer := 0;
begin
  for request_row in
    select *
    from public.la_deletion_requests_v17
    where status = 'approved'
      and deletion_due_at <= now()
    order by deletion_due_at
    for update skip locked
  loop
    begin
      update public.la_deletion_requests_v17
      set status = 'processing', updated_at = now()
      where id = request_row.id;

      select to_jsonb(p)
      into profile_snapshot
      from public.profiles p
      where p.id = request_row.customer_id;

      if profile_snapshot is null then
        raise exception 'customer_profile_missing';
      end if;

      insert into public.la_deletion_archives_v17 (
        request_id,
        customer_id,
        customer_name_snapshot,
        customer_email_snapshot,
        request_type,
        archive_data,
        mandate_file_paths
      ) values (
        request_row.id,
        request_row.customer_id,
        request_row.customer_name_snapshot,
        request_row.customer_email_snapshot,
        request_row.request_type,
        jsonb_build_object(
          'profile', profile_snapshot,
          'contracts', coalesce(
            (select jsonb_agg(to_jsonb(c)) from public.contracts c
             where c.customer_id = request_row.customer_id),
            '[]'::jsonb
          ),
          'mandates', coalesce(
            (select jsonb_agg(to_jsonb(m)) from public.mandates m
             where m.customer_id = request_row.customer_id),
            '[]'::jsonb
          ),
          'investments', coalesce(
            (select jsonb_agg(to_jsonb(i)) from public.investment_accounts i
             where i.customer_id = request_row.customer_id),
            '[]'::jsonb
          ),
          'referrals', coalesce(
            (select jsonb_agg(to_jsonb(r)) from public.referrals r
             where r.referrer_id = request_row.customer_id),
            '[]'::jsonb
          ),
          'archived_at', now()
        ),
        coalesce(
          array(
            select m.signed_pdf_path
            from public.mandates m
            where m.customer_id = request_row.customer_id
              and m.signed_pdf_path is not null
          ),
          '{}'::text[]
        )
      );

      update public.profiles
      set is_active = false,
          deactivated_at = coalesce(deactivated_at, now())
      where id = request_row.customer_id;

      update public.la_deletion_requests_v17
      set status = 'completed',
          completed_at = now(),
          failure_message = null,
          updated_at = now()
      where id = request_row.id;

      processed_count := processed_count + 1;
    exception when others then
      update public.la_deletion_requests_v17
      set status = 'failed',
          failure_message = left(sqlerrm, 500),
          updated_at = now()
      where id = request_row.id;
    end;
  end loop;

  return processed_count;
end;
$$;

revoke all on function public.la_process_due_deletions_v17()
  from public, anon, authenticated;

create or replace function public.la_run_due_deletions_v17()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  actor_id uuid := (select auth.uid());
  processed_count integer;
begin
  if not exists (
    select 1
    from public.profiles p
    where p.id = actor_id
      and p.is_active
      and p.role in ('admin', 'backoffice')
  ) then
    raise exception 'actor_not_authorized';
  end if;

  processed_count := public.la_process_due_deletions_v17();
  return jsonb_build_object('processed', processed_count);
end;
$$;

revoke all on function public.la_run_due_deletions_v17()
  from public, anon;
grant execute on function public.la_run_due_deletions_v17()
  to authenticated;

commit;

-- 6. Erfolgskontrolle ---------------------------------------------------------

select
  'loewenass_v17_owner_safe_erfolgreich' as result,
  to_regclass('public.la_deletion_requests_v17') is not null
    as request_table_ready,
  to_regclass('public.la_deletion_archives_v17') is not null
    as archive_table_ready,
  to_regprocedure('public.la_request_deletion_v17(text,boolean,boolean)') is not null
    as customer_request_ready,
  to_regprocedure('public.la_review_deletion_v17(uuid,text,text)') is not null
    as staff_review_ready,
  to_regprocedure('public.la_run_due_deletions_v17()') is not null
    as manual_processing_ready;
