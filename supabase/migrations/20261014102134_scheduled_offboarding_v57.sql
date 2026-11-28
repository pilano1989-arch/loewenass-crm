-- Explicit staff instruction, durable 24-hour deadline, leased execution and audit.
-- No existing customer is scheduled by this installation.
alter table public.la_offboarding_v47
 add column close_requested_at timestamptz,
 add column close_requested_by uuid,
 add column close_due_at timestamptz,
 add column close_bundle_hash text,
 add column close_state text check(close_state in ('pending_notice','pending','running','blocked','completed')),
 add column close_attempts integer not null default 0,
 add column close_next_attempt_at timestamptz,
 add column close_lease_until timestamptz,
 add column close_lease_token uuid,
 add column close_error text,
 add column close_notice_mail_at timestamptz,
 add column close_notice_mail_id text;
create index la_offboarding_close_due_v57 on public.la_offboarding_v47(close_next_attempt_at)
 where close_state in ('pending_notice','pending','running');
alter table public.la_offboarding_job_v47 add column close_last_success_at timestamptz;

create function private.la_schedule_offboarding_v57(p_id uuid,p_actor uuid,p_confirm boolean)
returns timestamptz language plpgsql security definer set search_path='' as $$
declare b public.la_offboarding_v47%rowtype; r public.la_deletion_requests_v17%rowtype; due timestamptz;
begin
 if not exists(select 1 from public.profiles where id=p_actor and is_active and role in ('admin','backoffice')) then raise exception 'actor_not_authorized'; end if;
 select * into b from public.la_offboarding_v47 where id=p_id for update;
 if not found then raise exception 'bundle_missing'; end if;
 select * into r from public.la_deletion_requests_v17 where id=b.request_id for update;
 if p_confirm is distinct from true then raise exception 'closure_confirmation_required'; end if;
 -- A repeated click never moves a deadline or repeats an instruction.
 if b.close_requested_at is not null then return b.close_due_at; end if;
 if r.status<>'approved' or r.customer_id<>b.customer_id or b.state<>'released' or b.released_at is null
 or b.customer_mail_at is null or b.advisor_mail_at is null or r.deletion_due_at is null or b.bundle_hash is null
 or b.retention_note is null or b.retention_review_at is null or b.purged_at is not null then raise exception 'closure_not_ready'; end if;
 due:=greatest(now()+interval '24 hours',b.released_at+interval '24 hours',r.deletion_due_at);
 if b.expires_at<=due or b.retention_review_at<due then raise exception 'closure_review_due'; end if;
 if not exists(select 1 from public.la_deletion_documentation_v52 d where d.request_id=r.id and d.source='manual'
 and d.outcome='checked' and d.evidence->>'review_version'='56' and d.evidence->>'bundle_id'=b.id::text
 and d.evidence->>'bundle_hash'=b.bundle_hash and d.next_action=b.retention_note
 and d.due_on=(b.retention_review_at at time zone 'Europe/Berlin')::date) then raise exception 'closure_documentation_incomplete'; end if;
 update public.la_offboarding_v47 set close_requested_at=now(),close_requested_by=p_actor,close_due_at=due,
 close_bundle_hash=b.bundle_hash,close_state='pending_notice',close_next_attempt_at=now() where id=p_id;
 insert into public.la_offboarding_events_v47(bundle_id,event,actor_id) values(p_id,'access_closure_scheduled',p_actor);
 insert into public.la_system_notifications_v30(customer_id,event_key,event_label,entity_type,entity_id,actor_id)
 values(b.customer_id,'access_closure_scheduled','Zugangsende beauftragt. Der Kunde erhält die Fristinformation; die Sperrung erfolgt frühestens 24 Stunden nach deren Versand.','offboarding',b.request_id,p_actor);
 return due;
end; $$;

