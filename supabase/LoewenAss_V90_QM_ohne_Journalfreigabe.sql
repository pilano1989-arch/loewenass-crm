-- QM uses its own role-scoped API. Only administrators may open or write the full journal.
-- Existing journal passwords and historical records are preserved.
CREATE OR REPLACE FUNCTION private.la_add_quality_check_v90(p_record jsonb)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
 v_actor uuid := (select auth.uid());
 v_client uuid;
 v_parent uuid;
 v_existing uuid;
 v_checked date;
 v_key text;
 v_deviation boolean := false;
 v_applicable boolean := false;
 v_record jsonb;
 v_details text;
begin
 if v_actor is null or not (select private.is_staff()) then
  raise exception using errcode='42501', message='Keine Berechtigung fuer die Qualitaetssicherung.';
 end if;
 if p_record is null or jsonb_typeof(p_record)<>'object' or p_record->>'schema' is distinct from 'LA-QM-1'
  or coalesce(p_record->>'kind','') not in ('Stichprobe','Nachprüfung')
  or coalesce(p_record->>'clientId','') !~ '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$'
  or coalesce(p_record->>'checkedOn','') !~ '^\d{4}-\d{2}-\d{2}$'
  or char_length(trim(coalesce(p_record->>'reference',''))) not between 1 and 160
  or char_length(trim(coalesce(p_record->>'scope',''))) not between 1 and 500
  or char_length(trim(coalesce(p_record->>'evidence',''))) not between 1 and 1800
  or char_length(coalesce(p_record->>'action',''))>1200
  or char_length(coalesce(p_record->>'responsible',''))>120
  or coalesce(p_record->>'selection','') not in ('Fachlich ausgewählt','Anlassbezogen','Manuell aus einer Zufallsstichprobe übernommen','Nachprüfung')
  or jsonb_typeof(p_record->'criteria') is distinct from 'object' then
  raise exception using errcode='22023', message='Der QM-Pruefvermerk ist unvollstaendig oder ungueltig.';
 end if;
 v_client := (p_record->>'clientId')::uuid;
 v_checked := (p_record->>'checkedOn')::date;
 if to_char(v_checked,'YYYY-MM-DD')<>p_record->>'checkedOn' or v_checked>(now() at time zone 'Europe/Berlin')::date then
  raise exception using errcode='22023', message='Bitte ein gueltiges tatsaechliches Pruefdatum angeben.';
 end if;
 foreach v_key in array array['complete','traceable','accurate','versions','privacy'] loop
  if coalesce(p_record->'criteria'->>v_key,'') not in ('In Ordnung','Abweichung','Nicht zutreffend') then
   raise exception using errcode='22023', message='Bitte alle QM-Pruefkriterien bewerten.';
  end if;
  v_deviation := v_deviation or p_record->'criteria'->>v_key='Abweichung';
  v_applicable := v_applicable or p_record->'criteria'->>v_key<>'Nicht zutreffend';
 end loop;
 if not v_applicable or (v_deviation and (trim(coalesce(p_record->>'action',''))='' or trim(coalesce(p_record->>'responsible',''))='')) then
  raise exception using errcode='22023', message='Anwendbare Pruefkriterien sowie bei Abweichung Massnahme und Verantwortung angeben.';
 end if;
 if p_record->>'followUpOf' is not null then
  v_parent := (p_record->>'followUpOf')::uuid;
  if p_record->>'kind'<>'Nachprüfung' or not exists(select 1 from public.la_operations_log_v35 j
   where j.id=v_parent and j.event_category='compliance' and j.event_type='manual_entry' and j.event_label like 'QM · %') then
   raise exception using errcode='22023', message='Die Nachpruefung braucht einen vorhandenen QM-Pruefvermerk.';
  end if;
 elsif p_record->>'kind'<>'Stichprobe' then
  raise exception using errcode='22023', message='Die Nachpruefung braucht einen vorhandenen QM-Pruefvermerk.';
 end if;
 -- Preserve only the established QM document fields. Actor and result are server-owned.
 v_record := jsonb_build_object('schema','LA-QM-1','clientId',v_client,'checkedOn',v_checked,
  'kind',p_record->>'kind','reference',trim(p_record->>'reference'),'scope',trim(p_record->>'scope'),
  'selection',p_record->>'selection','criteria',jsonb_build_object(
   'complete',p_record->'criteria'->>'complete','traceable',p_record->'criteria'->>'traceable',
   'accurate',p_record->'criteria'->>'accurate','versions',p_record->'criteria'->>'versions','privacy',p_record->'criteria'->>'privacy'),
  'evidence',trim(p_record->>'evidence'),'action',trim(coalesce(p_record->>'action','')),
  'responsible',trim(coalesce(p_record->>'responsible','')),'followUpOf',v_parent,
  'sourceEvent',p_record->'sourceEvent','result',case when v_deviation then 'Abweichung festgestellt' else 'Ohne Feststellung' end);
 v_details := v_record::text;
 if char_length(v_details)>5000 then
  raise exception using errcode='22023', message='Der QM-Pruefvermerk ist zu lang. Bitte kuerzen.';
 end if;
 -- Retry of the same draft cannot create a second immutable proof.
 perform pg_advisory_xact_lock(hashtextextended(v_actor::text||':'||v_client::text,90));
 select j.id into v_existing from public.la_operations_log_v35 j
 where j.actor_id=v_actor and j.event_category='compliance' and j.event_type='manual_entry'
  and j.event_label like 'QM · %' and
  (j.details like '%"clientId": "'||v_client::text||'"%' or j.details like '%"clientId":"'||v_client::text||'"%')
 limit 1;
 if v_existing is not null then return v_existing; end if;
 return private.la_v35_write_event('compliance','manual_entry','QM · '||(v_record->>'kind')||' · '||(v_record->>'reference'),
  v_actor,null,'manual',null,'{}',v_details);
