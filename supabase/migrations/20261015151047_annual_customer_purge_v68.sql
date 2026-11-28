-- V68: user-authorized annual complete removal from the live app.
-- Installation only enables the policy; no customer records are deleted here.
-- Worker requires elapsed anniversary, V67 completed handover, no hold, no files.
alter table public.la_deleted_customers_v61 drop constraint la_deleted_customers_v61_deletion_enabled_check;
alter table public.la_deleted_customers_v61 alter column deletion_enabled set default true;
update public.la_deleted_customers_v61 set deletion_enabled=true;
alter table public.la_deleted_customers_v61 add column purge_due_at timestamptz generated always as (((archived_at at time zone 'Europe/Berlin')+interval '1 year') at time zone 'Europe/Berlin') stored;
grant select(purge_due_at) on public.la_deleted_customers_v61 to authenticated;

create table public.la_annual_purge_jobs_v68(
 id uuid primary key default gen_random_uuid(),customer_id uuid not null unique,archive_id uuid not null unique,
 customer_name text not null,external_ref text not null,confirmed_name text not null,confirmed_at timestamptz not null,
 due_at timestamptz not null,state text not null default 'purging' check(state in ('purging','auth_pending','complete')),
 bundle_ids uuid[] not null default '{}',lease_token uuid,lease_until timestamptz,retry_at timestamptz,last_error text,
 database_removed_at timestamptz,completed_at timestamptz,created_at timestamptz not null default now()
);
alter table public.la_annual_purge_jobs_v68 enable row level security;
revoke all on public.la_annual_purge_jobs_v68 from public,anon,authenticated,service_role;
grant select,update on public.la_annual_purge_jobs_v68 to service_role;
grant select(id,customer_id,customer_name,state,due_at,last_error) on public.la_annual_purge_jobs_v68 to authenticated;
create policy annual_jobs_service_v68 on public.la_annual_purge_jobs_v68 to service_role using(true) with check(true);
create policy annual_jobs_staff_v68 on public.la_annual_purge_jobs_v68 for select to authenticated using((select private.is_staff()));
create table public.la_annual_purge_mail_v68(
 id uuid primary key default gen_random_uuid(),archive_id uuid not null,job_id uuid,
 stage text not null check(stage in ('upcoming','blocked','purged')),to_email text not null,payload jsonb not null,
 state text not null default 'pending' check(state in ('pending','sending','accepted','blocked')),
 attempts integer not null default 0,lease_token uuid,lease_until timestamptz,sent_at timestamptz,message_id text,error_code text,
 created_at timestamptz not null default now(),unique(archive_id,stage,to_email)
);
alter table public.la_annual_purge_mail_v68 enable row level security;
revoke all on public.la_annual_purge_mail_v68 from public,anon,authenticated,service_role;
grant select,update on public.la_annual_purge_mail_v68 to service_role;
create policy annual_mail_service_v68 on public.la_annual_purge_mail_v68 to service_role using(true) with check(true);
-- No direct access to the transaction-scoped exception. Normal journals remain immutable.
create table private.la_annual_purge_gate_v68(tx bigint primary key,customer_id uuid not null);
alter table private.la_annual_purge_gate_v68 enable row level security;
revoke all on private.la_annual_purge_gate_v68 from public,anon,authenticated,service_role;

create function private.la_annual_hold_v68(p_customer uuid) returns boolean language sql stable security definer set search_path='' as $$
 select exists(select 1 from public.la_deleted_customers_v61 where customer_id=p_customer and (hold_reason is not null or not deletion_enabled)) or exists(select 1 from public.la_retention_tasks_v59 t join public.la_deletion_requests_v17 r on r.id=t.request_id where r.customer_id=p_customer and (t.state='hold' or (t.state<>'completed' and t.retain_until>=(now() at time zone 'Europe/Berlin')::date)))
