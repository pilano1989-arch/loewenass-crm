-- Date-limited intake routing; primary customer and existing case ownership stay intact.
CREATE TABLE private.la_advisor_absences_v134(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),advisor_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
 deputy_id uuid REFERENCES public.profiles(id) ON DELETE SET NULL,starts_on date NOT NULL,ends_on date NOT NULL,
 kind text NOT NULL DEFAULT 'absence' CHECK(kind IN('absence','vacation')),
 state text NOT NULL CHECK(state IN('pending','approved','cancelled')),note text NOT NULL DEFAULT '' CHECK(length(note)<=1000),
 revision integer NOT NULL DEFAULT 1,created_by uuid NOT NULL,updated_by uuid NOT NULL,
 created_at timestamptz NOT NULL DEFAULT clock_timestamp(),updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 CHECK(isfinite(starts_on) AND isfinite(ends_on) AND ends_on>=starts_on),CHECK(deputy_id IS DISTINCT FROM advisor_id)
);
CREATE INDEX la_absence_advisor_v134 ON private.la_advisor_absences_v134(advisor_id,starts_on,ends_on) WHERE state<>'cancelled';
CREATE INDEX la_absence_deputy_v134 ON private.la_advisor_absences_v134(deputy_id) WHERE deputy_id IS NOT NULL;
CREATE TABLE private.la_customer_requests_v134(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),message_id uuid UNIQUE REFERENCES public.la_chat_messages_v30(id) ON DELETE CASCADE,
 last_message_id uuid REFERENCES public.la_chat_messages_v30(id) ON DELETE SET NULL,message_count integer NOT NULL DEFAULT 1,
 customer_id uuid REFERENCES public.profiles(id) ON DELETE CASCADE,original_advisor_id uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
 assigned_id uuid REFERENCES public.profiles(id) ON DELETE SET NULL,absence_id uuid REFERENCES private.la_advisor_absences_v134(id) ON DELETE SET NULL,
 intake_role text NOT NULL CHECK(intake_role IN('advisor','backoffice')),routing_kind text NOT NULL DEFAULT 'auto' CHECK(routing_kind IN('auto','manual')),
 title text NOT NULL CHECK(length(trim(title)) BETWEEN 1 AND 200),body text NOT NULL DEFAULT '' CHECK(length(body)<=4000),contact_name text NOT NULL DEFAULT '' CHECK(length(contact_name)<=160),
 status text NOT NULL DEFAULT 'open' CHECK(status IN('open','done')),result_note text NOT NULL DEFAULT '' CHECK(length(result_note)<=1500),
 completed_at timestamptz,revision integer NOT NULL DEFAULT 1,created_by uuid,updated_by uuid,
 created_at timestamptz NOT NULL DEFAULT clock_timestamp(),updated_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
CREATE INDEX la_incoming_assignee_v134 ON private.la_customer_requests_v134(assigned_id,status,created_at);
CREATE INDEX la_incoming_customer_v134 ON private.la_customer_requests_v134(customer_id,status);
CREATE INDEX la_incoming_last_message_v134 ON private.la_customer_requests_v134(last_message_id) WHERE last_message_id IS NOT NULL;
CREATE INDEX la_incoming_absence_v134 ON private.la_customer_requests_v134(absence_id) WHERE absence_id IS NOT NULL;
CREATE INDEX la_incoming_original_v134 ON private.la_customer_requests_v134(original_advisor_id);
ALTER TABLE private.la_advisor_absences_v134 ENABLE ROW LEVEL SECURITY;
ALTER TABLE private.la_customer_requests_v134 ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON private.la_advisor_absences_v134,private.la_customer_requests_v134 FROM PUBLIC,anon,authenticated,service_role;
SELECT private.la_business_audit_attach_v95('private.la_advisor_absences_v134'::regclass);
SELECT private.la_business_audit_attach_v95('private.la_customer_requests_v134'::regclass);

