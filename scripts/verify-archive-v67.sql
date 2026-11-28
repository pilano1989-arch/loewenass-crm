-- Synthetic records only; no SMTP call, no real customer access change, always rollback.
begin;
do $$
declare a uuid:=gen_random_uuid();c uuid:=gen_random_uuid();r uuid:=gen_random_uuid();b uuid:=gen_random_uuid();lease uuid:=gen_random_uuid();d timestamptz;due date:=((now() at time zone 'Europe/Berlin')::date+interval '1 year')::date;
begin
 insert into public.staff_access(email,full_name,role,is_active) values('qa-v67-'||a||'@example.invalid','Synthetic V67 Backoffice','backoffice',true);
 insert into auth.users(id,email,raw_user_meta_data) values(a,'qa-v67-'||a||'@example.invalid','{}'),(c,'qa-v67-'||c||'@example.invalid','{}');
 insert into public.la_deletion_requests_v17(id,customer_id,request_type,status,customer_name_snapshot,customer_email_snapshot,customer_confirmed_app_deletion,customer_confirmed_mandate_cancel,deletion_due_at)
 values(r,c,'app_only','approved','Synthetic V67 Customer','qa-v67-'||c||'@example.invalid',true,false,now()-interval '1 hour');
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

 insert into public.contracts(customer_id,category,provider,product_name) values(c,'QA','Synthetic','Rollback only');
 perform public.la_archive_request_clear_v67(c,1,'Synthetic protected external archive','QA only',true);
 if not exists(select 1 from public.la_deleted_customers_v61 where customer_id=c and state='checking' and confirmed_by=a and version=2) then raise exception 'QA explicit request missing'; end if;
 if has_function_privilege('anon','public.la_archive_request_clear_v67(uuid,integer,text,text,boolean)','EXECUTE') or has_function_privilege('authenticated','public.la_archive_finish_clear_v67(uuid,uuid)','EXECUTE') then raise exception 'QA privileged access'; end if;
 execute 'set local role service_role';
 select lease_token into lease from public.la_archive_claim_clear_v67(c);
 if lease is null then raise exception 'QA missing lease'; end if;
 if jsonb_array_length(public.la_archive_clear_files_v67(c,lease))<>0 then raise exception 'QA unexpected storage'; end if;
 update public.la_deleted_customers_v61 set state='clearing' where customer_id=c;
 if not public.la_archive_finish_clear_v67(c,lease) then raise exception 'QA missing completion'; end if;
 if exists(select 1 from public.contracts where customer_id=c) then raise exception 'QA contract remains'; end if;
 if not exists(select 1 from public.profiles where id=c and not is_active) then raise exception 'QA identity lost'; end if;
 if not exists(select 1 from public.la_deleted_customers_v61 where customer_id=c and state='minimal' and cleared_at is not null) then raise exception 'QA final state missing'; end if;
 if not exists(select 1 from public.la_operations_log_v35 where customer_id=c and event_type='archive_contents_cleared_v67') then raise exception 'QA audit missing'; end if;
end; $$;
reset role;
select 'V67 synthetic handover, explicit clear, retained identity, audit and privileges passed. All test changes rolled back; no SMTP or real customer deletion.' as verification;
rollback;
