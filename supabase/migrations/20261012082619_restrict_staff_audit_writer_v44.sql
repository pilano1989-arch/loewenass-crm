-- Applied migration version: 20261012082619 (Supabase migration history).
-- Only the trusted Worker may attribute audit events to a staff member.
-- Remove direct client grants as well as the implicit PUBLIC grant.
revoke all on function public.la_record_staff_action_v35(uuid, text, text, text, text, uuid, text[], text)
  from public, anon, authenticated;
grant execute on function public.la_record_staff_action_v35(uuid, text, text, text, text, uuid, text[], text)
  to service_role;

-- Fail the migration if inherited grants leave either client role able to call it.
do $$
begin
  if has_function_privilege('anon', 'public.la_record_staff_action_v35(uuid,text,text,text,text,uuid,text[],text)', 'EXECUTE')
     or has_function_privilege('authenticated', 'public.la_record_staff_action_v35(uuid,text,text,text,text,uuid,text[],text)', 'EXECUTE')
     or not has_function_privilege('service_role', 'public.la_record_staff_action_v35(uuid,text,text,text,text,uuid,text[],text)', 'EXECUTE') then
    raise exception 'LA44_AUDIT_WRITER_PRIVILEGES';
  end if;
end;
$$;
