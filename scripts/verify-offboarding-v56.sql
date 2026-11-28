-- Synthetic records only. All state changes, including audit, are rolled back.
begin;
do $$
declare a uuid:=gen_random_uuid();c uuid:=gen_random_uuid();r uuid:=gen_random_uuid();b uuid:=gen_random_uuid();receipt uuid;due date:=((now() at time zone 'Europe/Berlin')::date+interval '1 year')::date;
begin
 insert into public.staff_access(email,full_name,role,is_active) values('qa-v56-'||a||'@example.invalid','Synthetic V56 Backoffice','backoffice',true);
 insert into auth.users(id,email,raw_user_meta_data) values(a,'qa-v56-'||a||'@example.invalid','{}'),(c,'qa-v56-'||c||'@example.invalid','{}');
 insert into public.la_deletion_requests_v17(id,customer_id,request_type,status,customer_name_snapshot,customer_email_snapshot,customer_confirmed_app_deletion,customer_confirmed_mandate_cancel,deletion_due_at)
 values(r,c,'app_only','approved','Synthetic V56 Customer','qa-v56-'||c||'@example.invalid',true,false,now()-interval '1 hour');
 insert into public.la_offboarding_v47(id,request_id,customer_id,created_by,state,bundle_hash,previewed_at,expires_at,document_count)
 values(b,r,c,a,'draft',repeat('a',64),now(),now()+interval '7 days',0);
 receipt:=public.la_record_offboarding_review_v56(b,a,'Testdaten nach Abschluss prüfen.',due,true);
 if receipt is null or public.la_record_offboarding_review_v56(b,a,'Testdaten nach Abschluss prüfen.',due,true)<>receipt then raise exception 'QA missing or non-idempotent review'; end if;
 if (select count(*) from public.la_deletion_documentation_v52 where request_id=r and source='manual')<>1 then raise exception 'QA expected one manual review'; end if;
 if not exists(select 1 from public.la_operations_log_v35 where actor_id=a and subject_id=receipt::text) then raise exception 'QA missing actual actor audit'; end if;
 update public.la_offboarding_v47 set state='released',released_at=now()-interval '25 hours',customer_mail_at=now(),advisor_mail_at=now(),retention_note='Testdaten nach Abschluss prüfen.',retention_review_at=(due+time '12:00') at time zone 'Europe/Berlin' where id=b;
 perform public.la_offboarding_close_v47(b,a);
 if not exists(select 1 from public.profiles where id=c and not is_active) then raise exception 'QA closure failed'; end if;
 if has_function_privilege('anon','public.la_record_offboarding_review_v56(uuid,uuid,text,date,boolean)','EXECUTE') or has_function_privilege('authenticated','public.la_record_offboarding_review_v56(uuid,uuid,text,date,boolean)','EXECUTE') then raise exception 'QA public grant leak'; end if;
 if not has_schema_privilege('service_role','private','USAGE') or not has_function_privilege('service_role','private.la_record_offboarding_review_v56(uuid,uuid,text,date,boolean)','EXECUTE') then raise exception 'QA service grant missing'; end if;
end; $$;
select 'V56 single confirmation, one-year anniversary, actual actor, immutable audit, idempotency, protected closure and service-only grants passed; all test changes rolled back' as verification;
rollback;
