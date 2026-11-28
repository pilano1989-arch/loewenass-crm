-- Physical keys and transponders. No deployment/release entries are written.
CREATE TABLE private.la_team_keys_v96 (
 id uuid PRIMARY KEY, key_number text NOT NULL CHECK(char_length(key_number) BETWEEN 1 AND 80),
 kind text NOT NULL CHECK(kind IN('key','transponder')), label text NOT NULL DEFAULT '', area text NOT NULL DEFAULT '',
 state text NOT NULL DEFAULT 'active' CHECK(state IN('active','lost','blocked','retired')), note text NOT NULL DEFAULT '',
 revision integer NOT NULL DEFAULT 1,created_by uuid NOT NULL,updated_by uuid NOT NULL,
 created_at timestamptz NOT NULL DEFAULT now(),updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX la_team_key_number_v96 ON private.la_team_keys_v96(lower(trim(key_number)));
CREATE TABLE private.la_team_key_assignments_v96 (
 id uuid PRIMARY KEY,key_id uuid NOT NULL REFERENCES private.la_team_keys_v96(id),
 case_id uuid REFERENCES private.la_workflow_cases_v91(id) ON DELETE RESTRICT,
 recipient_user_id uuid,
 recipient_name text NOT NULL,recipient_email text NOT NULL DEFAULT '',
 issued_on date NOT NULL,issued_by uuid NOT NULL,issued_by_name text NOT NULL,issue_note text NOT NULL DEFAULT '',
 returned_on date,returned_at timestamptz,returned_by uuid,returned_by_name text,return_note text NOT NULL DEFAULT '',
 revision integer NOT NULL DEFAULT 1,created_at timestamptz NOT NULL DEFAULT now(),
 CHECK((returned_at IS NULL AND returned_on IS NULL AND returned_by IS NULL) OR
       (returned_at IS NOT NULL AND returned_on IS NOT NULL AND returned_by IS NOT NULL AND returned_on>=issued_on))
);
CREATE UNIQUE INDEX la_team_key_one_holder_v96 ON private.la_team_key_assignments_v96(key_id) WHERE returned_at IS NULL;
CREATE INDEX la_team_key_recipient_v96 ON private.la_team_key_assignments_v96(lower(recipient_email));
CREATE INDEX la_team_key_case_v96 ON private.la_team_key_assignments_v96(case_id) WHERE case_id IS NOT NULL;
CREATE INDEX la_team_key_user_v96 ON private.la_team_key_assignments_v96(recipient_user_id) WHERE recipient_user_id IS NOT NULL;
CREATE TABLE private.la_team_key_exemptions_v96 (
 case_id uuid PRIMARY KEY REFERENCES private.la_workflow_cases_v91(id) ON DELETE RESTRICT,
 reason text NOT NULL CHECK(char_length(trim(reason)) BETWEEN 3 AND 1000),updated_by uuid NOT NULL,updated_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE private.la_team_keys_v96 ENABLE ROW LEVEL SECURITY;
ALTER TABLE private.la_team_key_assignments_v96 ENABLE ROW LEVEL SECURITY;
ALTER TABLE private.la_team_key_exemptions_v96 ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON private.la_team_keys_v96,private.la_team_key_assignments_v96,private.la_team_key_exemptions_v96 FROM PUBLIC,anon,authenticated,service_role;

CREATE FUNCTION private.la_key_template_v96(t jsonb) RETURNS jsonb LANGUAGE sql IMMUTABLE SET search_path='' AS $$
 SELECT jsonb_set(t,'{steps}',coalesce((SELECT jsonb_agg(CASE WHEN s->>'id'='day1' THEN jsonb_set(s,'{checks}',
   coalesce((SELECT jsonb_agg(ch ORDER BY ord) FROM jsonb_array_elements(s->'checks') WITH ORDINALITY x(ch,ord) WHERE ch->>'id'<>'key_handover'),'[]'::jsonb)
   ||jsonb_build_array(jsonb_build_object('id','key_handover','label','Schlüssel / Transponder ausgegeben oder Nicht erforderlich begründet')))
   ELSE s END ORDER BY pos) FROM jsonb_array_elements(t->'steps') WITH ORDINALITY a(s,pos)),'[]'::jsonb));
$$;
CREATE FUNCTION private.la_key_resolved_v96(cid uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 SELECT EXISTS(SELECT 1 FROM private.la_team_key_assignments_v96 WHERE case_id=cid AND returned_at IS NULL)
 OR EXISTS(SELECT 1 FROM private.la_team_key_exemptions_v96 WHERE case_id=cid);
$$;
CREATE FUNCTION private.la_key_task_v96(cid uuid) RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 SELECT jsonb_build_object('resolved',private.la_key_resolved_v96(cid),'status',CASE
 WHEN EXISTS(SELECT 1 FROM private.la_team_key_assignments_v96 WHERE case_id=cid AND returned_at IS NULL) THEN 'issued'
 WHEN EXISTS(SELECT 1 FROM private.la_team_key_exemptions_v96 WHERE case_id=cid) THEN 'na' ELSE 'open' END,
 'reason',coalesce((SELECT reason FROM private.la_team_key_exemptions_v96 WHERE case_id=cid),''),
 'assignments',coalesce((SELECT jsonb_agg(to_jsonb(a)||jsonb_build_object('key_number',k.key_number,'kind',k.kind,'label',k.label,'state',k.state) ORDER BY a.created_at DESC)
 FROM private.la_team_key_assignments_v96 a JOIN private.la_team_keys_v96 k ON k.id=a.key_id WHERE a.case_id=cid),'[]'::jsonb));
$$;
REVOKE ALL ON FUNCTION private.la_key_template_v96(jsonb),private.la_key_resolved_v96(uuid),private.la_key_task_v96(uuid) FROM PUBLIC,anon,authenticated,service_role;

CREATE FUNCTION private.la_team_keys_v96(p_action text,p_data jsonb DEFAULT '{}') RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE actor uuid:=auth.uid();role_name text;actor_email text;actor_label text;manager boolean;key_row private.la_team_keys_v96%rowtype;
 assignment private.la_team_key_assignments_v96%rowtype;c private.la_workflow_cases_v91%rowtype;
 kid uuid;cid uuid;aid uuid;person_id uuid;recipient_name_value text;recipient_email_value text;day_value date;
 today date:=(now() AT TIME ZONE 'Europe/Berlin')::date;search_text text:=left(trim(coalesce(p_data->>'search','')),160);
 matches integer;offset_value integer:=greatest(0,coalesce((p_data->>'offset')::integer,0));result jsonb;
BEGIN
 SELECT p.role,lower(p.email),coalesce(nullif(p.full_name,''),p.email) INTO role_name,actor_email,actor_label FROM public.profiles p
 WHERE p.id=actor AND p.is_active AND p.archived_at IS NULL AND p.role IN('admin','backoffice','advisor') AND EXISTS(SELECT 1 FROM public.staff_access s WHERE lower(s.email)=lower(p.email) AND s.is_active AND s.role=p.role);
 IF actor IS NULL OR role_name IS NULL THEN RAISE EXCEPTION USING ERRCODE='42501',MESSAGE='Kein Zugriff auf die Schlüsselverwaltung.';END IF;
 IF jsonb_typeof(p_data) IS DISTINCT FROM 'object' OR octet_length(p_data::text)>12000 THEN RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Ungültige Angaben zur Schlüsselverwaltung.';END IF;
 manager:=role_name IN('admin','backoffice');cid:=nullif(p_data->>'case_id','')::uuid;
 IF cid IS NOT NULL THEN
  IF manager AND p_action IN('issue','exemption','reopen') THEN SELECT * INTO c FROM private.la_workflow_cases_v91 WHERE id=cid FOR UPDATE;ELSE SELECT * INTO c FROM private.la_workflow_cases_v91 WHERE id=cid;END IF;
  IF NOT FOUND OR c.kind<>'onboarding' OR NOT private.la_wf_access_v91(cid) THEN RAISE EXCEPTION USING ERRCODE='42501',MESSAGE='Diese Onboardingakte ist nicht verfügbar.';END IF;
 END IF;
 IF p_action='case' THEN
  IF cid IS NULL THEN RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Bitte eine Onboardingakte wählen.';END IF;
  RETURN private.la_key_task_v96(cid)||jsonb_build_object('can_manage',manager);
 ELSIF p_action='list' THEN
  IF NOT manager THEN
   RETURN jsonb_build_object('can_manage',false,'keys','[]'::jsonb,'my_assignments',coalesce((SELECT jsonb_agg(x ORDER BY x.created_at DESC) FROM
    (SELECT a.*,k.key_number,k.kind,k.label,k.state,count(*) OVER() AS total_count FROM private.la_team_key_assignments_v96 a JOIN private.la_team_keys_v96 k ON k.id=a.key_id
     WHERE (a.recipient_user_id=actor OR (a.recipient_user_id IS NULL AND lower(a.recipient_email)=actor_email))
     AND (search_text='' OR concat_ws(' ',k.key_number,k.label) ILIKE '%'||search_text||'%')
     ORDER BY a.created_at DESC LIMIT 100 OFFSET offset_value)x),'[]'::jsonb));
  END IF;
  RETURN jsonb_build_object('can_manage',true,'keys',coalesce((SELECT jsonb_agg(to_jsonb(x) ORDER BY x.key_number) FROM
   (SELECT k.*,EXISTS(SELECT 1 FROM private.la_team_key_assignments_v96 h WHERE h.key_id=k.id) AS has_history,CASE WHEN k.state<>'active' THEN k.state WHEN a.id IS NOT NULL THEN 'issued' ELSE 'available' END AS display_state,
    CASE WHEN a.id IS NULL THEN NULL ELSE to_jsonb(a) END AS assignment,count(*) OVER() AS total_count
    FROM private.la_team_keys_v96 k LEFT JOIN private.la_team_key_assignments_v96 a ON a.key_id=k.id AND a.returned_at IS NULL
    WHERE (search_text='' OR concat_ws(' ',k.key_number,k.label,k.area,a.recipient_name,a.recipient_email) ILIKE '%'||search_text||'%')
    AND (coalesce(p_data->>'state','')='' OR p_data->>'state'=CASE WHEN k.state<>'active' THEN k.state WHEN a.id IS NOT NULL THEN 'issued' ELSE 'available' END)
    ORDER BY k.key_number LIMIT 100 OFFSET offset_value)x),'[]'::jsonb));
 END IF;
 IF NOT manager THEN RAISE EXCEPTION USING ERRCODE='42501',MESSAGE='Ausgabe, Rückgabe und Verwaltung sind Admin und Backoffice vorbehalten.';END IF;
 IF p_action='choices' THEN
  RETURN jsonb_build_object('keys',coalesce((SELECT jsonb_agg(x ORDER BY x.key_number) FROM
   (SELECT k.id,k.key_number,k.kind,k.label,k.revision FROM private.la_team_keys_v96 k
    WHERE k.state='active' AND NOT EXISTS(SELECT 1 FROM private.la_team_key_assignments_v96 a WHERE a.key_id=k.id AND a.returned_at IS NULL)
    AND (search_text='' OR concat_ws(' ',k.key_number,k.label,k.area) ILIKE '%'||search_text||'%') ORDER BY k.key_number LIMIT 100)x),'[]'::jsonb),
   'people',coalesce((SELECT jsonb_agg(jsonb_build_object('email',s.email,'name',coalesce(nullif(s.full_name,''),s.email),'role',s.role) ORDER BY s.full_name) FROM public.staff_access s WHERE s.is_active AND s.role IN('admin','backoffice','advisor')),'[]'::jsonb),
   'onboardings',coalesce((SELECT jsonb_agg(x ORDER BY x.person_name) FROM (SELECT id,person_name,person_email,title FROM private.la_workflow_cases_v91 WHERE kind='onboarding' AND lifecycle<>'closed' ORDER BY person_name LIMIT 500)x),'[]'::jsonb));
 ELSIF p_action='history' THEN
  RETURN coalesce((SELECT jsonb_agg(x ORDER BY x.created_at DESC) FROM (SELECT a.*,count(*) OVER() AS total_count FROM private.la_team_key_assignments_v96 a WHERE a.key_id=(p_data->>'key_id')::uuid ORDER BY a.created_at DESC LIMIT 50 OFFSET offset_value)x),'[]'::jsonb);
 ELSIF p_action='save' THEN
  kid:=(p_data->>'id')::uuid;SELECT * INTO key_row FROM private.la_team_keys_v96 WHERE id=kid FOR UPDATE;
  IF FOUND AND key_row.revision<>coalesce((p_data->>'revision')::integer,-1) THEN RAISE EXCEPTION USING ERRCODE='40001',MESSAGE='Der Schlüssel wurde geändert. Bitte aktualisieren.';END IF;
  IF char_length(trim(coalesce(p_data->>'key_number',''))) NOT BETWEEN 1 AND 80 OR coalesce(p_data->>'kind','') NOT IN('key','transponder')
   OR coalesce(p_data->>'state','active') NOT IN('active','lost','blocked','retired') OR char_length(coalesce(p_data->>'label',''))>200 OR char_length(coalesce(p_data->>'area',''))>200 OR char_length(coalesce(p_data->>'note',''))>1000
   THEN RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Bitte Nummer, Art und gültige Angaben eintragen.';END IF;
  IF key_row.id IS NOT NULL AND EXISTS(SELECT 1 FROM private.la_team_key_assignments_v96 WHERE key_id=kid)
   AND (key_row.key_number IS DISTINCT FROM trim(p_data->>'key_number') OR key_row.kind IS DISTINCT FROM p_data->>'kind') THEN RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Nach der ersten Ausgabe bleiben Nummer und Art zur Nachvollziehbarkeit unverändert.';END IF;
  INSERT INTO private.la_team_keys_v96(id,key_number,kind,label,area,state,note,created_by,updated_by)
  VALUES(kid,trim(p_data->>'key_number'),p_data->>'kind',trim(coalesce(p_data->>'label','')),trim(coalesce(p_data->>'area','')),coalesce(p_data->>'state','active'),trim(coalesce(p_data->>'note','')),actor,actor)
  ON CONFLICT(id) DO UPDATE SET key_number=excluded.key_number,kind=excluded.kind,label=excluded.label,area=excluded.area,state=excluded.state,note=excluded.note,revision=private.la_team_keys_v96.revision+1,updated_by=actor,updated_at=now();
 ELSIF p_action='issue' THEN
  kid:=(p_data->>'key_id')::uuid;aid:=(p_data->>'id')::uuid;day_value:=coalesce(nullif(p_data->>'issued_on','')::date,today);
  IF cid IS NOT NULL THEN
   IF c.lifecycle='closed' THEN RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Die Onboardingakte ist beendet. Bitte vor der Ausgabe wieder öffnen.';END IF;
   recipient_name_value:=c.person_name;recipient_email_value:=lower(c.person_email);
  ELSE
   SELECT coalesce(nullif(s.full_name,''),s.email),lower(s.email) INTO recipient_name_value,recipient_email_value FROM public.staff_access s WHERE lower(s.email)=lower(trim(p_data->>'recipient_email')) AND s.is_active AND s.role IN('admin','backoffice','advisor');
   IF NOT FOUND THEN RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Bitte ein aktives Teammitglied oder eine Onboardingakte wählen.';END IF;
   SELECT count(*) INTO matches FROM private.la_workflow_cases_v91 w WHERE w.kind='onboarding' AND w.lifecycle<>'closed' AND lower(w.person_email)=recipient_email_value;
   IF matches>1 THEN RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Mehrere aktive Onboardingakten gefunden. Bitte die passende Onboardingakte direkt wählen.';END IF;
   IF matches=1 THEN SELECT w.id INTO cid FROM private.la_workflow_cases_v91 w WHERE w.kind='onboarding' AND w.lifecycle<>'closed' AND lower(w.person_email)=recipient_email_value;SELECT * INTO c FROM private.la_workflow_cases_v91 WHERE id=cid FOR UPDATE;IF c.lifecycle='closed' THEN RAISE EXCEPTION USING ERRCODE='40001',MESSAGE='Die Onboardingakte wurde zwischenzeitlich beendet. Bitte aktualisieren.';END IF;END IF;
  END IF;
  SELECT * INTO key_row FROM private.la_team_keys_v96 WHERE id=kid FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Dieser Schlüssel ist nicht verfügbar.';END IF;
  SELECT * INTO assignment FROM private.la_team_key_assignments_v96 WHERE id=aid;
  IF FOUND THEN
   IF assignment.issued_by=actor AND assignment.key_id=kid AND (cid IS NULL OR assignment.case_id=cid) AND assignment.issued_on=day_value AND assignment.issue_note=trim(coalesce(p_data->>'note','')) AND (cid IS NOT NULL OR lower(assignment.recipient_email)=lower(trim(coalesce(p_data->>'recipient_email','')))) THEN RETURN jsonb_build_object('saved',true);END IF;
   RAISE EXCEPTION USING ERRCODE='40001',MESSAGE='Diese Ausgabekennung wird bereits verwendet.';
  END IF;
  IF key_row.state<>'active' OR key_row.revision<>coalesce((p_data->>'revision')::integer,-1) OR EXISTS(SELECT 1 FROM private.la_team_key_assignments_v96 WHERE key_id=kid AND returned_at IS NULL) THEN RAISE EXCEPTION USING ERRCODE='40001',MESSAGE='Der Schlüssel ist nicht mehr verfügbar. Bitte aktualisieren.';END IF;
  IF day_value>today OR day_value<coalesce((SELECT max(returned_on) FROM private.la_team_key_assignments_v96 WHERE key_id=kid),day_value) OR char_length(coalesce(p_data->>'note',''))>1000 THEN RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Bitte ein tatsächliches Ausgabedatum und eine kurze Notiz verwenden.';END IF;
  SELECT p.id INTO person_id FROM public.profiles p WHERE lower(p.email)=recipient_email_value AND p.role IN('admin','backoffice','advisor') AND p.is_active AND p.archived_at IS NULL LIMIT 1;
  INSERT INTO private.la_team_key_assignments_v96(id,key_id,case_id,recipient_user_id,recipient_name,recipient_email,issued_on,issued_by,issued_by_name,issue_note)
  VALUES(aid,kid,cid,person_id,recipient_name_value,coalesce(recipient_email_value,''),day_value,actor,actor_label,trim(coalesce(p_data->>'note','')));
  IF cid IS NOT NULL THEN DELETE FROM private.la_team_key_exemptions_v96 WHERE case_id=cid;PERFORM private.la_wf_event_v91(cid,'Schlüssel / Transponder ausgegeben',jsonb_build_object('assignment_id',aid));END IF;
 ELSIF p_action='return' THEN
  aid:=(p_data->>'id')::uuid;SELECT * INTO assignment FROM private.la_team_key_assignments_v96 WHERE id=aid FOR UPDATE;
  IF NOT FOUND OR assignment.revision<>coalesce((p_data->>'revision')::integer,-1) OR assignment.returned_at IS NOT NULL THEN RAISE EXCEPTION USING ERRCODE='40001',MESSAGE='Die Ausgabe wurde geändert oder bereits zurückgenommen. Bitte aktualisieren.';END IF;
  day_value:=coalesce(nullif(p_data->>'returned_on','')::date,today);
  IF day_value<assignment.issued_on OR day_value>today OR char_length(coalesce(p_data->>'note',''))>1000 THEN RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Das Rückgabedatum muss zwischen Ausgabe und heute liegen.';END IF;
  UPDATE private.la_team_key_assignments_v96 SET returned_on=day_value,returned_at=now(),returned_by=actor,returned_by_name=actor_label,return_note=trim(coalesce(p_data->>'note','')),revision=revision+1 WHERE id=aid;
  IF assignment.case_id IS NOT NULL THEN PERFORM private.la_wf_event_v91(assignment.case_id,'Schlüssel / Transponder zurückgegeben',jsonb_build_object('assignment_id',aid));END IF;
 ELSIF p_action='exemption' THEN
  IF cid IS NULL OR char_length(trim(coalesce(p_data->>'reason',''))) NOT BETWEEN 3 AND 1000 THEN RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Bitte begründen, warum kein Schlüssel erforderlich ist.';END IF;
  IF EXISTS(SELECT 1 FROM private.la_team_key_assignments_v96 WHERE case_id=cid AND returned_at IS NULL) THEN RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Es ist bereits ein Schlüssel ausgegeben. Bitte zuerst die Rückgabe klären.';END IF;
  INSERT INTO private.la_team_key_exemptions_v96(case_id,reason,updated_by) VALUES(cid,trim(p_data->>'reason'),actor)
  ON CONFLICT(case_id) DO UPDATE SET reason=excluded.reason,updated_by=actor,updated_at=now();
  PERFORM private.la_wf_event_v91(cid,'Schlüsselübergabe nicht erforderlich',jsonb_build_object('reason',trim(p_data->>'reason')));
 ELSIF p_action='reopen' THEN
  IF cid IS NULL THEN RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Bitte eine Onboardingakte wählen.';END IF;
  DELETE FROM private.la_team_key_exemptions_v96 WHERE case_id=cid;
 ELSE RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Unbekannte Aktion der Schlüsselverwaltung.';END IF;
 RETURN jsonb_build_object('saved',true);
EXCEPTION WHEN unique_violation THEN RAISE EXCEPTION USING ERRCODE='23505',MESSAGE='Diese Nummer ist bereits vergeben oder der Schlüssel wurde inzwischen ausgegeben.';
END;$$;
CREATE FUNCTION public.la_team_keys_v96(p_action text,p_data jsonb DEFAULT '{}') RETURNS jsonb LANGUAGE sql SECURITY INVOKER SET search_path='' AS $$SELECT private.la_team_keys_v96(p_action,p_data);$$;
REVOKE ALL ON FUNCTION public.la_team_keys_v96(text,jsonb),private.la_team_keys_v96(text,jsonb) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.la_team_keys_v96(text,jsonb),private.la_team_keys_v96(text,jsonb) TO authenticated;
NOTIFY pgrst,'reload schema';
