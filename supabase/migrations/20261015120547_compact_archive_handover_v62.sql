-- V62: additive single-customer archive, external handover receipt and safe mail.
-- Automatic erasure intentionally NOT implemented/activated; audit evidence remains intact.
-- Applying this migration does not delete customer records or send email.
alter table public.la_deleted_customers_v61
 add column archive_id uuid not null default gen_random_uuid() unique,
 add column customer_name text,
 add column customer_email text,
 add column state text not null default 'pending' check(state in ('pending','ready')),
 add column zip_hash text,
 add column zip_size bigint,
 add column files jsonb not null default '[]',
 add column prepared_at timestamptz,
 add column external_ref text,
 add column confirmed_at timestamptz,
 add column confirmed_by uuid,
 add column confirmed_name text,
 add column handover_hash text,
 add column note text not null default '',
 add column hold_reason text,
 add column version integer not null default 1,
 add column lease_token uuid,
 add column lease_until timestamptz,
 add column retry_at timestamptz,
 add column last_error text,
 add column purged_at timestamptz,
 add column cleared_at timestamptz,
 add column auth_removed_at timestamptz,
 add column deletion_enabled boolean not null default false check(not deletion_enabled);
update public.la_deleted_customers_v61 a set customer_name=p.full_name,customer_email=p.email from public.profiles p where p.id=a.customer_id;
-- Staff can inspect metadata; only the worker can read source paths/change machine state.
revoke select on public.la_deleted_customers_v61 from authenticated;
grant select(customer_id,request_id,archive_id,archived_at,review_due_on,created_at,customer_name,customer_email,state,zip_size,prepared_at,external_ref,confirmed_at,confirmed_name,note,hold_reason,version,last_error,purged_at,cleared_at,deletion_enabled) on public.la_deleted_customers_v61 to authenticated;
grant update on public.la_deleted_customers_v61 to service_role;

insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
 values('loewenass-customer-archive','loewenass-customer-archive',false,30000000,array['application/zip']) on conflict(id) do nothing;
-- No browser storage policy: every download validates the current staff role in the Edge function.
create table public.la_archive_mail_v62(
 id uuid primary key default gen_random_uuid(), archive_id uuid not null references public.la_deleted_customers_v61(archive_id),
 stage text not null check(stage in ('handover','upcoming','blocked','purged')),to_email text not null,
 payload jsonb not null, state text not null default 'pending' check(state in ('pending','sending','accepted','blocked')),
 attempts integer not null default 0, lease_token uuid,lease_until timestamptz, created_at timestamptz not null default now(),sent_at timestamptz,message_id text,error_code text,
 unique(archive_id,stage,to_email)
);
alter table public.la_archive_mail_v62 enable row level security;
revoke all on public.la_archive_mail_v62 from public,anon,authenticated,service_role;
grant select,insert,update on public.la_archive_mail_v62 to service_role;
grant select(id,archive_id,stage,to_email,state,sent_at,error_code) on public.la_archive_mail_v62 to authenticated;
create policy archive_mail_staff_v62 on public.la_archive_mail_v62 for select to authenticated using((select private.is_staff()));
create policy archive_mail_service_v62 on public.la_archive_mail_v62 to service_role using(true) with check(true);

-- Capture a stable name before the account and operational dossier are removed.
create function private.la_archive_identity_v62() returns trigger language plpgsql security definer set search_path='' as $$
begin
 select full_name,email into new.customer_name,new.customer_email from public.profiles where id=new.customer_id;
 return new;
end $$;
revoke all on function private.la_archive_identity_v62() from public,anon,authenticated,service_role;
create trigger archive_identity_v62 before insert on public.la_deleted_customers_v61 for each row execute function private.la_archive_identity_v62();

-- Old automatic worklists are superseded. Deliberately edited/manual cases remain intact.
create or replace function private.la_retention_tick_v59() returns integer language plpgsql security definer set search_path='' as $$
declare t record;today date:=(now() at time zone 'Europe/Berlin')::date;stage text;
begin
 update public.la_retention_notices_v59 n set state='cancelled',error_code='workflow_replaced'
 from public.la_retention_tasks_v59 old_task where n.task_id=old_task.id and n.state='pending' and (old_task.source_key like 'app-archive:%' or old_task.source_key like 'bundle:%') and old_task.legal_basis='' and old_task.archive_ref is null;
 for t in select * from public.la_retention_tasks_v59 where state<>'completed' and not (coalesce(source_key like 'app-archive:%' or source_key like 'bundle:%',false) and legal_basis='' and archive_ref is null) loop
  stage:=case when t.due_on<=today then 'due-'||((today-t.due_on)/7)::text when t.due_on<=today+7 then 'upcoming' else null end;
  if stage is not null then
   insert into public.la_retention_notices_v59(task_id,revision,stage,to_email,snapshot,template_version)
   values(t.id,t.version,stage,'backoffice@loewenass.de',jsonb_build_object('requestId',t.request_id,'dueOn',t.due_on,'kind',t.kind,'expiresAt',null),61) on conflict do nothing;
  end if;
 end loop;return 1;
end $$;

