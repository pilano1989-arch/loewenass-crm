-- Public market-data research requests only. Never contains customer data or credentials.
create table private.la_fund_review_control_v73 (
 id boolean primary key default true check(id), enabled boolean not null default false,
 state text not null default 'idle' check(state in ('idle','queued','running','published','blocked','failed')),
 requested_at timestamptz, checked_at timestamptz, worker_seen_at timestamptz,
 target_month date, result_note text, last_monthly date,
 lease_token uuid, lease_until timestamptz
);
-- Existing monthly automation has already checked the current month; manual retry remains available.
insert into private.la_fund_review_control_v73(id,last_monthly) values(true,date_trunc('month',now() at time zone 'Europe/Berlin')::date);
alter table private.la_fund_review_control_v73 enable row level security;
revoke all on private.la_fund_review_control_v73 from public,anon,authenticated;
grant all on private.la_fund_review_control_v73 to service_role;
create policy fund_review_worker_v73 on private.la_fund_review_control_v73 for all to service_role using(true) with check(true);

create function private.la_fund_review_v73(p_request boolean default false) returns jsonb
language plpgsql security definer set search_path='' as $$
declare r private.la_fund_review_control_v73%rowtype; accepted boolean:=false;
begin
 if not exists(select 1 from public.profiles where id=(select auth.uid()) and is_active and role in ('admin','backoffice')) then raise exception 'actor_not_authorized'; end if;
 select * into r from private.la_fund_review_control_v73 where id for update;
 if p_request then
  if not r.enabled then raise exception 'review_not_enabled'; end if;
  if r.state not in ('queued','running') then
   if r.requested_at>now()-interval '15 minutes' then raise exception 'review_cooldown'; end if;
   update private.la_fund_review_control_v73 set state='queued',requested_at=now(),result_note=null,
    target_month=(date_trunc('month',now() at time zone 'Europe/Berlin')-interval '1 day')::date where id returning * into r;
   accepted:=true;
  end if;
 end if;
 return jsonb_build_object('enabled',r.enabled,'state',r.state,'requested_at',r.requested_at,'checked_at',r.checked_at,
  'target_month',r.target_month,'result_note',r.result_note,'worker_seen_at',r.worker_seen_at,'accepted',accepted);
end; $$;
create function public.la_fund_review_v73(p_request boolean default false) returns jsonb
language sql security invoker set search_path='' as $$ select private.la_fund_review_v73(p_request); $$;
revoke all on function private.la_fund_review_v73(boolean),public.la_fund_review_v73(boolean) from public,anon,authenticated,service_role;
grant execute on function private.la_fund_review_v73(boolean),public.la_fund_review_v73(boolean) to authenticated;

-- Called through the authorized maintenance connector, never exposed to browser roles.
create function private.la_fund_review_worker_v73(p_action text,p_token uuid default null,p_result text default null,p_note text default null)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare r private.la_fund_review_control_v73%rowtype; local_now timestamp:=now() at time zone 'Europe/Berlin'; monthly boolean;
begin
 select * into r from private.la_fund_review_control_v73 where id for update;
 if p_action='claim' then
  update private.la_fund_review_control_v73 set worker_seen_at=now() where id;
  if not r.enabled then return jsonb_build_object('claimed',false); end if;
  if r.state='running' and r.lease_until>now() then return jsonb_build_object('claimed',false); end if;
  monthly:=local_now>=date_trunc('month',local_now)+interval '8 hours'
   and r.last_monthly is distinct from date_trunc('month',local_now)::date;
  if r.state='queued' or (r.state='running' and r.lease_until<=now()) or monthly then
   update private.la_fund_review_control_v73 set state='running',lease_token=gen_random_uuid(),lease_until=now()+interval '90 minutes',
    target_month=(date_trunc('month',local_now)-interval '1 day')::date,
    last_monthly=case when monthly then date_trunc('month',local_now)::date else last_monthly end
    where id returning * into r;
   return jsonb_build_object('claimed',true,'token',r.lease_token,'month_end',r.target_month);
  end if;
  return jsonb_build_object('claimed',false);
 elsif p_action='finish' then
  if p_result is null or p_result not in ('published','blocked','failed') or p_note is null or length(trim(p_note))<3 or length(p_note)>1200 then raise exception 'invalid_review_result'; end if;
  if r.state<>'running' or p_token is null or r.lease_token is distinct from p_token then return jsonb_build_object('finished',false); end if;
  update private.la_fund_review_control_v73 set state=p_result,result_note=p_note,checked_at=now(),lease_token=null,lease_until=null where id;
  return jsonb_build_object('finished',true);
 end if;
 raise exception 'invalid_review_action';
end; $$;
revoke all on function private.la_fund_review_worker_v73(text,uuid,text,text) from public,anon,authenticated,service_role;
grant execute on function private.la_fund_review_worker_v73(text,uuid,text,text) to service_role;
