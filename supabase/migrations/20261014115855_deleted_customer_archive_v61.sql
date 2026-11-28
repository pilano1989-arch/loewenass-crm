-- Logical archive in the existing protected database; no dossier duplication or purge.
alter table public.profiles add column archived_at timestamptz;
create table public.la_deleted_customers_v61 (
 customer_id uuid primary key references public.profiles(id),
 request_id uuid not null unique references public.la_deletion_requests_v17(id),
 archived_at timestamptz not null,
 review_due_on date not null,
 created_at timestamptz not null default clock_timestamp()
);
alter table public.la_deleted_customers_v61 enable row level security;
revoke all on public.la_deleted_customers_v61 from public,anon,authenticated,service_role;
grant select on public.la_deleted_customers_v61 to authenticated,service_role;
create policy deleted_customers_staff_v61 on public.la_deleted_customers_v61 for select to authenticated using((select private.is_staff()));
create policy deleted_customers_service_v61 on public.la_deleted_customers_v61 for select to service_role using(true);
create index la_deleted_customers_due_v61 on public.la_deleted_customers_v61(review_due_on);

create function private.la_archive_customer_v61(p_customer uuid,p_request uuid)
returns void language plpgsql security definer set search_path='' as $$
declare r public.la_deletion_requests_v17%rowtype; p public.profiles%rowtype; moment timestamptz;
begin
 select * into r from public.la_deletion_requests_v17 where id=p_request and customer_id=p_customer and status='completed';
 if not found then raise exception 'completed_request_required'; end if;
 select * into p from public.profiles where id=p_customer and role='customer' and not is_active for update;
 if not found then raise exception 'deactivated_customer_required'; end if;
 if exists(select 1 from public.la_deleted_customers_v61 where customer_id=p_customer) then return; end if;
 moment:=coalesce(r.completed_at,p.deactivated_at,clock_timestamp());
 insert into public.la_deleted_customers_v61(customer_id,request_id,archived_at,review_due_on)
 values(p_customer,p_request,moment,((moment at time zone 'Europe/Berlin')::date+interval '1 year')::date);
 update public.profiles set archived_at=moment,advisor_id=null where id=p_customer;
 delete from public.la_customer_advisors_v28 where customer_id=p_customer;
 delete from auth.refresh_tokens where user_id=p_customer::text;
 delete from auth.sessions where user_id=p_customer;
 perform private.la_v35_write_event('deletion','customer_archived_v61','Kunde archiviert; App- und Beraterzugriff beendet',coalesce((select b.close_requested_by from public.la_offboarding_v47 b where b.request_id=r.id and b.close_requested_by is not null order by b.created_at desc limit 1),r.reviewed_by),p_customer,'customer_archive',p_customer::text,'{archived_at,advisor_id,sessions}','Geschütztes App-Archiv. Prüfung spätestens ein Jahr nach Zugangsende; gesetzliche Lösch- und Aufbewahrungsfristen bleiben maßgeblich. Keine vollständige Löschung erfolgt.');
end $$;
revoke all on function private.la_archive_customer_v61(uuid,uuid) from public,anon,authenticated,service_role;
create function private.la_archive_after_closure_v61() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if new.status='completed' and old.status is distinct from 'completed' then perform private.la_archive_customer_v61(new.customer_id,new.id); end if;
 return new;
end $$;
revoke all on function private.la_archive_after_closure_v61() from public,anon,authenticated,service_role;
create trigger archive_after_closure_v61 after update of status on public.la_deletion_requests_v17 for each row execute function private.la_archive_after_closure_v61();

-- Archived accounts cannot be accidentally reactivated or reassigned by an old UI.
create function private.la_guard_archived_customer_v61() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if tg_table_name='profiles' then
  if old.archived_at is not null and (new.is_active or new.role<>'customer' or new.advisor_id is not null or new.archived_at is distinct from old.archived_at) then raise exception 'customer_archived'; end if;
 else
  if new.advisor_email is not null and exists(select 1 from public.la_deleted_customers_v61 where customer_id=new.customer_id) then raise exception 'customer_archived'; end if;
 end if;
 return new;
end $$;
revoke all on function private.la_guard_archived_customer_v61() from public,anon,authenticated,service_role;
create trigger guard_archived_profile_v61 before update on public.profiles for each row execute function private.la_guard_archived_customer_v61();
create trigger guard_archived_assignment_v61 before insert or update on public.la_customer_advisors_v28 for each row execute function private.la_guard_archived_customer_v61();

