-- Explicit, per-customer handover only. Applying this migration deletes no records.
-- Preserves every audit journal, signed/revoked mandate evidence, Auth/profile identity,
-- external archive and the separately time-limited customer delivery package.
alter table public.la_deleted_customers_v61 drop constraint la_deleted_customers_v61_state_check;
alter table public.la_deleted_customers_v61 add constraint la_deleted_customers_v61_state_check check(state in ('pending','ready','checking','clearing','minimal'));
alter table public.la_deleted_customers_v61 add column delete_requested_at timestamptz;

create function private.la_archive_request_clear_v67(p_customer uuid,p_version integer,p_ref text,p_note text,p_confirm boolean) returns integer language plpgsql security definer set search_path='' as $$
declare a public.profiles%rowtype;c public.la_deleted_customers_v61%rowtype;v integer;
begin
 select * into a from public.profiles where id=(select auth.uid()) and is_active and role in ('admin','backoffice');
 if not found then raise exception 'actor_not_authorized'; end if;
 if length(trim(coalesce(a.full_name,'')))<3 then raise exception 'responsible_name_required'; end if;
 select * into c from public.la_deleted_customers_v61 where customer_id=p_customer for update;
 if not found or c.state<>'ready' then raise exception 'archive_unavailable'; end if;
 if c.version<>p_version then raise exception 'retention_changed'; end if;
 if p_confirm is distinct from true or length(trim(coalesce(p_ref,'')))<3 or c.zip_hash is null then raise exception 'archive_confirmation_required'; end if;
 if length(p_ref)>1500 or length(coalesce(p_note,''))>2000 then raise exception 'archive_input_too_long'; end if;
 if c.hold_reason is not null or exists(select 1 from public.la_retention_tasks_v59 t join public.la_deletion_requests_v17 r on r.id=t.request_id where r.customer_id=p_customer and t.state='hold') then raise exception 'archive_on_hold'; end if;
 if not exists(select 1 from public.la_operations_log_v35 where customer_id=p_customer and actor_id=a.id and event_type='archive_package_download_v62' and occurred_at>=c.prepared_at) then raise exception 'archive_download_required'; end if;
 if not exists(select 1 from public.profiles where id=p_customer and role='customer' and not is_active and archived_at is not null and advisor_id is null) or not exists(select 1 from public.la_deletion_requests_v17 where id=c.request_id and customer_id=p_customer and status='completed') then raise exception 'archive_unavailable'; end if;
 update public.la_deleted_customers_v61 set external_ref=trim(p_ref),note=trim(coalesce(p_note,'')),confirmed_at=now(),confirmed_by=a.id,confirmed_name=a.full_name,handover_hash=zip_hash,delete_requested_at=now(),state='checking',version=version+1,lease_token=null,lease_until=null,retry_at=null,last_error=null where customer_id=p_customer returning version into v;
 perform private.la_v35_write_event('deletion','archive_clear_requested_v67','Externe Ablage bestätigt und Aktenlöschung beauftragt',a.id,p_customer,'customer_archive',c.archive_id::text,'{external_ref,confirmed_at,state}','Vollständigkeit, Lesbarkeit und externe Ablage bestätigt. Produktive Akte zur Löschung freigegeben; Nachweise und Kundenausfertigung bleiben getrennt erhalten.');
 return v;
end $$;
create function public.la_archive_request_clear_v67(p_customer uuid,p_version integer,p_ref text,p_note text,p_confirm boolean) returns integer language sql security invoker set search_path='' as $$select private.la_archive_request_clear_v67(p_customer,p_version,p_ref,p_note,p_confirm)$$;
revoke all on function private.la_archive_request_clear_v67(uuid,integer,text,text,boolean),public.la_archive_request_clear_v67(uuid,integer,text,text,boolean) from public,anon,service_role;
grant execute on function private.la_archive_request_clear_v67(uuid,integer,text,text,boolean),public.la_archive_request_clear_v67(uuid,integer,text,text,boolean) to authenticated;

create function private.la_archive_claim_clear_v67(p_customer uuid default null) returns setof public.la_deleted_customers_v61 language plpgsql security definer set search_path='' as $$
begin
 return query with picked as(select customer_id from public.la_deleted_customers_v61 where state in ('checking','clearing') and delete_requested_at is not null and confirmed_at is not null and handover_hash=zip_hash and (p_customer is null or customer_id=p_customer) and (lease_until is null or lease_until<now()) and (retry_at is null or retry_at<=now()) order by delete_requested_at for update skip locked limit 1)
 update public.la_deleted_customers_v61 a set lease_token=gen_random_uuid(),lease_until=now()+interval '10 minutes' from picked p where a.customer_id=p.customer_id returning a.*;
