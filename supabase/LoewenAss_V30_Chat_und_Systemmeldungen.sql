-- ============================================================================
-- LOEWENASS V30: GESCHUETZTER KUNDENCHAT UND INTERNE SYSTEMMELDUNGEN
-- ============================================================================
-- Als NEUES Query im Supabase SQL Editor ausfuehren.
-- Vorher oben rechts die Rolle "postgres" auswaehlen.
-- Das Skript loescht oder veraendert keine bestehenden Kunden-, Vertrags-,
-- Investment-, Mandats- oder Dokumentdaten.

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
  if to_regclass('public.la_customer_advisors_v28') is null then
    missing_objects := array_append(missing_objects, 'public.la_customer_advisors_v28');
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
      message = 'V30-VORAUSSETZUNGEN FEHLEN: ' || array_to_string(missing_objects, ', ');
  end if;
end;
$$;

-- Normale Chatnachrichten sind fuer den jeweiligen Kunden und berechtigte
-- Mitarbeiter sichtbar. Nachrichten bleiben unveraenderbar erhalten.
create table if not exists public.la_chat_messages_v30 (
  id uuid primary key default gen_random_uuid(),
  customer_id uuid not null references public.profiles(id) on delete cascade,
  sender_id uuid references public.profiles(id) on delete set null,
  sender_role text not null check (sender_role in ('customer', 'staff')),
  sender_name text not null check (char_length(trim(sender_name)) between 1 and 180),
  body text not null check (char_length(trim(body)) between 1 and 4000),
  created_at timestamptz not null default now()
);

create index if not exists la_chat_messages_v30_customer_created_idx
  on public.la_chat_messages_v30 (customer_id, created_at);

-- Diese Ereignisse sind ausschliesslich intern sichtbar. Es werden bewusst
-- keine geaenderten Feldwerte, Bankdaten oder Dokumentinhalte gespeichert.
create table if not exists public.la_system_notifications_v30 (
  id uuid primary key default gen_random_uuid(),
  customer_id uuid not null references public.profiles(id) on delete cascade,
  event_key text not null check (char_length(event_key) between 1 and 80),
  event_label text not null check (char_length(event_label) between 1 and 240),
  entity_type text not null check (char_length(entity_type) between 1 and 80),
  entity_id uuid,
  actor_id uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now()
);

create index if not exists la_system_notifications_v30_customer_created_idx
  on public.la_system_notifications_v30 (customer_id, created_at);

-- Der Lesestand wird je angemeldetem Benutzer und Kundenakte gespeichert.
create table if not exists public.la_chat_reads_v30 (
  user_id uuid not null references public.profiles(id) on delete cascade,
  customer_id uuid not null references public.profiles(id) on delete cascade,
  last_read_at timestamptz not null default now(),
  primary key (user_id, customer_id)
);

create or replace function private.la_can_access_chat_customer_v30(p_customer_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.profiles me
    where me.id = (select auth.uid())
      and me.is_active
      and (
        me.role in ('admin', 'backoffice')
        or (me.role = 'customer' and me.id = p_customer_id)
        or (
          me.role = 'advisor'
          and exists (
            select 1
            from public.la_customer_advisors_v28 assignment
            join public.staff_access staff
              on staff.email = assignment.advisor_email
            where assignment.customer_id = p_customer_id
              and lower(staff.email) = lower(me.email)
              and staff.is_active
              and staff.is_customer_advisor
          )
        )
      )
  );
$$;

revoke all on function private.la_can_access_chat_customer_v30(uuid) from public;
grant execute on function private.la_can_access_chat_customer_v30(uuid) to authenticated;

create or replace function private.la_prepare_chat_message_v30()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  actor public.profiles%rowtype;
begin
  select p.* into actor
  from public.profiles p
  where p.id = (select auth.uid())
    and p.is_active;

  if actor.id is null or not private.la_can_access_chat_customer_v30(new.customer_id) then
    raise exception using errcode = '42501', message = 'Keine Berechtigung fuer diesen Chat.';
  end if;

  new.sender_id := actor.id;
  new.sender_role := case when actor.role = 'customer' then 'customer' else 'staff' end;
  new.sender_name := coalesce(nullif(trim(actor.full_name), ''), actor.email);
  new.body := trim(new.body);
  new.created_at := now();
  return new;