create function private.la_claim_offboarding_v57()
returns table(bundle_id uuid,lease_token uuid) language plpgsql security definer set search_path='' as $$
begin
 return query with chosen as (
 select b.id from public.la_offboarding_v47 b where b.close_state in ('pending_notice','pending','running')
 and (b.close_notice_mail_at is null or b.close_due_at<=now()) and b.close_next_attempt_at<=now()
 and (b.close_lease_until is null or b.close_lease_until<=now())
 order by b.close_next_attempt_at for update skip locked limit 1
 ) update public.la_offboarding_v47 b set close_state='running',close_lease_until=now()+interval '5 minutes',
 close_lease_token=gen_random_uuid(),close_attempts=close_attempts+1
 from chosen where b.id=chosen.id returning b.id,b.close_lease_token;
end; $$;

create function private.la_execute_offboarding_v57(p_id uuid,p_lease uuid)
returns boolean language plpgsql security definer set search_path='' as $$
declare b public.la_offboarding_v47%rowtype;
begin
 select * into b from public.la_offboarding_v47 where id=p_id for update;
 if not found or b.close_state<>'running' or b.close_lease_token is distinct from p_lease or b.close_lease_until<=now()
 or b.close_due_at>now() or b.close_requested_at is null or b.close_notice_mail_at is null
 or b.close_notice_mail_at>now()-interval '24 hours' then raise exception 'closure_not_due'; end if;
 if b.bundle_hash is distinct from b.close_bundle_hash or b.state<>'released' or b.purged_at is not null
 or b.expires_at<=now() then raise exception 'closure_package_changed'; end if;
 -- Revalidates active staff, approved request, delivery, original wait and audit.
 return public.la_offboarding_close_v47(p_id,b.close_requested_by);
end; $$;

create function private.la_finish_offboarding_v57(p_id uuid,p_lease uuid,p_error text default null,p_retry boolean default false)
returns boolean language plpgsql security definer set search_path='' as $$
declare b public.la_offboarding_v47%rowtype; next_state text;
begin
 select * into b from public.la_offboarding_v47 where id=p_id for update;
 if not found or b.close_state<>'running' or b.close_lease_token is distinct from p_lease then return false; end if;
 if p_error is null then
  if b.closure_mail_at is null or not exists(select 1 from public.la_deletion_requests_v17 where id=b.request_id and status='completed') then raise exception 'closure_not_completed'; end if;
  next_state:='completed';
 else
  if length(p_error)>100 or p_error!~'^[a-z0-9_]+$' then raise exception 'invalid_error_code'; end if;
  next_state:=case when p_retry and b.close_attempts<3 then case when b.close_notice_mail_at is null then 'pending_notice' else 'pending' end else 'blocked' end;
 end if;
 update public.la_offboarding_v47 set close_state=next_state,close_error=p_error,close_lease_until=null,close_lease_token=null,
 close_next_attempt_at=case when next_state in ('pending_notice','pending') then now()+interval '5 minutes' else null end where id=p_id;
 if next_state in ('completed','blocked') or b.close_attempts=1 then
  insert into public.la_offboarding_events_v47(bundle_id,event,actor_id)
  values(p_id,case next_state when 'completed' then 'scheduled_closure_completed' when 'blocked' then 'scheduled_closure_blocked' else 'scheduled_closure_retry' end,b.close_requested_by);
  insert into public.la_system_notifications_v30(customer_id,event_key,event_label,entity_type,entity_id)
  values(b.customer_id,'scheduled_closure_'||next_state,
  case next_state when 'completed' then 'App-Zugang automatisch beendet; Berater-Abschlussmail vom Versanddienst angenommen.'
   when 'blocked' then 'Automatischer Abschluss benötigt Klärung. Bitte den Status im Löschvorgang prüfen.'
   else 'Automatischer Abschluss wird erneut versucht. Status im Löschvorgang einsehbar.' end,'offboarding',b.request_id);
 end if;
 return true;
end; $$;

