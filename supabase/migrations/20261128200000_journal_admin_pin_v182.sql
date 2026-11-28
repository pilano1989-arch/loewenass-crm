-- V182 · Betriebstagebuch mit persönlicher Admin-CRM-PIN statt festem Journalpasswort.
-- Zugang bleibt ausschließlich aktiven Administratoren vorbehalten. Zusätzlich gilt:
--  * gültige, mit der persönlichen PIN entsperrte CRM-Sitzung (la_crm_session_open_v132),
--  * erneute Eingabe der persönlichen PIN (bcrypt-Vergleich gegen la_crm_pin_v80),
--  * gemeinsame Fehlversuchssperre mit der CRM-PIN: 5 Fehlversuche → 15 Minuten gesperrt.
-- Falsche PINs lösen bewusst keine Exception aus, damit der Fehlversuchszähler
-- nicht durch einen Rollback zurückgesetzt wird. Die Funktionssignaturen bleiben gleich.

create or replace function private.la_journal_pin_ok_v182(p_pin text)
returns boolean
language plpgsql
volatile
security definer
set search_path to ''
as $function$
declare
 v_uid uuid:=(select auth.uid());
 v_pin private.la_crm_pin_v80%rowtype;
 v_now timestamptz:=clock_timestamp();
 v_failed integer;
begin
 if v_uid is null or not exists(select 1 from public.profiles p where p.id=v_uid and p.is_active and p.role='admin') then
  raise exception using errcode='42501',message='Das Betriebstagebuch ist nur fuer aktive Administratoren zugaenglich.';
 end if;
 if not private.la_crm_session_open_v132() then
  raise exception using errcode='42501',message='Bitte das CRM zuerst mit der persoenlichen PIN entsperren.';
 end if;
 select * into v_pin from private.la_crm_pin_v80 where user_id=v_uid for update;
 if not found or v_pin.pin_hash is null then return false;end if;
 if v_pin.blocked_until>v_now then return false;end if;
 if p_pin is null or p_pin !~ '^[0-9]{4}$' then return false;end if;
 if extensions.crypt(p_pin,v_pin.pin_hash)=v_pin.pin_hash then
  update private.la_crm_pin_v80 set failed_attempts=0,blocked_until=null where user_id=v_uid;
  return true;
 end if;
 v_failed:=case when v_pin.blocked_until is not null then 1 else least(5,v_pin.failed_attempts+1) end;
 update private.la_crm_pin_v80
  set failed_attempts=v_failed,
      blocked_until=case when v_failed>=5 then v_now+interval '15 minutes' else null end
  where user_id=v_uid;
 if v_failed>=5 then
  perform private.la_v35_write_event('account','crm_pin_rate_limited','Persönliche CRM-PIN nach Fehlversuchen vorübergehend gesperrt',v_uid,null,'staff_access',v_uid::text,'{}',null);
 end if;
 return false;
end;
$function$;

revoke all on function private.la_journal_pin_ok_v182(text) from public,anon,authenticated;

-- Entsperren: p_password enthält jetzt die vierstellige persönliche CRM-PIN.
create or replace function public.la_verify_operations_log_password_v35(p_password text)
returns boolean
language plpgsql
volatile
security definer
set search_path to ''
as $function$
begin
 return private.la_journal_pin_ok_v182(p_password);
end;
$function$;

create or replace function public.la_get_operations_log_v35(p_password text, p_limit integer default 100, p_offset integer default 0)
returns table(id uuid, occurred_at timestamp with time zone, event_category text, event_type text, event_label text, actor_id uuid, actor_name text, actor_email text, actor_role text, customer_id uuid, subject_type text, subject_id text, changed_fields text[], details text, total_count bigint)
language plpgsql
volatile
security definer
set search_path to ''
as $function$
begin
 -- Falsche PIN: keine Zeilen und kein Rollback des Fehlversuchszählers.
 if not private.la_journal_pin_ok_v182(p_password) then return;end if;
 return query
 select journal.id,journal.occurred_at,journal.event_category,journal.event_type,journal.event_label,
        journal.actor_id,journal.actor_name,journal.actor_email,journal.actor_role,journal.customer_id,
        journal.subject_type,journal.subject_id,journal.changed_fields,journal.details,
        count(*) over() as total_count
 from public.la_operations_log_v35 journal
 order by journal.occurred_at desc
 limit least(greatest(coalesce(p_limit,100),1),1000)
 offset greatest(coalesce(p_offset,0),0);
end;
$function$;

create or replace function public.la_add_operations_log_entry_v35(p_password text, p_category text, p_title text, p_details text default null)
returns uuid
language plpgsql
security definer
set search_path to ''
as $function$
declare
 v_category text:=lower(trim(coalesce(p_category,'')));
 v_title text:=trim(coalesce(p_title,''));
begin
 -- Eingaben zuerst prüfen; eine falsche PIN liefert null ohne Rollback des Zählers.
 if v_category not in ('betrieb','kundenservice','compliance','technik','sonstiges') then
  raise exception using errcode='22023',message='Ungueltiger Bereich.';
 end if;
 if char_length(v_title)<3 or char_length(v_title)>240 then
  raise exception using errcode='22023',message='Die Ueberschrift muss 3 bis 240 Zeichen enthalten.';
 end if;
 if p_details is not null and char_length(trim(p_details))>5000 then
  raise exception using errcode='22023',message='Die Beschreibung ist zu lang.';
 end if;
 if not private.la_journal_pin_ok_v182(p_password) then return null;end if;
 return private.la_v35_write_event(v_category,'manual_entry',v_title,(select auth.uid()),null,'manual',null,'{}',p_details);
end;
$function$;

revoke all on function public.la_verify_operations_log_password_v35(text) from public,anon;
revoke all on function public.la_get_operations_log_v35(text,integer,integer) from public,anon;
revoke all on function public.la_add_operations_log_entry_v35(text,text,text,text) from public,anon;
grant execute on function public.la_verify_operations_log_password_v35(text) to authenticated;
grant execute on function public.la_get_operations_log_v35(text,integer,integer) to authenticated;
grant execute on function public.la_add_operations_log_entry_v35(text,text,text,text) to authenticated;
