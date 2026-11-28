-- ============================================================================
-- LOEWENASS V32: INTERNE BERATUNGSNOTIZEN UND STAMMDATENFREIGABE
-- ============================================================================
-- Als NEUES Query im Supabase SQL Editor ausfuehren.
-- Oben rechts MUSS die Rolle "postgres" ausgewaehlt sein.
-- Das Skript ist additiv, mehrfach ausfuehrbar und loescht keine Bestandsdaten.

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
  if to_regprocedure('private.is_staff()') is null then
    missing_objects := array_append(missing_objects, 'private.is_staff()');
  end if;

  if cardinality(missing_objects) > 0 then
    raise exception using
      errcode = '55000',
      message = 'V32-VORAUSSETZUNGEN FEHLEN: ' || array_to_string(missing_objects, ', ');
  end if;
end;
$$;

-- ---------------------------------------------------------------------------
-- 1. Die bereits in der App sichtbaren Identifikationsfelder werden in der
--    geschuetzten V25-Stammdatentabelle angelegt und fuer die bestehenden
--    V25-RLS-Regeln freigegeben.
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
  'Geburtsdatum; sichtbar nur im geschuetzten Kundenkonto und fuer Administration/Backoffice.';
comment on column public.la_customer_master_data_v25.birth_place is
  'Geburtsort; sichtbar nur im geschuetzten Kundenkonto und fuer Administration/Backoffice.';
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
grant select, insert, update on table public.la_customer_master_data_v25 to authenticated;

-- ---------------------------------------------------------------------------
-- 2. Interne, datierte und bearbeitbare Beratungs-/Gespraechsnotizen.
--    Es gibt bewusst keine Kundenrichtlinie und keine Kundenfunktion.
-- ---------------------------------------------------------------------------

