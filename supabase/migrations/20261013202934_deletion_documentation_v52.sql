-- V52: append-only documentation for deletion requests. No customer dossier content
-- or credentials are copied; access remains restricted to active Admin/Backoffice.
create table public.la_deletion_documentation_v52 (
 id uuid primary key,
 request_id uuid not null references public.la_deletion_requests_v17(id),
 occurred_at timestamptz not null default clock_timestamp(),
 actor_id uuid,
 actor_name text not null,
 actor_role text not null,
 source text not null check(source in ('manual','system','baseline')),
 stage text not null check(stage in ('general','identity','scope','export','recipients','retention','closure')),
 outcome text not null check(outcome in ('information','open','checked','not_required')),
 note text not null check(length(trim(note)) between 10 and 4000),
 next_action text,
 due_on date,
 corrects_id uuid references public.la_deletion_documentation_v52(id),
 admin_reason text,
 evidence jsonb not null default '{}',
 check((next_action is null and due_on is null) or (length(trim(next_action))>=10 and due_on is not null)),
 check(source<>'manual' or outcome<>'open' or (next_action is not null and due_on is not null))
);
create index la_deletion_documentation_request_v52 on public.la_deletion_documentation_v52(request_id,occurred_at desc,id desc);
alter table public.la_deletion_documentation_v52 enable row level security;
revoke all on public.la_deletion_documentation_v52 from public,anon,authenticated,service_role;
grant select on public.la_deletion_documentation_v52 to authenticated,service_role;
create policy la_deletion_documentation_read_v52 on public.la_deletion_documentation_v52
 for select to authenticated using ((select private.is_staff()));
create policy la_deletion_documentation_server_read_v52 on public.la_deletion_documentation_v52
 for select to service_role using (true);
create trigger la_deletion_documentation_immutable_v52 before update or delete
 on public.la_deletion_documentation_v52 for each row execute function private.la_v35_reject_journal_change();
create trigger la_deletion_documentation_no_truncate_v52 before truncate
 on public.la_deletion_documentation_v52 for each statement execute function private.la_v35_reject_journal_change();

create function private.la_deletion_doc_audit_v52() returns trigger
 language plpgsql security definer set search_path='' as $$
declare customer uuid;
begin
 select customer_id into customer from public.la_deletion_requests_v17 where id=new.request_id;
 perform private.la_v35_write_event('deletion','deletion_documented_v52',
  case when new.corrects_id is not null then 'Berichtigung zum Löschvorgang dokumentiert'
       when new.source='manual' then 'Prüfung zum Löschvorgang dokumentiert'
       else 'Technischer Schritt im Löschvorgang dokumentiert' end,
  new.actor_id,customer,'deletion_documentation',new.id::text,'{}',
  'Vorgang: '||new.request_id::text||'; Bereich: '||new.stage||'; Ergebnis: '||new.outcome);
 return new;
end; $$;
revoke all on function private.la_deletion_doc_audit_v52() from public,anon,authenticated,service_role;
create trigger la_deletion_doc_audit_v52 after insert on public.la_deletion_documentation_v52
 for each row execute function private.la_deletion_doc_audit_v52();

create function private.la_add_deletion_doc_v52(p_request_id uuid,p_entry_id uuid,p_stage text,p_outcome text,p_note text,
 p_next_action text default null,p_due_on date default null,p_corrects_id uuid default null,p_admin_reason text default null)
 returns uuid language plpgsql security definer set search_path='' as $$
declare actor public.profiles%rowtype; previous public.la_deletion_documentation_v52%rowtype;
 clean_note text:=trim(coalesce(p_note,'')); next_step text:=nullif(trim(coalesce(p_next_action,'')),'');
 admin_note text:=nullif(trim(coalesce(p_admin_reason,'')),'');