$$;
revoke all on function private.la_annual_hold_v68(uuid) from public,anon,authenticated,service_role;

create function private.la_annual_queue_v68(p_archive uuid,p_job uuid,p_stage text,p_payload jsonb) returns void language plpgsql security definer set search_path='' as $$
declare recipient text;begin
 for recipient in select 'backoffice@loewenass.de' union select lower(p.email) from public.profiles p join auth.users u on u.id=p.id where p.role='admin' and p.is_active and u.email_confirmed_at is not null and lower(u.email)=lower(p.email) loop
 insert into public.la_annual_purge_mail_v68(archive_id,job_id,stage,to_email,payload) values(p_archive,p_job,p_stage,recipient,p_payload) on conflict do nothing;
 end loop;
end $$;
revoke all on function private.la_annual_queue_v68(uuid,uuid,text,jsonb) from public,anon,authenticated,service_role;

create function private.la_annual_tick_v68() returns integer language plpgsql security definer set search_path='' as $$
declare a record;n integer:=0;blocked boolean;
begin
 for a in select * from public.la_deleted_customers_v61 where deletion_enabled and purge_due_at<=now()+interval '7 days' loop
 blocked:=a.state<>'minimal' or a.cleared_at is null or a.delete_requested_at is null or a.confirmed_at is null or a.handover_hash is null or nullif(trim(a.external_ref),'') is null or private.la_annual_hold_v68(a.customer_id);
 if a.purge_due_at>now() then
 perform private.la_annual_queue_v68(a.archive_id,null,'upcoming',jsonb_build_object('name',a.customer_name,'dueAt',a.purge_due_at,'customerId',a.customer_id,'externalRef',a.external_ref));
 elsif blocked then
 update public.la_deleted_customers_v61 set last_error='annual_handover_or_hold_required' where customer_id=a.customer_id;
 perform private.la_annual_queue_v68(a.archive_id,null,'blocked',jsonb_build_object('name',a.customer_name,'dueAt',a.purge_due_at,'customerId',a.customer_id,'externalRef',a.external_ref));
 else
 insert into public.la_annual_purge_jobs_v68(customer_id,archive_id,customer_name,external_ref,confirmed_name,confirmed_at,due_at,bundle_ids)
 values(a.customer_id,a.archive_id,a.customer_name,a.external_ref,a.confirmed_name,a.confirmed_at,a.purge_due_at,array(select id from public.la_offboarding_v47 where customer_id=a.customer_id)) on conflict do nothing;
 n:=n+1;
 end if;
 end loop;return n;
end $$;
create function private.la_annual_claim_v68() returns setof public.la_annual_purge_jobs_v68 language plpgsql security definer set search_path='' as $$
begin
 return query with picked as(select id from public.la_annual_purge_jobs_v68 where state in ('purging','auth_pending') and due_at<=now() and (lease_until is null or lease_until<now()) and (retry_at is null or retry_at<=now()) order by due_at for update skip locked limit 1)
 update public.la_annual_purge_jobs_v68 j set lease_token=gen_random_uuid(),lease_until=now()+interval '10 minutes' from picked p where j.id=p.id returning j.*;
