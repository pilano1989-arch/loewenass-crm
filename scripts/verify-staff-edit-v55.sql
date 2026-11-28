-- Synthetic verification only; every data change is rolled back.
begin;
do $$
declare a uuid:=gen_random_uuid(); t uuid:=gen_random_uuid(); c uuid:=gen_random_uuid(); op uuid:=gen_random_uuid();
 ae text; olde text; newe text; expected jsonb; desired jsonb; result jsonb;
begin
 ae:='qa-v55-admin-'||a||'@example.invalid';olde:='qa-v55-staff-'||t||'@example.invalid';newe:='qa-v55-new-'||t||'@example.invalid';
 insert into public.staff_access(email,full_name,role,is_active,is_customer_advisor) values(ae,'Synthetic V55 Admin','admin',true,false),(olde,'Synthetic V55 Advisor','advisor',true,true);
 insert into auth.users(id,email,raw_user_meta_data) values(a,ae,'{}'),(t,olde,'{}'),(c,'qa-v55-customer-'||c||'@example.invalid','{}');
 insert into public.la_customer_advisors_v28(customer_id,advisor_email,updated_by) values(c,olde,a);
 insert into auth.sessions(id,user_id) values(gen_random_uuid(),t);
 select private.la_staff_snapshot_v55(s) into expected from public.staff_access s where email=olde;
 desired:=expected||jsonb_build_object('email',newe,'full_name','Synthetic V55 Updated','mobile','+49 000');
 result:=public.la_prepare_staff_edit_v55(a,op,olde,expected,desired);
 if result->>'status'<>'pending' then raise exception 'QA prepare failed'; end if;
 if not exists(select 1 from public.staff_access where email=olde) then raise exception 'QA premature mutation'; end if;
 begin
  update auth.users set email='qa-v55-forged-'||t||'@example.invalid' where id=t;
  raise exception 'QA unauthorized address accepted';
 exception when others then
  if sqlerrm<>'staff_email_change_requires_management' then raise; end if;
 end;
 update auth.users set email=newe where id=t;
 if not exists(select 1 from public.profiles where id=t and email=newe and role='advisor' and is_active and full_name='Synthetic V55 Updated' and phone='+49 000') then raise exception 'QA profile mismatch'; end if;
 if not exists(select 1 from public.la_customer_advisors_v28 where customer_id=c and advisor_email=newe) then raise exception 'QA assignment lost'; end if;
 if exists(select 1 from auth.sessions where user_id=t) then raise exception 'QA session retained'; end if;
 if not exists(select 1 from public.la_operations_log_v35 where event_type='staff_account_updated_v55' and actor_id=a and subject_id=t::text) then raise exception 'QA audit missing'; end if;
 result:=public.la_prepare_staff_edit_v55(a,op,olde,expected,desired);
 if result->>'status'<>'completed' then raise exception 'QA idempotency failed'; end if;
 select private.la_staff_snapshot_v55(s) into expected from public.staff_access s where email=newe;
 desired:=expected||jsonb_build_object('role','backoffice','is_active',false);
 result:=public.la_prepare_staff_edit_v55(a,gen_random_uuid(),newe,expected,desired);
 if result->>'status'<>'completed' or not exists(select 1 from public.profiles where id=t and role='backoffice' and not is_active) then raise exception 'QA role/access update failed'; end if;
 if has_function_privilege('authenticated','public.la_prepare_staff_edit_v55(uuid,uuid,text,jsonb,jsonb)','EXECUTE') or has_function_privilege('anon','public.la_staff_edit_status_v55(uuid,uuid)','EXECUTE') then raise exception 'QA browser privilege leak'; end if;
 if not has_function_privilege('service_role','public.la_prepare_staff_edit_v55(uuid,uuid,text,jsonb,jsonb)','EXECUTE') then raise exception 'QA backend grant missing'; end if;
end; $$;
select 'V55 synthetic staff edit, email transaction, identity, assignment, journal, sessions, role/status, idempotency and grants passed; changes rolled back' as verification;
rollback;
