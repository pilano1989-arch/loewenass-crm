-- Retention work is separate from account deactivation. This migration deletes no dossier.
grant usage on schema private to service_role;
create table public.la_retention_tasks_v59 (
 id uuid primary key default gen_random_uuid(),
 request_id uuid not null references public.la_deletion_requests_v17(id),
 bundle_id uuid references public.la_offboarding_v47(id),
 source_key text unique,
 category text not null check(length(category) between 3 and 500),
 legal_basis text not null default '' check(length(legal_basis)<=2000),
 locations text not null default '' check(length(locations)<=2000),
 retain_until date,
 due_on date not null,
 kind text not null default 'review' check(kind in ('review','delete')),
 state text not null default 'open' check(state in ('open','hold','completed')),
 owner_id uuid references public.profiles(id),
 archive_ref text check(length(archive_ref)<=1500),
 archived_at timestamptz,
 archived_by uuid,
 archived_name text,
 hold_reason text,
 completed_at timestamptz,
 completed_by uuid,
 completed_name text,
 completion_evidence text,
 version integer not null default 1,
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 check(kind<>'delete' or (retain_until is not null and due_on>retain_until and length(legal_basis)>=10)),
 check(state<>'completed' or (completed_at is not null and completed_by is not null and length(completed_name)>2 and length(completion_evidence)>=10))
);
create index la_retention_open_v59 on public.la_retention_tasks_v59(due_on) where state<>'completed';
create index la_retention_request_v59 on public.la_retention_tasks_v59(request_id);
create index la_retention_bundle_v59 on public.la_retention_tasks_v59(bundle_id);
create index la_retention_owner_v59 on public.la_retention_tasks_v59(owner_id);
alter table public.la_retention_tasks_v59 enable row level security;
revoke all on public.la_retention_tasks_v59 from public,anon,authenticated,service_role;
grant select on public.la_retention_tasks_v59 to authenticated,service_role;
create policy retention_staff_read_v59 on public.la_retention_tasks_v59 for select to authenticated using((select private.is_staff()));
create policy retention_service_read_v59 on public.la_retention_tasks_v59 for select to service_role using(true);

create table public.la_retention_history_v59 (
 id uuid primary key default gen_random_uuid(),task_id uuid not null references public.la_retention_tasks_v59(id),
 operation_id uuid not null unique, action text not null, actor_id uuid, actor_name text not null,
 actor_role text not null, occurred_at timestamptz not null default clock_timestamp(),
 note text not null, snapshot jsonb not null, operation_payload jsonb not null default '{}'
);
create index la_retention_history_task_v59 on public.la_retention_history_v59(task_id,occurred_at desc);
alter table public.la_retention_history_v59 enable row level security;
revoke all on public.la_retention_history_v59 from public,anon,authenticated,service_role;
grant select on public.la_retention_history_v59 to authenticated,service_role;
create policy retention_history_staff_v59 on public.la_retention_history_v59 for select to authenticated using((select private.is_staff()));
create policy retention_history_service_v59 on public.la_retention_history_v59 for select to service_role using(true);
create trigger retention_history_immutable_v59 before update or delete on public.la_retention_history_v59 for each row execute function private.la_v35_reject_journal_change();
create trigger retention_history_no_truncate_v59 before truncate on public.la_retention_history_v59 for each statement execute function private.la_v35_reject_journal_change();

create table public.la_retention_settings_v59 (
 id integer primary key check(id=1), mail_to text not null, enabled boolean not null default true,
 last_success_at timestamptz, last_error text
);
-- Explicit recipient supplied by the user on 14 October 2026. No guessed recipients.
insert into public.la_retention_settings_v59(id,mail_to) values(1,'backoffice@loewenass.de');
alter table public.la_retention_settings_v59 enable row level security;
revoke all on public.la_retention_settings_v59 from public,anon,authenticated,service_role;
grant select on public.la_retention_settings_v59 to authenticated,service_role;
grant update(last_success_at,last_error) on public.la_retention_settings_v59 to service_role;
create policy retention_settings_staff_v59 on public.la_retention_settings_v59 for select to authenticated using((select private.is_staff()));
create policy retention_settings_service_v59 on public.la_retention_settings_v59 to service_role using(true) with check(true);

