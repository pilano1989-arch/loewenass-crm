-- One explicit package approval replaces five separately typed checkpoints.
-- Existing immutable entries are preserved. No mail is sent by this migration.
create function private.la_record_offboarding_review_v56(p_id uuid,p_actor uuid,p_note text,p_due_on date,p_confirm boolean)
returns uuid language plpgsql security definer set search_path='' as $$
declare a public.profiles%rowtype; b public.la_offboarding_v47%rowtype; r public.la_deletion_requests_v17%rowtype; receipt uuid;
 today date:=(now() at time zone 'Europe/Berlin')::date; clean_note text:=trim(coalesce(p_note,''));
begin
 select * into a from public.profiles where id=p_actor and is_active and role in ('admin','backoffice') for share;
 if not found then raise exception 'actor_not_authorized'; end if;
 select * into b from public.la_offboarding_v47 where id=p_id for update;
 if not found then raise exception 'bundle_missing'; end if;
 select * into r from public.la_deletion_requests_v17 where id=b.request_id for update;
 if p_confirm is distinct from true or r.status<>'approved' or b.state not in ('draft','releasing','released') or b.previewed_at is null
 or b.bundle_hash is null or b.expires_at<=now() or b.purged_at is not null then raise exception 'release_confirmation_required'; end if;
 if length(clean_note)<10 or length(clean_note)>3000 then raise exception 'retention_note_required'; end if;
 if p_due_on is null or p_due_on<=today or p_due_on>(today+interval '1 year')::date then raise exception 'retention_date_invalid'; end if;
 select id into receipt from public.la_deletion_documentation_v52 where request_id=r.id and source='manual'
  and evidence->>'bundle_id'=b.id::text and evidence->>'bundle_hash'=b.bundle_hash
  and next_action=clean_note and due_on=p_due_on order by occurred_at desc limit 1;
 if receipt is not null then return receipt; end if;
 receipt:=gen_random_uuid();
 insert into public.la_deletion_documentation_v52(id,request_id,actor_id,actor_name,actor_role,source,stage,outcome,note,next_action,due_on,evidence)
 values(receipt,r.id,a.id,coalesce(nullif(a.full_name,''),a.email),a.role,'manual','general','checked',
  'Gemeinsame Freigabe: Antragsumfang, angezeigte Unterlagen und Empfänger geprüft. Versand an Kunde und Berater bestätigt.',clean_note,p_due_on,
  jsonb_build_object('review_version',56,'bundle_id',b.id,'bundle_hash',b.bundle_hash,'request_type',r.request_type,'document_count',b.document_count));
 return receipt;
end; $$;
create function public.la_record_offboarding_review_v56(p_id uuid,p_actor uuid,p_note text,p_due_on date,p_confirm boolean)
returns uuid language sql security invoker set search_path='' as $$ select private.la_record_offboarding_review_v56(p_id,p_actor,p_note,p_due_on,p_confirm); $$;
revoke all on function private.la_record_offboarding_review_v56(uuid,uuid,text,date,boolean),public.la_record_offboarding_review_v56(uuid,uuid,text,date,boolean) from public,anon,authenticated,service_role;
grant usage on schema private to service_role;
grant execute on function private.la_record_offboarding_review_v56(uuid,uuid,text,date,boolean),public.la_record_offboarding_review_v56(uuid,uuid,text,date,boolean) to service_role;

create or replace function private.la_require_closure_documentation_v52() returns trigger
 language plpgsql security definer set search_path='' as $$
declare stage_key text; entry public.la_deletion_documentation_v52%rowtype;
begin
 if new.status<>'completed' or old.status='completed' then return new; end if;
 -- Only a confirmation bound to the actual released, unchanged package counts.
 if exists(select 1 from public.la_deletion_documentation_v52 d join public.la_offboarding_v47 b
  on d.evidence->>'bundle_id'=b.id::text and d.evidence->>'bundle_hash'=b.bundle_hash
  where d.request_id=new.id and b.request_id=new.id and d.source='manual' and d.outcome='checked'
   and d.evidence->>'review_version'='56' and b.state='released' and b.customer_mail_at is not null and b.advisor_mail_at is not null
   and d.next_action=b.retention_note and d.due_on=(b.retention_review_at at time zone 'Europe/Berlin')::date
   and d.due_on>=(now() at time zone 'Europe/Berlin')::date) then return new; end if;
 -- Compatibility for already released V52 cases; never invent prior approvals.
 foreach stage_key in array array['identity','scope','export','recipients','retention'] loop
  select * into entry from public.la_deletion_documentation_v52 where request_id=new.id and source='manual' and stage=stage_key order by occurred_at desc,id desc limit 1;
  if not found or entry.outcome<>'checked' then raise exception 'closure_documentation_incomplete'; end if;
  if stage_key='retention' and (entry.next_action is null or entry.due_on is null or entry.due_on<(now() at time zone 'Europe/Berlin')::date) then raise exception 'retention_documentation_follow_up_required'; end if;
 end loop;
 return new;
end; $$;
revoke all on function private.la_require_closure_documentation_v52() from public,anon,authenticated,service_role;
