-- One current actual deadline per customer case. Internal due_at remains independent.
CREATE TABLE private.la_case_deadlines_v141(
 case_id uuid PRIMARY KEY REFERENCES private.la_workflow_cases_v91(id) ON DELETE CASCADE,
 due_at timestamptz NOT NULL CHECK(isfinite(due_at) AND due_at>=timestamptz '2000-01-01' AND due_at<timestamptz '2101-01-01'),
 source text NOT NULL CHECK(length(trim(source)) BETWEEN 3 AND 1500),
 status text NOT NULL DEFAULT 'open' CHECK(status IN('open','met','cancelled')),
 proof text NOT NULL DEFAULT '' CHECK(length(proof)<=1500),
 resolved_at timestamptz,resolved_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
 history jsonb NOT NULL DEFAULT '[]' CHECK(jsonb_typeof(history)='array'),
 revision integer NOT NULL DEFAULT 1,created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 created_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
 updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),updated_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
 CHECK(status='open' OR (length(trim(proof))>=5 AND resolved_at IS NOT NULL))
);
CREATE INDEX la_case_deadlines_open_v141 ON private.la_case_deadlines_v141(due_at) WHERE status='open';
ALTER TABLE private.la_case_deadlines_v141 ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON private.la_case_deadlines_v141 FROM PUBLIC,anon,authenticated,service_role;
SELECT private.la_business_audit_attach_v95('private.la_case_deadlines_v141'::regclass);

CREATE FUNCTION private.la_deadline_warning_day_v141(due_on date,days_before integer) RETURNS date LANGUAGE plpgsql IMMUTABLE SET search_path='' AS $$
DECLARE d date:=due_on;n integer:=0;
BEGIN
 IF due_on IS NULL OR NOT isfinite(due_on) OR days_before NOT BETWEEN 0 AND 5 THEN RETURN NULL;END IF;
 WHILE n<days_before LOOP d:=d-1;IF extract(isodow FROM d)<=5 AND NOT EXISTS(SELECT 1 FROM private.la_nrw_holidays_v136(extract(year FROM d)::integer)h WHERE h.holiday=d) THEN n:=n+1;END IF;END LOOP;
 RETURN d;
END;$$;
CREATE FUNCTION private.la_deadline_state_v141(due_at timestamptz,p_now timestamptz DEFAULT now()) RETURNS jsonb LANGUAGE sql STABLE SET search_path='' AS $$
 WITH dates AS(SELECT (p_now AT TIME ZONE 'Europe/Berlin')::date today,(due_at AT TIME ZONE 'Europe/Berlin')::date due_on),windows AS(SELECT *,private.la_deadline_warning_day_v141(due_on,5) vp_on,private.la_deadline_warning_day_v141(due_on,2) management_on FROM dates)
 SELECT jsonb_build_object('due_at',due_at,'vp_warn_on',vp_on,'management_warn_on',management_on,'warning',CASE WHEN due_at<=p_now THEN 'overdue' WHEN today>=management_on THEN 'critical' WHEN today>=vp_on THEN 'soon' ELSE NULL END,'escalated',due_at<=p_now OR today>=management_on) FROM windows;
$$;
REVOKE ALL ON FUNCTION private.la_deadline_warning_day_v141(date,integer),private.la_deadline_state_v141(timestamptz,timestamptz) FROM PUBLIC,anon,authenticated,service_role;