create function private.la_archive_save_v62(p_customer uuid,p_version integer,p_ref text,p_note text,p_confirm boolean,p_hold text)
returns integer language plpgsql security definer set search_path='' as $$
declare a public.profiles%rowtype;c public.la_deleted_customers_v61%rowtype;v integer;
begin
 select * into a from public.profiles where id=(select auth.uid()) and is_active and role in ('admin','backoffice');
 if not found then raise exception 'actor_not_authorized'; end if;
 if length(trim(coalesce(a.full_name,'')))<3 then raise exception 'responsible_name_required'; end if;
 select * into c from public.la_deleted_customers_v61 where customer_id=p_customer for update;
 if not found or c.state in ('clearing','minimal','purging','purged') then raise exception 'archive_unavailable'; end if;
 if c.version<>p_version then raise exception 'retention_changed'; end if;
 if length(coalesce(p_ref,''))>1500 or length(coalesce(p_note,''))>2000 or length(coalesce(p_hold,''))>1000 then raise exception 'archive_input_too_long'; end if;
 if p_confirm and not exists(select 1 from public.la_operations_log_v35 where customer_id=p_customer and actor_id=a.id and event_type='archive_package_download_v62') then raise exception 'archive_download_required'; end if;
 if p_confirm and (length(trim(coalesce(p_ref,'')))<3 or c.state<>'ready' or c.zip_hash is null) then raise exception 'archive_confirmation_required'; end if;
 if nullif(trim(p_hold),'') is not null and length(trim(p_hold))<10 then raise exception 'hold_reason_required'; end if;
 update public.la_deleted_customers_v61 set external_ref=nullif(trim(p_ref),''),note=trim(coalesce(p_note,'')),hold_reason=nullif(trim(p_hold),''),
 confirmed_at=case when p_confirm then now() else null end,confirmed_by=case when p_confirm then a.id else null end,
 confirmed_name=case when p_confirm then a.full_name else null end,handover_hash=case when p_confirm then zip_hash else null end,
 version=version+1 where customer_id=p_customer returning version into v;
 perform private.la_v35_write_event('deletion','archive_handover_saved_v62','Archivablage und Jahreslöschung dokumentiert',a.id,p_customer,'customer_archive',c.archive_id::text,'{external_ref,note,hold_reason,confirmed_at}',case when p_confirm then 'Externe Sicherung und Prüfung bestätigt. Technischer Löschlauf noch nicht aktiviert.' else 'Entwurf gespeichert; externe Sicherung noch nicht bestätigt.' end);
 return v;
end $$;
revoke all on function private.la_archive_save_v62(uuid,integer,text,text,boolean,text) from public,anon,service_role;
grant execute on function private.la_archive_save_v62(uuid,integer,text,text,boolean,text) to authenticated;
create function public.la_archive_save_v62(p_customer uuid,p_version integer,p_ref text,p_note text,p_confirm boolean,p_hold text)
returns integer language sql security invoker set search_path='' as $$select private.la_archive_save_v62(p_customer,p_version,p_ref,p_note,p_confirm,p_hold)$$;
revoke all on function public.la_archive_save_v62(uuid,integer,text,text,boolean,text) from public,anon,service_role;
grant execute on function public.la_archive_save_v62(uuid,integer,text,text,boolean,text) to authenticated;

create function private.la_archive_tick_v62() returns void language plpgsql security definer set search_path='' as $$
declare c record; begin
 for c in select * from public.la_deleted_customers_v61 where state='ready' and customer_name is not null loop
  insert into public.la_archive_mail_v62(archive_id,stage,to_email,payload)
  values(c.archive_id,'handover','backoffice@loewenass.de',jsonb_build_object('name',c.customer_name,'customerId',c.customer_id,'archiveId',c.archive_id,'dueOn',c.review_due_on,'policyVersion','2026-10-15')) on conflict do nothing;
 end loop;
end $$;

create function private.la_archive_claim_v62(p_action text) returns setof public.la_deleted_customers_v61 language plpgsql security definer set search_path='' as $$
begin
 if p_action<>'prepare' then raise exception 'archive_erasure_not_enabled'; end if;
 return query with picked as(
 select a.customer_id from public.la_deleted_customers_v61 a where a.state='pending' and (a.lease_until is null or a.lease_until<now()) and (a.retry_at is null or a.retry_at<=now())
 order by a.archived_at for update skip locked limit 1)
 update public.la_deleted_customers_v61 a set lease_token=gen_random_uuid(),lease_until=now()+interval '10 minutes'
 from picked p where p.customer_id=a.customer_id returning a.*;
end $$;

create function private.la_archive_mail_claim_v62() returns setof public.la_archive_mail_v62 language plpgsql security definer set search_path='' as $$
begin
 return query with picked as(select id from public.la_archive_mail_v62 where (state='pending' or (state='sending' and lease_until<now())) and attempts<3 order by created_at for update skip locked limit 5)
 update public.la_archive_mail_v62 m set state='sending',attempts=attempts+1,lease_token=gen_random_uuid(),lease_until=now()+interval '5 minutes' from picked p where p.id=m.id returning m.*;
end $$;


-- Preparation and mail only. No purge function, no journal bypass, no Auth deletion.
revoke all on function private.la_archive_tick_v62() from public,anon,authenticated;
revoke all on function private.la_archive_claim_v62(text) from public,anon,authenticated;
revoke all on function private.la_archive_mail_claim_v62() from public,anon,authenticated;
grant execute on function private.la_archive_tick_v62(),private.la_archive_claim_v62(text),private.la_archive_mail_claim_v62() to service_role;
create function public.la_archive_tick_v62() returns void language sql security invoker set search_path='' as $$ select private.la_archive_tick_v62() $$;
create function public.la_archive_claim_v62(p_action text) returns setof public.la_deleted_customers_v61 language sql security invoker set search_path='' as $$ select * from private.la_archive_claim_v62(p_action) $$;
create function public.la_archive_mail_claim_v62() returns setof public.la_archive_mail_v62 language sql security invoker set search_path='' as $$ select * from private.la_archive_mail_claim_v62() $$;
revoke all on function public.la_archive_tick_v62(),public.la_archive_claim_v62(text),public.la_archive_mail_claim_v62() from public,anon,authenticated;
grant execute on function public.la_archive_tick_v62(),public.la_archive_claim_v62(text),public.la_archive_mail_claim_v62() to service_role;
