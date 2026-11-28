-- Follow-up work belongs to onboarding only; ordinary CRM permissions remain intact.
CREATE TABLE private.la_onboarding_todos_v117(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),case_id uuid NOT NULL REFERENCES private.la_workflow_cases_v91(id) ON DELETE CASCADE,
 step_id text NOT NULL,todo_id text NOT NULL,label_snapshot text NOT NULL,status text NOT NULL DEFAULT 'open' CHECK(status IN('open','working','done')),
 notes text NOT NULL DEFAULT '',due_on date,revision integer NOT NULL DEFAULT 1,created_by uuid NOT NULL,updated_by uuid NOT NULL,
 created_at timestamptz NOT NULL DEFAULT now(),updated_at timestamptz NOT NULL DEFAULT now(),UNIQUE(case_id,step_id,todo_id)
);
ALTER TABLE private.la_onboarding_todos_v117 ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON private.la_onboarding_todos_v117 FROM PUBLIC,anon,authenticated,service_role;
ALTER TABLE private.la_workflow_files_v91 ADD COLUMN todo_id text;
CREATE INDEX la_onboarding_todo_files_v117 ON private.la_workflow_files_v91(case_id,step_id,todo_id) WHERE todo_id IS NOT NULL;

CREATE FUNCTION private.la_onboarding_upgrade_v117(t jsonb,progress jsonb DEFAULT '{}') RETURNS jsonb LANGUAGE plpgsql IMMUTABLE SET search_path='' AS $$
DECLARE s jsonb;arr jsonb:='[]';has_phone boolean;finished boolean;
BEGIN
 IF t->>'ui_revision'='117' THEN RETURN t;END IF;
 SELECT EXISTS(SELECT 1 FROM jsonb_array_elements(t->'steps') p WHERE p->>'id'='prequalification') INTO has_phone;
 finished:=coalesce(progress#>>'{application,status}','open') IN('done','na');
 FOR s IN SELECT value FROM jsonb_array_elements(t->'steps') LOOP
  IF s->>'id'='application' AND s->>'title' ILIKE '%Vorqualifizierung%Vorstellung%' AND NOT has_phone AND NOT finished THEN
   arr:=arr||'[{"id":"prequalification","title":"Telefonische Vorqualifizierung","description":"Telefonische Vorqualifizierung anhand des vorhandenen Leitfadens. Anschließend das Vorstellungsgespräch über Calendly vereinbaren.","checks":[{"id":"c1","label":"Telefonische Vorqualifizierung geführt"},{"id":"c2","label":"Ergebnis und nächster Termin festgehalten"}]}]'::jsonb;
   s:=s||jsonb_build_object('title','Vorstellungsgespräch','description','Vorstellungsgespräch anhand des vorhandenen Leitfadens führen. Notizen und Ergebnis bleiben diesem Schritt zugeordnet.','checks',coalesce((SELECT jsonb_agg(k) FROM jsonb_array_elements(s->'checks') k WHERE k->>'id' NOT IN('c1','c2')),'[]'));has_phone:=true;
  END IF;
  IF s->>'id'='day4' AND s->>'title' IN('Tag 4 · Basis-Systeme & Termine','Tag 4 · Basis-Systeme & Terminieren','Basis-Systeme & Termine') THEN s:=s||'{"title":"Tag 4 · Basis-Systeme & Terminieren"}'::jsonb;END IF;
  IF s->>'id'='day5' AND s->>'title' IN('Tag 5 · Premium','Premium','Tag 5 · Premium-Systeme') THEN s:=s||'{"title":"Tag 5 · Premium-Systeme"}'::jsonb;END IF;
  IF s->>'id' IN('day1','day2','day3','day4') AND NOT s?'todos' AND coalesce(progress->(s->>'id')->>'status','open') NOT IN('done','na') THEN
   s:=s||'{"todos":[{"id":"prep_next","label":"To-do für den nächsten Onboarding-Tag","description":"Vereinbarte Zwischenaufgaben hier festhalten, bearbeiten und Unterlagen für den nächsten Termin ergänzen."}]}'::jsonb;
  END IF;
  arr:=arr||jsonb_build_array(s);
 END LOOP;
 RETURN jsonb_set(t,'{steps}',arr)||jsonb_build_object('ui_revision',117);
END;$$;

ALTER FUNCTION private.la_onboarding_default_v116() RENAME TO la_onboarding_default_base_v116;
CREATE FUNCTION private.la_onboarding_default_v116() RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$ SELECT private.la_onboarding_upgrade_v117(private.la_onboarding_default_base_v116());$$;
ALTER FUNCTION private.la_onboarding_effective_v116(jsonb,jsonb) RENAME TO la_onboarding_effective_base_v116;
CREATE FUNCTION private.la_onboarding_effective_v116(t jsonb,steps jsonb) RETURNS jsonb LANGUAGE sql IMMUTABLE SET search_path='' AS $$ SELECT private.la_onboarding_upgrade_v117(private.la_onboarding_effective_base_v116(t,steps),steps);$$;

ALTER FUNCTION private.la_onboarding_validate_v116(jsonb) RENAME TO la_onboarding_validate_base_v116;
CREATE FUNCTION private.la_onboarding_validate_v116(t jsonb) RETURNS void LANGUAGE plpgsql SET search_path='' AS $$
DECLARE s jsonb;item jsonb;seen text[];
BEGIN
 PERFORM private.la_onboarding_validate_base_v116(t);
 FOR s IN SELECT value FROM jsonb_array_elements(t->'steps') LOOP
  IF s?'todos' THEN
   IF jsonb_typeof(s->'todos') IS DISTINCT FROM 'array' OR jsonb_array_length(s->'todos')>30 THEN RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Bitte höchstens 30 Zwischenaufgaben je Schritt verwenden.';END IF;
   seen:='{}';FOR item IN SELECT value FROM jsonb_array_elements(s->'todos') LOOP
    IF coalesce(item->>'id','') !~ '^[a-z][a-z0-9_]{0,59}$' OR item->>'id'=ANY(seen) OR char_length(trim(coalesce(item->>'label',''))) NOT BETWEEN 1 AND 200 OR char_length(coalesce(item->>'description',''))>2000 THEN RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Zwischenaufgaben benötigen eindeutige Kennungen und einen Namen.';END IF;seen:=array_append(seen,item->>'id');
   END LOOP;
  END IF;
 END LOOP;
END;$$;

ALTER FUNCTION private.la_onboarding_builder_v116(text,jsonb) RENAME TO la_onboarding_builder_base_v116;
CREATE FUNCTION private.la_onboarding_builder_v116(p_action text,p_data jsonb DEFAULT '{}') RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE actor uuid:=auth.uid();role_name text:=private.la_wf_role_v91();rest jsonb;c private.la_workflow_cases_v91%rowtype;task private.la_onboarding_todos_v117%rowtype;
 cid uuid;sid text;tid text;t jsonb;phase jsonb;definition jsonb;result jsonb;payload jsonb:=p_data;
BEGIN
 IF actor IS NULL OR role_name IS NULL THEN RAISE EXCEPTION USING ERRCODE='42501',MESSAGE='Kein Zugriff auf die Einarbeitung.';END IF;
 IF p_action IN('template_get','template_save','case_get','case_template_save') AND role_name<>'admin' THEN RAISE EXCEPTION USING ERRCODE='42501',MESSAGE='Gestalten ist ausschließlich dem Admin vorbehalten.';END IF;
 IF jsonb_typeof(p_data) IS DISTINCT FROM 'object' OR octet_length(p_data::text)>150000 THEN RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Ungültige Einarbeitungsangaben.';END IF;
 rest:=private.la_crm_rest_v80('status',NULL);IF rest->>'ok' IS DISTINCT FROM 'true' OR rest->>'locked' IS DISTINCT FROM 'false' THEN RAISE EXCEPTION USING ERRCODE='42501',MESSAGE='Die CRM-Sitzung ist gesperrt oder abgelaufen.';END IF;
 cid:=nullif(p_data->>'case_id','')::uuid;sid:=p_data->>'step_id';tid:=nullif(p_data->>'todo_id','');
 IF p_action IN('todo_get','todo_save','file_reserve','step_save') AND cid IS NOT NULL THEN
  SELECT * INTO c FROM private.la_workflow_cases_v91 WHERE id=cid FOR UPDATE;
  IF c.id IS NULL OR c.kind<>'onboarding' OR NOT private.la_wf_access_v91(cid,p_action<>'todo_get') THEN RAISE EXCEPTION USING ERRCODE='42501',MESSAGE='Diese Einarbeitungsakte ist nicht verfügbar.';END IF;
  IF p_action<>'todo_get' AND c.lifecycle='closed' THEN RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Die Einarbeitungsakte ist beendet.';END IF;
  t:=private.la_onboarding_effective_v116(c.template,c.steps);
  IF p_action<>'todo_get' AND c.template IS DISTINCT FROM t THEN UPDATE private.la_workflow_cases_v91 SET template=t,onboarding_history=onboarding_history||jsonb_build_array(jsonb_build_object('at',now(),'by',actor,'template',c.template,'steps',c.steps,'fields',c.onboarding_fields)) WHERE id=cid;END IF;
 END IF;
 IF p_action='todo_get' THEN
  IF c.id IS NULL THEN RAISE EXCEPTION USING ERRCODE='42501',MESSAGE='Diese Einarbeitungsakte ist nicht verfügbar.';END IF;
  RETURN jsonb_build_object('items',coalesce((SELECT jsonb_agg(to_jsonb(q) ORDER BY q.created_at,q.id) FROM private.la_onboarding_todos_v117 q WHERE q.case_id=cid AND q.step_id=sid),'[]'));
 ELSIF p_action='todo_save' OR (p_action='file_reserve' AND tid IS NOT NULL) THEN
  IF t IS NULL THEN
   IF role_name<>'admin' THEN RAISE EXCEPTION USING ERRCODE='42501',MESSAGE='Allgemeine Vorlagen gestaltet der Admin.';END IF;t:=private.la_onboarding_default_v116();
  END IF;
  SELECT value INTO phase FROM jsonb_array_elements(t->'steps') WHERE value->>'id'=sid;
  SELECT value INTO definition FROM jsonb_array_elements(coalesce(phase->'todos','[]')) WHERE value->>'id'=tid;
  IF definition IS NULL THEN RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Diese Zwischenaufgabe ist nicht mehr in der aktuellen Struktur enthalten.';END IF;
  IF p_action='todo_save' THEN
   IF cid IS NULL THEN RAISE EXCEPTION USING ERRCODE='42501',MESSAGE='Zwischenaufgaben werden in einer Einarbeitungsakte bearbeitet.';END IF;
   SELECT * INTO task FROM private.la_onboarding_todos_v117 q WHERE q.case_id=cid AND q.step_id=sid AND q.todo_id=tid FOR UPDATE;
   IF coalesce(task.revision,0)<>coalesce((p_data->>'revision')::integer,-1) THEN RAISE EXCEPTION USING ERRCODE='40001',MESSAGE='Die Zwischenaufgabe wurde geändert. Bitte erneut laden.';END IF;
   IF coalesce(p_data->>'status','') NOT IN('open','working','done') OR char_length(coalesce(p_data->>'notes',''))>4000 THEN RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Bitte gültigen Status und Notizen bis 4.000 Zeichen angeben.';END IF;
   INSERT INTO private.la_onboarding_todos_v117(case_id,step_id,todo_id,label_snapshot,status,notes,due_on,created_by,updated_by)
   VALUES(cid,sid,tid,definition->>'label',p_data->>'status',coalesce(p_data->>'notes',''),nullif(p_data->>'due_on','')::date,actor,actor)
   ON CONFLICT(case_id,step_id,todo_id) DO UPDATE SET label_snapshot=excluded.label_snapshot,status=excluded.status,notes=excluded.notes,due_on=excluded.due_on,revision=private.la_onboarding_todos_v117.revision+1,updated_by=actor,updated_at=now() RETURNING * INTO task;
   RETURN to_jsonb(task);
  END IF;
 END IF;
 result:=private.la_onboarding_builder_base_v116(p_action,payload);
 IF p_action='file_reserve' AND tid IS NOT NULL THEN
  IF cid IS NOT NULL THEN INSERT INTO private.la_onboarding_todos_v117(case_id,step_id,todo_id,label_snapshot,created_by,updated_by) VALUES(cid,sid,tid,definition->>'label',actor,actor) ON CONFLICT(case_id,step_id,todo_id) DO NOTHING;END IF;
  UPDATE private.la_workflow_files_v91 SET todo_id=tid WHERE id=(result->>'id')::uuid;result:=result||jsonb_build_object('todo_id',tid);
 END IF;
 RETURN result;
END;$$;

-- Lists, phase filters and opened records use the same presentation for old open cases.
ALTER FUNCTION private.la_wf_phase_v91(text,jsonb,jsonb) RENAME TO la_wf_phase_base_v117;
CREATE FUNCTION private.la_wf_phase_v91(p_kind text,p_steps jsonb,p_template jsonb) RETURNS text LANGUAGE sql IMMUTABLE SET search_path='' AS $$ SELECT private.la_wf_phase_base_v117(p_kind,p_steps,CASE WHEN p_kind='onboarding' THEN private.la_onboarding_upgrade_v117(p_template,p_steps) ELSE p_template END);$$;
ALTER FUNCTION private.la_workflow_dispatch_v116(text,jsonb) RENAME TO la_workflow_dispatch_base_v116;
CREATE FUNCTION private.la_workflow_dispatch_v116(p_action text,p_data jsonb DEFAULT '{}') RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE result jsonb;
BEGIN
 result:=private.la_workflow_dispatch_base_v116(p_action,p_data);
 IF p_action='list' AND jsonb_typeof(result->'rows')='array' THEN result:=jsonb_set(result,'{rows}',coalesce((SELECT jsonb_agg(CASE WHEN item->>'kind'='onboarding' THEN jsonb_set(item,'{template}',private.la_onboarding_upgrade_v117(item->'template',item->'steps')) ELSE item END ORDER BY n) FROM jsonb_array_elements(result->'rows') WITH ORDINALITY entries(item,n)),'[]'));END IF;
 RETURN result;
END;$$;

REVOKE ALL ON FUNCTION private.la_onboarding_upgrade_v117(jsonb,jsonb),private.la_onboarding_default_v116(),private.la_onboarding_effective_v116(jsonb,jsonb),private.la_onboarding_validate_v116(jsonb),private.la_onboarding_builder_v116(text,jsonb),private.la_onboarding_builder_base_v116(text,jsonb) FROM PUBLIC,anon,authenticated,service_role;
REVOKE ALL ON FUNCTION private.la_wf_phase_v91(text,jsonb,jsonb),private.la_workflow_dispatch_v116(text,jsonb),private.la_workflow_dispatch_base_v116(text,jsonb) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION private.la_onboarding_builder_v116(text,jsonb),private.la_workflow_dispatch_v116(text,jsonb) TO authenticated;
NOTIFY pgrst,'reload schema';
