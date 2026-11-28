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

 update public.la_deleted_customers_v61 set state='ready',zip_hash=repeat('b',64),prepared_at=now() where customer_id=c;
 perform private.la_v35_write_event('deletion','archive_package_download_v62','Synthetic download',a,c,'customer_archive','QA','{}',null);
 perform set_config('request.jwt.claim.sub',a::text,true);
 perform set_config('request.jwt.claims',jsonb_build_object('sub',a,'role','authenticated')::text,true);
 perform public.la_archive_save_v62(c,1,'Synthetic external archive','QA only',true,'');
 if not exists(select 1 from public.la_deleted_customers_v61 where customer_id=c and confirmed_by=a and version=2 and not deletion_enabled) then raise exception 'QA acknowledgement missing'; end if;
 if not exists(select 1 from public.la_operations_log_v35 where customer_id=c and event_type='archive_handover_saved_v62') then raise exception 'QA audit missing'; end if;
 if has_function_privilege('anon','public.la_archive_save_v62(uuid,integer,text,text,boolean,text)','EXECUTE') or has_function_privilege('authenticated','public.la_archive_claim_v62(text)','EXECUTE') then raise exception 'QA privileged access'; end if;
 if to_regprocedure('public.la_archive_finalize_v62(uuid,uuid)') is not null then raise exception 'QA unwanted purge API'; end if;
end; $$;
select 'V62 synthetic archive save, handover receipt, immutable audit and privileges passed. Rolled back; no mails or real customer changes.' as verification;
rollback;