CREATE FUNCTION private.la_case_deadline_v141(p_action text,p_data jsonb DEFAULT '{}') RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE actor uuid:=auth.uid();c private.la_workflow_cases_v91%rowtype;d private.la_case_deadlines_v141%rowtype;cid uuid;deadline timestamptz;ref text;proof text;why text;status text;can_edit boolean;changed boolean;snapshot jsonb;
BEGIN
 IF private.la_management_role_v100() IS NULL OR NOT private.la_crm_session_open_v132() THEN RAISE EXCEPTION USING ERRCODE='42501',MESSAGE='Die CRM-Sitzung ist gesperrt oder abgelaufen.';END IF;
 IF p_action IS NULL OR p_action NOT IN('get','save') OR jsonb_typeof(p_data) IS DISTINCT FROM 'object' OR octet_length(p_data::text)>15000 THEN RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Ungültige Fristangaben.';END IF;
 cid:=nullif(p_data->>'case_id','')::uuid;
 SELECT * INTO c FROM private.la_workflow_cases_v91 WHERE id=cid FOR UPDATE;
 IF c.id IS NULL OR c.kind<>'customer' OR NOT private.la_wf_access_v91(cid) THEN RAISE EXCEPTION USING ERRCODE='42501',MESSAGE='Dieser Kundenvorgang ist nicht verfügbar.';END IF;
 can_edit:=c.lifecycle<>'closed' AND private.la_wf_access_before_rep_v133(cid,true);
 SELECT * INTO d FROM private.la_case_deadlines_v141 WHERE case_id=cid FOR UPDATE;
 IF p_action='get' THEN RETURN jsonb_build_object('deadline',CASE WHEN d.case_id IS NOT NULL THEN to_jsonb(d)||private.la_deadline_state_v141(d.due_at)||jsonb_build_object('resolved_name',(SELECT coalesce(nullif(full_name,''),email) FROM public.profiles WHERE id=d.resolved_by)) END,'can_edit',can_edit,'internal_due_at',c.due_at);END IF;
 IF NOT can_edit THEN RAISE EXCEPTION USING ERRCODE='42501',MESSAGE='Die Frist kann nur von einer regulär zur Bearbeitung berechtigten Person im offenen Vorgang geändert werden.';END IF;
 IF coalesce((p_data->>'revision')::integer,-1)<>coalesce(d.revision,0) THEN RAISE EXCEPTION USING ERRCODE='40001',MESSAGE='Die Frist wurde geändert. Bitte neu laden und abgleichen.';END IF;
 deadline:=nullif(p_data->>'due_at','')::timestamptz;ref:=trim(coalesce(p_data->>'source',''));proof:=trim(coalesce(p_data->>'proof',''));why:=trim(coalesce(p_data->>'reason',''));status:=coalesce(p_data->>'status','');
 IF deadline IS NULL OR NOT isfinite(deadline) OR deadline<timestamptz '2000-01-01' OR deadline>=timestamptz '2101-01-01' OR length(ref) NOT BETWEEN 3 AND 1500 OR status NOT IN('open','met','cancelled') OR length(proof)>1500 OR length(why)>1500 THEN RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Tatsächliche Frist, nachvollziehbare Quelle und gültigen Bearbeitungsstand angeben.';END IF;
 IF status IN('met','cancelled') AND (p_data->'confirmed' IS DISTINCT FROM 'true'::jsonb OR length(proof)<5) THEN RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Fristwahrung beziehungsweise Entfall ausdrücklich bestätigen und mit Nachweis begründen.';END IF;
 IF status='open' THEN proof:='';END IF;
 changed:=d.case_id IS NOT NULL AND (deadline IS DISTINCT FROM d.due_at OR ref IS DISTINCT FROM d.source OR (d.status<>'open' AND (status IS DISTINCT FROM d.status OR proof IS DISTINCT FROM d.proof)));
 IF changed AND length(why)<10 THEN RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Eine Änderung der Frist oder Quelle sowie die Korrektur eines Abschlusses benötigt einen nachvollziehbaren Grund.';END IF;
 snapshot:=jsonb_build_array(jsonb_build_object('at',clock_timestamp(),'by',actor,'by_name',(SELECT coalesce(nullif(full_name,''),email) FROM public.profiles WHERE id=actor),'previous',CASE WHEN d.case_id IS NOT NULL THEN to_jsonb(d)-'history' END,'reason',why));
 INSERT INTO private.la_case_deadlines_v141(case_id,due_at,source,status,proof,resolved_at,resolved_by,history,created_by,updated_by)
 VALUES(cid,deadline,ref,status,proof,CASE WHEN status<>'open' THEN clock_timestamp() END,CASE WHEN status<>'open' THEN actor END,snapshot,actor,actor)
 ON CONFLICT(case_id) DO UPDATE SET due_at=excluded.due_at,source=excluded.source,status=excluded.status,proof=excluded.proof,resolved_at=excluded.resolved_at,resolved_by=excluded.resolved_by,history=la_case_deadlines_v141.history||excluded.history,revision=la_case_deadlines_v141.revision+1,updated_at=clock_timestamp(),updated_by=actor;
 PERFORM private.la_wf_event_v91(cid,CASE status WHEN 'met' THEN 'Tatsächliche Frist gewahrt und dokumentiert' WHEN 'cancelled' THEN 'Entfall der tatsächlichen Frist dokumentiert' ELSE 'Tatsächliche Frist erfasst oder geändert' END,jsonb_build_object('deadline_status',status));
 RETURN private.la_case_deadline_v141('get',jsonb_build_object('case_id',cid));