end $$;

create function private.la_archive_clear_files_v67(p_customer uuid,p_lease uuid) returns jsonb language plpgsql security definer set search_path='' as $$
declare c public.la_deleted_customers_v61%rowtype;f jsonb;
begin
 select * into c from public.la_deleted_customers_v61 where customer_id=p_customer and lease_token=p_lease and lease_until>now() and state in ('checking','clearing') and delete_requested_at is not null;
 if not found then raise exception 'archive_lease_invalid'; end if;
 if c.hold_reason is not null or exists(select 1 from public.la_retention_tasks_v59 t join public.la_deletion_requests_v17 r on r.id=t.request_id where r.customer_id=p_customer and t.state='hold') then raise exception 'archive_on_hold'; end if;
 if exists(select 1 from public.mandates where customer_id=p_customer and signed_pdf_path is not null and signed_pdf_path not like 'signed/'||p_customer::text||'/%') then raise exception 'document_ownership_mismatch'; end if;
 select coalesce(jsonb_agg(jsonb_build_object('bucket',bucket_id,'path',name)),'[]') into f from storage.objects where
 (bucket_id in ('loewenass-contract-documents','loewenass-consultation-files') and name like p_customer::text||'/%') or
 (bucket_id='loewenass-mandates' and name like 'signed/'||p_customer::text||'/%') or
 (bucket_id='loewenass-customer-archive' and name=c.archive_id::text||'.zip');
 return f;
end $$;

create function private.la_archive_finish_clear_v67(p_customer uuid,p_lease uuid) returns boolean language plpgsql security definer set search_path='' as $$
declare c public.la_deleted_customers_v61%rowtype;
begin
 select * into c from public.la_deleted_customers_v61 where customer_id=p_customer for update;
 if not found or c.state<>'clearing' or c.delete_requested_at is null or c.lease_token is distinct from p_lease or c.lease_until<=now() or c.handover_hash is distinct from c.zip_hash then raise exception 'archive_lease_invalid'; end if;
 if jsonb_array_length(private.la_archive_clear_files_v67(p_customer,p_lease))<>0 then raise exception 'archive_files_remaining'; end if;
 if c.hold_reason is not null or exists(select 1 from public.la_retention_tasks_v59 t join public.la_deletion_requests_v17 r on r.id=t.request_id where r.customer_id=p_customer and t.state='hold') then raise exception 'archive_on_hold'; end if;
 -- No deletion or modification of immutable journals or signed mandate evidence.
 delete from public.la_deletion_archives_v17 where customer_id=p_customer;
 delete from public.referral_contacts where referral_id in(select id from public.referrals where referrer_id=p_customer);
 delete from public.referral_reward_claims where referrer_id=p_customer;
 delete from public.referrals where referrer_id=p_customer;
 delete from private.la_payment_changes_v41 where investment_id in(select id from public.investment_accounts where customer_id=p_customer);
 delete from private.la_payment_bases_v41 where investment_id in(select id from public.investment_accounts where customer_id=p_customer);
 delete from private.la_investment_closures_v41 where investment_id in(select id from public.investment_accounts where customer_id=p_customer);
 delete from public.investment_accounts where customer_id=p_customer;
 delete from public.contract_documents where customer_id=p_customer;
 delete from public.contracts where customer_id=p_customer;
 delete from public.la_consultation_note_files_v32 where customer_id=p_customer;
 delete from public.la_consultation_notes_v32 where customer_id=p_customer;
 delete from public.la_customer_master_data_v25 where customer_id=p_customer;
 delete from public.la_customer_notes_v28 where customer_id=p_customer;
 delete from public.la_chat_messages_v30 where customer_id=p_customer;
 
 delete from public.la_chat_reads_v30 where customer_id=p_customer or user_id=p_customer;
 delete from public.la_customer_advisors_v28 where customer_id=p_customer;
 -- Keep the delivered package usable until its promised expiry; remove duplicate note text.
 update public.la_offboarding_v47 set selection=selection-'notes'-'files' where customer_id=p_customer;
 update public.profiles set phone=null where id=p_customer and not is_active and archived_at is not null;
 delete from public.la_system_notifications_v30 where customer_id=p_customer;
 update public.la_deleted_customers_v61 set state='minimal',cleared_at=now(),files='[]',zip_size=null,lease_token=null,lease_until=null,retry_at=null,last_error=null,version=version+1 where customer_id=p_customer;
 perform private.la_v35_write_event('deletion','archive_contents_cleared_v67','Produktive Kundenakte nach externer Ablage gelöscht',c.confirmed_by,p_customer,'customer_archive',c.archive_id::text,'{state,cleared_at}','Verträge, Investments, Stammdaten, Notizen, Chat und App-Dokumente entfernt. Kundeneintrag, unveränderbare Lösch- und Mandatsnachweise bleiben geschützt erhalten; befristete Kundenausfertigung separat.');
 return true;