create table public.la_retention_notices_v59 (
 id uuid primary key default gen_random_uuid(),task_id uuid not null references public.la_retention_tasks_v59(id),
 revision integer not null, stage text not null, to_email text not null,
 snapshot jsonb not null, template_version integer not null default 59,
 state text not null default 'pending' check(state in ('pending','running','accepted','blocked','cancelled')),
 created_at timestamptz not null default now(), sent_at timestamptz, message_id text,
 attempts integer not null default 0, lease_token uuid, lease_until timestamptz, error_code text,
 unique(task_id,revision,stage)
);
create index la_retention_notice_pending_v59 on public.la_retention_notices_v59(created_at) where state in ('pending','running');
alter table public.la_retention_notices_v59 enable row level security;
revoke all on public.la_retention_notices_v59 from public,anon,authenticated,service_role;
grant select on public.la_retention_notices_v59 to authenticated,service_role;
create policy retention_notice_staff_v59 on public.la_retention_notices_v59 for select to authenticated using((select private.is_staff()));
create policy retention_notice_service_v59 on public.la_retention_notices_v59 for select to service_role using(true);

create function private.la_retention_audit_v59() returns trigger language plpgsql security definer set search_path='' as $$
declare customer uuid;
begin
 select r.customer_id into customer from public.la_deletion_requests_v17 r join public.la_retention_tasks_v59 t on t.request_id=r.id where t.id=new.task_id;
 perform private.la_v35_write_event('deletion','retention_'||new.action||'_v59','Aufbewahrung / Löschbestätigung dokumentiert',new.actor_id,customer,'retention',new.task_id::text,'{}','Aktion: '||new.action||'; Bearbeiter: '||new.actor_name);
 return new;
end $$;
revoke all on function private.la_retention_audit_v59() from public,anon,authenticated,service_role;
create trigger retention_history_audit_v59 after insert on public.la_retention_history_v59 for each row execute function private.la_retention_audit_v59();

create function private.la_retention_manage_v59(p_action text,p_id uuid,p_operation uuid,p_version integer,p_data jsonb)
returns uuid language plpgsql security definer set search_path='' as $$
declare a public.profiles%rowtype;t public.la_retention_tasks_v59%rowtype;h public.la_retention_history_v59%rowtype;
 today date:=(now() at time zone 'Europe/Berlin')::date; d date; keep date; who uuid; k text; n text:=trim(coalesce(p_data->>'note',''));
begin
 select * into a from public.profiles where id=(select auth.uid()) and is_active and role in ('admin','backoffice') for share;
 if not found then raise exception 'actor_not_authorized'; end if;
 if length(trim(coalesce(a.full_name,'')))<3 then raise exception 'responsible_name_required'; end if;
 if p_operation is null or p_id is null or jsonb_typeof(p_data) is distinct from 'object' or length(p_data::text)>12000 then raise exception 'invalid_retention_input'; end if;
 select * into h from public.la_retention_history_v59 where operation_id=p_operation;
 if found then
  if h.actor_id=a.id and h.task_id=p_id and h.action=p_action and h.operation_payload=p_data then return h.task_id; end if;
  raise exception 'operation_conflict';
 end if;
 if p_action='create' then
  perform 1 from public.la_deletion_requests_v17 where id=(p_data->>'requestId')::uuid and status in ('approved','completed') for update;
  if not found then raise exception 'request_not_approved'; end if;
  insert into public.la_retention_tasks_v59(id,request_id,category,due_on)
   values(p_id,(p_data->>'requestId')::uuid,'Neue Aufbewahrungsgruppe',today);
 end if;
 select * into t from public.la_retention_tasks_v59 where id=p_id for update;
 if not found then raise exception 'retention_missing'; end if;
 if t.state='completed' then raise exception 'retention_already_completed'; end if;
 if p_action<>'create' and t.version is distinct from p_version then raise exception 'retention_changed'; end if;
 if p_action in ('create','plan') then
  k:=p_data->>'kind';d:=(p_data->>'dueOn')::date;keep:=nullif(p_data->>'retainUntil','')::date;who:=nullif(p_data->>'ownerId','')::uuid;
  if k is null or k not in ('review','delete') or d is null or length(trim(coalesce(p_data->>'category','')))<3
   or length(trim(coalesce(p_data->>'legalBasis','')))<10 or length(trim(coalesce(p_data->>'locations','')))<5 or length(n)<10 then raise exception 'retention_plan_incomplete'; end if;
  if who is null or not exists(select 1 from public.profiles where id=who and is_active and role in ('admin','backoffice')) then raise exception 'retention_owner_required'; end if;
  if k='delete' and (keep is null or d<=keep) then raise exception 'retention_end_invalid'; end if;
  if k='review' and (d<today or d>today+366) then raise exception 'retention_review_invalid'; end if;
  update public.la_retention_tasks_v59 set category=trim(p_data->>'category'),legal_basis=trim(p_data->>'legalBasis'),locations=trim(p_data->>'locations'),kind=k,due_on=d,retain_until=keep,owner_id=who,state='open',hold_reason=null where id=p_id;
 elsif p_action='archive' then
  if p_data->>'confirmed' is distinct from 'true' or length(trim(coalesce(p_data->>'archiveRef','')))<5 or length(n)<10 then raise exception 'archive_confirmation_required'; end if;
  update public.la_retention_tasks_v59 set archive_ref=trim(p_data->>'archiveRef'),archived_at=clock_timestamp(),archived_by=a.id,archived_name=a.full_name where id=p_id;
 elsif p_action='hold' then
  d:=(p_data->>'dueOn')::date;
  if length(n)<10 or d is null or d<=today or d>today+366 then raise exception 'hold_reason_and_date_required'; end if;
  update public.la_retention_tasks_v59 set state='hold',kind='review',hold_reason=n,due_on=d where id=p_id;
 elsif p_action='complete' then
  if t.state<>'open' or t.kind<>'delete' or t.retain_until is null or t.retain_until>=today or t.due_on>today then raise exception 'deletion_not_due'; end if;
  if t.owner_id is null or length(t.legal_basis)<10 or length(t.locations)<5 then raise exception 'retention_plan_incomplete'; end if;
  if p_data->>'dataDeleted' is distinct from 'true' or p_data->>'documentsDeleted' is distinct from 'true' or length(n)<10 then raise exception 'deletion_confirmation_required'; end if;
  -- This records a personal attestation, never a machine-verified server purge.
  update public.la_retention_tasks_v59 set state='completed',completed_at=clock_timestamp(),completed_by=a.id,completed_name=a.full_name,completion_evidence=n where id=p_id;
 else raise exception 'invalid_retention_action';
 end if;
 update public.la_retention_tasks_v59 set version=version+1,updated_at=clock_timestamp() where id=p_id returning * into t;
 insert into public.la_retention_history_v59(task_id,operation_id,action,actor_id,actor_name,actor_role,note,snapshot,operation_payload)
 values(p_id,p_operation,p_action,a.id,a.full_name,a.role,n,to_jsonb(t),p_data);
 return p_id;
