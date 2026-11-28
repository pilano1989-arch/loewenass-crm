begin;
-- Only fresh synthetic identities; all writes and queued notices roll back.
create temporary table annual_qa_result(result jsonb);
do $$
declare c uuid:=gen_random_uuid();r uuid:=gen_random_uuid();b uuid:=gen_random_uuid();a uuid:=gen_random_uuid();j uuid:=gen_random_uuid();l uuid:=gen_random_uuid();doc uuid:=gen_random_uuid();ok boolean;before_count bigint;
begin
 select count(*) into before_count from public.la_operations_log_v35;
 insert into auth.users(id,email,raw_user_meta_data,email_confirmed_at) values(c,'qa-annual-'||c::text||'@example.invalid','{"full_name":"Synthetic Annual QA"}',now());
 update public.profiles set is_active=false,deactivated_at=now()-interval '1 year 1 hour',archived_at=now()-interval '1 year 1 hour',advisor_id=null where id=c;
 insert into public.la_deletion_requests_v17(id,customer_id,request_type,status,customer_name_snapshot,customer_email_snapshot,customer_confirmed_app_deletion,deletion_due_at,completed_at)
 values(r,c,'app_only','completed','Synthetic Annual QA','qa@example.invalid',true,now()-interval '1 year 2 hours',now()-interval '1 year 1 hour');
 insert into public.la_offboarding_v47(id,request_id,customer_id,state,created_by,expires_at,purged_at) values(b,r,c,'expired',c,now()-interval '364 days',now()-interval '364 days');
 insert into public.la_deletion_documentation_v52(id,request_id,actor_name,actor_role,source,stage,outcome,note) values(doc,r,'Synthetic QA','system','system','closure','checked','Synthetic rollback-only deletion proof');
 insert into public.la_deleted_customers_v61(customer_id,request_id,archive_id,archived_at,review_due_on,state,zip_hash,handover_hash,external_ref,confirmed_at,confirmed_name,delete_requested_at,cleared_at)
 values(c,r,a,now()-interval '1 year 1 hour',current_date-1,'minimal',repeat('a',64),repeat('a',64),'Synthetic rollback archive',now()-interval '1 year','Synthetic QA',now()-interval '1 year',now()-interval '1 year');
 insert into public.la_annual_purge_jobs_v68(id,customer_id,archive_id,customer_name,external_ref,confirmed_name,confirmed_at,due_at,bundle_ids,lease_token,lease_until)
 values(j,c,a,'Synthetic Annual QA','Synthetic rollback archive','Synthetic QA',now()-interval '1 year',now()-interval '1 hour',array[b],l,now()+interval '10 minutes');
 -- Journal mutation is denied outside the exact guarded annual transaction.
 begin delete from public.la_deletion_documentation_v52 where id=doc;raise exception 'QA: journal allowed arbitrary delete';exception when sqlstate '55000' then null;end;
 perform set_config('role','service_role',true);
 select public.la_annual_database_v68(j,l) into ok;if not ok then raise exception 'QA: database not completed';end if;
 begin perform public.la_annual_complete_v68(j,l);raise exception 'QA: completed with Auth user remaining';exception when others then if sqlerrm<>'annual_identity_remaining' then raise;end if;end;
 perform set_config('role','none',true);
 -- Simulate the official Auth API's deletion in this rollback transaction only.
 delete from auth.users where id=c;
 if exists(select 1 from public.profiles where id=c) then raise exception 'QA: profile cascade failed';end if;
 perform set_config('role','service_role',true);
 select public.la_annual_complete_v68(j,l) into ok;if not ok then raise exception 'QA: final completion failed';end if;
 perform set_config('role','none',true);
 if exists(select 1 from public.la_deletion_documentation_v52 where request_id=r) or exists(select 1 from public.la_deleted_customers_v61 where customer_id=c) or exists(select 1 from public.la_operations_log_v35 where customer_id=c or actor_id=c) then raise exception 'QA: customer proof left';end if;
 if (select count(*) from public.la_operations_log_v35)<before_count then raise exception 'QA: foreign logs changed';end if;
 if not exists(select 1 from public.la_annual_purge_mail_v68 where job_id=j and stage='purged') then raise exception 'QA: no completion notice';end if;
 if has_function_privilege('authenticated','public.la_annual_tick_v68()','execute') or has_function_privilege('anon','public.la_annual_database_v68(uuid,uuid)','execute') then raise exception 'QA: privileged function exposed';end if;
 insert into annual_qa_result values(jsonb_build_object('synthetic_transaction','passed','auth_profile_cascade','passed','journal_scope','passed','completion_notice_queued_only','passed','foreign_logs','preserved','persistence','rollback'));
end $$;
select result from annual_qa_result;
rollback;