end $$;
create function private.la_annual_files_v68(p_id uuid,p_lease uuid) returns jsonb language plpgsql security definer set search_path='' as $$
declare j public.la_annual_purge_jobs_v68%rowtype;f jsonb;
begin
 select * into j from public.la_annual_purge_jobs_v68 where id=p_id and lease_token=p_lease and lease_until>now() and due_at<=now() and state in ('purging','auth_pending');
 if not found then raise exception 'annual_lease_invalid'; end if;
 if private.la_annual_hold_v68(j.customer_id) then raise exception 'annual_on_hold'; end if;
 if exists(select 1 from public.profiles where id=j.customer_id and (role<>'customer' or is_active or archived_at is null)) then raise exception 'annual_customer_state_changed'; end if;
 if exists(select 1 from public.la_offboarding_v47 where customer_id=j.customer_id and expires_at>now() and purged_at is null) then raise exception 'annual_customer_download_active'; end if;
 if exists(select 1 from storage.objects where (owner_id=j.customer_id::text or owner=j.customer_id) and not ((bucket_id in ('loewenass-contract-documents','loewenass-consultation-files') and name like j.customer_id::text||'/%') or (bucket_id='loewenass-mandates' and name like 'signed/'||j.customer_id::text||'/%'))) then raise exception 'annual_unscoped_storage'; end if;
 select coalesce(jsonb_agg(jsonb_build_object('bucket',bucket_id,'path',name)),'[]') into f from storage.objects where
 (bucket_id in ('loewenass-contract-documents','loewenass-consultation-files') and name like j.customer_id::text||'/%') or
 (bucket_id='loewenass-mandates' and name like 'signed/'||j.customer_id::text||'/%') or
 (bucket_id='loewenass-customer-archive' and name=j.archive_id::text||'.zip') or
 (bucket_id='loewenass-offboarding' and name in (select b::text||'.zip' from unnest(j.bundle_ids) b));
 return f;
end $$;

-- A DELETE-only retention exception for the exact customer in the guarded annual
-- transaction. UPDATE/TRUNCATE and unrelated rows remain unconditionally denied.
create or replace function private.la_v35_reject_journal_change() returns trigger language plpgsql security definer set search_path='' as $$
declare c uuid;j jsonb;
begin
 if tg_op='DELETE' then
 j:=to_jsonb(old);
 select customer_id into c from private.la_annual_purge_gate_v68 where tx=txid_current();
 if c is not null then
 if tg_table_name='la_operations_log_v35' and ((j->>'customer_id')::uuid=c or (j->>'actor_id')::uuid=c) then return old; end if;
 if tg_table_name='la_deletion_documentation_v52' and exists(select 1 from public.la_deletion_requests_v17 where id=(j->>'request_id')::uuid and customer_id=c) then return old; end if;
 if tg_table_name='la_retention_history_v59' and exists(select 1 from public.la_retention_tasks_v59 t join public.la_deletion_requests_v17 r on r.id=t.request_id where t.id=(j->>'task_id')::uuid and r.customer_id=c) then return old; end if;
 end if;
 end if;
 raise exception using errcode='55000',message='Betriebstagebuch-Eintraege sind unveraenderbar und koennen nicht geloescht werden.';
end $$;
revoke all on function private.la_v35_reject_journal_change() from public,anon,authenticated,service_role;

