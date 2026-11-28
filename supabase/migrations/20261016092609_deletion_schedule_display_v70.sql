-- Read only: expose only scheduling metadata to current active Admin/Backoffice.
-- The protected offboarding table (tokens, recipients, package data) remains private.
create function private.la_deletion_schedules_v70()
returns table(request_id uuid, due_at timestamptz, scheduled boolean, close_state text)
language plpgsql stable security definer set search_path='' as $$
begin
 if not exists(select 1 from public.profiles p where p.id=(select auth.uid())
   and p.is_active and p.role in ('admin','backoffice')) then
  raise exception 'actor_not_authorized';
 end if;
 return query
 select r.id,
   case when b.close_requested_at is not null and b.close_notice_mail_at is not null then b.close_due_at else null end,
   b.close_requested_at is not null,b.close_state
 from public.la_deletion_requests_v17 r
 left join lateral (
  select o.close_requested_at,o.close_notice_mail_at,o.close_due_at,o.close_state
  from public.la_offboarding_v47 o where o.request_id=r.id
  order by o.created_at desc,o.id desc limit 1
 ) b on true
 where r.status in ('requested','approved','processing','failed') and r.completed_at is null;
end; $$;
create function public.la_deletion_schedules_v70()
returns table(request_id uuid, due_at timestamptz, scheduled boolean, close_state text)
language sql stable security invoker set search_path='' as $$
 select * from private.la_deletion_schedules_v70();
$$;
revoke all on function private.la_deletion_schedules_v70(),public.la_deletion_schedules_v70() from public,anon,authenticated,service_role;
grant execute on function private.la_deletion_schedules_v70(),public.la_deletion_schedules_v70() to authenticated;