begin
 select * into actor from public.profiles where id=(select auth.uid()) and is_active and role in ('admin','backoffice') for share;
 if not found then raise exception 'actor_not_authorized'; end if;
 perform 1 from public.la_deletion_requests_v17 where id=p_request_id for update;
 if not found then raise exception 'request_missing'; end if;
 if p_entry_id is null or p_stage is null or p_stage not in ('general','identity','scope','export','recipients','retention','closure')
  or p_outcome is null or p_outcome not in ('information','open','checked','not_required') then raise exception 'invalid_documentation'; end if;
 if length(clean_note)<10 or length(clean_note)>4000 then raise exception 'documentation_note_required'; end if;
 if actor.role='admin' and (admin_note is null or length(admin_note)<10 or length(admin_note)>1000) then raise exception 'admin_exception_reason_required'; end if;
 if actor.role='backoffice' then admin_note:=null; end if;
 if (next_step is null)<>(p_due_on is null) or (next_step is not null and (length(next_step)<10 or length(next_step)>1000))
  or (p_outcome='open' and next_step is null) then raise exception 'follow_up_required'; end if;
 if p_corrects_id is not null and not exists(select 1 from public.la_deletion_documentation_v52
  where id=p_corrects_id and request_id=p_request_id and source='manual' and stage=p_stage) then raise exception 'invalid_correction'; end if;
 -- A retry of exactly the same operation returns the existing receipt, even if
 -- the due date became past while the response was lost.
 select * into previous from public.la_deletion_documentation_v52 where id=p_entry_id;
 if found then
  if previous.actor_id=actor.id and previous.request_id=p_request_id and previous.stage=p_stage
    and previous.outcome=p_outcome and previous.note=clean_note
    and previous.next_action is not distinct from next_step and previous.due_on is not distinct from p_due_on
    and previous.corrects_id is not distinct from p_corrects_id and previous.admin_reason is not distinct from admin_note
  then return previous.id; end if;
  raise exception 'documentation_conflict';
 end if;
 if p_due_on is not null and (p_due_on<(now() at time zone 'Europe/Berlin')::date or p_due_on>(now() at time zone 'Europe/Berlin')::date+366)
 then raise exception 'invalid_follow_up_date'; end if;
 insert into public.la_deletion_documentation_v52(id,request_id,actor_id,actor_name,actor_role,source,stage,outcome,note,next_action,due_on,corrects_id,admin_reason)
 values(p_entry_id,p_request_id,actor.id,coalesce(nullif(actor.full_name,''),actor.email),actor.role,'manual',p_stage,p_outcome,clean_note,next_step,p_due_on,p_corrects_id,admin_note);
 return p_entry_id;
end; $$;
revoke all on function private.la_add_deletion_doc_v52(uuid,uuid,text,text,text,text,date,uuid,text) from public,anon,service_role;
grant execute on function private.la_add_deletion_doc_v52(uuid,uuid,text,text,text,text,date,uuid,text) to authenticated;
create function public.la_add_deletion_doc_v52(p_request_id uuid,p_entry_id uuid,p_stage text,p_outcome text,p_note text,
 p_next_action text default null,p_due_on date default null,p_corrects_id uuid default null,p_admin_reason text default null)
 returns uuid language sql security invoker set search_path='' as $$
 select private.la_add_deletion_doc_v52(p_request_id,p_entry_id,p_stage,p_outcome,p_note,p_next_action,p_due_on,p_corrects_id,p_admin_reason);
$$;
revoke all on function public.la_add_deletion_doc_v52(uuid,uuid,text,text,text,text,date,uuid,text) from public,anon,service_role;
grant execute on function public.la_add_deletion_doc_v52(uuid,uuid,text,text,text,text,date,uuid,text) to authenticated;

-- Source events capture only explicit, non-secret fields. Automatic observations
-- are kept separate from the Backoffice's own attestations.
create function private.la_capture_deletion_doc_v52() returns trigger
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
  r:=new.request_id;keys:=array['state','previewed_at','released_at','customer_mail_at','advisor_mail_at','closure_mail_at','retention_note','retention_review_at','downloaded_at','purged_at','error_code'];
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
revoke all on function private.la_capture_deletion_doc_v52() from public,anon,authenticated,service_role;
create trigger la_request_documentation_v52 after insert or update on public.la_deletion_requests_v17
 for each row execute function private.la_capture_deletion_doc_v52();