create function private.la_annual_database_v68(p_id uuid,p_lease uuid) returns boolean language plpgsql security definer set search_path='' as $$
declare j public.la_annual_purge_jobs_v68%rowtype;a public.la_deleted_customers_v61%rowtype;c uuid;
begin
 select * into j from public.la_annual_purge_jobs_v68 where id=p_id for update;
 if not found or j.state<>'purging' or j.due_at>now() or j.lease_token is distinct from p_lease or j.lease_until<=now() then raise exception 'annual_lease_invalid'; end if;
 c:=j.customer_id;
 select * into a from public.la_deleted_customers_v61 where customer_id=c for update;
 if not found or a.state<>'minimal' or a.purge_due_at>now() or not a.deletion_enabled or a.cleared_at is null or a.delete_requested_at is null or a.confirmed_at is null or a.handover_hash is null or a.external_ref is distinct from j.external_ref then raise exception 'annual_handover_required'; end if;
 if jsonb_array_length(private.la_annual_files_v68(p_id,p_lease))>0 then raise exception 'annual_files_remaining'; end if;
 -- Do not erase an operational dossier that was recreated or never cleared.
 if exists(select 1 from public.contracts where customer_id=c) or exists(select 1 from public.investment_accounts where customer_id=c) or exists(select 1 from public.la_customer_master_data_v25 where customer_id=c) or exists(select 1 from public.la_customer_notes_v28 where customer_id=c) or exists(select 1 from public.la_consultation_notes_v32 where customer_id=c) then raise exception 'annual_dossier_not_empty'; end if;
 insert into private.la_annual_purge_gate_v68(tx,customer_id) values(txid_current(),c);
 delete from public.la_retention_notices_v59 where task_id in(select t.id from public.la_retention_tasks_v59 t join public.la_deletion_requests_v17 r on r.id=t.request_id where r.customer_id=c);
 delete from public.la_retention_history_v59 where task_id in(select t.id from public.la_retention_tasks_v59 t join public.la_deletion_requests_v17 r on r.id=t.request_id where r.customer_id=c);
 delete from public.la_retention_tasks_v59 where request_id in(select id from public.la_deletion_requests_v17 where customer_id=c);
 delete from public.mandate_audit_events where mandate_id in(select id from public.mandates where customer_id=c);
 delete from public.mandates where customer_id=c;
 delete from public.la_offboarding_events_v47 where bundle_id in(select id from public.la_offboarding_v47 where customer_id=c);
 delete from public.la_offboarding_v47 where customer_id=c;
 delete from public.la_deletion_archives_v17 where customer_id=c;
 delete from public.la_deletion_documentation_v52 where request_id in(select id from public.la_deletion_requests_v17 where customer_id=c);
 delete from public.la_archive_mail_v62 where archive_id=a.archive_id;
 delete from public.la_annual_purge_mail_v68 where archive_id=a.archive_id and stage<>'purged';
 delete from public.la_deleted_customers_v61 where customer_id=c;
 delete from public.la_deletion_requests_v17 where customer_id=c;
 delete from public.la_chat_messages_v30 where customer_id=c;
 delete from public.la_system_notifications_v30 where customer_id=c;
 delete from public.la_chat_reads_v30 where customer_id=c or user_id=c;
 delete from public.la_customer_advisors_v28 where customer_id=c;
 delete from public.la_operations_log_v35 where customer_id=c or actor_id=c;
 delete from private.la_annual_purge_gate_v68 where tx=txid_current();
 -- Auth deletion uses the official Admin API; identity remains disabled until then.
 update public.la_annual_purge_jobs_v68 set state='auth_pending',database_removed_at=now(),last_error=null where id=p_id;
 return true;
end $$;

create function private.la_annual_complete_v68(p_id uuid,p_lease uuid) returns boolean language plpgsql security definer set search_path='' as $$
declare j public.la_annual_purge_jobs_v68%rowtype;
begin
 select * into j from public.la_annual_purge_jobs_v68 where id=p_id for update;
 if not found or j.state<>'auth_pending' or j.lease_token is distinct from p_lease or j.lease_until<=now() or j.due_at>now() then raise exception 'annual_lease_invalid'; end if;
 if exists(select 1 from auth.users where id=j.customer_id) or exists(select 1 from public.profiles where id=j.customer_id) then raise exception 'annual_identity_remaining'; end if;
 if jsonb_array_length(private.la_annual_files_v68(p_id,p_lease))>0 then raise exception 'annual_files_remaining'; end if;
 update public.la_annual_purge_jobs_v68 set state='complete',completed_at=now(),lease_token=null,lease_until=null,last_error=null where id=p_id;
 perform private.la_annual_queue_v68(j.archive_id,j.id,'purged',jsonb_build_object('name',j.customer_name,'completedAt',now(),'externalRef',j.external_ref,'confirmedBy',j.confirmed_name,'confirmedAt',j.confirmed_at,'dueAt',j.due_at));
 perform private.la_v35_write_event('deletion','annual_customer_purged_v68','Jahreslöschung eines Kunden abgeschlossen',null,null,'system',null,'{}','Produktive Akte, Kundenkonto und kundenbezogene App-Nachweise entfernt. Externe Ablage und Sicherungen getrennt behandeln.');
 return true;
