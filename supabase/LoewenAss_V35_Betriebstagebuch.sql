-- ==========================================================================
-- LOEWENASS V35: UNVERAENDERBARES BETRIEBSTAGEBUCH
-- ==========================================================================
-- Als NEUES Query im Supabase SQL Editor ausfuehren.
-- Oben rechts MUSS die Rolle "postgres" ausgewaehlt sein.
-- Voraussetzung: V15 sowie die fachlichen Erweiterungen bis V32.
-- Das Skript ist additiv, mehrfach ausfuehrbar und loescht keine Bestandsdaten.
-- Das Klartext-Passwort steht bewusst NICHT in dieser Datei.

begin;

do $$
begin
  if current_user <> 'postgres' then
    raise exception using
      errcode = '42501',
      message = format(
        'FALSCHE SQL-EDITOR-ROLLE: aktuell "%s", erforderlich "postgres". Oben rechts postgres auswaehlen und das gesamte Query erneut ausfuehren.',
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
  if to_regprocedure('private.is_staff()') is null then
    missing_objects := array_append(missing_objects, 'private.is_staff()');
  end if;
  if to_regclass('public.la_consultation_notes_v32') is null then
    missing_objects := array_append(missing_objects, 'public.la_consultation_notes_v32 (zuerst V32 ausfuehren)');
  end if;
  if to_regclass('public.la_consultation_note_files_v32') is null then
    missing_objects := array_append(missing_objects, 'public.la_consultation_note_files_v32 (zuerst V32 ausfuehren)');
  end if;

  if cardinality(missing_objects) > 0 then
    raise exception using
      errcode = '55000',
      message = 'V35-VORAUSSETZUNGEN FEHLEN: ' || array_to_string(missing_objects, ', ');
  end if;
end;
$$;

create schema if not exists extensions;
create extension if not exists pgcrypto with schema extensions;

-- --------------------------------------------------------------------------
-- 1. Append-only Journal. Keine Fremdschluessel auf Nutzer oder Kunden:
--    Das Protokoll bleibt dadurch auch nach einer Kontoloeschung erhalten.
-- --------------------------------------------------------------------------

create table if not exists public.la_operations_log_v35 (
  id uuid primary key default gen_random_uuid(),
  occurred_at timestamptz not null default clock_timestamp(),
  event_category text not null check (char_length(event_category) between 1 and 80),
  event_type text not null check (char_length(event_type) between 1 and 120),
  event_label text not null check (char_length(trim(event_label)) between 1 and 500),
  actor_id uuid,
  actor_name text not null,
  actor_email text,
  actor_role text not null,
  customer_id uuid,
  subject_type text not null check (char_length(subject_type) between 1 and 100),
  subject_id text,
  changed_fields text[] not null default '{}',
  details text check (details is null or char_length(details) <= 5000)
);

comment on table public.la_operations_log_v35 is
  'Unveraenderbares internes Betriebstagebuch. Sichtbar ausschliesslich fuer aktive Admin- und Backoffice-Konten.';
comment on column public.la_operations_log_v35.changed_fields is
  'Nur Feldnamen, niemals sensible alte oder neue Feldwerte.';

create index if not exists la_operations_log_v35_occurred_idx
  on public.la_operations_log_v35 (occurred_at desc);
create index if not exists la_operations_log_v35_actor_idx
  on public.la_operations_log_v35 (actor_id, occurred_at desc);
create index if not exists la_operations_log_v35_customer_idx
  on public.la_operations_log_v35 (customer_id, occurred_at desc);
create index if not exists la_operations_log_v35_category_idx
  on public.la_operations_log_v35 (event_category, occurred_at desc);

create or replace function private.la_v35_reject_journal_change()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  raise exception using
    errcode = '55000',
    message = 'Betriebstagebuch-Eintraege sind unveraenderbar und koennen nicht geloescht werden.';
end;
$$;

revoke all on function private.la_v35_reject_journal_change() from public;

drop trigger if exists la_operations_log_v35_immutable
  on public.la_operations_log_v35;
create trigger la_operations_log_v35_immutable
before update or delete on public.la_operations_log_v35
for each row execute function private.la_v35_reject_journal_change();

alter table public.la_operations_log_v35 enable row level security;
revoke all on table public.la_operations_log_v35 from anon, authenticated;

drop policy if exists la_operations_log_staff_select_v35
  on public.la_operations_log_v35;
-- Kein direkter SELECT fuer Browserrollen: Auch aktive Admin-/Backoffice-
-- Konten muessen das Zusatzpasswort ueber die Lesefunktion nachweisen.

-- Einzige interne Schreibfunktion. Sie speichert den Anzeigenamen, die
-- E-Mail-Adresse und die Rolle zum Zeitpunkt des Ereignisses als Nachweis.
create or replace function private.la_v35_write_event(
  p_event_category text,
  p_event_type text,
  p_event_label text,
  p_actor_id uuid,
  p_customer_id uuid,
  p_subject_type text,
  p_subject_id text,
  p_changed_fields text[] default '{}',
  p_details text default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id uuid;
  v_actor_name text := 'Systemprozess';
  v_actor_email text;
  v_actor_role text := 'system';
begin
  if p_actor_id is not null then
    select
      coalesce(nullif(trim(profile.full_name), ''), profile.email, 'Unbekannter Nutzer'),
      profile.email,
      profile.role
    into v_actor_name, v_actor_email, v_actor_role
    from public.profiles profile
    where profile.id = p_actor_id;

    if not found then
      v_actor_name := 'Gelöschter Nutzer';
      v_actor_email := null;
      v_actor_role := 'deleted';
    end if;
  end if;

  insert into public.la_operations_log_v35 (
    event_category,
    event_type,
    event_label,
    actor_id,
    actor_name,
    actor_email,
    actor_role,
    customer_id,
    subject_type,
    subject_id,
    changed_fields,
    details
  ) values (
    left(trim(p_event_category), 80),
    left(trim(p_event_type), 120),
    left(trim(p_event_label), 500),
    p_actor_id,
    v_actor_name,
    v_actor_email,
    v_actor_role,
    p_customer_id,
    left(trim(p_subject_type), 100),
    nullif(left(trim(coalesce(p_subject_id, '')), 500), ''),
    coalesce(p_changed_fields, '{}'),
    nullif(left(trim(coalesce(p_details, '')), 5000), '')
  )
  returning id into v_id;

  return v_id;
end;
$$;

revoke all on function private.la_v35_write_event(text, text, text, uuid, uuid, text, text, text[], text) from public;

-- --------------------------------------------------------------------------
-- 2. Serverseitiger Passwortschutz und manuelle Eintraege.
-- --------------------------------------------------------------------------

create or replace function public.la_verify_operations_log_password_v35(p_password text)
returns boolean
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not (select private.is_staff()) then
    raise exception using errcode = '42501', message = 'Keine Berechtigung fuer das Betriebstagebuch.';
  end if;

  return encode(extensions.digest(convert_to(coalesce(p_password, ''), 'UTF8'), 'sha256'), 'hex')
    = '55fc37717a04ed009f7f6cd7a38d330306cd70c0e43da54260972541581805f2';
end;
$$;

revoke all on function public.la_verify_operations_log_password_v35(text) from public, anon;
grant execute on function public.la_verify_operations_log_password_v35(text) to authenticated;

create or replace function public.la_get_operations_log_v35(
  p_password text,
  p_limit integer default 100,
  p_offset integer default 0
)
returns table (
  id uuid,
  occurred_at timestamptz,
  event_category text,
  event_type text,
  event_label text,
  actor_id uuid,
  actor_name text,
  actor_email text,
  actor_role text,
  customer_id uuid,
  subject_type text,
  subject_id text,
  changed_fields text[],
  details text,
  total_count bigint
)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not public.la_verify_operations_log_password_v35(p_password) then
    raise exception using errcode = '42501', message = 'Das Passwort ist nicht korrekt.';
  end if;

  return query
  select
    journal.id,
    journal.occurred_at,
    journal.event_category,
    journal.event_type,
    journal.event_label,
    journal.actor_id,
    journal.actor_name,
    journal.actor_email,
    journal.actor_role,
    journal.customer_id,
    journal.subject_type,
    journal.subject_id,
    journal.changed_fields,
    journal.details,
    count(*) over() as total_count
  from public.la_operations_log_v35 journal
  order by journal.occurred_at desc
  limit least(greatest(coalesce(p_limit, 100), 1), 1000)
  offset greatest(coalesce(p_offset, 0), 0);
end;
$$;

revoke all on function public.la_get_operations_log_v35(text, integer, integer) from public, anon;
grant execute on function public.la_get_operations_log_v35(text, integer, integer) to authenticated;

drop function if exists public.la_add_operations_log_entry_v35(text, text, text);
create or replace function public.la_add_operations_log_entry_v35(
  p_password text,
  p_category text,
  p_title text,
  p_details text default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_category text := lower(trim(coalesce(p_category, '')));
  v_title text := trim(coalesce(p_title, ''));
begin
  if not public.la_verify_operations_log_password_v35(p_password) then
    raise exception using errcode = '42501', message = 'Das Passwort ist nicht korrekt.';
  end if;
  if v_category not in ('betrieb', 'kundenservice', 'compliance', 'technik', 'sonstiges') then
    raise exception using errcode = '22023', message = 'Ungueltiger Bereich.';
  end if;
  if char_length(v_title) < 3 or char_length(v_title) > 240 then
    raise exception using errcode = '22023', message = 'Die Ueberschrift muss 3 bis 240 Zeichen enthalten.';
  end if;
  if p_details is not null and char_length(trim(p_details)) > 5000 then
    raise exception using errcode = '22023', message = 'Die Beschreibung ist zu lang.';
  end if;

  return private.la_v35_write_event(
    v_category,
    'manual_entry',
    v_title,
    (select auth.uid()),
    null,
    'manual',
    null,
    '{}',
    p_details
  );
end;
$$;

revoke all on function public.la_add_operations_log_entry_v35(text, text, text, text) from public, anon;
grant execute on function public.la_add_operations_log_entry_v35(text, text, text, text) to authenticated;

-- --------------------------------------------------------------------------
-- 3. Sichere Erfassung von Downloads, PDF-Exporten und App-Installation.
--    Die Funktion leitet Bezeichnung und Kundenzuordnung aus der Datenbank ab;
--    der Browser kann diese Nachweisdaten nicht frei vorgeben.
-- --------------------------------------------------------------------------

create or replace function public.la_record_client_activity_v35(
  p_event_type text,
  p_subject_id text default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor_id uuid := (select auth.uid());
  v_actor_role text;
  v_is_staff boolean := false;
  v_subject_uuid uuid;
  v_customer_id uuid;
  v_category text;
  v_label text;
  v_subject_type text;
  v_subject_id text := nullif(trim(coalesce(p_subject_id, '')), '');
begin
  select profile.role, profile.role in ('admin', 'backoffice')
  into v_actor_role, v_is_staff
  from public.profiles profile
  where profile.id = v_actor_id and profile.is_active;

  if not found then
    raise exception using errcode = '42501', message = 'Aktiver Zugang erforderlich.';
  end if;

  if p_event_type <> 'app_installed' then
    begin
      v_subject_uuid := v_subject_id::uuid;
    exception when invalid_text_representation then
      v_subject_uuid := null;
    end;
  end if;

  case p_event_type
    when 'contract_document_downloaded' then
      select document.customer_id,
             'Vertragsdokument heruntergeladen: ' || document.display_name,
             'documents', 'contract_document', document.id::text
      into v_customer_id, v_label, v_category, v_subject_type, v_subject_id
      from public.contract_documents document
      where document.id = v_subject_uuid;

    when 'mandate_document_downloaded' then
      select mandate.customer_id,
             'Maklermandat als PDF heruntergeladen',
             'mandates', 'mandate', mandate.id::text
      into v_customer_id, v_label, v_category, v_subject_type, v_subject_id
      from public.mandates mandate
      where mandate.id = v_subject_uuid;

    when 'consultation_note_pdf_downloaded' then
      if not v_is_staff then
        raise exception using errcode = '42501', message = 'Keine Berechtigung fuer interne Beratungsnotizen.';
      end if;
      select note.customer_id,
             'Beratungs-/Gesprächsnotiz als PDF heruntergeladen',
             'documents', 'consultation_note', note.id::text
      into v_customer_id, v_label, v_category, v_subject_type, v_subject_id
      from public.la_consultation_notes_v32 note
      where note.id = v_subject_uuid;

    when 'consultation_attachment_downloaded' then
      if not v_is_staff then
        raise exception using errcode = '42501', message = 'Keine Berechtigung fuer interne Gespraechsunterlagen.';
      end if;
      select document.customer_id,
             'Gesprächsunterlage heruntergeladen: ' || document.display_name,
             'documents', 'consultation_file', document.id::text
      into v_customer_id, v_label, v_category, v_subject_type, v_subject_id
      from public.la_consultation_note_files_v32 document
      where document.id = v_subject_uuid;

    when 'deletion_archive_exported' then
      if not v_is_staff then
        raise exception using errcode = '42501', message = 'Keine Berechtigung fuer Loescharchive.';
      end if;
      select archive.customer_id,
             'Kundenarchiv für PDF-Ausgabe geöffnet',
             'deletion', 'deletion_request', archive.request_id::text
      into v_customer_id, v_label, v_category, v_subject_type, v_subject_id
      from public.la_deletion_archives_v17 archive
      where archive.id = v_subject_uuid;

    when 'deletion_archive_mandate_downloaded' then
      if not v_is_staff then
        raise exception using errcode = '42501', message = 'Keine Berechtigung fuer Loescharchive.';
      end if;
      select archive.customer_id,
             'Mandatsdatei aus dem Löscharchiv heruntergeladen',
             'deletion', 'mandate', v_subject_id
      into v_customer_id, v_label, v_category, v_subject_type, v_subject_id
      from public.la_deletion_archives_v17 archive
      where v_subject_id = any(archive.mandate_file_paths)
      order by archive.created_at desc
      limit 1;

    when 'app_installed' then
      v_customer_id := case when v_actor_role = 'customer' then v_actor_id else null end;
      v_label := 'LöwenAss-App auf einem Gerät installiert';
      v_category := 'accounts';
      v_subject_type := 'app';
      v_subject_id := null;

    else
      raise exception using errcode = '22023', message = 'Nicht erlaubter Ereignistyp.';
  end case;

  if v_label is null then
    raise exception using errcode = 'P0002', message = 'Das zugehoerige Objekt wurde nicht gefunden.';
  end if;
  if not v_is_staff and v_customer_id is distinct from v_actor_id then
    raise exception using errcode = '42501', message = 'Kein Zugriff auf dieses Kundenobjekt.';
  end if;

  return private.la_v35_write_event(
    v_category,
    p_event_type,
    v_label,
    v_actor_id,
    v_customer_id,
    v_subject_type,
    v_subject_id,
    '{}',
    null
  );
end;
$$;

revoke all on function public.la_record_client_activity_v35(text, text) from public, anon;
grant execute on function public.la_record_client_activity_v35(text, text) to authenticated;

-- Fuer serverseitige Benutzerverwaltung: Nur der Service-Role darf die
-- ausloesende Mitarbeiter-ID angeben; diese muss ein aktiver Admin oder
-- Backoffice-Nutzer sein.
create or replace function public.la_record_staff_action_v35(
  p_actor_id uuid,
  p_event_type text,
  p_event_label text,
  p_subject_type text,
  p_subject_id text default null,
  p_customer_id uuid default null,
  p_changed_fields text[] default '{}',
  p_details text default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not exists (
    select 1 from public.profiles profile
    where profile.id = p_actor_id
      and profile.is_active
      and profile.role in ('admin', 'backoffice')
  ) then
    raise exception using errcode = '42501', message = 'Ungueltiger Mitarbeiter-Nachweis.';
  end if;

  return private.la_v35_write_event(
    case
      when p_subject_type = 'staff_access' then 'staff'
      when p_subject_type = 'customer_account' then 'accounts'
      else 'system'
    end,
    p_event_type,
    p_event_label,
    p_actor_id,
    p_customer_id,
    p_subject_type,
    p_subject_id,
    p_changed_fields,
    p_details
  );
end;
$$;

-- Auch direkte bzw. durch Default-Privileges entstandene Client-Grants entfernen.
-- Der Worker prueft die Sitzung und Mitarbeiterrolle vor diesem Server-Aufruf.
revoke all on function public.la_record_staff_action_v35(uuid, text, text, text, text, uuid, text[], text) from public, anon, authenticated;
grant execute on function public.la_record_staff_action_v35(uuid, text, text, text, text, uuid, text[], text) to service_role;

-- --------------------------------------------------------------------------
-- 4. Automatische, tabellenuebergreifende Aenderungsprotokollierung.
--    Inhalte von Chats, Notizen, IBAN, Ausweisnummern oder Dokumenten werden
--    nicht dupliziert. Gespeichert werden Ereignis und geaenderte Feldnamen.
-- --------------------------------------------------------------------------

create or replace function private.la_v35_capture_change()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_old jsonb := case when tg_op = 'INSERT' then '{}'::jsonb else to_jsonb(old) end;
  v_new jsonb := case when tg_op = 'DELETE' then '{}'::jsonb else to_jsonb(new) end;
  v_row jsonb := case when tg_op = 'DELETE' then to_jsonb(old) else to_jsonb(new) end;
  v_changed text[] := '{}';
  v_actor_id uuid := (select auth.uid());
  v_customer_id uuid;
  v_customer_text text;
  v_subject_id text;
  v_category text;
  v_subject_type text;
  v_label text;
  v_verb text;
  v_name text;
begin
  -- Service-Role-Aktionen der Benutzerverwaltung werden mit der echten
  -- Mitarbeiter-ID ueber la_record_staff_action_v35 geschrieben.
  if (select auth.role()) = 'service_role' then
    if tg_op = 'DELETE' then
      return old;
    end if;
    return new;
  end if;

  if tg_op = 'UPDATE' then
    select coalesce(array_agg(field_name order by field_name), '{}')
    into v_changed
    from (
      select key as field_name
      from jsonb_object_keys(v_old || v_new) as keys(key)
      where v_old -> key is distinct from v_new -> key
        and key not in ('created_at', 'updated_at', 'last_read_at')
    ) changed;

    if cardinality(v_changed) = 0 then
      return new;
    end if;
  end if;

  if v_actor_id is null then
    begin
      v_actor_id := coalesce(
        nullif(v_row ->> 'updated_by', '')::uuid,
        nullif(v_row ->> 'created_by', '')::uuid,
        nullif(v_row ->> 'uploaded_by', '')::uuid,
        nullif(v_row ->> 'sender_id', '')::uuid,
        nullif(v_row ->> 'reviewed_by', '')::uuid
      );
    exception when invalid_text_representation then
      v_actor_id := null;
    end;
  end if;

  v_customer_text := coalesce(v_row ->> 'customer_id', v_row ->> 'referrer_id');
  if v_customer_text is not null and v_customer_text ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$' then
    v_customer_id := v_customer_text::uuid;
  elsif tg_table_name = 'profiles' and v_row ->> 'role' = 'customer' then
    v_customer_id := (v_row ->> 'id')::uuid;
  elsif tg_table_name = 'referral_contacts' then
    select referral.referrer_id into v_customer_id
    from public.referrals referral where referral.id::text = v_row ->> 'referral_id';
  elsif tg_table_name in ('investment_allocations', 'investment_snapshots') then
    select investment.customer_id into v_customer_id
    from public.investment_accounts investment where investment.id::text = v_row ->> 'investment_id';
  elsif tg_table_name = 'mandate_audit_events' then
    select mandate.customer_id into v_customer_id
    from public.mandates mandate where mandate.id::text = v_row ->> 'mandate_id';
  end if;

  v_subject_id := coalesce(
    v_row ->> 'id',
    v_row ->> 'email',
    v_row ->> 'customer_id',
    v_row ->> 'referral_id',
    concat_ws(':', v_row ->> 'investment_id', v_row ->> 'fund_id')
  );
  v_verb := case tg_op when 'INSERT' then 'angelegt' when 'UPDATE' then 'geändert' else 'gelöscht' end;

  case tg_table_name
    when 'profiles' then
      v_category := 'accounts'; v_subject_type := 'account';
      v_name := coalesce(nullif(v_row ->> 'full_name', ''), v_row ->> 'email', 'Nutzerkonto');
      v_label := case tg_op when 'INSERT' then 'Nutzerkonto angelegt: ' when 'DELETE' then 'Nutzerkonto gelöscht: ' else 'Nutzerkonto geändert: ' end || v_name;

    when 'staff_access' then
      v_category := 'staff'; v_subject_type := 'staff_access';
      v_name := coalesce(nullif(v_row ->> 'full_name', ''), v_row ->> 'email', 'Mitarbeiterzugang');
      v_label := 'Mitarbeiterzugang ' || v_verb || ': ' || v_name;

    when 'la_customer_master_data_v25' then
      v_category := 'customer_data'; v_subject_type := 'customer_data';
      if tg_op = 'UPDATE' and 'goals' = any(v_changed) and cardinality(v_changed) = 1 then
        v_label := 'Kundenziele geändert';
      elsif tg_op = 'UPDATE' and 'goals' = any(v_changed) then
        v_label := 'Stammdaten und Kundenziele geändert';
      else
        v_label := 'Kundenstammdaten ' || v_verb;
      end if;

    when 'la_customer_notes_v28' then
      v_category := 'customer_data'; v_subject_type := 'customer_data';
      v_label := 'Interne Kundennotiz ' || v_verb;

    when 'la_customer_advisors_v28' then
      v_category := 'customer_data'; v_subject_type := 'customer_data';
      v_label := 'Zuständiger Berater ' || v_verb;

    when 'contracts' then
      v_category := 'contracts'; v_subject_type := 'contract';
      v_name := concat_ws(' · ', nullif(v_row ->> 'provider', ''), nullif(v_row ->> 'product_name', ''));
      v_label := 'Vertrag ' || v_verb || case when v_name <> '' then ': ' || v_name else '' end;

    when 'contract_documents' then
      v_category := 'documents'; v_subject_type := 'contract_document';
      v_label := case tg_op when 'INSERT' then 'Vertragsdokument hochgeladen: ' when 'UPDATE' then 'Vertragsdokument ausgetauscht: ' else 'Vertragsdokument gelöscht: ' end || coalesce(v_row ->> 'display_name', 'PDF-Dokument');

    when 'investment_accounts' then
      v_category := 'investments'; v_subject_type := 'investment';
      v_label := 'Investment ' || v_verb || ': ' || coalesce(v_row ->> 'title', 'Fondsgebundener Vertrag');

    when 'investment_allocations' then
      v_category := 'investments'; v_subject_type := 'investment';
      v_label := 'Fondsaufteilung ' || v_verb;

    when 'investment_snapshots' then
      v_category := 'investments'; v_subject_type := 'investment';
      v_label := 'Investmentwert zum ' || coalesce(v_row ->> 'value_date', 'Stichtag') || ' ' || v_verb;

    when 'investment_funds' then
      v_category := 'investments'; v_subject_type := 'investment';
      v_label := 'Fonds ' || v_verb || ': ' || coalesce(v_row ->> 'short_name', v_row ->> 'name', 'Fonds');

    when 'fund_values' then
      v_category := 'investments'; v_subject_type := 'fund_value';
      v_label := 'Fondswert zum ' || coalesce(v_row ->> 'value_date', 'Stichtag') || ' ' || v_verb;

    when 'mandate_templates' then
      v_category := 'mandates'; v_subject_type := 'mandate';
      v_label := 'Mandatsvorlage ' || v_verb || ': ' || coalesce(v_row ->> 'title', v_row ->> 'version_label', 'Vorlage');

    when 'mandates' then
      v_category := 'mandates'; v_subject_type := 'mandate';
      v_label := 'Maklermandat ' || v_verb;

    when 'mandate_audit_events' then
      v_category := 'mandates'; v_subject_type := 'mandate';
      v_label := 'Mandatsereignis dokumentiert: ' || coalesce(v_row ->> 'event_type', 'Statusänderung');

    when 'referrals' then
      v_category := 'referrals'; v_subject_type := 'referral';
      v_label := 'Empfehlung ' || v_verb;

    when 'referral_contacts' then
      v_category := 'referrals'; v_subject_type := 'referral';
      v_label := 'Kontaktdaten einer Empfehlung ' || v_verb;

    when 'referral_reward_claims' then
      v_category := 'referrals'; v_subject_type := 'reward';
      v_label := 'Empfehlungsprämie ' || v_verb;

    when 'referral_reward_levels' then
      v_category := 'referrals'; v_subject_type := 'reward';
      v_label := 'Prämienstufe ' || v_verb || ': ' || coalesce(v_row ->> 'title', 'Prämie');

    when 'la_chat_messages_v30' then
      v_category := 'communication'; v_subject_type := 'chat';
      v_label := 'Chatnachricht gesendet';

    when 'la_deletion_requests_v17' then
      v_category := 'deletion'; v_subject_type := 'deletion_request';
      v_label := 'Löschantrag ' || v_verb;

    when 'la_deletion_archives_v17' then
      v_category := 'deletion'; v_subject_type := 'deletion_request';
      v_label := 'Geschütztes Kundenarchiv ' || v_verb;

    when 'la_consultation_notes_v32' then
      v_category := 'customer_data'; v_subject_type := 'consultation_note';
      v_label := 'Beratungs-/Gesprächsnotiz ' || v_verb || coalesce(': ' || nullif(v_row ->> 'title', ''), '');

    when 'la_consultation_note_files_v32' then
      v_category := 'documents'; v_subject_type := 'consultation_file';
      v_label := case tg_op when 'INSERT' then 'Gesprächsunterlage hochgeladen: ' when 'UPDATE' then 'Gesprächsunterlage geändert: ' else 'Gesprächsunterlage gelöscht: ' end || coalesce(v_row ->> 'display_name', 'PDF-Unterlage');

    else
      v_category := 'system'; v_subject_type := tg_table_name;
      v_label := tg_table_name || ' ' || v_verb;
  end case;

  perform private.la_v35_write_event(
    v_category,
    lower(tg_table_name || '_' || tg_op),
    v_label,
    v_actor_id,
    v_customer_id,
    v_subject_type,
    v_subject_id,
    v_changed,
    null
  );

  if tg_op = 'DELETE' then
    return old;
  end if;
  return new;
end;
$$;

revoke all on function private.la_v35_capture_change() from public;

do $$
declare
  v_table text;
  v_tables constant text[] := array[
    'profiles',
    'staff_access',
    'mandate_templates',
    'mandates',
    'mandate_audit_events',
    'referral_reward_levels',
    'referrals',
    'referral_contacts',
    'referral_reward_claims',
    'contracts',
    'contract_documents',
    'investment_funds',
    'fund_values',
    'investment_accounts',
    'investment_allocations',
    'investment_snapshots',
    'la_customer_master_data_v25',
    'la_customer_notes_v28',
    'la_customer_advisors_v28',
    'la_chat_messages_v30',
    'la_deletion_requests_v17',
    'la_deletion_archives_v17',
    'la_consultation_notes_v32',
    'la_consultation_note_files_v32'
  ];
begin
  foreach v_table in array v_tables loop
    if to_regclass('public.' || v_table) is not null then
      execute format('drop trigger if exists la_v35_audit_change on public.%I', v_table);
      execute format(
        'create trigger la_v35_audit_change after insert or update or delete on public.%I for each row execute function private.la_v35_capture_change()',
        v_table
      );
    end if;
  end loop;
end;
$$;

commit;

select
  'loewenass_v35_betriebstagebuch_erfolgreich' as result,
  to_regclass('public.la_operations_log_v35') is not null as journal_ready,
  to_regprocedure('public.la_verify_operations_log_password_v35(text)') is not null as password_ready,
  to_regprocedure('public.la_get_operations_log_v35(text,integer,integer)') is not null as password_protected_read_ready,
  to_regprocedure('public.la_add_operations_log_entry_v35(text,text,text,text)') is not null as manual_entries_ready,
  (
    select count(*)
    from pg_trigger trigger_row
    join pg_class relation on relation.oid = trigger_row.tgrelid
    join pg_namespace namespace on namespace.oid = relation.relnamespace
    where namespace.nspname = 'public'
      and trigger_row.tgname = 'la_v35_audit_change'
      and not trigger_row.tgisinternal
  ) as audit_trigger_count;