end;
$$;

revoke all on function private.la_prepare_chat_message_v30() from public;

drop trigger if exists la_chat_messages_prepare_v30
  on public.la_chat_messages_v30;
create trigger la_chat_messages_prepare_v30
before insert on public.la_chat_messages_v30
for each row execute function private.la_prepare_chat_message_v30();

alter table public.la_chat_messages_v30 enable row level security;
alter table public.la_system_notifications_v30 enable row level security;
alter table public.la_chat_reads_v30 enable row level security;

revoke all on table public.la_chat_messages_v30 from anon, authenticated;
revoke all on table public.la_system_notifications_v30 from anon, authenticated;
revoke all on table public.la_chat_reads_v30 from anon, authenticated;

grant select on table public.la_chat_messages_v30 to authenticated;
grant insert (customer_id, body) on table public.la_chat_messages_v30 to authenticated;
grant select on table public.la_system_notifications_v30 to authenticated;

drop policy if exists la_chat_messages_access_v30
  on public.la_chat_messages_v30;
create policy la_chat_messages_access_v30
on public.la_chat_messages_v30 for select to authenticated
using ((select private.la_can_access_chat_customer_v30(customer_id)));

drop policy if exists la_chat_messages_insert_v30
  on public.la_chat_messages_v30;
create policy la_chat_messages_insert_v30
on public.la_chat_messages_v30 for insert to authenticated
with check ((select private.la_can_access_chat_customer_v30(customer_id)));

-- Systemmeldungen sind fuer Kunden nicht lesbar. Administration und Backoffice
-- sehen alle Kunden; Berater nur ihre manuell zugeordneten Kunden.
drop policy if exists la_system_notifications_staff_select_v30
  on public.la_system_notifications_v30;
create policy la_system_notifications_staff_select_v30
on public.la_system_notifications_v30 for select to authenticated
using (
  (select private.is_staff())
  or (
    (select private.la_can_access_chat_customer_v30(customer_id))
    and exists (
      select 1 from public.profiles me
      where me.id = (select auth.uid())
        and me.role = 'advisor'
        and me.is_active
    )
  )
);

-- Der Trigger akzeptiert nur das Kundenkonto selbst als Ausloeser. Dadurch
-- erzeugen Pflegearbeiten von Admin oder Backoffice keine irrefuehrende Meldung.
create or replace function private.la_record_customer_event_v30()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  payload jsonb;
  target_customer_id uuid;
  target_entity_id uuid;
  actor_id uuid := (select auth.uid());
  actor_role text;
  event_label text;
begin
  payload := case when tg_op = 'DELETE' then to_jsonb(old) else to_jsonb(new) end;
  target_customer_id := nullif(payload ->> tg_argv[1], '')::uuid;
  target_entity_id := nullif(payload ->> 'id', '')::uuid;

  select p.role into actor_role
  from public.profiles p
  where p.id = actor_id
    and p.is_active;

  if actor_id is null or actor_role is distinct from 'customer' or actor_id <> target_customer_id then
    if tg_op = 'DELETE' then return old; end if;
    return new;
  end if;

  event_label := case tg_op
    when 'INSERT' then tg_argv[2] || ' wurde neu angelegt.'
    when 'UPDATE' then tg_argv[2] || ' wurde geändert.'
    when 'DELETE' then tg_argv[2] || ' wurde gelöscht.'
  end;

  insert into public.la_system_notifications_v30 (
    customer_id, event_key, event_label, entity_type, entity_id, actor_id
  ) values (
    target_customer_id,
    lower(tg_argv[0] || '_' || tg_op),
    event_label,
    tg_argv[0],
    target_entity_id,
    actor_id
  );

  if tg_op = 'DELETE' then return old; end if;
  return new;
end;
$$;

revoke all on function private.la_record_customer_event_v30() from public;

create or replace function private.la_record_master_data_event_v30()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  actor_id uuid := (select auth.uid());
  actor_role text;