CREATE FUNCTION private.la_routing_staff_v134(p_id uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 SELECT EXISTS(SELECT 1 FROM public.profiles p JOIN public.staff_access s ON lower(s.email)=lower(p.email) AND s.role=p.role AND s.is_active WHERE p.id=p_id AND p.is_active AND p.archived_at IS NULL AND p.role IN('admin','advisor') AND s.is_customer_advisor);
$$;
CREATE FUNCTION private.la_routing_absent_v134(p_id uuid,p_day date) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 SELECT EXISTS(SELECT 1 FROM private.la_advisor_absences_v134 a WHERE a.advisor_id=p_id AND a.state<>'cancelled' AND (a.kind='absence' OR a.state='approved') AND p_day BETWEEN a.starts_on AND a.ends_on);
$$;
CREATE FUNCTION private.la_customer_route_v134(p_customer uuid,p_at timestamptz) RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $$
DECLARE owner_id uuid; a private.la_advisor_absences_v134%rowtype;d date:=(p_at AT TIME ZONE 'Europe/Berlin')::date;
BEGIN
 SELECT p.id INTO owner_id FROM public.la_customer_advisors_v28 x JOIN public.profiles p ON lower(p.email)=lower(x.advisor_email) WHERE x.customer_id=p_customer AND private.la_routing_staff_v134(p.id);
 SELECT * INTO a FROM private.la_advisor_absences_v134 x WHERE x.advisor_id=owner_id AND x.state<>'cancelled' AND (x.kind='absence' OR x.state='approved') AND d BETWEEN x.starts_on AND x.ends_on LIMIT 1;
 RETURN jsonb_build_object('original_id',owner_id,'absence_id',a.id,'assigned_id',CASE WHEN a.id IS NULL THEN owner_id WHEN a.state='approved' AND private.la_routing_staff_v134(a.deputy_id) AND NOT private.la_routing_absent_v134(a.deputy_id,d) THEN a.deputy_id END);
END;$$;
CREATE FUNCTION private.la_incoming_effective_v134(r private.la_customer_requests_v134) RETURNS uuid LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 SELECT CASE WHEN private.la_routing_staff_v134(r.assigned_id) THEN r.assigned_id END;
$$;
CREATE FUNCTION private.la_incoming_visible_v134(r private.la_customer_requests_v134) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 SELECT private.la_crm_session_open_v132() AND private.la_management_role_v100() IS NOT NULL
 AND (r.customer_id IS NULL OR EXISTS(SELECT 1 FROM public.profiles p WHERE p.id=r.customer_id AND p.role='customer' AND p.is_active AND p.archived_at IS NULL))
 AND (private.la_management_role_v100() IN('admin','backoffice') OR auth.uid() IN(r.original_advisor_id,private.la_incoming_effective_v134(r)) OR EXISTS(SELECT 1 FROM public.profiles p WHERE p.id IN(r.original_advisor_id,private.la_incoming_effective_v134(r)) AND private.la_team_advisor_access_v132(p.email)));
$$;
CREATE FUNCTION private.la_incoming_chat_v134(p_customer uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 SELECT private.la_crm_session_open_v132() AND private.la_management_role_v100()='advisor' AND EXISTS(SELECT 1 FROM private.la_customer_requests_v134 r JOIN public.profiles c ON c.id=r.customer_id AND c.role='customer' AND c.is_active AND c.archived_at IS NULL WHERE r.customer_id=p_customer AND r.status='open' AND private.la_incoming_effective_v134(r)=auth.uid());
$$;
CREATE FUNCTION private.la_customer_intake_v134() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE route jsonb;assigned uuid;existing uuid;
BEGIN
 IF NEW.sender_role<>'customer' THEN RETURN NEW;END IF;
 PERFORM pg_advisory_xact_lock(hashtext('la_customer_intake_v134'),hashtext(NEW.customer_id::text));
 route:=private.la_customer_route_v134(NEW.customer_id,NEW.created_at);assigned:=(route->>'assigned_id')::uuid;
 SELECT r.id INTO existing FROM private.la_customer_requests_v134 r WHERE r.customer_id=NEW.customer_id AND r.status='open' AND r.routing_kind='auto' AND r.assigned_id IS NOT DISTINCT FROM assigned AND r.original_advisor_id IS NOT DISTINCT FROM (route->>'original_id')::uuid AND r.absence_id IS NOT DISTINCT FROM (route->>'absence_id')::uuid ORDER BY r.created_at DESC LIMIT 1 FOR UPDATE;
 IF existing IS NOT NULL THEN
  UPDATE private.la_customer_requests_v134 SET last_message_id=NEW.id,message_count=message_count+1,revision=revision+1,updated_by=NEW.sender_id,updated_at=clock_timestamp() WHERE id=existing;
 ELSE
  INSERT INTO private.la_customer_requests_v134(message_id,last_message_id,customer_id,original_advisor_id,assigned_id,absence_id,intake_role,title,created_at,created_by,updated_by)
  VALUES(NEW.id,NEW.id,NEW.customer_id,(route->>'original_id')::uuid,assigned,(route->>'absence_id')::uuid,CASE WHEN assigned IS NULL THEN 'backoffice' ELSE 'advisor' END,left(trim(NEW.body),200),NEW.created_at,NEW.sender_id,NEW.sender_id);
 END IF;
 RETURN NEW;
END;$$;
CREATE TRIGGER la_customer_intake_v134 AFTER INSERT ON public.la_chat_messages_v30 FOR EACH ROW EXECUTE FUNCTION private.la_customer_intake_v134();

-- Preserve the function OID used by existing message/system-notification policies.
CREATE OR REPLACE FUNCTION private.la_can_access_chat_customer_v30(p_customer_id uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 SELECT EXISTS(SELECT 1 FROM public.profiles me WHERE me.id=auth.uid() AND me.is_active AND me.archived_at IS NULL AND (
 (me.role IN('admin','backoffice') AND private.la_crm_session_open_v132() AND private.la_management_role_v100() IS NOT NULL)
 OR (EXISTS(SELECT 1 FROM public.profiles c WHERE c.id=p_customer_id AND c.role='customer' AND c.is_active AND c.archived_at IS NULL) AND (
 (me.role='customer' AND me.id=p_customer_id) OR (me.role='advisor' AND private.la_crm_session_open_v132() AND private.la_routing_staff_v134(me.id) AND (
 EXISTS(SELECT 1 FROM public.la_customer_advisors_v28 a WHERE a.customer_id=p_customer_id AND (lower(a.advisor_email)=lower(me.email) OR private.la_team_advisor_access_v132(a.advisor_email))) OR private.la_incoming_chat_v134(p_customer_id)))))));
$$;
CREATE OR REPLACE FUNCTION public.la_chat_threads_v30() RETURNS TABLE(customer_id uuid,customer_name text,customer_email text,advisor_email text,last_activity_at timestamptz,last_preview text,unread_count bigint)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 WITH me AS(SELECT p.id,p.role FROM public.profiles p WHERE p.id=auth.uid() AND p.is_active AND p.archived_at IS NULL),permitted AS(
 SELECT c.id customer_id,coalesce(nullif(trim(c.full_name),''),c.email) customer_name,c.email customer_email,a.advisor_email,c.created_at customer_created_at FROM public.profiles c CROSS JOIN me LEFT JOIN public.la_customer_advisors_v28 a ON a.customer_id=c.id WHERE c.role='customer' AND c.is_active AND c.archived_at IS NULL AND private.la_can_access_chat_customer_v30(c.id))
 SELECT p.customer_id,p.customer_name,p.customer_email,p.advisor_email,x.at,x.preview,
 (SELECT count(*) FROM public.la_chat_messages_v30 m WHERE m.customer_id=p.customer_id AND m.sender_id IS DISTINCT FROM (SELECT id FROM me) AND m.created_at>coalesce(r.last_read_at,'-infinity'::timestamptz))+
 CASE WHEN (SELECT role FROM me)='customer' THEN 0 ELSE (SELECT count(*) FROM public.la_system_notifications_v30 n WHERE n.customer_id=p.customer_id AND n.created_at>coalesce(r.last_read_at,'-infinity'::timestamptz)) END
 FROM permitted p LEFT JOIN public.la_chat_reads_v30 r ON r.customer_id=p.customer_id AND r.user_id=(SELECT id FROM me)
 LEFT JOIN LATERAL(SELECT z.at,z.preview FROM(SELECT m.created_at at,left(m.body,140) preview FROM public.la_chat_messages_v30 m WHERE m.customer_id=p.customer_id UNION ALL SELECT n.created_at,n.event_label FROM public.la_system_notifications_v30 n WHERE n.customer_id=p.customer_id AND (SELECT role FROM me)<>'customer')z ORDER BY z.at DESC LIMIT 1)x ON true ORDER BY coalesce(x.at,p.customer_created_at) DESC;
$$;

CREATE FUNCTION private.la_absence_v134(p_action text,p_data jsonb DEFAULT '{}') RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE me public.profiles%rowtype;manager boolean;a private.la_advisor_absences_v134%rowtype;subject uuid;deputy uuid;start_day date;end_day date;rows jsonb;people jsonb;route jsonb;kind_value text;
BEGIN
 SELECT * INTO me FROM public.profiles WHERE id=auth.uid();manager:=private.la_management_role_v100() IN('admin','backoffice');
 IF private.la_management_role_v100() IS NULL OR NOT private.la_crm_session_open_v132() THEN RAISE EXCEPTION USING ERRCODE='42501',MESSAGE='Die CRM-Sitzung ist gesperrt oder abgelaufen.';END IF;
 IF jsonb_typeof(p_data) IS DISTINCT FROM 'object' OR octet_length(p_data::text)>10000 THEN RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Ungültige Abwesenheitsangaben.';END IF;
 subject:=coalesce(nullif(p_data->>'advisor_id','')::uuid,me.id);
 IF NOT manager AND subject<>me.id THEN RAISE EXCEPTION USING ERRCODE='42501',MESSAGE='Du kannst nur die eigene Abwesenheit melden.';END IF;
 IF p_action='options' THEN
  SELECT coalesce(jsonb_agg(to_jsonb(x) ORDER BY x.starts_on DESC),'[]') INTO rows FROM(SELECT z.*,p.full_name deputy_name FROM private.la_advisor_absences_v134 z LEFT JOIN public.profiles p ON p.id=z.deputy_id WHERE z.advisor_id=subject ORDER BY z.starts_on DESC LIMIT 30)x;
  SELECT coalesce(jsonb_agg(jsonb_build_object('id',p.id,'name',coalesce(nullif(p.full_name,''),p.email)) ORDER BY p.full_name),'[]') INTO people FROM public.profiles p WHERE private.la_routing_staff_v134(p.id) AND (manager OR p.id=me.id);
  RETURN jsonb_build_object('items',rows,'people',people,'can_manage',manager,'self_id',me.id,'annual_vacation_days',36,'vacation_policy_configured',false);
 END IF;
 IF coalesce(p_action,'') NOT IN('save','cancel') THEN RAISE EXCEPTION 'Unbekannte Abwesenheitsaktion.';END IF;
 PERFORM pg_advisory_xact_lock(hashtext('la_absences_v134'));
 SELECT * INTO a FROM private.la_advisor_absences_v134 WHERE id=nullif(p_data->>'id','')::uuid FOR UPDATE;
 IF a.id IS NOT NULL AND a.advisor_id<>subject THEN RAISE EXCEPTION USING ERRCODE='42501',MESSAGE='Falsche Person für diese Abwesenheit.';END IF;
 IF coalesce(a.revision,0)<>coalesce((p_data->>'revision')::integer,-1) THEN RAISE EXCEPTION USING ERRCODE='40001',MESSAGE='Die Abwesenheit wurde geändert. Bitte neu laden.';END IF;
 IF NOT manager AND (NOT private.la_routing_staff_v134(me.id) OR (a.id IS NOT NULL AND a.state<>'pending')) THEN RAISE EXCEPTION USING ERRCODE='42501',MESSAGE='Bestätigte Vertretungen ändern Admin oder Backoffice.';END IF;
 IF p_action='cancel' THEN
  IF a.id IS NULL THEN RAISE EXCEPTION 'Abwesenheit nicht verfügbar.';END IF;
  UPDATE private.la_advisor_absences_v134 SET state='cancelled',revision=revision+1,updated_by=me.id,updated_at=clock_timestamp() WHERE id=a.id;
  RETURN jsonb_build_object('saved',true);
 END IF;
 start_day:=nullif(p_data->>'starts_on','')::date;end_day:=nullif(p_data->>'ends_on','')::date;
 kind_value:=coalesce(p_data->>'kind','absence');IF kind_value NOT IN('absence','vacation') THEN RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Abwesenheit oder Urlaubsplanung wählen.';END IF;
 IF start_day IS NULL OR end_day IS NULL OR NOT isfinite(start_day) OR NOT isfinite(end_day) OR end_day<start_day OR NOT private.la_routing_staff_v134(subject) OR length(coalesce(p_data->>'note',''))>1000 THEN RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Aktive Vertriebsperson und gültigen Zeitraum von/bis angeben.';END IF;
 IF EXISTS(SELECT 1 FROM private.la_advisor_absences_v134 x WHERE x.advisor_id=subject AND x.state<>'cancelled' AND x.id IS DISTINCT FROM a.id AND x.starts_on<=end_day AND x.ends_on>=start_day) THEN RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Für diese Person überschneidet sich bereits eine Abwesenheit.';END IF;
 deputy:=CASE WHEN manager THEN nullif(p_data->>'deputy_id','')::uuid END;
 IF manager AND ((deputy IS NULL AND kind_value='absence') OR (deputy IS NOT NULL AND (deputy=subject OR NOT private.la_routing_staff_v134(deputy) OR EXISTS(SELECT 1 FROM private.la_advisor_absences_v134 x WHERE x.advisor_id=deputy AND x.state<>'cancelled' AND x.starts_on<=end_day AND x.ends_on>=start_day)))) THEN RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Eine andere aktive Vertriebsperson wählen, die im Zeitraum nicht selbst abwesend ist.';END IF;
 IF a.id IS NULL THEN
  INSERT INTO private.la_advisor_absences_v134(advisor_id,deputy_id,starts_on,ends_on,kind,state,note,created_by,updated_by) VALUES(subject,deputy,start_day,end_day,kind_value,CASE WHEN manager AND kind_value='absence' THEN 'approved' ELSE 'pending' END,trim(coalesce(p_data->>'note','')),me.id,me.id) RETURNING * INTO a;
 ELSE
  UPDATE private.la_advisor_absences_v134 SET deputy_id=deputy,starts_on=start_day,ends_on=end_day,kind=kind_value,state=CASE WHEN manager AND kind_value='absence' THEN 'approved' ELSE 'pending' END,note=trim(coalesce(p_data->>'note','')),revision=revision+1,updated_by=me.id,updated_at=clock_timestamp() WHERE id=a.id RETURNING * INTO a;
 END IF;
 -- Approving a pending absence also routes still-open automatic intake received during it.
 IF manager AND a.state='approved' THEN UPDATE private.la_customer_requests_v134 r SET assigned_id=deputy,intake_role='advisor',absence_id=a.id,revision=r.revision+1,updated_by=me.id,updated_at=clock_timestamp()
  WHERE r.status='open' AND r.routing_kind='auto' AND r.original_advisor_id=subject AND (r.created_at AT TIME ZONE 'Europe/Berlin')::date BETWEEN start_day AND end_day AND (r.assigned_id=subject OR (r.absence_id=a.id AND r.assigned_id IS NULL));END IF;
 RETURN jsonb_build_object('saved',true,'id',a.id);
END;$$;
CREATE FUNCTION public.la_absence_v134(p_action text,p_data jsonb DEFAULT '{}') RETURNS jsonb LANGUAGE sql SECURITY INVOKER SET search_path='' AS $$SELECT private.la_absence_v134(p_action,p_data);$$;

CREATE FUNCTION private.la_incoming_v134(p_action text,p_data jsonb DEFAULT '{}') RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE r private.la_customer_requests_v134%rowtype;me uuid:=auth.uid();manager boolean;result jsonb;assignee uuid;cid uuid;rid uuid;reply_id uuid;message text;can_work boolean;
BEGIN
 manager:=private.la_management_role_v100() IN('admin','backoffice');
 IF private.la_management_role_v100() IS NULL OR NOT private.la_crm_session_open_v132() THEN RAISE EXCEPTION USING ERRCODE='42501',MESSAGE='Die CRM-Sitzung ist gesperrt oder abgelaufen.';END IF;
 IF jsonb_typeof(p_data) IS DISTINCT FROM 'object' OR octet_length(p_data::text)>15000 THEN RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Ungültiges Anliegen.';END IF;
 IF p_action='options' THEN
  IF NOT manager THEN RAISE EXCEPTION USING ERRCODE='42501',MESSAGE='Allgemeine Anliegen nehmen Admin und Backoffice auf.';END IF;
  RETURN jsonb_build_object('people',coalesce((SELECT jsonb_agg(jsonb_build_object('id',p.id,'name',coalesce(nullif(p.full_name,''),p.email))) FROM public.profiles p WHERE private.la_routing_staff_v134(p.id)),'[]'),'customers',coalesce((SELECT jsonb_agg(jsonb_build_object('id',p.id,'name',coalesce(nullif(p.full_name,''),p.email))) FROM public.profiles p WHERE p.role='customer' AND p.is_active AND p.archived_at IS NULL),'[]'));
 END IF;
 IF p_action='create' THEN
  IF NOT manager OR length(trim(coalesce(p_data->>'body',''))) NOT BETWEEN 1 AND 4000 OR length(trim(coalesce(p_data->>'title',''))) NOT BETWEEN 1 AND 200 OR length(coalesce(p_data->>'contact_name',''))>160 THEN RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Titel und Anliegen angeben; Aufnahme durch Admin oder Backoffice.';END IF;
  rid:=nullif(p_data->>'id','')::uuid;IF rid IS NULL THEN RAISE EXCEPTION 'Speicherschlüssel fehlt.';END IF;
  SELECT * INTO r FROM private.la_customer_requests_v134 WHERE id=rid;
  IF r.id IS NOT NULL THEN IF r.created_by<>me OR r.body IS DISTINCT FROM trim(p_data->>'body') OR r.title IS DISTINCT FROM trim(p_data->>'title') THEN RAISE EXCEPTION USING ERRCODE='40001',MESSAGE='Dieses Anliegen wurde bereits anders gespeichert.';END IF;RETURN jsonb_build_object('saved',true,'id',r.id);END IF;
  INSERT INTO private.la_customer_requests_v134(id,intake_role,title,body,contact_name,routing_kind,created_by,updated_by) VALUES(rid,'backoffice',trim(p_data->>'title'),trim(p_data->>'body'),trim(coalesce(p_data->>'contact_name','')),'manual',me,me);
  RETURN jsonb_build_object('saved',true,'id',rid);
 END IF;
 IF coalesce(p_action,'') NOT IN('get','assign','complete','reply') THEN RAISE EXCEPTION 'Unbekannte Anliegenaktion.';END IF;
 SELECT * INTO r FROM private.la_customer_requests_v134 WHERE id=nullif(p_data->>'id','')::uuid FOR UPDATE;
 IF r.id IS NULL OR NOT coalesce(private.la_incoming_visible_v134(r),false) THEN RAISE EXCEPTION USING ERRCODE='42501',MESSAGE='Dieses Anliegen ist nicht verfügbar.';END IF;
 can_work:=manager OR coalesce(private.la_incoming_effective_v134(r)=me,false);
 IF p_action='get' THEN
  RETURN to_jsonb(r)||jsonb_build_object('body',coalesce((SELECT body FROM public.la_chat_messages_v30 WHERE id=r.message_id),r.body),'latest_body',(SELECT body FROM public.la_chat_messages_v30 WHERE id=r.last_message_id),'customer_name',(SELECT coalesce(nullif(full_name,''),email) FROM public.profiles WHERE id=r.customer_id),'original_name',(SELECT coalesce(nullif(full_name,''),email) FROM public.profiles WHERE id=r.original_advisor_id),'assigned_name',coalesce((SELECT coalesce(nullif(full_name,''),email) FROM public.profiles WHERE id=private.la_incoming_effective_v134(r)),'Backoffice'),'can_manage',manager,'can_work',can_work,'is_open',r.status='open');
 END IF;
 IF r.revision<>coalesce((p_data->>'revision')::integer,-1) THEN RAISE EXCEPTION USING ERRCODE='40001',MESSAGE='Das Anliegen wurde geändert. Bitte neu laden.';END IF;
 IF r.status<>'open' OR NOT can_work THEN RAISE EXCEPTION USING ERRCODE='42501',MESSAGE='Die zugeordnete Person oder Admin/Backoffice bearbeitet dieses offene Anliegen.';END IF;
 IF p_action='assign' THEN
  IF NOT manager THEN RAISE EXCEPTION USING ERRCODE='42501',MESSAGE='Anliegen teilen Admin oder Backoffice zu.';END IF;
  assignee:=nullif(p_data->>'assigned_id','')::uuid;cid:=coalesce(nullif(p_data->>'customer_id','')::uuid,r.customer_id);
  IF (assignee IS NOT NULL AND (NOT private.la_routing_staff_v134(assignee) OR private.la_routing_absent_v134(assignee,(now() AT TIME ZONE 'Europe/Berlin')::date))) OR (cid IS NOT NULL AND NOT EXISTS(SELECT 1 FROM public.profiles p WHERE p.id=cid AND p.role='customer' AND p.is_active AND p.archived_at IS NULL)) THEN RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Verfügbare aktive Vertriebsperson und gegebenenfalls gültigen Kunden wählen.';END IF;
  UPDATE private.la_customer_requests_v134 SET assigned_id=assignee,intake_role=CASE WHEN assignee IS NULL THEN 'backoffice' ELSE 'advisor' END,customer_id=cid,routing_kind='manual',revision=revision+1,updated_by=me,updated_at=clock_timestamp() WHERE id=r.id;
 ELSIF p_action='complete' THEN
  IF length(trim(coalesce(p_data->>'result_note',''))) NOT BETWEEN 5 AND 1500 THEN RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Ergebnis der Erledigung kurz dokumentieren.';END IF;
  UPDATE private.la_customer_requests_v134 SET status='done',result_note=trim(p_data->>'result_note'),completed_at=clock_timestamp(),revision=revision+1,updated_by=me,updated_at=clock_timestamp() WHERE id=r.id;
 ELSIF p_action='reply' THEN
  message:=trim(p_data->>'body');reply_id:=nullif(p_data->>'reply_id','')::uuid;
  IF r.customer_id IS NULL OR reply_id IS NULL OR length(coalesce(message,'')) NOT BETWEEN 1 AND 4000 THEN RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Für eine Antwort einen Kunden und Nachrichtentext angeben.';END IF;
  IF EXISTS(SELECT 1 FROM public.la_chat_messages_v30 WHERE id=reply_id AND (sender_id IS DISTINCT FROM me OR customer_id IS DISTINCT FROM r.customer_id OR body IS DISTINCT FROM message)) THEN RAISE EXCEPTION USING ERRCODE='40001',MESSAGE='Diese Antwort wurde bereits anders gespeichert.';END IF;
  INSERT INTO public.la_chat_messages_v30(id,customer_id,body) VALUES(reply_id,r.customer_id,message) ON CONFLICT(id) DO NOTHING;
 END IF;
 RETURN jsonb_build_object('saved',true);
END;$$;
CREATE FUNCTION public.la_incoming_v134(p_action text,p_data jsonb DEFAULT '{}') RETURNS jsonb LANGUAGE sql SECURITY INVOKER SET search_path='' AS $$SELECT private.la_incoming_v134(p_action,p_data);$$;

ALTER FUNCTION private.la_team_workdesk_v132(jsonb) RENAME TO la_team_workdesk_base_v134;
CREATE FUNCTION private.la_team_workdesk_v132(p_data jsonb) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE base jsonb;items jsonb;pending jsonb;own_n integer;team_n integer;pending_n integer;scope text;role_name text:=private.la_management_role_v100();
BEGIN
 base:=private.la_team_workdesk_base_v134(p_data);scope:=base->>'scope';
 WITH candidate AS(SELECT r.*,private.la_incoming_effective_v134(r) effective_id FROM private.la_customer_requests_v134 r WHERE r.status='open' AND private.la_incoming_visible_v134(r)),scoped AS(
 SELECT r.*,((r.effective_id=auth.uid()) OR (r.effective_id IS NULL AND role_name='backoffice')) IS TRUE is_own,
 ((r.effective_id IS DISTINCT FROM auth.uid() AND role_name IN('admin','backoffice') AND NOT(r.effective_id IS NULL AND role_name='backoffice')) OR (role_name='advisor' AND r.effective_id IS DISTINCT FROM auth.uid() AND (r.original_advisor_id=auth.uid() OR EXISTS(SELECT 1 FROM public.profiles p WHERE p.id IN(r.effective_id,r.original_advisor_id) AND private.la_team_advisor_access_v132(p.email))))) IS TRUE is_team
 FROM candidate r),mapped AS(SELECT r.is_own,r.is_team,jsonb_build_object('source','request','id',r.id,'kind','incoming','person_key',r.customer_id,'person_name',coalesce(p.full_name,nullif(r.contact_name,''),'Allgemeines Anliegen'),'title',r.title,'next_action',CASE WHEN r.effective_id IS NULL THEN 'Backoffice: Anliegen bearbeiten oder zuteilen' ELSE 'Anliegen bearbeiten und Ergebnis dokumentieren' END,'responsible_email',coalesce(e.email,'Backoffice'),'responsible_name',coalesce(nullif(e.full_name,''),e.email,'Backoffice'),'due_at',NULL,'received_at',r.created_at,'status',r.status,'phase',NULL,'iso_point',NULL,'can_represent',false,'can_manage_representation',false,'absence_cover',r.absence_id IS NOT NULL,'original_responsible_name',o.full_name) item FROM scoped r LEFT JOIN public.profiles p ON p.id=r.customer_id LEFT JOIN public.profiles e ON e.id=r.effective_id LEFT JOIN public.profiles o ON o.id=r.original_advisor_id)
 SELECT coalesce(jsonb_agg(item ORDER BY item->>'received_at') FILTER(WHERE (scope='own' AND is_own) OR (scope='team' AND is_team) OR (scope='legacy_all' AND (is_own OR is_team))),'[]'),count(*) FILTER(WHERE is_own),count(*) FILTER(WHERE is_team) INTO items,own_n,team_n FROM mapped;
 SELECT coalesce(jsonb_agg(jsonb_build_object('source','absence','id',a.id,'kind','absence','person_key',a.advisor_id,'person_name',p.full_name,'title',CASE WHEN a.kind='vacation' THEN 'Urlaubsplanung klären' ELSE 'Vertretung festlegen' END,'next_action',CASE WHEN a.kind='vacation' THEN 'Urlaubsplanung erfasst; Zählweise und Freigaberegel noch offen' ELSE 'Gemeldete Abwesenheit prüfen und Vertretung auswählen' END,'responsible_email','Backoffice','responsible_name','Backoffice / Admin','due_at',((a.starts_on::timestamp) AT TIME ZONE 'Europe/Berlin'),'status','pending','phase',NULL,'iso_point',NULL)),'[]'),count(*) INTO pending,pending_n FROM private.la_advisor_absences_v134 a JOIN public.profiles p ON p.id=a.advisor_id WHERE a.state='pending' AND a.ends_on>=(now() AT TIME ZONE 'Europe/Berlin')::date AND private.la_routing_staff_v134(a.advisor_id) AND role_name IN('admin','backoffice');
 RETURN base||jsonb_build_object('items',CASE WHEN (role_name='backoffice' AND scope IN('own','legacy_all')) OR (role_name='admin' AND scope IN('team','legacy_all')) THEN pending ELSE '[]'::jsonb END||items||(base->'items'),'own_count',(base->>'own_count')::int+own_n+CASE WHEN role_name='backoffice' THEN pending_n ELSE 0 END,'team_count',(base->>'team_count')::int+team_n+CASE WHEN role_name='admin' THEN pending_n ELSE 0 END,'can_team',(base->>'can_team')::boolean OR team_n>0);
END;$$;
-- Recompile the PL/pgSQL dispatcher after the workdesk wrapper rename.
DO $refresh$ BEGIN EXECUTE pg_get_functiondef('private.la_management_v100(text,jsonb)'::regprocedure);END;$refresh$;
REVOKE ALL ON FUNCTION private.la_routing_staff_v134(uuid),private.la_routing_absent_v134(uuid,date),private.la_customer_route_v134(uuid,timestamptz),private.la_incoming_effective_v134(private.la_customer_requests_v134),private.la_incoming_visible_v134(private.la_customer_requests_v134),private.la_incoming_chat_v134(uuid),private.la_customer_intake_v134(),private.la_team_workdesk_base_v134(jsonb),private.la_team_workdesk_v132(jsonb) FROM PUBLIC,anon,authenticated,service_role;
REVOKE ALL ON FUNCTION public.la_absence_v134(text,jsonb),private.la_absence_v134(text,jsonb),public.la_incoming_v134(text,jsonb),private.la_incoming_v134(text,jsonb) FROM PUBLIC,anon,service_role;
GRANT EXECUTE ON FUNCTION public.la_absence_v134(text,jsonb),private.la_absence_v134(text,jsonb),public.la_incoming_v134(text,jsonb),private.la_incoming_v134(text,jsonb) TO authenticated;
NOTIFY pgrst,'reload schema';