end $$;
revoke all on function private.la_retention_manage_v59(text,uuid,uuid,integer,jsonb) from public,anon,service_role;
grant execute on function private.la_retention_manage_v59(text,uuid,uuid,integer,jsonb) to authenticated;
create function public.la_retention_manage_v59(p_action text,p_id uuid,p_operation uuid,p_version integer,p_data jsonb)
returns uuid language sql security invoker set search_path='' as $$select private.la_retention_manage_v59(p_action,p_id,p_operation,p_version,p_data)$$;
revoke all on function public.la_retention_manage_v59(text,uuid,uuid,integer,jsonb) from public,anon,service_role;
grant execute on function public.la_retention_manage_v59(text,uuid,uuid,integer,jsonb) to authenticated;

create function private.la_retention_tick_v59() returns integer language plpgsql security definer set search_path='' as $$
declare t record;s public.la_retention_settings_v59%rowtype;today date:=(now() at time zone 'Europe/Berlin')::date;stage text;counted integer:=0;
begin
 select * into s from public.la_retention_settings_v59 where id=1;
 -- Review dates in older packages are NOT interpreted as legal deletion dates.
 for t in
  insert into public.la_retention_tasks_v59(request_id,bundle_id,source_key,category,due_on)
  select b.request_id,b.id,'bundle:'||b.id::text,'Aufbewahrung prüfen und Serverablage bestätigen',coalesce(b.retention_review_at::date,today)
   from public.la_offboarding_v47 b join public.la_deletion_requests_v17 r on r.id=b.request_id
   where b.customer_mail_at is not null and b.released_at is not null and r.status in ('approved','completed')
  on conflict(source_key) do nothing returning *
 loop
  insert into public.la_retention_history_v59(task_id,operation_id,action,actor_name,actor_role,note,snapshot)
   values(t.id,gen_random_uuid(),'seed','System','system','Wiedervorlage angelegt. Aufbewahrungsgrund, Datenumfang und tatsächliche Serverablage sind noch zu prüfen.',to_jsonb(t));
 end loop;
 -- Cancel obsolete unsent notices, preserving previously claimed SMTP payloads.
 update public.la_retention_notices_v59 n set state='cancelled' from public.la_retention_tasks_v59 rt
 where n.task_id=rt.id and n.state='pending' and (rt.state='completed' or n.revision<>rt.version);
 for t in select rt.*,b.expires_at export_expires_at from public.la_retention_tasks_v59 rt left join public.la_offboarding_v47 b on b.id=rt.bundle_id where rt.state<>'completed' loop
  stage:=null;
  if t.archived_at is null and t.bundle_id is not null then stage:='archive'; end if;
  if stage is not null then
   insert into public.la_retention_notices_v59(task_id,revision,stage,to_email,snapshot)
   values(t.id,t.version,stage,s.mail_to,jsonb_build_object('requestId',t.request_id,'dueOn',t.due_on,'kind',t.kind,'expiresAt',t.export_expires_at)) on conflict do nothing;
  end if;
  stage:=case when t.due_on<=today then 'due-'||((today-t.due_on)/7)::text when t.due_on<=today+7 then 'upcoming' else null end;
  if t.archived_at is null and t.export_expires_at is not null and t.export_expires_at<=now()+interval '1 day' and stage is null then stage:='archive-expiry'; end if;
  if stage is not null then
   insert into public.la_retention_notices_v59(task_id,revision,stage,to_email,snapshot)
   values(t.id,t.version,stage,s.mail_to,jsonb_build_object('requestId',t.request_id,'dueOn',t.due_on,'kind',t.kind,'expiresAt',t.export_expires_at)) on conflict do nothing;
  end if;
  counted:=counted+1;
 end loop;
 return counted;