create trigger la_bundle_documentation_v52 after insert or update on public.la_offboarding_v47
 for each row execute function private.la_capture_deletion_doc_v52();
create trigger la_event_documentation_v52 after insert on public.la_offboarding_events_v47
 for each row execute function private.la_capture_deletion_doc_v52();

-- Existing requests receive an explicitly labelled baseline, never a fabricated
-- retrospective history or an invented prior reviewer.
insert into public.la_deletion_documentation_v52(id,request_id,actor_name,actor_role,source,stage,outcome,note,evidence)
 select gen_random_uuid(),id,'System','system','baseline','general','information',
 'Dokumentation eingeführt. Dies ist ein übernommener Ausgangsstand, keine nachträglich bestätigte Prüfung. Ältere Einzelschritte sind nicht vollständig in diesem Verlauf erfasst.',
 jsonb_build_object('status',status,'requested_at',requested_at,'reviewed_at',reviewed_at,'deletion_due_at',deletion_due_at,'completed_at',completed_at)
 from public.la_deletion_requests_v17;

-- Case context contains latest manual checkpoints and next actions, including
-- unresolved follow-ups in other stages. No implicit "everything deleted" state.
create function private.la_deletion_doc_context_v52(p_request_id uuid)
 returns jsonb language plpgsql security definer set search_path='' as $$
declare actor public.profiles%rowtype; r public.la_deletion_requests_v17%rowtype; stages jsonb;
begin
 select * into actor from public.profiles where id=(select auth.uid()) and is_active and role in ('admin','backoffice');
 if not found then raise exception 'actor_not_authorized'; end if;
 select * into r from public.la_deletion_requests_v17 where id=p_request_id;
 if not found then raise exception 'request_missing'; end if;
 select coalesce(jsonb_agg(to_jsonb(latest)),'[]') into stages from (
  select distinct on(stage) id,stage,outcome,note,next_action,due_on,occurred_at,actor_name
  from public.la_deletion_documentation_v52 where request_id=p_request_id and source='manual'
  order by stage,occurred_at desc,id desc
 ) latest;
 return jsonb_build_object('actorRole',actor.role,'customerName',r.customer_name_snapshot,'customerEmail',r.customer_email_snapshot,
  'status',r.status,'stages',stages,'today',(now() at time zone 'Europe/Berlin')::date);
end; $$;
revoke all on function private.la_deletion_doc_context_v52(uuid) from public,anon,service_role;
grant execute on function private.la_deletion_doc_context_v52(uuid) to authenticated;
create function public.la_deletion_doc_context_v52(p_request_id uuid) returns jsonb language sql security invoker set search_path='' as $$
 select private.la_deletion_doc_context_v52(p_request_id);
$$;
revoke all on function public.la_deletion_doc_context_v52(uuid) from public,anon,service_role;
grant execute on function public.la_deletion_doc_context_v52(uuid) to authenticated;

create function private.la_require_closure_documentation_v52() returns trigger
 language plpgsql security definer set search_path='' as $$
declare stage_key text; entry public.la_deletion_documentation_v52%rowtype;
begin
 if new.status<>'completed' or old.status='completed' then return new; end if;
 foreach stage_key in array array['identity','scope','export','recipients','retention'] loop
  select * into entry from public.la_deletion_documentation_v52
   where request_id=new.id and source='manual' and stage=stage_key order by occurred_at desc,id desc limit 1;
  if not found or entry.outcome<>'checked' then raise exception 'closure_documentation_incomplete'; end if;
  if stage_key='retention' and (entry.next_action is null or entry.due_on is null or entry.due_on<(now() at time zone 'Europe/Berlin')::date) then
   raise exception 'retention_documentation_follow_up_required';
  end if;
 end loop;
 return new;
end; $$;
revoke all on function private.la_require_closure_documentation_v52() from public,anon,authenticated,service_role;
create trigger la_require_closure_documentation_v52 before update of status on public.la_deletion_requests_v17
 for each row execute function private.la_require_closure_documentation_v52();