create or replace function private.la_can_access_chat_customer_v30(p_customer_id uuid)
returns boolean language sql stable security definer set search_path='' as $$
 select exists(select 1 from public.profiles me where me.id=(select auth.uid()) and me.is_active and
 (me.role in ('admin','backoffice') or
 (exists(select 1 from public.profiles c where c.id=p_customer_id and c.role='customer' and c.is_active and c.archived_at is null)
 and ((me.role='customer' and me.id=p_customer_id) or (me.role='advisor' and exists(
 select 1 from public.la_customer_advisors_v28 a join public.staff_access s on s.email=a.advisor_email
 where a.customer_id=p_customer_id and lower(s.email)=lower(me.email) and s.is_active and s.is_customer_advisor))))));
$$;
-- Even an unexpired access JWT cannot read the archived customer's profile.
drop policy profiles_customer_own_select on public.profiles;
create policy profiles_customer_own_select on public.profiles for select to authenticated using(id=(select auth.uid()) and archived_at is null);

-- Only actually completed/inactive customers are backfilled; pending 24h jobs stay pending.
do $$ declare r record; begin
 for r in select d.id,d.customer_id from public.la_deletion_requests_v17 d join public.profiles p on p.id=d.customer_id
 where d.status='completed' and p.role='customer' and not p.is_active order by d.completed_at asc
 loop perform private.la_archive_customer_v61(r.customer_id,r.id); end loop;
end $$;

-- Keep the existing reminder worker; switch new work from external-server storage to the app archive.
alter table public.la_retention_settings_v59 add column archive_mode text not null default 'app' check(archive_mode='app');
create or replace function private.la_retention_tick_v59() returns integer language plpgsql security definer set search_path='' as $$
declare t record;s public.la_retention_settings_v59%rowtype;today date:=(now() at time zone 'Europe/Berlin')::date;stage text;
begin
 select * into s from public.la_retention_settings_v59 where id=1;
 for t in
  insert into public.la_retention_tasks_v59(request_id,source_key,category,locations,due_on,owner_id)
  select a.request_id,'app-archive:'||a.customer_id::text,'Kundenakte im geschützten App-Archiv','App / Supabase einschließlich Dokumentenspeicher; Sicherungskopien gesondert prüfen',least(today,a.review_due_on,(select min((b.retention_review_at at time zone 'Europe/Berlin')::date) from public.la_offboarding_v47 b where b.request_id=a.request_id and b.customer_mail_at is not null)),
   case when p.is_active and p.role in ('admin','backoffice') then p.id else null end
  from public.la_deleted_customers_v61 a join public.la_deletion_requests_v17 r on r.id=a.request_id left join public.profiles p on p.id=r.reviewed_by
  on conflict(source_key) do nothing returning *
 loop
  insert into public.la_retention_history_v59(task_id,operation_id,action,actor_name,actor_role,note,snapshot)
  values(t.id,gen_random_uuid(),'seed','System','system','App-Archiv: Aufbewahrungsgrund und Löschumfang sofort prüfen; Jahrestermin spätestens ein Jahr nach Zugangsende. Keine pauschale gesetzliche Jahresfrist und keine automatische Löschfreigabe. Frühere berechtigte Löschung und längere gesetzliche Pflichten gesondert prüfen.',to_jsonb(t));
 end loop;
 update public.la_retention_notices_v59 n set state='cancelled',error_code='workflow_replaced'
 where n.state='pending' and n.stage in ('archive','archive-expiry');
 update public.la_retention_notices_v59 n set state='cancelled' from public.la_retention_tasks_v59 rt
 where n.task_id=rt.id and n.state='pending' and (rt.state='completed' or n.revision<>rt.version);
 for t in select rt.* from public.la_retention_tasks_v59 rt
 where rt.state<>'completed' and not (coalesce(rt.source_key like 'bundle:%',false) and rt.legal_basis='' and rt.owner_id is null and rt.archive_ref is null) loop
  stage:=case when t.due_on<=today then 'due-'||((today-t.due_on)/7)::text when t.due_on<=today+7 then 'upcoming' else null end;
  if t.source_key like 'app-archive:%' and (t.created_at at time zone 'Europe/Berlin')::date=today then stage:=null; end if;
  if stage is not null then
   insert into public.la_retention_notices_v59(task_id,revision,stage,to_email,snapshot,template_version)
   values(t.id,t.version,stage,s.mail_to,jsonb_build_object('requestId',t.request_id,'dueOn',t.due_on,'kind',t.kind,'expiresAt',null),61) on conflict do nothing;
  end if;
  if t.source_key like 'app-archive:%' then
   insert into public.la_retention_notices_v59(task_id,revision,stage,to_email,snapshot,template_version)
   values(t.id,1,'app-archived',s.mail_to,jsonb_build_object('requestId',t.request_id,'dueOn',t.due_on,'kind','review','expiresAt',null),61) on conflict do nothing;
  end if;
 end loop;
 return (select count(*)::integer from public.la_retention_tasks_v59 where state<>'completed');
end $$;
-- Do not alter immutable prior acknowledgements. Unedited old server tasks are superseded in UI by the archive task.