end $$;
revoke all on function private.la_retention_tick_v59() from public,anon,authenticated;
grant execute on function private.la_retention_tick_v59() to service_role;
create function public.la_retention_tick_v59() returns integer language sql security invoker set search_path='' as $$select private.la_retention_tick_v59()$$;
revoke all on function public.la_retention_tick_v59() from public,anon,authenticated;
grant execute on function public.la_retention_tick_v59() to service_role;

create function private.la_retention_claim_v59() returns setof public.la_retention_notices_v59 language plpgsql security definer set search_path='' as $$
begin
 if not exists(select 1 from public.la_retention_settings_v59 where id=1 and enabled) then return; end if;
 return query with picked as (
 select n.id from public.la_retention_notices_v59 n join public.la_retention_tasks_v59 t on t.id=n.task_id
 where t.state<>'completed' and t.version=n.revision and (n.state='pending' or (n.state='running' and n.lease_until<now()))
 order by n.created_at for update of n skip locked limit 5
 ) update public.la_retention_notices_v59 n set state='running',lease_token=gen_random_uuid(),lease_until=now()+interval '5 minutes',attempts=attempts+1
 from picked where n.id=picked.id returning n.*;
end $$;
revoke all on function private.la_retention_claim_v59() from public,anon,authenticated;
grant execute on function private.la_retention_claim_v59() to service_role;
create function public.la_retention_claim_v59() returns setof public.la_retention_notices_v59 language sql security invoker set search_path='' as $$select * from private.la_retention_claim_v59()$$;
revoke all on function public.la_retention_claim_v59() from public,anon,authenticated;
grant execute on function public.la_retention_claim_v59() to service_role;
create function private.la_retention_finish_v59(p_id uuid,p_lease uuid,p_message text,p_error text) returns boolean language plpgsql security definer set search_path='' as $$
begin
 if p_error is not null and (length(p_error)>100 or p_error!~'^[a-z0-9_]+$') then raise exception 'invalid_error_code'; end if;
 if p_error is null and (p_message is null or length(p_message)>128) then raise exception 'mail_receipt_required'; end if;
 update public.la_retention_notices_v59 set state=case when p_error is null then 'accepted' when p_error in ('smtp_connection_failed','mail_provider_rejected') and attempts<3 then 'pending' else 'blocked' end,
 sent_at=case when p_error is null then clock_timestamp() else null end,message_id=p_message,error_code=p_error,lease_until=null
 where id=p_id and state='running' and lease_token=p_lease;
 return found;
end $$;
revoke all on function private.la_retention_finish_v59(uuid,uuid,text,text) from public,anon,authenticated;
grant execute on function private.la_retention_finish_v59(uuid,uuid,text,text) to service_role;
create function public.la_retention_finish_v59(p_id uuid,p_lease uuid,p_message text,p_error text) returns boolean language sql security invoker set search_path='' as $$select private.la_retention_finish_v59(p_id,p_lease,p_message,p_error)$$;
revoke all on function public.la_retention_finish_v59(uuid,uuid,text,text) from public,anon,authenticated;
grant execute on function public.la_retention_finish_v59(uuid,uuid,text,text) to service_role;

create function private.la_retention_dispatch_v59() returns void language plpgsql security definer set search_path='' as $$
begin
 perform net.http_post(url:='https://bmsxecqzhfiazbcvcpgz.supabase.co/functions/v1/customer-offboarding',headers:=jsonb_build_object('Content-Type','application/json','x-region','eu-central-1'),body:=jsonb_build_object('action','process_retention','jobSecret',(select secret from public.la_offboarding_job_v47 where id=1)),timeout_milliseconds:=60000);
end $$;
revoke all on function private.la_retention_dispatch_v59() from public,anon,authenticated,service_role;
select cron.schedule('loewenass-retention-v59','*/15 * * * *','select private.la_retention_dispatch_v59()');