create function private.la_notice_offboarding_v57(p_id uuid,p_lease uuid,p_mail_id text)
returns timestamptz language plpgsql security definer set search_path='' as $$
declare b public.la_offboarding_v47%rowtype; due timestamptz;
begin
 select * into b from public.la_offboarding_v47 where id=p_id for update;
 if not found or b.close_state<>'running' or b.close_lease_token is distinct from p_lease or b.close_lease_until<=now()
 or b.close_notice_mail_at is not null or length(coalesce(p_mail_id,''))=0 then raise exception 'notice_not_ready'; end if;
 due:=greatest(now()+interval '24 hours',b.close_due_at);
 if b.expires_at<=due or b.retention_review_at<due or not exists(select 1 from public.la_deletion_requests_v17 where id=b.request_id and status='approved') then raise exception 'closure_review_due'; end if;
 update public.la_offboarding_v47 set close_notice_mail_at=now(),close_notice_mail_id=p_mail_id,
 close_due_at=due,close_next_attempt_at=due,close_state='pending',close_attempts=0,
 close_lease_token=null,close_lease_until=null,close_error=null where id=p_id;
 insert into public.la_offboarding_events_v47(bundle_id,event,actor_id) values(p_id,'customer_closure_notice_accepted',b.close_requested_by);
 return due;
end; $$;
create function public.la_notice_offboarding_v57(p_id uuid,p_lease uuid,p_mail_id text) returns timestamptz language sql security invoker set search_path='' as $$ select private.la_notice_offboarding_v57(p_id,p_lease,p_mail_id); $$;
revoke all on function private.la_notice_offboarding_v57(uuid,uuid,text),public.la_notice_offboarding_v57(uuid,uuid,text) from public,anon,authenticated,service_role;
grant execute on function private.la_notice_offboarding_v57(uuid,uuid,text),public.la_notice_offboarding_v57(uuid,uuid,text) to service_role;

-- Customer sees only their own deadline, never recipient details or job secrets.
create function private.la_my_offboarding_status_v57()
returns jsonb language sql stable security definer set search_path='' as $$
 select jsonb_build_object('due_at',case when b.close_notice_mail_at is not null then b.close_due_at else null end,
 'scheduled',b.close_requested_at is not null,'notice_sent',b.close_notice_mail_at is not null,
 'expires_at',b.expires_at,'released',b.customer_mail_at is not null)
 from public.la_offboarding_v47 b join public.profiles p on p.id=b.customer_id
 where p.id=(select auth.uid()) and p.role='customer' and p.is_active
 and b.request_id=(select r.id from public.la_deletion_requests_v17 r where r.customer_id=p.id order by r.requested_at desc limit 1)
 order by b.created_at desc limit 1;
$$;
create function public.la_my_offboarding_status_v57() returns jsonb language sql stable security invoker set search_path='' as $$ select private.la_my_offboarding_status_v57(); $$;
revoke all on function private.la_my_offboarding_status_v57(),public.la_my_offboarding_status_v57() from public,anon,authenticated,service_role;
grant execute on function private.la_my_offboarding_status_v57(),public.la_my_offboarding_status_v57() to authenticated;

create function public.la_schedule_offboarding_v57(p_id uuid,p_actor uuid,p_confirm boolean) returns timestamptz language sql security invoker set search_path='' as $$ select private.la_schedule_offboarding_v57(p_id,p_actor,p_confirm); $$;
create function public.la_claim_offboarding_v57() returns table(bundle_id uuid,lease_token uuid) language sql security invoker set search_path='' as $$ select * from private.la_claim_offboarding_v57(); $$;
create function public.la_execute_offboarding_v57(p_id uuid,p_lease uuid) returns boolean language sql security invoker set search_path='' as $$ select private.la_execute_offboarding_v57(p_id,p_lease); $$;
create function public.la_finish_offboarding_v57(p_id uuid,p_lease uuid,p_error text default null,p_retry boolean default false) returns boolean language sql security invoker set search_path='' as $$ select private.la_finish_offboarding_v57(p_id,p_lease,p_error,p_retry); $$;
revoke all on function private.la_schedule_offboarding_v57(uuid,uuid,boolean),public.la_schedule_offboarding_v57(uuid,uuid,boolean),private.la_claim_offboarding_v57(),public.la_claim_offboarding_v57(),private.la_execute_offboarding_v57(uuid,uuid),public.la_execute_offboarding_v57(uuid,uuid),private.la_finish_offboarding_v57(uuid,uuid,text,boolean),public.la_finish_offboarding_v57(uuid,uuid,text,boolean) from public,anon,authenticated,service_role;
grant execute on function private.la_schedule_offboarding_v57(uuid,uuid,boolean),public.la_schedule_offboarding_v57(uuid,uuid,boolean),private.la_claim_offboarding_v57(),public.la_claim_offboarding_v57(),private.la_execute_offboarding_v57(uuid,uuid),public.la_execute_offboarding_v57(uuid,uuid),private.la_finish_offboarding_v57(uuid,uuid,text,boolean),public.la_finish_offboarding_v57(uuid,uuid,text,boolean) to service_role;