end $$;

-- Freeze the operational dossier after this explicit handover, including writes through RPCs.
create function private.la_archive_write_guard_v67() returns trigger language plpgsql security definer set search_path='' as $$
declare cid uuid; oldcid uuid; j jsonb;
begin
 j:=case when tg_op='DELETE' then to_jsonb(old) else to_jsonb(new) end;
 cid:=coalesce(j->>'customer_id',j->>'referrer_id')::uuid;
 if cid is null and j ? 'investment_id' then select customer_id into cid from public.investment_accounts where id=(j->>'investment_id')::uuid; end if;
 if cid is null and j ? 'referral_id' then select referrer_id into cid from public.referrals where id=(j->>'referral_id')::uuid; end if;
 if tg_op='UPDATE' then
 oldcid:=coalesce(to_jsonb(old)->>'customer_id',to_jsonb(old)->>'referrer_id')::uuid;
 if oldcid is null and to_jsonb(old) ? 'investment_id' then select customer_id into oldcid from public.investment_accounts where id=(to_jsonb(old)->>'investment_id')::uuid; end if;
 if oldcid is null and to_jsonb(old) ? 'referral_id' then select referrer_id into oldcid from public.referrals where id=(to_jsonb(old)->>'referral_id')::uuid; end if;
 end if;
 if exists(select 1 from public.la_deleted_customers_v61 where customer_id in (cid,oldcid) and state in ('checking','clearing','minimal')) and not (tg_op='DELETE' and current_setting('role',true)='service_role') then raise exception 'archive_read_only'; end if;
 if tg_op='DELETE' then return old; end if;return new;
end $$;
revoke all on function private.la_archive_write_guard_v67() from public,anon,authenticated,service_role;
do $$declare t text;begin
 foreach t in array array['contracts','investment_accounts','contract_documents','la_customer_master_data_v25','la_customer_notes_v28','la_chat_messages_v30','la_consultation_notes_v32','la_consultation_note_files_v32','mandates','referrals','referral_reward_claims','referral_contacts','investment_allocations','investment_snapshots'] loop
 execute format('create trigger archive_write_guard_v67 before insert or update or delete on public.%I for each row execute function private.la_archive_write_guard_v67()',t);
 end loop;
 foreach t in array array['la_payment_changes_v41','la_payment_bases_v41','la_investment_closures_v41'] loop
 execute format('create trigger archive_write_guard_v67 before insert or update or delete on private.%I for each row execute function private.la_archive_write_guard_v67()',t);
 end loop;
end $$;
create function private.la_archive_storage_writable_v67(p_bucket text,p_name text) returns boolean language sql stable security definer set search_path='' as $$
 select not exists(select 1 from public.la_deleted_customers_v61 a where a.state in ('checking','clearing','minimal') and ((p_bucket in ('loewenass-contract-documents','loewenass-consultation-files') and split_part(p_name,'/',1)=a.customer_id::text) or (p_bucket='loewenass-mandates' and p_name like 'signed/'||a.customer_id::text||'/%')))
$$;
revoke all on function private.la_archive_storage_writable_v67(text,text) from public,anon;
grant execute on function private.la_archive_storage_writable_v67(text,text) to authenticated;
create policy archive_storage_no_insert_v67 on storage.objects as restrictive for insert to authenticated with check(private.la_archive_storage_writable_v67(bucket_id,name));
create policy archive_storage_no_update_v67 on storage.objects as restrictive for update to authenticated using(private.la_archive_storage_writable_v67(bucket_id,name)) with check(private.la_archive_storage_writable_v67(bucket_id,name));
create policy archive_storage_no_delete_v67 on storage.objects as restrictive for delete to authenticated using(private.la_archive_storage_writable_v67(bucket_id,name));

