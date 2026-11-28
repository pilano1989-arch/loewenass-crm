-- V47: private export packages. No customer data are read or modified by installation.
create table public.la_offboarding_v47 (
 id uuid primary key default gen_random_uuid(),
 request_id uuid not null references public.la_deletion_requests_v17(id),
 customer_id uuid not null,
 state text not null default 'building' check(state in ('building','draft','releasing','released','failed','expired')),
 created_at timestamptz not null default now(),
 created_by uuid not null,
 expires_at timestamptz not null default now()+interval '24 hours',
 purged_at timestamptz,
 source_hash text,
 bundle_hash text,
 byte_size bigint,
 document_count integer,
 manifest jsonb,
 selection jsonb,
 customer_email text,
 customer_name text,
 advisor_email text,
 request_type text check(request_type in ('app_only','app_and_mandate')),
 previewed_at timestamptz,
 released_at timestamptz,
 released_by uuid,
 retention_note text,
 retention_review_at timestamptz,
 token_hash text unique,
 customer_mail_id text,
 customer_mail_at timestamptz,
 advisor_mail_id text,
 advisor_mail_at timestamptz,
 closure_started_at timestamptz,
 closure_mail_id text,
 closure_mail_at timestamptz,
 lease_until timestamptz,
 error_code text,
 code_hash text,
 code_expires_at timestamptz,
 code_sent_at timestamptz,
 code_count integer not null default 0,
 code_attempts integer not null default 0,
 downloaded_at timestamptz
);
create unique index la_offboarding_one_active_v47 on public.la_offboarding_v47(request_id) where state not in ('failed','expired');
create index la_offboarding_expiry_v47 on public.la_offboarding_v47(expires_at) where purged_at is null;
create table public.la_offboarding_events_v47 (
 id bigint generated always as identity primary key,
 bundle_id uuid not null references public.la_offboarding_v47(id),
 event text not null,
 actor_id uuid,
 created_at timestamptz not null default now()
);
create table public.la_offboarding_job_v47 (
 id integer primary key check(id=1),
 secret text not null default replace(gen_random_uuid()::text||gen_random_uuid()::text,'-',''),
 last_success_at timestamptz
);
insert into public.la_offboarding_job_v47(id) values(1);
alter table public.la_offboarding_v47 enable row level security;
alter table public.la_offboarding_events_v47 enable row level security;
alter table public.la_offboarding_job_v47 enable row level security;
revoke all on public.la_offboarding_v47,public.la_offboarding_events_v47,public.la_offboarding_job_v47 from public,anon,authenticated;
grant all on public.la_offboarding_v47,public.la_offboarding_events_v47,public.la_offboarding_job_v47 to service_role;
grant usage on sequence public.la_offboarding_events_v47_id_seq to service_role;

-- Atomic verification: attempt limits and single-use codes survive parallel requests.
create function public.la_offboarding_code_v47(p_id uuid,p_hash text,p_action text)
returns boolean language plpgsql security invoker set search_path='' as $$
declare b public.la_offboarding_v47%rowtype;
begin
 select * into b from public.la_offboarding_v47 where id=p_id for update;
 if not found or b.state not in ('releasing','released') or b.customer_mail_at is null or b.expires_at<=now() or b.purged_at is not null then return false; end if;
 if p_action='issue' then
  if b.code_count>=10 or b.code_sent_at>now()-interval '60 seconds' then return false; end if;
  update public.la_offboarding_v47 set code_hash=p_hash,code_expires_at=now()+interval '10 minutes',code_sent_at=now(),code_count=code_count+1,code_attempts=0 where id=p_id;
  return true;
 elsif p_action='verify' then
  if b.code_hash is null or b.code_expires_at<=now() or b.code_attempts>=5 then return false; end if;
  update public.la_offboarding_v47 set code_attempts=code_attempts+1 where id=p_id;
  if b.code_hash=p_hash then
   update public.la_offboarding_v47 set code_hash=null,code_expires_at=null,downloaded_at=now() where id=p_id;
   return true;
  end if;
 end if;
 return false;
end; $$;
revoke all on function public.la_offboarding_code_v47(uuid,text,text) from public,anon,authenticated;
grant execute on function public.la_offboarding_code_v47(uuid,text,text) to service_role;

create function public.la_offboarding_close_v47(p_id uuid,p_actor uuid)
returns boolean language plpgsql security invoker set search_path='' as $$
declare b public.la_offboarding_v47%rowtype; r public.la_deletion_requests_v17%rowtype;
begin
 if not exists(select 1 from public.profiles where id=p_actor and is_active and role in ('admin','backoffice')) then raise exception 'actor_not_authorized'; end if;
 select * into b from public.la_offboarding_v47 where id=p_id for update;
 if not found then raise exception 'bundle_missing'; end if;
 select * into r from public.la_deletion_requests_v17 where id=b.request_id for update;
 if r.status='completed' then return false; end if;
 if r.status<>'approved' or b.customer_id<>r.customer_id or b.released_at is null or r.deletion_due_at is null or b.state<>'released' or b.customer_mail_at is null or b.advisor_mail_at is null or b.released_at>now()-interval '24 hours' or r.deletion_due_at>now() or b.retention_note is null or b.retention_review_at is null then raise exception 'closure_not_ready'; end if;
 update public.profiles set is_active=false,deactivated_at=coalesce(deactivated_at,now()) where id=r.customer_id and role='customer';
 if not found then raise exception 'customer_profile_missing'; end if;
 update public.la_deletion_requests_v17 set status='completed',completed_at=now(),failure_message=null,updated_at=now() where id=r.id;
 insert into public.la_offboarding_events_v47(bundle_id,event,actor_id) values(b.id,'access_deactivated_retention_pending',p_actor);
 return true;
end; $$;
revoke all on function public.la_offboarding_close_v47(uuid,uuid) from public,anon,authenticated;
grant execute on function public.la_offboarding_close_v47(uuid,uuid) to service_role;

-- Retire the unreviewed batch path; it must not deactivate before package delivery.
create or replace function public.la_run_due_deletions_v17()
returns jsonb language plpgsql security invoker set search_path='' as $$
begin raise exception 'Bitte den geprüften Unterlagen- und Abschlussprozess verwenden.'; end; $$;
revoke all on function public.la_process_due_deletions_v17() from public,anon,authenticated,service_role;

-- Private bucket: only server operations, never a public or user-writable policy.
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values('loewenass-offboarding','loewenass-offboarding',false,31457280,array['application/zip'])
on conflict(id) do update set public=false,file_size_limit=excluded.file_size_limit,allowed_mime_types=excluded.allowed_mime_types;

create function private.la_offboarding_cleanup_dispatch_v47()
returns void language plpgsql security definer set search_path='' as $$
begin
 perform net.http_post(
  url:='https://bmsxecqzhfiazbcvcpgz.supabase.co/functions/v1/customer-offboarding',
  headers:=jsonb_build_object('Content-Type','application/json'),
  body:=jsonb_build_object('action','cleanup','jobSecret',(select secret from public.la_offboarding_job_v47 where id=1)),
  timeout_milliseconds:=60000);
end; $$;
revoke all on function private.la_offboarding_cleanup_dispatch_v47() from public,anon,authenticated,service_role;
-- Exact expiry denies access immediately; hourly storage cleanup physically removes copies.
select cron.schedule('loewenass-offboarding-cleanup-v47','17 * * * *','select private.la_offboarding_cleanup_dispatch_v47()');
