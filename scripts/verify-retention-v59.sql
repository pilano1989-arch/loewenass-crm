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
 perform set_config('request.jwt.claim.sub',a::text,true);
 perform set_config('request.jwt.claims',jsonb_build_object('sub',a,'role','authenticated')::text,true);
 perform public.la_retention_manage_v59('create',lease,gen_random_uuid(),0,jsonb_build_object('requestId',r,'category','Synthetic retention scope','legalBasis','Synthetic legal basis, no customer data','locations','Synthetic server and copies','kind','delete','retainUntil',((now() at time zone 'Europe/Berlin')::date-1)::text,'dueOn',((now() at time zone 'Europe/Berlin')::date)::text,'ownerId',a,'note','Synthetic planning evidence only'));
 perform public.la_retention_manage_v59('archive',lease,gen_random_uuid(),2,jsonb_build_object('confirmed',true,'archiveRef','QA / no real archive','note','Synthetic archive acknowledgement only'));
 perform public.la_retention_manage_v59('complete',lease,gen_random_uuid(),3,jsonb_build_object('dataDeleted',true,'documentsDeleted',true,'note','Synthetic deletion attestation only'));
 if not exists(select 1 from public.la_retention_tasks_v59 where id=lease and completed_by=a and completed_name='Synthetic V57 Backoffice' and state='completed') then raise exception 'QA completion actor missing'; end if;
 if not exists(select 1 from public.la_retention_history_v59 where task_id=lease and action='complete' and actor_id=a) then raise exception 'QA immutable history missing'; end if;
 if not exists(select 1 from public.la_operations_log_v35 where subject_id=lease::text and event_type='retention_complete_v59') then raise exception 'QA operations log missing'; end if;
 if has_function_privilege('anon','public.la_retention_manage_v59(text,uuid,uuid,integer,jsonb)','EXECUTE') or has_function_privilege('authenticated','public.la_retention_claim_v59()','EXECUTE') or has_table_privilege('authenticated','public.la_retention_tasks_v59','UPDATE') then raise exception 'QA unsafe permission'; end if;
 if not exists(select 1 from public.la_retention_settings_v59 where mail_to='backoffice@loewenass.de') then raise exception 'QA recipient mismatch'; end if;
end; $$;
select 'V59 synthetic planning, archive, personal completion, audit and permissions passed; all synthetic data rolled back; no emails sent' as verification;
rollback;
