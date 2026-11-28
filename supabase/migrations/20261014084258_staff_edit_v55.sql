-- Admin-managed edits. A prepared, short-lived intent binds the native Auth
-- email update to an atomic profile/staff/assignment/audit transaction.
create table private.la_staff_edits_v55 (
 id uuid primary key, actor_id uuid not null, target_id uuid,
 old_email text not null, new_email text not null,
 expected jsonb not null, desired jsonb not null,
 status text not null check(status in ('pending','completed','expired')),
 created_at timestamptz not null default now(), expires_at timestamptz not null default now()+interval '10 minutes',
 completed_at timestamptz
);
alter table private.la_staff_edits_v55 enable row level security;
create policy staff_edits_internal on private.la_staff_edits_v55 to service_role using (false) with check(false);
revoke all on private.la_staff_edits_v55 from public,anon,authenticated,service_role;
create unique index la_staff_edits_pending_old_v55 on private.la_staff_edits_v55(old_email) where status='pending';
create unique index la_staff_edits_pending_new_v55 on private.la_staff_edits_v55(new_email) where status='pending';

create function private.la_staff_snapshot_v55(s public.staff_access) returns jsonb
language sql immutable set search_path='' as $$
 select jsonb_build_object('email',s.email,'full_name',s.full_name,'mobile',s.mobile,'role',s.role,'is_active',s.is_active,'is_customer_advisor',s.is_customer_advisor);
$$;

create function private.la_apply_staff_edit_v55(p_operation uuid) returns void
language plpgsql security definer set search_path='' as $$
declare op private.la_staff_edits_v55%rowtype; s public.staff_access%rowtype; d jsonb; changed text[];
begin
 perform pg_catalog.pg_advisory_xact_lock(550055);
 select * into op from private.la_staff_edits_v55 where id=p_operation for update;
 if not found or op.status<>'pending' or op.expires_at<=now() then raise exception 'staff_edit_expired'; end if;
 perform 1 from public.profiles where id=op.actor_id and role='admin' and is_active for update;
 if not found then raise exception 'staff_edit_forbidden'; end if;
 select * into s from public.staff_access where email=op.old_email for update;
 if not found or private.la_staff_snapshot_v55(s)<>op.expected then raise exception 'staff_edit_stale'; end if;
 d:=op.desired;
 if (op.old_email='info@loewenass.de' or op.target_id=op.actor_id) and
  (op.new_email<>op.old_email or d->>'role'<>s.role or not (d->>'is_active')::boolean) then raise exception 'staff_edit_protected'; end if;
 if exists(select 1 from public.staff_access where email=op.new_email and email<>op.old_email)
 or exists(select 1 from public.profiles where lower(email)=op.new_email and id is distinct from op.target_id)
 or exists(select 1 from auth.users where lower(email)=op.new_email and id is distinct from op.target_id)
 then raise exception 'staff_edit_email_taken'; end if;
 if op.target_id is not null then
  perform 1 from auth.users where id=op.target_id and lower(email)=op.new_email;
  if not found then raise exception 'staff_edit_auth_pending'; end if;
  perform 1 from public.profiles where id=op.target_id and email=op.old_email and role in ('admin','backoffice','advisor') for update;
  if not found then raise exception 'staff_edit_identity_mismatch'; end if;
 end if;
 select array_agg(k order by k) into changed from jsonb_object_keys(d) k where d->k is distinct from op.expected->k;
 if s.role='admin' and (d->>'role'<>'admin' or not (d->>'is_active')::boolean)
 and not exists(select 1 from public.profiles where role='admin' and is_active and id is distinct from op.target_id)
 then raise exception 'staff_edit_last_admin'; end if;
 -- Update the stable profile identity before the legacy staff sync trigger sees
 -- the renamed email. The existing ON UPDATE CASCADE preserves advisor links.
 if op.target_id is not null then
  update public.profiles set email=op.new_email,full_name=d->>'full_name',phone=d->>'mobile',
   role=d->>'role',is_active=(d->>'is_active')::boolean,
   deactivated_at=case when (d->>'is_active')::boolean then null else coalesce(deactivated_at,now()) end
   where id=op.target_id;
 end if;
 update public.staff_access set email=op.new_email,full_name=d->>'full_name',mobile=d->>'mobile',
  role=d->>'role',is_active=(d->>'is_active')::boolean,is_customer_advisor=(d->>'is_customer_advisor')::boolean where email=op.old_email;
 if op.target_id is not null and changed && array['email','role','is_active'] then
  delete from auth.refresh_tokens where user_id=op.target_id::text;
  delete from auth.sessions where user_id=op.target_id;
 end if;
 if cardinality(changed)>0 then
  perform private.la_v35_write_event('accounts','staff_account_updated_v55','Mitarbeiterdaten geändert',op.actor_id,null,
   'staff_access',coalesce(op.target_id::text,op.new_email),changed,
   'Mitarbeiter: '||op.old_email||case when op.new_email<>op.old_email then ' → '||op.new_email else '' end||'. Rolle: '||s.role||' → '||(d->>'role')||'. Zugriff: '||s.is_active::text||' → '||(d->>'is_active')||'.');
 end if;
 update private.la_staff_edits_v55 set status='completed',completed_at=now() where id=op.id;