end;
$function$;

CREATE OR REPLACE FUNCTION private.la_get_quality_checks_v90(p_limit integer DEFAULT 100, p_offset integer DEFAULT 0)
 RETURNS TABLE(id uuid, occurred_at timestamp with time zone, event_category text, event_type text, event_label text, actor_id uuid, actor_name text, actor_email text, actor_role text, customer_id uuid, subject_type text, subject_id text, changed_fields text[], details text, total_count bigint)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
 if (select auth.uid()) is null or not (select private.is_staff()) then
  raise exception using errcode='42501', message='Keine Berechtigung fuer die Qualitaetssicherung.';
 end if;
 return query select j.id,j.occurred_at,j.event_category,j.event_type,j.event_label,
  j.actor_id,j.actor_name,j.actor_email,j.actor_role,j.customer_id,j.subject_type,j.subject_id,
  j.changed_fields,j.details,count(*) over()
 from public.la_operations_log_v35 j
 where j.event_category='compliance' and j.event_type='manual_entry' and j.event_label like 'QM · %'
 order by j.occurred_at desc,j.id desc
 limit least(greatest(coalesce(p_limit,100),1),1000) offset greatest(coalesce(p_offset,0),0);
end;
$function$;

CREATE OR REPLACE FUNCTION public.la_add_operations_log_entry_v35(p_password text, p_category text, p_title text, p_details text DEFAULT NULL::text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_category text := lower(trim(coalesce(p_category, '')));
  v_title text := trim(coalesce(p_title, ''));
begin

 if (select auth.uid()) is null or not exists(select 1 from public.profiles p where p.id=(select auth.uid()) and p.is_active and p.role='admin') then
  raise exception using errcode='42501',message='Das Betriebstagebuch ist nur fuer aktive Administratoren zugaenglich.';
 end if;
  if not public.la_verify_operations_log_password_v35(p_password) then
    raise exception using errcode = '42501', message = 'Das Passwort ist nicht korrekt.';
  end if;
  if v_category not in ('betrieb', 'kundenservice', 'compliance', 'technik', 'sonstiges') then
    raise exception using errcode = '22023', message = 'Ungueltiger Bereich.';
  end if;
  if char_length(v_title) < 3 or char_length(v_title) > 240 then
    raise exception using errcode = '22023', message = 'Die Ueberschrift muss 3 bis 240 Zeichen enthalten.';
  end if;
  if p_details is not null and char_length(trim(p_details)) > 5000 then
    raise exception using errcode = '22023', message = 'Die Beschreibung ist zu lang.';
  end if;

  return private.la_v35_write_event(
    v_category,
    'manual_entry',
    v_title,
    (select auth.uid()),
    null,
    'manual',
    null,
    '{}',
    p_details
  );
end;
$function$;

CREATE OR REPLACE FUNCTION public.la_add_quality_check_v90(p_record jsonb)
 RETURNS uuid
 LANGUAGE sql
 SET search_path TO ''
AS $function$
 select private.la_add_quality_check_v90(p_record);
$function$;

CREATE OR REPLACE FUNCTION public.la_get_operations_log_v35(p_password text, p_limit integer DEFAULT 100, p_offset integer DEFAULT 0)
 RETURNS TABLE(id uuid, occurred_at timestamp with time zone, event_category text, event_type text, event_label text, actor_id uuid, actor_name text, actor_email text, actor_role text, customer_id uuid, subject_type text, subject_id text, changed_fields text[], details text, total_count bigint)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin

 if (select auth.uid()) is null or not exists(select 1 from public.profiles p where p.id=(select auth.uid()) and p.is_active and p.role='admin') then
  raise exception using errcode='42501',message='Das Betriebstagebuch ist nur fuer aktive Administratoren zugaenglich.';
 end if;
  if not public.la_verify_operations_log_password_v35(p_password) then
    raise exception using errcode = '42501', message = 'Das Passwort ist nicht korrekt.';
  end if;

  return query
  select
    journal.id,
    journal.occurred_at,
    journal.event_category,
    journal.event_type,
    journal.event_label,
    journal.actor_id,
    journal.actor_name,
    journal.actor_email,
    journal.actor_role,
    journal.customer_id,
    journal.subject_type,
    journal.subject_id,
    journal.changed_fields,
    journal.details,
    count(*) over() as total_count
  from public.la_operations_log_v35 journal
  order by journal.occurred_at desc
  limit least(greatest(coalesce(p_limit, 100), 1), 1000)
  offset greatest(coalesce(p_offset, 0), 0);
end;
$function$;

CREATE OR REPLACE FUNCTION public.la_get_quality_checks_v90(p_limit integer DEFAULT 100, p_offset integer DEFAULT 0)
 RETURNS TABLE(id uuid, occurred_at timestamp with time zone, event_category text, event_type text, event_label text, actor_id uuid, actor_name text, actor_email text, actor_role text, customer_id uuid, subject_type text, subject_id text, changed_fields text[], details text, total_count bigint)
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
 select * from private.la_get_quality_checks_v90(p_limit,p_offset);
$function$;

REVOKE ALL ON FUNCTION public.la_get_quality_checks_v90(integer,integer), public.la_add_quality_check_v90(jsonb), private.la_get_quality_checks_v90(integer,integer), private.la_add_quality_check_v90(jsonb) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.la_get_quality_checks_v90(integer,integer),public.la_add_quality_check_v90(jsonb),private.la_get_quality_checks_v90(integer,integer),private.la_add_quality_check_v90(jsonb) TO authenticated;