create table if not exists public.la_consultation_notes_v32 (
  id uuid primary key default gen_random_uuid(),
  customer_id uuid not null references public.profiles(id) on delete cascade,
  note_date date not null default current_date
    check (note_date between date '1900-01-01' and current_date),
  title text check (title is null or char_length(trim(title)) between 1 and 160),
  note text not null check (char_length(trim(note)) between 1 and 20000),
  created_by uuid references public.profiles(id) on delete set null,
  updated_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

comment on table public.la_consultation_notes_v32 is
  'Interne Beratungs- und Gespraechsnotizen; ausschliesslich Administration und Backoffice.';

create index if not exists la_consultation_notes_v32_customer_date_idx
  on public.la_consultation_notes_v32 (customer_id, note_date desc, created_at desc);

create table if not exists public.la_consultation_note_files_v32 (
  id uuid primary key default gen_random_uuid(),
  note_id uuid not null references public.la_consultation_notes_v32(id) on delete cascade,
  customer_id uuid not null references public.profiles(id) on delete cascade,
  display_name text not null check (char_length(trim(display_name)) between 1 and 160),
  file_name text not null check (char_length(trim(file_name)) between 1 and 255),
  storage_path text not null unique,
  mime_type text not null default 'application/pdf' check (mime_type = 'application/pdf'),
  file_size_bytes bigint not null check (file_size_bytes > 0 and file_size_bytes <= 10485760),
  uploaded_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now()
);

comment on table public.la_consultation_note_files_v32 is
  'Metadaten privater PDF-Unterlagen zu internen Beratungsnotizen.';

create index if not exists la_consultation_note_files_v32_note_idx
  on public.la_consultation_note_files_v32 (note_id, created_at desc);
create index if not exists la_consultation_note_files_v32_customer_idx
  on public.la_consultation_note_files_v32 (customer_id, created_at desc);

create or replace function private.la_v32_set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.title := nullif(trim(coalesce(new.title, '')), '');
  new.note := trim(new.note);
  new.updated_at := now();
  return new;
end;
$$;

revoke all on function private.la_v32_set_updated_at() from public;

drop trigger if exists la_consultation_notes_updated_at_v32
  on public.la_consultation_notes_v32;
create trigger la_consultation_notes_updated_at_v32
before insert or update on public.la_consultation_notes_v32
for each row execute function private.la_v32_set_updated_at();

alter table public.la_consultation_notes_v32 enable row level security;
alter table public.la_consultation_note_files_v32 enable row level security;

revoke all on table public.la_consultation_notes_v32 from anon, authenticated;
revoke all on table public.la_consultation_note_files_v32 from anon, authenticated;

grant select, insert, update, delete on table public.la_consultation_notes_v32 to authenticated;
grant select, insert, delete on table public.la_consultation_note_files_v32 to authenticated;

drop policy if exists la_consultation_notes_staff_select_v32
  on public.la_consultation_notes_v32;
create policy la_consultation_notes_staff_select_v32
on public.la_consultation_notes_v32 for select to authenticated
using ((select private.is_staff()));

drop policy if exists la_consultation_notes_staff_insert_v32
  on public.la_consultation_notes_v32;
create policy la_consultation_notes_staff_insert_v32
on public.la_consultation_notes_v32 for insert to authenticated
with check (
  (select private.is_staff())
  and created_by = (select auth.uid())
  and updated_by = (select auth.uid())
  and exists (
    select 1 from public.profiles customer
    where customer.id = customer_id
      and customer.role = 'customer'
  )
);

drop policy if exists la_consultation_notes_staff_update_v32
  on public.la_consultation_notes_v32;
create policy la_consultation_notes_staff_update_v32
on public.la_consultation_notes_v32 for update to authenticated
using ((select private.is_staff()))
with check (
  (select private.is_staff())
  and updated_by = (select auth.uid())
  and exists (
    select 1 from public.profiles customer
    where customer.id = customer_id
      and customer.role = 'customer'
  )
);

drop policy if exists la_consultation_notes_staff_delete_v32
  on public.la_consultation_notes_v32;
create policy la_consultation_notes_staff_delete_v32
on public.la_consultation_notes_v32 for delete to authenticated
using ((select private.is_staff()));

drop policy if exists la_consultation_note_files_staff_select_v32
  on public.la_consultation_note_files_v32;
create policy la_consultation_note_files_staff_select_v32
on public.la_consultation_note_files_v32 for select to authenticated
using ((select private.is_staff()));

drop policy if exists la_consultation_note_files_staff_insert_v32
  on public.la_consultation_note_files_v32;
create policy la_consultation_note_files_staff_insert_v32
on public.la_consultation_note_files_v32 for insert to authenticated
with check (
  (select private.is_staff())
  and uploaded_by = (select auth.uid())
  and storage_path = customer_id::text || '/' || note_id::text || '/' || id::text || '.pdf'
  and exists (
    select 1
    from public.la_consultation_notes_v32 consultation_note
    where consultation_note.id = note_id
      and consultation_note.customer_id = customer_id
  )
);

drop policy if exists la_consultation_note_files_staff_delete_v32
  on public.la_consultation_note_files_v32;
create policy la_consultation_note_files_staff_delete_v32
on public.la_consultation_note_files_v32 for delete to authenticated
using ((select private.is_staff()));

-- ---------------------------------------------------------------------------
-- 3. Privater Supabase-Speicher fuer die zugeordneten PDF-Unterlagen.
--    Das Skript loescht keine storage.objects. Dateien werden ausschliesslich
--    ueber die Storage-API der App verwaltet.
-- ---------------------------------------------------------------------------

insert into storage.buckets (
  id,
  name,
  public,
  file_size_limit,
  allowed_mime_types
)
values (
  'loewenass-consultation-files',
  'loewenass-consultation-files',
  false,
  10485760,
  array['application/pdf']
)
on conflict (id) do update
set
  public = false,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists la_consultation_files_staff_select_v32 on storage.objects;
create policy la_consultation_files_staff_select_v32
on storage.objects for select to authenticated
using (
  bucket_id = 'loewenass-consultation-files'
  and (select private.is_staff())
);

drop policy if exists la_consultation_files_staff_insert_v32 on storage.objects;
create policy la_consultation_files_staff_insert_v32
on storage.objects for insert to authenticated
with check (
  bucket_id = 'loewenass-consultation-files'
  and (select private.is_staff())
);

drop policy if exists la_consultation_files_staff_delete_v32 on storage.objects;
create policy la_consultation_files_staff_delete_v32
on storage.objects for delete to authenticated
using (
  bucket_id = 'loewenass-consultation-files'
  and (select private.is_staff())
);

commit;

select
  'loewenass_v32_beratungsnotizen_und_stammdatenfreigabe_erfolgreich' as result,
  (
    select count(*)
    from information_schema.columns
    where table_schema = 'public'
      and table_name = 'la_customer_master_data_v25'
      and column_name in ('birth_date', 'birth_place', 'identity_document_type', 'identity_document_number')
  ) as master_data_column_count,
  to_regclass('public.la_consultation_notes_v32') is not null as notes_ready,
  to_regclass('public.la_consultation_note_files_v32') is not null as files_ready,
  (
    select count(*)
    from storage.buckets
    where id = 'loewenass-consultation-files'
      and public = false
  ) as private_bucket_count;