END;$$;
CREATE FUNCTION public.la_case_deadline_v141(p_action text,p_data jsonb DEFAULT '{}') RETURNS jsonb LANGUAGE sql SECURITY INVOKER SET search_path='' AS $$SELECT private.la_case_deadline_v141(p_action,p_data);$$;
REVOKE ALL ON FUNCTION private.la_case_deadline_v141(text,jsonb),public.la_case_deadline_v141(text,jsonb) FROM PUBLIC,anon,service_role;
GRANT EXECUTE ON FUNCTION private.la_case_deadline_v141(text,jsonb),public.la_case_deadline_v141(text,jsonb) TO authenticated;

CREATE FUNCTION private.la_case_deadline_guard_v141() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
 IF NEW.kind='customer' AND NEW.lifecycle='closed' AND OLD.lifecycle<>'closed' AND EXISTS(SELECT 1 FROM private.la_case_deadlines_v141 d WHERE d.case_id=NEW.id AND d.status='open') THEN RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Vor dem Vorgangsabschluss die tatsächliche Frist wahren oder ihren Entfall mit Nachweis dokumentieren.';END IF;RETURN NEW;
END;$$;
REVOKE ALL ON FUNCTION private.la_case_deadline_guard_v141() FROM PUBLIC,anon,authenticated,service_role;
CREATE TRIGGER la_case_deadline_guard_v141 BEFORE UPDATE ON private.la_workflow_cases_v91 FOR EACH ROW EXECUTE FUNCTION private.la_case_deadline_guard_v141();

ALTER FUNCTION private.la_team_workdesk_v132(jsonb) RENAME TO la_team_workdesk_base_v141;
REVOKE ALL ON FUNCTION private.la_team_workdesk_base_v141(jsonb) FROM PUBLIC,anon,authenticated,service_role;
CREATE FUNCTION private.la_team_workdesk_v132(p_data jsonb) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE base jsonb;items jsonb;r record;state jsonb;scope text;actor_email text;role_name text:=private.la_management_role_v100();extra integer:=0;escalation jsonb;
BEGIN
 base:=private.la_team_workdesk_base_v141(p_data);items:=base->'items';scope:=base->>'scope';SELECT lower(email) INTO actor_email FROM public.profiles WHERE id=auth.uid();
 FOR r IN SELECT c.*,d.due_at actual_due_at,coalesce(rep.deputy_email,c.owner_email) effective_email
 FROM private.la_case_deadlines_v141 d JOIN private.la_workflow_cases_v91 c ON c.id=d.case_id
 LEFT JOIN LATERAL private.la_rep_current_v133('case',c.id)rep ON true
 WHERE d.status='open' AND c.lifecycle<>'closed' AND private.la_wf_access_v91(c.id) LOOP
  state:=private.la_deadline_state_v141(r.actual_due_at);
  SELECT coalesce(jsonb_agg(CASE WHEN x->>'source'='case' AND x->>'id'=r.id::text THEN x||jsonb_build_object('external_deadline',state) ELSE x END),'[]') INTO items FROM jsonb_array_elements(items)x;
  IF role_name IN('admin','backoffice') AND lower(r.effective_email) IS DISTINCT FROM actor_email AND state->>'escalated'='true' THEN
   extra:=extra+1;
   IF scope='own' AND NOT EXISTS(SELECT 1 FROM jsonb_array_elements(items)x WHERE x->>'source'='case' AND x->>'id'=r.id::text) THEN
    escalation:=jsonb_build_object('source','deadline','id',r.id,'case_id',r.id,'kind','customer','person_key',r.person_key,'person_name',r.person_name,'title',r.title,'responsible_email',r.effective_email,'responsible_name',(SELECT coalesce(nullif(full_name,''),email) FROM public.profiles WHERE lower(email)=lower(r.effective_email) LIMIT 1),'due_at',r.due_at,'status',r.lifecycle,'phase',private.la_wf_phase_v91(r.kind,r.steps,r.template),'iso_point',NULL,'external_deadline',state,'deadline_escalation',true,'next_action','Fristgefährdung prüfen und notwendige Bearbeitung mit dem zuständigen VP sicherstellen','can_represent',false,'can_manage_representation',false);
    items:=items||jsonb_build_array(escalation);
   END IF;
  END IF;
 END LOOP;
 RETURN base||jsonb_build_object('items',items,'own_count',(base->>'own_count')::int+extra);
END;$$;
REVOKE ALL ON FUNCTION private.la_team_workdesk_v132(jsonb) FROM PUBLIC,anon,authenticated,service_role;
DO $refresh$ BEGIN EXECUTE pg_get_functiondef('private.la_management_v100(text,jsonb)'::regprocedure);END;$refresh$;
NOTIFY pgrst,'reload schema';