end; $$;

create function private.la_prepare_staff_edit_v55(p_actor uuid,p_operation uuid,p_email text,p_expected jsonb,p_changes jsonb) returns jsonb
language plpgsql security definer set search_path='' as $$
declare s public.staff_access%rowtype; op private.la_staff_edits_v55%rowtype; target uuid; aid uuid; d jsonb; v_new_email text; n integer;
begin
 perform pg_catalog.pg_advisory_xact_lock(550055);
 perform 1 from public.profiles where id=p_actor and role='admin' and is_active for update;
 if not found then raise exception 'staff_edit_forbidden'; end if;
 if p_operation is null or p_email is null or jsonb_typeof(p_changes) is distinct from 'object'
 or jsonb_typeof(p_expected) is distinct from 'object' then raise exception 'staff_edit_invalid'; end if;
 if (select count(*) from jsonb_object_keys(p_changes))<>6
 or not(p_changes ?& array['email','full_name','mobile','role','is_active','is_customer_advisor'])
 or jsonb_typeof(p_changes->'email') is distinct from 'string'
 or jsonb_typeof(p_changes->'full_name') is distinct from 'string'
 or jsonb_typeof(p_changes->'mobile') not in ('string','null')
 or jsonb_typeof(p_changes->'role') is distinct from 'string'
 or jsonb_typeof(p_changes->'is_active') is distinct from 'boolean'
 or jsonb_typeof(p_changes->'is_customer_advisor') is distinct from 'boolean'
 then raise exception 'staff_edit_invalid'; end if;
 v_new_email:=lower(trim(p_changes->>'email'));
 if length(v_new_email)>254 or v_new_email !~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$'
 or length(trim(p_changes->>'full_name')) not between 2 and 200
 or length(coalesce(p_changes->>'mobile',''))>60 or p_changes->>'role' not in ('admin','backoffice','advisor')
 then raise exception 'staff_edit_invalid'; end if;
 d:=jsonb_build_object('email',v_new_email,'full_name',trim(p_changes->>'full_name'),'mobile',nullif(trim(p_changes->>'mobile'),''),
 'role',p_changes->>'role','is_active',p_changes->'is_active','is_customer_advisor',case when p_changes->>'role'='advisor' then 'true'::jsonb else p_changes->'is_customer_advisor' end);
 select * into op from private.la_staff_edits_v55 where id=p_operation for update;
 if found then
  if op.actor_id<>p_actor or op.old_email<>p_email or op.expected<>p_expected or op.desired<>d then raise exception 'staff_edit_operation_conflict'; end if;
  if op.status='expired' or (op.status='pending' and op.expires_at<=now()) then raise exception 'staff_edit_expired'; end if;
  return jsonb_build_object('status',op.status,'target_id',op.target_id,'new_email',op.new_email);
 end if;
 update private.la_staff_edits_v55 set status='expired' where status='pending' and expires_at<=now();
 select * into s from public.staff_access where email=p_email for update;
 if not found or private.la_staff_snapshot_v55(s)<>p_expected then raise exception 'staff_edit_stale'; end if;
 select count(*),min(id::text)::uuid into n,target from public.profiles where lower(email)=p_email;
 if n>1 then raise exception 'staff_edit_identity_mismatch'; end if;
 select id into aid from auth.users where lower(email)=p_email;
 if aid is distinct from target then raise exception 'staff_edit_identity_mismatch'; end if;
 if target is not null and not exists(select 1 from public.profiles where id=target and role in ('admin','backoffice','advisor')) then raise exception 'staff_edit_customer'; end if;
 if (p_email='info@loewenass.de' or target=p_actor) and (v_new_email<>p_email or d->>'role'<>s.role or not (d->>'is_active')::boolean) then raise exception 'staff_edit_protected'; end if;
 if exists(select 1 from public.staff_access a where a.email=v_new_email and a.email<>p_email)
 or exists(select 1 from public.profiles p where lower(p.email)=v_new_email and p.id is distinct from target)
 or exists(select 1 from auth.users u where lower(u.email)=v_new_email and u.id is distinct from target) then raise exception 'staff_edit_email_taken'; end if;
 if exists(select 1 from private.la_staff_edits_v55 e where e.status='pending' and (e.old_email=p_email or e.new_email=d->>'email')) then raise exception 'staff_edit_busy'; end if;
 insert into private.la_staff_edits_v55(id,actor_id,target_id,old_email,new_email,expected,desired,status)
 values(p_operation,p_actor,target,p_email,v_new_email,p_expected,d,'pending');
 if v_new_email=p_email or target is null then perform private.la_apply_staff_edit_v55(p_operation); end if;
 select * into op from private.la_staff_edits_v55 where id=p_operation;
 return jsonb_build_object('status',op.status,'target_id',op.target_id,'new_email',op.new_email);
