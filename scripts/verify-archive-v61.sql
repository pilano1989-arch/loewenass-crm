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
 update public.la_offboarding_v47 set released_at=now()-interval '25 hours' where id=b;
 perform public.la_offboarding_close_v47(b,a);
 if not exists(select 1 from public.la_deleted_customers_v61 where customer_id=c and request_id=r and review_due_on=((archived_at at time zone 'Europe/Berlin')::date+interval '1 year')::date) then raise exception 'QA archive missing'; end if;
 if exists(select 1 from public.la_customer_advisors_v28 where customer_id=c) or exists(select 1 from public.profiles where id=c and (advisor_id is not null or archived_at is null or is_active)) then raise exception 'QA archive access still open'; end if;
 begin update public.profiles set is_active=true where id=c;raise exception 'QA reactivation allowed';exception when others then if sqlerrm<>'customer_archived' then raise;end if;end;
 perform set_config('request.jwt.claim.sub',c::text,true);
 if private.la_can_access_chat_customer_v30(c) then raise exception 'QA archived customer has chat access'; end if;
 if has_function_privilege('authenticated','private.la_archive_customer_v61(uuid,uuid)','EXECUTE') or has_table_privilege('authenticated','public.la_deleted_customers_v61','UPDATE') or has_table_privilege('anon','public.la_deleted_customers_v61','SELECT') then raise exception 'QA archive permissions'; end if;
 if not exists(select 1 from public.la_operations_log_v35 where event_type='customer_archived_v61' and customer_id=c) then raise exception 'QA archive journal missing'; end if;
end; $$;
select 'V61 archive, advisor detachment, access lock, reactivation guard and journal passed. Synthetic data rolled back; no emails sent.' as verification;
rollback;