create function public.la_archive_claim_clear_v67(p_customer uuid default null) returns setof public.la_deleted_customers_v61 language sql security invoker set search_path='' as $$select * from private.la_archive_claim_clear_v67(p_customer)$$;
create function public.la_archive_clear_files_v67(p_customer uuid,p_lease uuid) returns jsonb language sql security invoker set search_path='' as $$select private.la_archive_clear_files_v67(p_customer,p_lease)$$;
create function public.la_archive_finish_clear_v67(p_customer uuid,p_lease uuid) returns boolean language sql security invoker set search_path='' as $$select private.la_archive_finish_clear_v67(p_customer,p_lease)$$;
revoke all on function private.la_archive_claim_clear_v67(uuid),public.la_archive_claim_clear_v67(uuid),private.la_archive_clear_files_v67(uuid,uuid),public.la_archive_clear_files_v67(uuid,uuid),private.la_archive_finish_clear_v67(uuid,uuid),public.la_archive_finish_clear_v67(uuid,uuid) from public,anon,authenticated;
grant execute on function private.la_archive_claim_clear_v67(uuid),public.la_archive_claim_clear_v67(uuid),private.la_archive_clear_files_v67(uuid,uuid),public.la_archive_clear_files_v67(uuid,uuid),private.la_archive_finish_clear_v67(uuid,uuid),public.la_archive_finish_clear_v67(uuid,uuid) to service_role;

-- Old tabs may save drafts, but cannot modify an explicitly requested deletion.
create or replace function private.la_archive_save_v62(p_customer uuid,p_version integer,p_ref text,p_note text,p_confirm boolean,p_hold text)
returns integer language plpgsql security definer set search_path='' as $$
declare a public.profiles%rowtype;c public.la_deleted_customers_v61%rowtype;v integer;
begin
 select * into a from public.profiles where id=(select auth.uid()) and is_active and role in ('admin','backoffice');
 if not found then raise exception 'actor_not_authorized'; end if;
 if length(trim(coalesce(a.full_name,'')))<3 then raise exception 'responsible_name_required'; end if;
 select * into c from public.la_deleted_customers_v61 where customer_id=p_customer for update;
 if not found or c.state in ('checking','clearing','minimal','purging','purged') then raise exception 'archive_unavailable'; end if;
 if c.version<>p_version then raise exception 'retention_changed'; end if;
 if length(coalesce(p_ref,''))>1500 or length(coalesce(p_note,''))>2000 or length(coalesce(p_hold,''))>1000 then raise exception 'archive_input_too_long'; end if;
 if p_confirm and not exists(select 1 from public.la_operations_log_v35 where customer_id=p_customer and actor_id=a.id and event_type='archive_package_download_v62') then raise exception 'archive_download_required'; end if;
 if p_confirm and (length(trim(coalesce(p_ref,'')))<3 or c.state<>'ready' or c.zip_hash is null) then raise exception 'archive_confirmation_required'; end if;
 if nullif(trim(p_hold),'') is not null and length(trim(p_hold))<10 then raise exception 'hold_reason_required'; end if;
 update public.la_deleted_customers_v61 set external_ref=nullif(trim(p_ref),''),note=trim(coalesce(p_note,'')),hold_reason=nullif(trim(p_hold),''),
 confirmed_at=case when p_confirm then now() else null end,confirmed_by=case when p_confirm then a.id else null end,
 confirmed_name=case when p_confirm then a.full_name else null end,handover_hash=case when p_confirm then zip_hash else null end,
 version=version+1 where customer_id=p_customer returning version into v;
 perform private.la_v35_write_event('deletion','archive_handover_saved_v62','Archivablage dokumentiert',a.id,p_customer,'customer_archive',c.archive_id::text,'{external_ref,note,hold_reason,confirmed_at}',case when p_confirm then 'Externe Sicherung und Prüfung bestätigt. Ein gesonderter ausdrücklicher Löschauftrag ist erforderlich.' else 'Entwurf gespeichert; externe Sicherung noch nicht bestätigt.' end);
 return v;
end $$;
