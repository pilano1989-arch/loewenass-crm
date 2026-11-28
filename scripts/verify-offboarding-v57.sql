-- Synthetic records only; no SMTP call, no real customer access change, always rollback.
begin;
do $$
declare a uuid:=gen_random_uuid();c uuid:=gen_random_uuid();r uuid:=gen_random_uuid();b uuid:=gen_random_uuid();lease uuid:=gen_random_uuid();d timestamptz;due date:=((now() at time zone 'Europe/Berlin')::date+interval '1 year')::date;
begin
 insert into public.staff_access(email,full_name,role,is_active) values('qa-v57-'||a||'@example.invalid','Synthetic V57 Backoffice','backoffice',true);
 insert into auth.users(id,email,raw_user_meta_data) values(a,'qa-v57-'||a||'@example.invalid','{}'),(c,'qa-v57-'||c||'@example.invalid','{}');
 insert into public.la_deletion_requests_v17(id,customer_id,request_type,status,customer_name_snapshot,customer_email_snapshot,customer_confirmed_app_deletion,customer_confirmed_mandate_cancel,deletion_due_at)
 values(r,c,'app_only','approved','Synthetic V57 Customer','qa-v57-'||c||'@example.invalid',true,false,now()-interval '1 hour');
 insert into public.la_offboarding_v47(id,request_id,customer_id,created_by,state,bundle_hash,previewed_at,expires_at,document_count)
 values(b,r,c,a,'draft',repeat('a',64),now(),now()+interval '7 days',0);
 perform public.la_record_offboarding_review_v56(b,a,'Testdaten nach Abschluss prüfen.',due,true);
 update public.la_offboarding_v47 set state='released',released_at=now(),customer_mail_at=now(),advisor_mail_at=now(),retention_note='Testdaten nach Abschluss prüfen.',retention_review_at=(due+time '12:00') at time zone 'Europe/Berlin' where id=b;
 d:=public.la_schedule_offboarding_v57(b,a,true);
 if d<now()+interval '24 hours' or d is distinct from public.la_schedule_offboarding_v57(b,a,true) then raise exception 'QA deadline not idempotent'; end if;
 if not exists(select 1 from public.profiles where id=c and is_active) then raise exception 'QA access closed too early'; end if;
 if not exists(select 1 from public.la_offboarding_events_v47 where bundle_id=b and event='access_closure_scheduled' and actor_id=a) then raise exception 'QA missing actual actor'; end if;
 -- Simulated lease is scoped to our synthetic row; never claim another customer's job.
 update public.la_offboarding_v47 set close_state='running',close_lease_token=lease,close_lease_until=now()+interval '5 minutes' where id=b;
 begin perform public.la_execute_offboarding_v57(b,lease);raise exception 'QA premature execution allowed';exception when others then if sqlerrm<>'closure_not_due' then raise;end if;end;
 perform public.la_notice_offboarding_v57(b,lease,'synthetic-not-sent');
 if not exists(select 1 from public.la_offboarding_v47 where id=b and close_due_at>=close_notice_mail_at+interval '24 hours' and close_state='pending') then raise exception 'QA notice interval missing'; end if;
 update public.la_offboarding_v47 set close_state='running',close_lease_token=lease,close_lease_until=now()+interval '5 minutes',close_due_at=now()-interval '1 second',close_notice_mail_at=now()-interval '25 hours',released_at=now()-interval '25 hours' where id=b;
 perform public.la_execute_offboarding_v57(b,lease);
 if not exists(select 1 from public.profiles where id=c and not is_active) then raise exception 'QA due access did not close'; end if;
 update public.la_offboarding_v47 set closure_mail_at=now() where id=b;
 if not public.la_finish_offboarding_v57(b,lease) then raise exception 'QA completion failed'; end if;
 if not exists(select 1 from public.la_system_notifications_v30 where entity_id=r and event_key='scheduled_closure_completed') then raise exception 'QA completion notice missing'; end if;
 if has_function_privilege('anon','public.la_schedule_offboarding_v57(uuid,uuid,boolean)','EXECUTE') or has_function_privilege('authenticated','public.la_schedule_offboarding_v57(uuid,uuid,boolean)','EXECUTE') or has_function_privilege('authenticated','public.la_claim_offboarding_v57()','EXECUTE') then raise exception 'QA service RPC exposed'; end if;
 if not has_function_privilege('authenticated','public.la_my_offboarding_status_v57()','EXECUTE') or has_function_privilege('anon','public.la_my_offboarding_status_v57()','EXECUTE') then raise exception 'QA customer status permissions'; end if;
end; $$;
select 'V57 scheduling, idempotency, notice-gated 24h deadline, deactivation, audit, notifications and permissions passed; synthetic changes rolled back; no emails sent' as verification;
rollback;
