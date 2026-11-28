-- Customer-message handoff: one confirmed task per message; no blind retries.
CREATE TABLE private.la_asana_transfers_v113 (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),message_id uuid NOT NULL UNIQUE REFERENCES public.la_chat_messages_v30(id) ON DELETE CASCADE,
 customer_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,owner_profile_id uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
 area text NOT NULL,project_gid text NOT NULL,section_gid text,creator_gid text NOT NULL,
 attempt_id uuid NOT NULL UNIQUE,state text NOT NULL CHECK(state IN('sending','uncertain','linked')),
 task_gid text UNIQUE CHECK(task_gid ~ '^[0-9]{1,30}$'),title text NOT NULL,
 created_by uuid NOT NULL,updated_by uuid NOT NULL,created_at timestamptz NOT NULL DEFAULT now(),updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX la_asana_transfers_customer_v113 ON private.la_asana_transfers_v113(customer_id);
-- Technical deduplication, deliberately excluded from business auto-journaling.
CREATE TABLE private.la_asana_edits_v113 (
 id uuid PRIMARY KEY,task_gid text NOT NULL,actor_id uuid NOT NULL,patch_hash text NOT NULL,
 fields text[] NOT NULL,state text NOT NULL CHECK(state IN('sending','confirmed','uncertain')),
 created_at timestamptz NOT NULL DEFAULT now(),finished_at timestamptz
);
ALTER TABLE private.la_asana_transfers_v113 ENABLE ROW LEVEL SECURITY;
ALTER TABLE private.la_asana_edits_v113 ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON private.la_asana_transfers_v113,private.la_asana_edits_v113 FROM PUBLIC,anon,authenticated,service_role;

CREATE FUNCTION private.la_asana_work_v113(p_action text,p_actor uuid,p_session uuid,p_data jsonb DEFAULT '{}') RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE ctx jsonb;r text;mid uuid;msg public.la_chat_messages_v30%rowtype;customer public.profiles%rowtype;
 t private.la_asana_transfers_v113%rowtype;e private.la_asana_edits_v113%rowtype;pr private.la_asana_projects_v111%rowtype;
 owner_id uuid;attempt uuid;edit_id uuid;fields_value text[];is_new boolean:=false;result jsonb;