create function private.la_offboarding_close_dispatch_v57()
returns void language plpgsql security definer set search_path='' as $$
begin
 perform net.http_post(url:='https://bmsxecqzhfiazbcvcpgz.supabase.co/functions/v1/customer-offboarding',
 headers:=jsonb_build_object('Content-Type','application/json','x-region','eu-central-1'),
 body:=jsonb_build_object('action','process_closures','jobSecret',(select secret from public.la_offboarding_job_v47 where id=1)),timeout_milliseconds:=60000);
end; $$;
revoke all on function private.la_offboarding_close_dispatch_v57() from public,anon,authenticated,service_role;
-- No request is enqueued by installation; processing requires an explicit staff instruction.
select cron.schedule('loewenass-offboarding-close-v57','* * * * *','select private.la_offboarding_close_dispatch_v57()');

create or replace function private.la_capture_deletion_doc_v52() returns trigger
 language plpgsql security definer set search_path='' as $$
declare r uuid; a uuid:=(select auth.uid()); p public.profiles%rowtype;
 current_row jsonb:=to_jsonb(new); old_row jsonb:=case when tg_op='INSERT' then '{}'::jsonb else to_jsonb(old) end;
 payload jsonb:='{}'; key text; keys text[]; label text;
begin
 if tg_table_name='la_deletion_requests_v17' then
  r:=new.id;keys:=array['status','request_type','reviewed_at','review_note','deletion_due_at','mandate_cancelled_at','completed_at','cancelled_at','failure_message'];
  label:='Löschantrag: '||new.status;
  if tg_op='INSERT' then a:=coalesce(a,new.staff_initiated_by); end if;
 elsif tg_table_name='la_offboarding_v47' then
  r:=new.request_id;keys:=array['state','previewed_at','released_at','customer_mail_at','advisor_mail_at','closure_mail_at','retention_note','retention_review_at','downloaded_at','purged_at','error_code','close_requested_at','close_requested_by','close_due_at','close_state','close_error','close_notice_mail_at'];
  label:='Unterlagen und Abschluss: '||new.state;
  if tg_op='INSERT' then a:=coalesce(a,new.created_by); end if;
 elsif tg_table_name='la_offboarding_events_v47' then
  select request_id into r from public.la_offboarding_v47 where id=new.bundle_id;
  a:=new.actor_id;keys:=array['event'];label:='Prozessereignis: '||new.event;
 end if;
 foreach key in array keys loop
  if current_row->key is distinct from old_row->key and current_row->key is not null and current_row->key<>'null'::jsonb then
   payload:=payload||jsonb_build_object(key,current_row->key);
  elsif current_row->key is distinct from old_row->key and tg_op='UPDATE' then
   payload:=payload||jsonb_build_object(key,null);
  end if;
 end loop;
 if payload='{}'::jsonb then return new; end if;
 if a is not null then select * into p from public.profiles where id=a; end if;
 insert into public.la_deletion_documentation_v52(id,request_id,actor_id,actor_name,actor_role,source,stage,outcome,note,evidence)
 values(gen_random_uuid(),r,a,coalesce(nullif(p.full_name,''),p.email,'System'),coalesce(p.role,'system'),'system','general','information',label,payload);
 return new;
end; $$;