begin
  select p.role into actor_role
  from public.profiles p
  where p.id = actor_id
    and p.is_active;

  if actor_id is null or actor_role is distinct from 'customer' or actor_id <> new.customer_id then
    return new;
  end if;

  if tg_op = 'INSERT' then
    insert into public.la_system_notifications_v30 (
      customer_id, event_key, event_label, entity_type, entity_id, actor_id
    ) values (
      new.customer_id, 'master_data_insert', 'Stammdaten wurden erstmalig hinterlegt.',
      'master_data', new.customer_id, actor_id
    );

    if cardinality(new.goals) > 0 then
      insert into public.la_system_notifications_v30 (
        customer_id, event_key, event_label, entity_type, entity_id, actor_id
      ) values (
        new.customer_id, 'goals_insert', 'Beratungsziele wurden erstmalig hinterlegt.',
        'goals', new.customer_id, actor_id
      );
    end if;
    return new;
  end if;

  if new.goals is distinct from old.goals then
    insert into public.la_system_notifications_v30 (
      customer_id, event_key, event_label, entity_type, entity_id, actor_id
    ) values (
      new.customer_id, 'goals_update', 'Beratungsziele wurden geändert.',
      'goals', new.customer_id, actor_id
    );
  end if;

  if (to_jsonb(new) - array['goals', 'created_at', 'updated_at'])
      is distinct from
     (to_jsonb(old) - array['goals', 'created_at', 'updated_at']) then
    insert into public.la_system_notifications_v30 (
      customer_id, event_key, event_label, entity_type, entity_id, actor_id
    ) values (
      new.customer_id, 'master_data_update', 'Stammdaten wurden geändert.',
      'master_data', new.customer_id, actor_id
    );
  end if;

  return new;
end;
$$;

revoke all on function private.la_record_master_data_event_v30() from public;

drop trigger if exists la_customer_master_data_events_v30
  on public.la_customer_master_data_v25;
create trigger la_customer_master_data_events_v30
after insert or update on public.la_customer_master_data_v25
for each row execute function private.la_record_master_data_event_v30();

-- Die folgenden Trigger werden nur fuer vorhandene Module angelegt. Das macht
-- V30 robust, falls ein optionales Pilotmodul noch nicht installiert wurde.
do $$
declare
  trigger_target record;
begin
  for trigger_target in
    select * from (values
      ('public.contracts', 'contracts', 'customer_id', 'Ein Vertrag'),
      ('public.investment_accounts', 'investments', 'customer_id', 'Ein Investment'),
      ('public.contract_documents', 'contract_documents', 'customer_id', 'Ein Vertragsdokument'),
      ('public.mandates', 'mandates', 'customer_id', 'Ein Maklermandat'),
      ('public.referrals', 'referrals', 'referrer_id', 'Eine Empfehlung'),
      ('public.la_deletion_requests_v17', 'deletion_requests', 'customer_id', 'Ein Löschantrag')
    ) as modules(table_name, entity_type, customer_column, entity_label)
  loop
    if to_regclass(trigger_target.table_name) is not null then
      execute format(
        'drop trigger if exists la_customer_events_v30 on %s',
        trigger_target.table_name
      );
      execute format(
        'create trigger la_customer_events_v30 after insert or update or delete on %s for each row execute function private.la_record_customer_event_v30(%L, %L, %L)',
        trigger_target.table_name,
        trigger_target.entity_type,
        trigger_target.customer_column,
        trigger_target.entity_label
      );
    end if;
  end loop;
end;
$$;

