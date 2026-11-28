-- LöwenAss Kundenportal – V21 Vertragsdokumente
-- Additive Erweiterung zum bestehenden Datenbestand.
-- WICHTIG: Im Supabase SQL Editor als Rolle "postgres" ausführen.
-- Dieses Skript löscht keine bestehenden Kunden, Verträge, Mandate oder Dateien.

do $$
begin
  if current_user <> 'postgres' then
    raise exception using
      errcode = '42501',
      message = 'V21 muss im SQL Editor mit der Rolle postgres ausgeführt werden. Aktuelle Rolle: ' || current_user;
  end if;
end;
$$;

begin;

create table if not exists public.contract_documents (
  id uuid primary key default gen_random_uuid(),
  contract_id uuid not null references public.contracts(id) on delete cascade,
  customer_id uuid not null references public.profiles(id) on delete cascade,
  display_name text not null check (char_length(trim(display_name)) between 1 and 160),
  file_name text not null check (char_length(trim(file_name)) between 1 and 255),
  storage_path text not null unique,
  mime_type text not null default 'application/pdf'
    check (mime_type = 'application/pdf'),
  file_size_bytes bigint not null
    check (file_size_bytes > 0 and file_size_bytes <= 10485760),
  uploaded_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists contract_documents_contract_id_idx
  on public.contract_documents(contract_id, created_at desc);
create index if not exists contract_documents_customer_id_idx
  on public.contract_documents(customer_id, created_at desc);

drop trigger if exists contract_documents_set_updated_at on public.contract_documents;
create trigger contract_documents_set_updated_at
before update on public.contract_documents
for each row execute function private.set_updated_at();

alter table public.contract_documents enable row level security;

revoke all on table public.contract_documents from anon, authenticated;
grant select, insert, update, delete on table public.contract_documents to authenticated;

drop policy if exists contract_documents_customer_own_select on public.contract_documents;
create policy contract_documents_customer_own_select
on public.contract_documents for select
to authenticated
using (
  (select auth.uid()) = customer_id
  and (select private.is_active_user())
  and exists (
    select 1
    from public.contracts c
    where c.id = contract_id
      and c.customer_id = (select auth.uid())
  )
);

drop policy if exists contract_documents_staff_select_all on public.contract_documents;
create policy contract_documents_staff_select_all
on public.contract_documents for select
to authenticated
using ((select private.is_staff()));

drop policy if exists contract_documents_staff_insert on public.contract_documents;
create policy contract_documents_staff_insert
on public.contract_documents for insert
to authenticated
with check (
  (select private.is_staff())
  and uploaded_by = (select auth.uid())
  and storage_path = customer_id::text || '/' || contract_id::text || '/' || id::text || '.pdf'
  and exists (
    select 1
    from public.contracts c
    where c.id = contract_id
      and c.customer_id = contract_documents.customer_id
  )
);

drop policy if exists contract_documents_staff_update on public.contract_documents;
create policy contract_documents_staff_update
on public.contract_documents for update
to authenticated
using ((select private.is_staff()))
with check (
  (select private.is_staff())
  and storage_path = customer_id::text || '/' || contract_id::text || '/' || id::text || '.pdf'
  and exists (
    select 1
    from public.contracts c
    where c.id = contract_id
      and c.customer_id = contract_documents.customer_id
  )
);

drop policy if exists contract_documents_staff_delete on public.contract_documents;
create policy contract_documents_staff_delete
on public.contract_documents for delete
to authenticated
using ((select private.is_staff()));

insert into storage.buckets (
  id,
  name,
  public,
  file_size_limit,
  allowed_mime_types
)
values (
  'loewenass-contract-documents',
  'loewenass-contract-documents',
  false,
  10485760,
  array['application/pdf']
)
on conflict (id) do update
set
  public = false,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

-- Speicherpfad: <customer-uuid>/<contract-uuid>/<document-uuid>.pdf

drop policy if exists contract_document_files_customer_select on storage.objects;
create policy contract_document_files_customer_select
on storage.objects for select
to authenticated
using (
  bucket_id = 'loewenass-contract-documents'
  and (storage.foldername(name))[1] = (select auth.uid())::text
  and (select private.is_active_user())
  and exists (
    select 1
    from public.contract_documents d
    where d.storage_path = name
      and d.customer_id = (select auth.uid())
  )
);

drop policy if exists contract_document_files_staff_select on storage.objects;
create policy contract_document_files_staff_select
on storage.objects for select
to authenticated
using (
  bucket_id = 'loewenass-contract-documents'
  and (select private.is_staff())
);

drop policy if exists contract_document_files_staff_insert on storage.objects;
create policy contract_document_files_staff_insert
on storage.objects for insert
to authenticated
with check (
  bucket_id = 'loewenass-contract-documents'
  and (select private.is_staff())
);

drop policy if exists contract_document_files_staff_update on storage.objects;
create policy contract_document_files_staff_update
on storage.objects for update
to authenticated
using (
  bucket_id = 'loewenass-contract-documents'
  and (select private.is_staff())
)
with check (
  bucket_id = 'loewenass-contract-documents'
  and (select private.is_staff())
);

drop policy if exists contract_document_files_staff_delete on storage.objects;
create policy contract_document_files_staff_delete
on storage.objects for delete
to authenticated
using (
  bucket_id = 'loewenass-contract-documents'
  and (select private.is_staff())
);

commit;

select
  'v21_contract_documents_ready' as result,
  (select count(*) from pg_tables where schemaname = 'public' and tablename = 'contract_documents') as document_table_count,
  (select count(*) from storage.buckets where id = 'loewenass-contract-documents' and public = false) as private_bucket_count;
