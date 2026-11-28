-- Staff-originated requests must never pretend that the customer gave consent.
alter table public.la_deletion_requests_v17 add column staff_initiated_by uuid;
alter table public.la_deletion_requests_v17 drop constraint la_v17_confirmation_complete;
alter table public.la_deletion_requests_v17 add constraint la_v17_confirmation_complete check (
 (staff_initiated_by is null and customer_confirmed_app_deletion
  and (request_type='app_only' or customer_confirmed_mandate_cancel))
 or (staff_initiated_by is not null and request_type='app_only'
  and not customer_confirmed_app_deletion and not customer_confirmed_mandate_cancel)
);

-- Private, narrowly scoped privilege boundary; the public entry point is invoker.
create or replace function private.la_manage_customer_deletion_v51(
 p_customer_id uuid, p_action text, p_email text default null, p_reason text default null
) returns jsonb language plpgsql security definer set search_path='' as $$
declare
 actor uuid := (select auth.uid());
 target public.profiles%rowtype;
 relation record;
 has_rows boolean;
 has_data boolean := false;
 request_id uuid;
 request_status text;
 affected integer;
begin
 perform 1 from public.profiles
   where id=actor and is_active and role in ('admin','backoffice') for share;
 if actor is null or not found then
   raise exception 'actor_not_authorized';
 end if;
 if p_action is null or p_action not in ('inspect','delete_empty','start_offboarding') then
   raise exception 'invalid_action';
 end if;
 select * into target from public.profiles where id=p_customer_id for update;
 if not found or target.role<>'customer' or target.id=actor
   or exists(select 1 from public.staff_access where lower(email)=lower(target.email)) then
   raise exception 'customer_not_eligible';
 end if;
 if p_action<>'inspect' then
   if lower(trim(coalesce(p_email,'')))<>lower(target.email) then raise exception 'email_confirmation_required'; end if;
   if length(trim(coalesce(p_reason,'')))<10 or length(p_reason)>1000 then raise exception 'reason_required'; end if;
 end if;

 -- Check every customer/referrer relation and every FK to profiles, including
 -- newly introduced tables. Only access bookkeeping and audit history are exempt.
 for relation in
   select n.nspname,c.relname,string_agg(distinct format('%I = $1',a.attname),' or ') as predicate
   from pg_catalog.pg_class c
   join pg_catalog.pg_namespace n on n.oid=c.relnamespace
   join pg_catalog.pg_attribute a on a.attrelid=c.oid and a.attnum>0 and not a.attisdropped
   where n.nspname in ('public','private') and c.relkind in ('r','p')
     and a.atttypid='uuid'::regtype
     and c.oid not in ('public.la_customer_advisors_v28'::regclass,
       'public.la_chat_reads_v30'::regclass,'public.la_operations_log_v35'::regclass)
     and (a.attname in ('customer_id','referrer_id') or exists(
       select 1 from pg_catalog.pg_constraint fk where fk.contype='f'
       and fk.conrelid=c.oid and fk.confrelid='public.profiles'::regclass and a.attnum=any(fk.conkey)))
   group by n.nspname,c.relname order by n.nspname,c.relname
 loop
   -- Serialize deletes with writes to relations without a customer FK, too.
   if p_action='delete_empty' then execute format('lock table %I.%I in share row exclusive mode',relation.nspname,relation.relname); end if;
   execute format('select exists(select 1 from %I.%I where %s)',relation.nspname,relation.relname,relation.predicate)
     into has_rows using target.id;
   has_data := has_data or has_rows;
 end loop;
 if p_action='delete_empty' then
   lock table storage.objects,storage.buckets,storage.s3_multipart_uploads in share row exclusive mode;
 end if;
 has_data := has_data
   or exists(select 1 from storage.objects where owner=target.id or owner_id=target.id::text or name like '%'||target.id::text||'%')
   or exists(select 1 from storage.buckets where owner=target.id or owner_id=target.id::text)
   or exists(select 1 from storage.s3_multipart_uploads where owner_id=target.id::text or key like '%'||target.id::text||'%');

 select id,status into request_id,request_status from public.la_deletion_requests_v17
 where customer_id=target.id and status in ('requested','approved','processing','completed')
 order by requested_at desc limit 1;
 if p_action='inspect' then
   return jsonb_build_object('canDeleteEmpty',not has_data,'requestId',request_id,'requestStatus',request_status);
 end if;
 if p_action='delete_empty' then
   if has_data then raise exception 'offboarding_required'; end if;
   -- Fail closed on mismatched Auth identity, revoke refresh/session records first.
   perform 1 from auth.users where id=target.id and lower(email)=lower(target.email) for update;
   if not found then raise exception 'auth_identity_mismatch'; end if;
   delete from auth.refresh_tokens where user_id=target.id::text;
   delete from auth.sessions where user_id=target.id;
   delete from auth.users where id=target.id and lower(email)=lower(target.email);
   get diagnostics affected=row_count;
   if affected<>1 or exists(select 1 from public.profiles where id=target.id) then
     raise exception 'deletion_incomplete';
   end if;
   -- Same transaction: audit failure rolls back the deletion as well.
   perform private.la_v35_write_event('deletion','customer_account_deleted_v51',
     'Leeres Kundenkonto vollständig gelöscht: '||target.email,actor,target.id,
     'account',target.id::text,'{auth,profile,sessions}',trim(p_reason));
   return jsonb_build_object('status','deleted');
 end if;

 if request_id is not null then
   return jsonb_build_object('status',request_status,'requestId',request_id);
 end if;
 insert into public.la_deletion_requests_v17(
   customer_id,request_type,status,customer_name_snapshot,customer_email_snapshot,
   customer_confirmed_app_deletion,customer_confirmed_mandate_cancel,
   staff_initiated_by,reviewed_by,reviewed_at,review_note,deletion_due_at
 ) values(target.id,'app_only','approved',coalesce(nullif(target.full_name,''),target.email),
   target.email,false,false,actor,actor,now(),trim(p_reason),now()+interval '24 hours') returning id into request_id;
 perform private.la_v35_write_event('deletion','customer_deletion_started_v51',
   'Kundenlöschung durch Verwaltung eingeleitet: '||target.email,actor,target.id,
   'deletion_request',request_id::text,'{}',trim(p_reason));
 return jsonb_build_object('status','approved','requestId',request_id);
end;
$$;
revoke all on function private.la_manage_customer_deletion_v51(uuid,text,text,text) from public,anon,service_role;
grant execute on function private.la_manage_customer_deletion_v51(uuid,text,text,text) to authenticated;
create or replace function public.la_manage_customer_deletion_v51(
 p_customer_id uuid,p_action text,p_email text default null,p_reason text default null
) returns jsonb language sql security invoker set search_path='' as $$
 select private.la_manage_customer_deletion_v51(p_customer_id,p_action,p_email,p_reason);
$$;
revoke all on function public.la_manage_customer_deletion_v51(uuid,text,text,text) from public,anon,service_role;
grant execute on function public.la_manage_customer_deletion_v51(uuid,text,text,text) to authenticated;