end $$;
create function private.la_annual_mail_claim_v68() returns setof public.la_annual_purge_mail_v68 language plpgsql security definer set search_path='' as $$
begin
 return query with picked as(select id from public.la_annual_purge_mail_v68 where (state='pending' or (state='sending' and lease_until<now())) and attempts<3 order by created_at for update skip locked limit 5)
 update public.la_annual_purge_mail_v68 m set state='sending',attempts=attempts+1,lease_token=gen_random_uuid(),lease_until=now()+interval '5 minutes' from picked p where m.id=p.id returning m.*;
end $$;
create function private.la_annual_mail_finish_v68(p_id uuid,p_lease uuid,p_message text,p_error text) returns boolean language plpgsql security definer set search_path='' as $$
declare m public.la_annual_purge_mail_v68%rowtype;
begin
 select * into m from public.la_annual_purge_mail_v68 where id=p_id for update;
 if not found or m.lease_token is distinct from p_lease or m.state<>'sending' then return false; end if;
 update public.la_annual_purge_mail_v68 set state=case when p_error is null then 'accepted' when p_error in ('smtp_connection_failed','mail_provider_rejected') and attempts<3 then 'pending' else 'blocked' end,sent_at=case when p_error is null then now() else null end,message_id=p_message,error_code=p_error,lease_until=null,payload=case when p_error is null then '{}'::jsonb else payload end where id=p_id;
 if m.job_id is not null and not exists(select 1 from public.la_annual_purge_mail_v68 where job_id=m.job_id and state<>'accepted') then
 delete from public.la_annual_purge_mail_v68 where job_id=m.job_id;
 delete from public.la_annual_purge_jobs_v68 where id=m.job_id and state='complete';
 end if;
 return true;
end $$;

-- Exposed functions are invoker wrappers; all privileged work is service-only.
create function public.la_annual_tick_v68() returns integer language sql security invoker set search_path='' as $$select private.la_annual_tick_v68()$$;
create function public.la_annual_claim_v68() returns setof public.la_annual_purge_jobs_v68 language sql security invoker set search_path='' as $$select * from private.la_annual_claim_v68()$$;
create function public.la_annual_files_v68(p_id uuid,p_lease uuid) returns jsonb language sql security invoker set search_path='' as $$select private.la_annual_files_v68(p_id,p_lease)$$;
create function public.la_annual_database_v68(p_id uuid,p_lease uuid) returns boolean language sql security invoker set search_path='' as $$select private.la_annual_database_v68(p_id,p_lease)$$;
create function public.la_annual_complete_v68(p_id uuid,p_lease uuid) returns boolean language sql security invoker set search_path='' as $$select private.la_annual_complete_v68(p_id,p_lease)$$;
create function public.la_annual_mail_claim_v68() returns setof public.la_annual_purge_mail_v68 language sql security invoker set search_path='' as $$select * from private.la_annual_mail_claim_v68()$$;
create function public.la_annual_mail_finish_v68(p_id uuid,p_lease uuid,p_message text,p_error text) returns boolean language sql security invoker set search_path='' as $$select private.la_annual_mail_finish_v68(p_id,p_lease,p_message,p_error)$$;
do $$declare f text;args text;begin
 for f,args in values('la_annual_tick_v68',''),('la_annual_claim_v68',''),('la_annual_files_v68','uuid,uuid'),('la_annual_database_v68','uuid,uuid'),('la_annual_complete_v68','uuid,uuid'),('la_annual_mail_claim_v68',''),('la_annual_mail_finish_v68','uuid,uuid,text,text') loop
 execute format('revoke all on function private.%I(%s),public.%I(%s) from public,anon,authenticated',f,args,f,args);
 execute format('grant execute on function private.%I(%s),public.%I(%s) to service_role',f,args,f,args);
 end loop;
end $$;