end; $$;

create function private.la_staff_edit_status_v55(p_actor uuid,p_operation uuid) returns jsonb
language plpgsql security definer set search_path='' as $$
declare result jsonb;
begin
 if not exists(select 1 from public.profiles where id=p_actor and role='admin' and is_active) then raise exception 'staff_edit_forbidden'; end if;
 select jsonb_build_object('status',status) into result from private.la_staff_edits_v55 where id=p_operation and actor_id=p_actor;
 return result;
end; $$;
create function public.la_prepare_staff_edit_v55(p_actor uuid,p_operation uuid,p_email text,p_expected jsonb,p_changes jsonb) returns jsonb
language sql security invoker set search_path='' as $$ select private.la_prepare_staff_edit_v55(p_actor,p_operation,p_email,p_expected,p_changes); $$;
create function public.la_staff_edit_status_v55(p_actor uuid,p_operation uuid) returns jsonb
language sql security invoker set search_path='' as $$ select private.la_staff_edit_status_v55(p_actor,p_operation); $$;
revoke all on function private.la_staff_snapshot_v55(public.staff_access),private.la_apply_staff_edit_v55(uuid),private.la_prepare_staff_edit_v55(uuid,uuid,text,jsonb,jsonb),private.la_staff_edit_status_v55(uuid,uuid) from public,anon,authenticated,service_role;
revoke all on function public.la_prepare_staff_edit_v55(uuid,uuid,text,jsonb,jsonb),public.la_staff_edit_status_v55(uuid,uuid) from public,anon,authenticated,service_role;
grant usage on schema private to service_role;
grant execute on function private.la_prepare_staff_edit_v55(uuid,uuid,text,jsonb,jsonb),private.la_staff_edit_status_v55(uuid,uuid),public.la_prepare_staff_edit_v55(uuid,uuid,text,jsonb,jsonb),public.la_staff_edit_status_v55(uuid,uuid) to service_role;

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
  edit_id uuid;
begin
  -- A confirmed email change only synchronizes the identity address. Staff
  -- enrollment belongs to initial provisioning, never to changing an address.
  if tg_op='UPDATE' then
    if new.email is not distinct from old.email then return new; end if;
    select * into existing from public.profiles where id=new.id for update;
    if not found then raise exception 'account_profile_missing'; end if;
    if existing.role<>'customer' then
      select id into edit_id from private.la_staff_edits_v55 where target_id=new.id
       and old_email=lower(old.email) and new_email=lower(new.email) and status='pending' and expires_at>now();
      if edit_id is null then raise exception 'staff_email_change_requires_management'; end if;
      perform private.la_apply_staff_edit_v55(edit_id);
      return new;
    end if;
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

