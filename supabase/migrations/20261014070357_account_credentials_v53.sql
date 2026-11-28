-- V53: safe customer email synchronization and secret-free credential audit.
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
  existing public.profiles%rowtype;
begin
  -- A confirmed email change only synchronizes the identity address. Staff
  -- enrollment belongs to initial provisioning, never to changing an address.
  if tg_op='UPDATE' then
    if new.email is not distinct from old.email then return new; end if;
    select * into existing from public.profiles where id=new.id for update;
    if not found then raise exception 'account_profile_missing'; end if;
    if existing.role<>'customer' then raise exception 'staff_email_change_requires_management'; end if;
    if not existing.is_active then raise exception 'account_inactive'; end if;
    if exists(select 1 from public.staff_access where lower(email)=lower(trim(new.email))) then
      raise exception 'reserved_staff_email';
    end if;
    update public.profiles set email=lower(trim(new.email)) where id=new.id;
    perform private.la_v35_write_event('accounts','account_email_changed_v53',
      'Bestätigte Anmeldeadresse geändert', (select auth.uid()),new.id,'account',new.id::text,'{email}',
      'Änderung durch den Auth-Dienst bestätigt. Rolle, Zugriffsstatus und Kundenzuordnung bleiben erhalten.');
    return new;
  end if;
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

revoke all on function public.handle_new_user() from public,anon,authenticated;

-- Trigger observes only that a password hash changed; never copies hash, plain
-- password, confirmation codes, pending email or tokens into the journal.
create function private.la_password_changed_v53() returns trigger
 language plpgsql security definer set search_path='' as $$
begin
 if new.encrypted_password is distinct from old.encrypted_password then
  perform private.la_v35_write_event('accounts','account_password_changed_v53',
   'Passwort des Zugangs geändert',(select auth.uid()),
   case when exists(select 1 from public.profiles where id=new.id and role='customer') then new.id else null end,
   'account',new.id::text,'{password}',null);
 end if;
 return new;
end; $$;
revoke all on function private.la_password_changed_v53() from public,anon,authenticated,service_role;
create trigger la_password_changed_v53 after update of encrypted_password on auth.users
 for each row execute function private.la_password_changed_v53();