BEGIN
 ctx:=private.la_asana_backend_v111('context',p_actor,p_session,'{}');r:=ctx->>'role';
 IF p_action NOT IN('source','reserve','finish','uncertain','link','links','edit_reserve','edit_finish') OR jsonb_typeof(p_data) IS DISTINCT FROM 'object' OR octet_length(p_data::text)>12000 THEN RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Ungültige Asana-Anfrage.';END IF;
 IF p_action='links' THEN
  IF jsonb_typeof(p_data->'task_gids') IS DISTINCT FROM 'array' OR jsonb_array_length(p_data->'task_gids')>20 THEN RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Ungültige Aufgabenauswahl.';END IF;
  SELECT coalesce(jsonb_agg(to_jsonb(x)),'[]') INTO result FROM private.la_asana_transfers_v113 x JOIN public.profiles p ON p.id=x.customer_id
  WHERE x.task_gid IN(SELECT jsonb_array_elements_text(p_data->'task_gids')) AND x.state='linked' AND p.role='customer' AND p.is_active AND p.archived_at IS NULL AND private.la_person_access_v93(p.id)
  AND (r IN('admin','backoffice') OR x.owner_profile_id=p_actor OR EXISTS(SELECT 1 FROM public.la_customer_advisors_v28 a JOIN public.profiles ap ON lower(ap.email)=lower(a.advisor_email) WHERE a.customer_id=x.customer_id AND ap.id=p_actor));
  RETURN result;
 END IF;
 IF p_action IN('link','edit_reserve','edit_finish') THEN
  IF coalesce(p_data->>'task_gid','') !~ '^[0-9]{1,30}$' THEN RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Ungültige Asana-Aufgabe.';END IF;
  SELECT * INTO t FROM private.la_asana_transfers_v113 WHERE task_gid=p_data->>'task_gid';
  IF t.id IS NOT NULL AND (NOT private.la_person_access_v93(t.customer_id) OR NOT EXISTS(SELECT 1 FROM public.profiles p WHERE p.id=t.customer_id AND p.role='customer' AND p.is_active AND p.archived_at IS NULL)
   OR (r='advisor' AND t.owner_profile_id IS DISTINCT FROM p_actor AND NOT EXISTS(SELECT 1 FROM public.la_customer_advisors_v28 a JOIN public.profiles p ON lower(p.email)=lower(a.advisor_email) WHERE a.customer_id=t.customer_id AND p.id=p_actor))) THEN RAISE EXCEPTION USING ERRCODE='42501',MESSAGE='Kein Zugriff auf das zugehörige Kundenanliegen.';END IF;
  IF p_action='link' THEN RETURN CASE WHEN t.id IS NULL THEN 'null'::jsonb ELSE to_jsonb(t)||jsonb_build_object('can_edit',private.la_person_access_v93(t.customer_id,true)) END;END IF;
  IF t.id IS NOT NULL AND NOT private.la_person_access_v93(t.customer_id,true) THEN RAISE EXCEPTION USING ERRCODE='42501',MESSAGE='Nur Lesezugriff auf das zugehörige Kundenanliegen.';END IF;
  edit_id:=(p_data->>'operation_id')::uuid;
  IF edit_id IS NULL THEN RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Bearbeitungsschlüssel fehlt.';END IF;
  PERFORM pg_advisory_xact_lock(hashtext('la_asana_edit_v113'),hashtext(edit_id::text));
  SELECT * INTO e FROM private.la_asana_edits_v113 WHERE id=edit_id FOR UPDATE;
  IF p_action='edit_reserve' THEN
   IF (p_data->>'config_revision')::bigint IS DISTINCT FROM (ctx->>'revision')::bigint THEN RAISE EXCEPTION USING ERRCODE='40001',MESSAGE='Asana-Freigabe geändert. Bitte erneut laden.';END IF;
   SELECT array_agg(x ORDER BY x) INTO fields_value FROM jsonb_array_elements_text(p_data->'fields') x;
   IF coalesce(array_length(fields_value,1),0) NOT BETWEEN 1 AND 4 OR NOT fields_value<@ARRAY['name','notes','due_on','completed'] OR coalesce(p_data->>'patch_hash','') !~ '^[a-f0-9]{64}$' THEN RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Unzulässige Aufgabenänderung.';END IF;
   IF e.id IS NULL THEN
    INSERT INTO private.la_asana_edits_v113(id,task_gid,actor_id,patch_hash,fields,state) VALUES(edit_id,p_data->>'task_gid',p_actor,p_data->>'patch_hash',fields_value,'sending') RETURNING * INTO e;is_new:=true;
   ELSIF e.actor_id<>p_actor OR e.task_gid<>p_data->>'task_gid' OR e.patch_hash<>p_data->>'patch_hash' THEN RAISE EXCEPTION USING ERRCODE='40001',MESSAGE='Bearbeitungsschlüssel bereits anderweitig verwendet.';END IF;
   RETURN to_jsonb(e)||jsonb_build_object('send',is_new);
  END IF;
  IF e.id IS NULL OR e.actor_id<>p_actor OR e.task_gid<>p_data->>'task_gid' OR coalesce(p_data->>'state','') NOT IN('confirmed','uncertain') THEN RAISE EXCEPTION USING ERRCODE='42501',MESSAGE='Keine passende laufende Bearbeitung.';END IF;
  IF e.state='sending' THEN
   UPDATE private.la_asana_edits_v113 SET state=p_data->>'state',finished_at=now() WHERE id=e.id RETURNING * INTO e;
   PERFORM private.la_v35_write_event('customer_data',CASE WHEN e.state='confirmed' THEN 'asana_task_updated' ELSE 'asana_update_uncertain' END,
    CASE WHEN e.state='confirmed' THEN 'Asana-Aufgabe aus dem CRM geändert' ELSE 'Asana-Änderung noch nicht bestätigt' END,p_actor,t.customer_id,'asana_task',e.task_gid,e.fields,NULL);
  END IF;
  RETURN to_jsonb(e);
 END IF;
 mid:=nullif(p_data->>'message_id','')::uuid;
 SELECT * INTO msg FROM public.la_chat_messages_v30 WHERE id=mid AND sender_role='customer';
 SELECT * INTO customer FROM public.profiles WHERE id=msg.customer_id AND role='customer' AND is_active AND archived_at IS NULL;
 IF msg.id IS NULL OR customer.id IS NULL OR NOT private.la_person_access_v93(customer.id) THEN RAISE EXCEPTION USING ERRCODE='42501',MESSAGE='Kein Zugriff auf diese Kundennachricht.';END IF;
 SELECT p.id INTO owner_id FROM public.la_customer_advisors_v28 a JOIN public.profiles p ON lower(p.email)=lower(a.advisor_email)
 JOIN public.staff_access s ON lower(s.email)=lower(p.email) AND s.role=p.role AND s.is_active
 WHERE a.customer_id=customer.id AND p.is_active AND p.archived_at IS NULL AND p.role IN('admin','advisor') LIMIT 1;
 IF p_action='source' THEN
  SELECT * INTO t FROM private.la_asana_transfers_v113 WHERE message_id=mid;
  RETURN jsonb_build_object('message_id',mid,'customer_id',customer.id,'customer_name',coalesce(nullif(customer.full_name,''),customer.email),'body',msg.body,'created_at',msg.created_at,'owner_profile_id',owner_id,'can_edit',private.la_person_access_v93(customer.id,true),'transfer',CASE WHEN t.id IS NOT NULL THEN to_jsonb(t) END);
 END IF;
 IF NOT private.la_person_access_v93(customer.id,true) THEN RAISE EXCEPTION USING ERRCODE='42501',MESSAGE='Nur Lesezugriff auf das Kundenanliegen.';END IF;
 PERFORM pg_advisory_xact_lock(hashtext('la_asana_transfer_v113'),hashtext(mid::text));
 SELECT * INTO t FROM private.la_asana_transfers_v113 WHERE message_id=mid FOR UPDATE;
 IF p_action='reserve' THEN
  IF r='advisor' AND jsonb_array_length(ctx->'members')=0 THEN RAISE EXCEPTION USING ERRCODE='42501',MESSAGE='Asana-Konto noch nicht freigegeben.';END IF;
  IF t.id IS NOT NULL THEN RETURN to_jsonb(t)||jsonb_build_object('send',false);END IF;
  SELECT * INTO pr FROM private.la_asana_projects_v111 WHERE area=p_data->>'area' AND active;
  IF (p_data->>'config_revision')::bigint IS DISTINCT FROM (ctx->>'revision')::bigint THEN RAISE EXCEPTION USING ERRCODE='40001',MESSAGE='Asana-Freigabe geändert. Bitte erneut laden.';END IF;
  IF pr.area IS NULL OR ctx->>'connected'<>'true' THEN RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Aktives, verbundenes Zielprojekt wählen.';END IF;
  IF owner_id IS NULL AND r IN('admin','backoffice') THEN owner_id:=nullif(p_data->>'owner_profile_id','')::uuid;END IF;
  IF owner_id IS NULL OR NOT EXISTS(SELECT 1 FROM public.profiles p JOIN public.staff_access s ON lower(s.email)=lower(p.email) AND s.role=p.role AND s.is_active WHERE p.id=owner_id AND p.role IN('admin','advisor') AND p.is_active AND p.archived_at IS NULL) THEN RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Zuerst eine aktive Vertriebsperson für das Kundenanliegen zuordnen.';END IF;
  IF NOT EXISTS(SELECT 1 FROM private.la_asana_members_v111 m JOIN public.profiles p ON p.id=m.profile_id AND p.is_active AND p.archived_at IS NULL JOIN public.staff_access s ON lower(s.email)=lower(p.email) AND s.role=p.role AND s.is_active WHERE m.active AND m.asana_gid=p_data->>'creator_gid' AND p.role IN('admin','advisor')) THEN RAISE EXCEPTION USING ERRCODE='42501',MESSAGE='Das Asana-Verbindungskonto muss ausdrücklich freigegeben sein.';END IF;
  IF char_length(trim(coalesce(p_data->>'title',''))) NOT BETWEEN 1 AND 240 THEN RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Kurzen Aufgabentitel angeben.';END IF;
  attempt:=gen_random_uuid();
  INSERT INTO private.la_asana_transfers_v113(message_id,customer_id,owner_profile_id,area,project_gid,section_gid,creator_gid,attempt_id,state,title,created_by,updated_by)
  VALUES(mid,customer.id,owner_id,pr.area,pr.project_gid,pr.section_gid,p_data->>'creator_gid',attempt,'sending',trim(p_data->>'title'),p_actor,p_actor) RETURNING * INTO t;
  RETURN to_jsonb(t)||jsonb_build_object('send',true);
 END IF;
 IF t.id IS NULL OR t.attempt_id IS DISTINCT FROM (p_data->>'attempt_id')::uuid THEN RAISE EXCEPTION USING ERRCODE='42501',MESSAGE='Keine passende laufende Übertragung.';END IF;
 IF p_action='uncertain' THEN
  UPDATE private.la_asana_transfers_v113 SET state='uncertain',updated_by=p_actor,updated_at=now() WHERE id=t.id AND state='sending' RETURNING * INTO t;
  RETURN coalesce(to_jsonb(t),'{}'::jsonb);
 END IF;
 IF coalesce(p_data->>'task_gid','') !~ '^[0-9]{1,30}$' OR (t.state='linked' AND t.task_gid<>p_data->>'task_gid') THEN RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Ungültige Aufgabenverknüpfung.';END IF;
 UPDATE private.la_asana_transfers_v113 SET task_gid=p_data->>'task_gid',state='linked',updated_by=p_actor,updated_at=now() WHERE id=t.id RETURNING * INTO t;
 RETURN to_jsonb(t);
END;$$;
CREATE FUNCTION public.la_asana_work_v113(p_action text,p_actor uuid,p_session uuid,p_data jsonb DEFAULT '{}') RETURNS jsonb LANGUAGE sql SECURITY INVOKER SET search_path='' AS $$SELECT private.la_asana_work_v113(p_action,p_actor,p_session,p_data);$$;
REVOKE ALL ON FUNCTION public.la_asana_work_v113(text,uuid,uuid,jsonb),private.la_asana_work_v113(text,uuid,uuid,jsonb) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.la_asana_work_v113(text,uuid,uuid,jsonb),private.la_asana_work_v113(text,uuid,uuid,jsonb) TO service_role;
NOTIFY pgrst,'reload schema';
