-- V45: privilege changes require an active administrator; contacts remain editable.
create or replace function private.la_guard_staff_permissions_v45()
returns trigger language plpgsql set search_path = '' as $$
begin
  if current_user in ('postgres', 'service_role') or (select auth.role()) = 'service_role'
     or (select private.is_admin()) then
    return new;
  end if;
  if tg_op = 'INSERT' then
    raise exception using errcode = '42501', message = 'Administrator required for staff access';
  end if;
  if new.email is distinct from old.email
     or new.role is distinct from old.role
     or new.is_active is distinct from old.is_active then
    raise exception using errcode = '42501', message = 'Administrator required for staff permissions';
  end if;
  return new;
end;
$$;
revoke all on function private.la_guard_staff_permissions_v45() from public, anon, authenticated;
drop trigger if exists staff_access_guard_permissions_v45 on public.staff_access;
create trigger staff_access_guard_permissions_v45
before insert or update on public.staff_access
for each row execute function private.la_guard_staff_permissions_v45();

drop policy if exists staff_access_admin_insert on public.staff_access;
create policy staff_access_admin_insert on public.staff_access for insert to authenticated
with check ((select private.is_admin()));

-- Qualify the outer reference: c.customer_id = customer_id resolved to itself.
alter policy contract_documents_staff_insert on public.contract_documents with check (
  (select private.is_staff()) and uploaded_by = (select auth.uid())
  and storage_path = customer_id::text || '/' || contract_id::text || '/' || id::text || '.pdf'
  and exists (select 1 from public.contracts c
    where c.id = contract_documents.contract_id
      and c.customer_id = contract_documents.customer_id)
);
alter policy contract_documents_staff_update on public.contract_documents with check (
  (select private.is_staff())
  and storage_path = customer_id::text || '/' || contract_id::text || '/' || id::text || '.pdf'
  and exists (select 1 from public.contracts c
    where c.id = contract_documents.contract_id
      and c.customer_id = contract_documents.customer_id)
);