-- Kompakte, rollenbereinigte Konversationsliste. Sie verhindert, dass ein
-- Berater Namen oder Nachrichten nicht zugeordneter Kunden abrufen kann.
create or replace function public.la_chat_threads_v30()
returns table (
  customer_id uuid,
  customer_name text,
  customer_email text,
  advisor_email text,
  last_activity_at timestamptz,
  last_preview text,
  unread_count bigint
)
language sql
stable
security definer
set search_path = ''
as $$
  with me as (
    select p.id, p.email, p.role
    from public.profiles p
    where p.id = (select auth.uid())
      and p.is_active
  ),
  permitted as (
    select
      customer.id as customer_id,
      coalesce(nullif(trim(customer.full_name), ''), customer.email) as customer_name,
      customer.email as customer_email,
      assignment.advisor_email,
      customer.created_at as customer_created_at
    from public.profiles customer
    cross join me
    left join public.la_customer_advisors_v28 assignment
      on assignment.customer_id = customer.id
    where customer.role = 'customer'
      and customer.is_active
      and (
        me.role in ('admin', 'backoffice')
        or (me.role = 'customer' and me.id = customer.id)
        or (
          me.role = 'advisor'
          and lower(assignment.advisor_email) = lower(me.email)
          and exists (
            select 1 from public.staff_access staff
            where staff.email = assignment.advisor_email
              and staff.is_active
              and staff.is_customer_advisor
          )
        )
      )
  )
  select
    permitted.customer_id,
    permitted.customer_name,
    permitted.customer_email,
    permitted.advisor_email,
    activity.last_activity_at,
    activity.last_preview,
    (
      select count(*)
      from public.la_chat_messages_v30 message
      where message.customer_id = permitted.customer_id
        and message.sender_id is distinct from (select id from me)
        and message.created_at > coalesce(read_state.last_read_at, '-infinity'::timestamptz)
    ) + case when (select role from me) = 'customer' then 0 else (
      select count(*)
      from public.la_system_notifications_v30 notification
      where notification.customer_id = permitted.customer_id
        and notification.created_at > coalesce(read_state.last_read_at, '-infinity'::timestamptz)
    ) end as unread_count
  from permitted
  left join public.la_chat_reads_v30 read_state
    on read_state.user_id = (select id from me)
   and read_state.customer_id = permitted.customer_id
  left join lateral (
    select item.created_at as last_activity_at, item.preview as last_preview
    from (
      select message.created_at, left(message.body, 140) as preview
      from public.la_chat_messages_v30 message
      where message.customer_id = permitted.customer_id
      union all
      select notification.created_at, notification.event_label as preview
      from public.la_system_notifications_v30 notification
      where notification.customer_id = permitted.customer_id
        and (select role from me) <> 'customer'
    ) item
    order by item.created_at desc
    limit 1
  ) activity on true
  order by coalesce(activity.last_activity_at, permitted.customer_created_at) desc;
$$;

revoke all on function public.la_chat_threads_v30() from public, anon;
grant execute on function public.la_chat_threads_v30() to authenticated;

create or replace function public.la_chat_unread_total_v30()
returns bigint
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(sum(thread.unread_count), 0)::bigint
  from public.la_chat_threads_v30() thread;
$$;

revoke all on function public.la_chat_unread_total_v30() from public, anon;
grant execute on function public.la_chat_unread_total_v30() to authenticated;

create or replace function public.la_mark_chat_read_v30(p_customer_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not private.la_can_access_chat_customer_v30(p_customer_id) then
    raise exception using errcode = '42501', message = 'Keine Berechtigung fuer diesen Chat.';
  end if;

  insert into public.la_chat_reads_v30 (user_id, customer_id, last_read_at)
  values ((select auth.uid()), p_customer_id, now())
  on conflict (user_id, customer_id) do update
  set last_read_at = excluded.last_read_at;
end;
$$;

revoke all on function public.la_mark_chat_read_v30(uuid) from public, anon;
grant execute on function public.la_mark_chat_read_v30(uuid) to authenticated;

-- Realtime aktualisiert den sichtbaren Chat ohne Seitenwechsel. Falls die
-- Publication im Projekt nicht vorhanden ist, bleibt das 15-Sekunden-Update
-- der App als Rueckfall erhalten.
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    if not exists (
      select 1 from pg_publication_tables
      where pubname = 'supabase_realtime'
        and schemaname = 'public'
        and tablename = 'la_chat_messages_v30'
    ) then
      alter publication supabase_realtime add table public.la_chat_messages_v30;
    end if;

    if not exists (
      select 1 from pg_publication_tables
      where pubname = 'supabase_realtime'
        and schemaname = 'public'
        and tablename = 'la_system_notifications_v30'
    ) then
      alter publication supabase_realtime add table public.la_system_notifications_v30;
    end if;
  end if;
end;
$$;

commit;

select
  'loewenass_v30_chat_und_systemmeldungen_erfolgreich' as result,
  to_regclass('public.la_chat_messages_v30') is not null as chat_ready,
  to_regclass('public.la_system_notifications_v30') is not null as notifications_ready,
  to_regclass('public.la_chat_reads_v30') is not null as reads_ready;
