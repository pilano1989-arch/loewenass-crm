-- Completes removal of the final Auth-triggered customer audit event. No live data are deleted on installation.
create or replace function private.la_annual_complete_v68(p_id uuid,p_lease uuid) returns boolean language plpgsql security definer set search_path='' as $$
declare j public.la_annual_purge_jobs_v68%rowtype;
begin
 select * into j from public.la_annual_purge_jobs_v68 where id=p_id for update;
 if not found or j.state<>'auth_pending' or j.lease_token is distinct from p_lease or j.lease_until<=now() or j.due_at>now() then raise exception 'annual_lease_invalid'; end if;
 if exists(select 1 from auth.users where id=j.customer_id) or exists(select 1 from public.profiles where id=j.customer_id) then raise exception 'annual_identity_remaining'; end if;
 if jsonb_array_length(private.la_annual_files_v68(p_id,p_lease))>0 then raise exception 'annual_files_remaining'; end if;
 -- Auth/profile triggers may append one final customer event. Remove it only
 -- after verified identity absence, using the same transaction-scoped guard.
 insert into private.la_annual_purge_gate_v68(tx,customer_id) values(txid_current(),j.customer_id);
 delete from public.la_operations_log_v35 where customer_id=j.customer_id or actor_id=j.customer_id;
 delete from private.la_annual_purge_gate_v68 where tx=txid_current();
 update public.la_annual_purge_jobs_v68 set state='complete',completed_at=now(),lease_token=null,lease_until=null,last_error=null where id=p_id;
 perform private.la_annual_queue_v68(j.archive_id,j.id,'purged',jsonb_build_object('name',j.customer_name,'completedAt',now(),'externalRef',j.external_ref,'confirmedBy',j.confirmed_name,'confirmedAt',j.confirmed_at,'dueAt',j.due_at));
 perform private.la_v35_write_event('deletion','annual_customer_purged_v68','Jahreslöschung eines Kunden abgeschlossen',null,null,'system',null,'{}','Produktive Akte, Kundenkonto und kundenbezogene App-Nachweise entfernt. Externe Ablage und Sicherungen getrennt behandeln.');
 return true;
end $$;

alter table public.la_retention_settings_v59 add column annual_last_success_at timestamptz;
grant select(annual_last_success_at) on public.la_retention_settings_v59 to authenticated;
