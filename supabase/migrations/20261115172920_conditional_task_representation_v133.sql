-- Task-specific representation. Primary customer/normal workflow ownership is unchanged.
CREATE TABLE private.la_task_representations_v133(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),source text NOT NULL CHECK(source IN('case','action')),
 case_id uuid REFERENCES private.la_workflow_cases_v91(id) ON DELETE CASCADE,
 action_id uuid REFERENCES private.la_qm_actions_v100(id) ON DELETE CASCADE,
 customer_id uuid REFERENCES public.profiles(id) ON DELETE CASCADE,step_id text,
 original_profile_id uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
 deputy_profile_id uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
 appointed_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
 original_email text NOT NULL,deputy_email text NOT NULL,
 assignment_text text NOT NULL CHECK(length(trim(assignment_text)) BETWEEN 5 AND 1000),
 reason_code text NOT NULL CHECK(reason_code IN('absence','capacity','other')),
 deadline_reason text NOT NULL CHECK(length(trim(deadline_reason)) BETWEEN 10 AND 1000),
 required_by timestamptz NOT NULL,deadline_at_risk boolean NOT NULL CHECK(deadline_at_risk),
 status text NOT NULL DEFAULT 'active' CHECK(status IN('active','completed','cancelled')),
 result_note text NOT NULL DEFAULT '',ended_reason text,ended_at timestamptz,
 created_at timestamptz NOT NULL DEFAULT clock_timestamp(),updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 updated_by uuid,revision integer NOT NULL DEFAULT 1,
 CHECK((source='case' AND case_id IS NOT NULL AND action_id IS NULL) OR (source='action' AND action_id IS NOT NULL))
);
CREATE UNIQUE INDEX la_rep_case_active_v133 ON private.la_task_representations_v133(case_id) WHERE source='case' AND status='active';
CREATE UNIQUE INDEX la_rep_action_active_v133 ON private.la_task_representations_v133(action_id) WHERE source='action' AND status='active';
CREATE INDEX la_rep_deputy_v133 ON private.la_task_representations_v133(deputy_profile_id,status);
CREATE INDEX la_rep_case_history_v133 ON private.la_task_representations_v133(case_id,created_at DESC);
CREATE INDEX la_rep_action_history_v133 ON private.la_task_representations_v133(action_id,created_at DESC);
CREATE INDEX la_rep_customer_v133 ON private.la_task_representations_v133(customer_id);
CREATE INDEX la_rep_original_v133 ON private.la_task_representations_v133(original_profile_id);
CREATE INDEX la_rep_appointer_v133 ON private.la_task_representations_v133(appointed_by);
ALTER TABLE private.la_task_representations_v133 ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON private.la_task_representations_v133 FROM PUBLIC,anon,authenticated,service_role;
SELECT private.la_business_audit_attach_v95('private.la_task_representations_v133'::regclass);

CREATE FUNCTION private.la_rep_member_v133(root_id uuid,member_id uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 SELECT EXISTS(SELECT 1 FROM public.profiles root JOIN public.staff_access rs ON lower(rs.email)=lower(root.email) AND rs.role=root.role AND rs.is_active
 JOIN public.profiles member ON member.id=member_id AND member.is_active AND member.archived_at IS NULL AND member.role IN('admin','backoffice','advisor')
 JOIN public.staff_access ms ON lower(ms.email)=lower(member.email) AND ms.role=member.role AND ms.is_active
 WHERE root.id=root_id AND root.is_active AND root.archived_at IS NULL AND root.role IN('admin','backoffice','advisor')
 AND (root.role IN('admin','backoffice') OR member.id IN(SELECT private.la_team_branch_v119(root.id))));
$$;

CREATE FUNCTION private.la_rep_task_v133(p_source text,p_id uuid) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $$
DECLARE c private.la_workflow_cases_v91%rowtype;a private.la_qm_actions_v100%rowtype;
BEGIN
 IF p_source='case' THEN
  SELECT * INTO c FROM private.la_workflow_cases_v91 WHERE id=p_id AND kind='customer' AND lifecycle<>'closed';
  IF NOT FOUND THEN RETURN NULL;END IF;
  RETURN jsonb_build_object('source',p_source,'id',c.id,'case_id',c.id,'customer_id',c.customer_id,'step_id',private.la_wf_phase_v91(c.kind,c.steps,c.template),'title',c.title,'description',c.next_action,'responsible_email',lower(c.owner_email),'revision',c.revision,'due_at',c.due_at);
 ELSIF p_source='action' THEN
  SELECT * INTO a FROM private.la_qm_actions_v100 WHERE id=p_id AND status IN('open','working');
  IF NOT FOUND THEN RETURN NULL;END IF;
  RETURN jsonb_build_object('source',p_source,'id',a.id,'case_id',a.case_id,'customer_id',(SELECT customer_id FROM private.la_workflow_cases_v91 WHERE id=a.case_id),'title',a.title,'description',a.description,'responsible_email',lower(a.responsible_email),'revision',a.revision,'due_at',((a.due_on+1)::timestamp AT TIME ZONE 'Europe/Berlin')-interval '1 minute');
 END IF;RETURN NULL;
END;$$;

CREATE FUNCTION private.la_rep_effective_v133(r private.la_task_representations_v133) RETURNS boolean
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $$
DECLARE t jsonb;original public.profiles%rowtype;
BEGIN
 IF r.status<>'active' OR NOT coalesce(private.la_rep_member_v133(r.appointed_by,r.original_profile_id),false) OR NOT coalesce(private.la_rep_member_v133(r.appointed_by,r.deputy_profile_id),false) THEN RETURN false;END IF;
 SELECT * INTO original FROM public.profiles WHERE id=r.original_profile_id;
 t:=private.la_rep_task_v133(r.source,CASE WHEN r.source='case' THEN r.case_id ELSE r.action_id END);
 IF t IS NULL OR t->>'responsible_email' IS DISTINCT FROM lower(original.email) THEN RETURN false;END IF;
 IF r.source='case' AND (t->>'step_id' IS DISTINCT FROM r.step_id OR nullif(t->>'customer_id','')::uuid IS DISTINCT FROM r.customer_id) THEN RETURN false;END IF;
 IF r.case_id IS NOT NULL AND EXISTS(SELECT 1 FROM private.la_workflow_cases_v91 c WHERE c.id=r.case_id AND c.customer_id IS NOT NULL AND NOT EXISTS(SELECT 1 FROM public.profiles p WHERE p.id=c.customer_id AND p.role='customer' AND p.is_active AND p.archived_at IS NULL)) THEN RETURN false;END IF;
 IF r.case_id IS NOT NULL AND EXISTS(SELECT 1 FROM private.la_workflow_cases_v91 c WHERE c.id=r.case_id AND c.restricted AND NOT EXISTS(SELECT 1 FROM private.la_workspace_grants_v93 g JOIN public.profiles p ON p.id=r.deputy_profile_id WHERE g.case_id=c.id AND lower(g.email)=lower(p.email) AND g.access='write')) THEN RETURN false;END IF;
 RETURN true;
END;$$;
CREATE FUNCTION private.la_rep_current_v133(p_source text,p_id uuid) RETURNS private.la_task_representations_v133
LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 SELECT r FROM private.la_task_representations_v133 r WHERE r.source=p_source AND (CASE WHEN p_source='case' THEN r.case_id ELSE r.action_id END)=p_id AND private.la_rep_effective_v133(r) LIMIT 1;
$$;
CREATE FUNCTION private.la_rep_action_access_v133(p_id uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 SELECT private.la_crm_session_open_v132() AND EXISTS(SELECT 1 FROM private.la_task_representations_v133 r WHERE r.source='action' AND r.action_id=p_id AND r.deputy_profile_id=auth.uid() AND private.la_rep_effective_v133(r));
$$;
ALTER FUNCTION private.la_wf_access_v91(uuid,boolean) RENAME TO la_wf_access_before_rep_v133;
CREATE FUNCTION private.la_wf_access_v91(p_case uuid,p_write boolean DEFAULT false) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 SELECT coalesce(private.la_wf_access_before_rep_v133(p_case,p_write),false) OR (
 private.la_crm_session_open_v132() AND EXISTS(SELECT 1 FROM private.la_task_representations_v133 r WHERE r.case_id=p_case AND r.deputy_profile_id=auth.uid() AND (r.source='case' OR NOT p_write) AND private.la_rep_effective_v133(r)));
$$;
REVOKE ALL ON FUNCTION private.la_wf_access_v91(uuid,boolean) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION private.la_wf_access_v91(uuid,boolean) TO authenticated;

CREATE FUNCTION private.la_rep_can_assign_v133(p_source text,p_id uuid) RETURNS boolean
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $$
DECLARE t jsonb;original_id uuid;role_name text:=private.la_management_role_v100();
BEGIN
 IF role_name IS NULL OR NOT private.la_crm_session_open_v132() THEN RETURN false;END IF;
 t:=private.la_rep_task_v133(p_source,p_id);IF t IS NULL THEN RETURN false;END IF;
 SELECT id INTO original_id FROM public.profiles WHERE lower(email)=t->>'responsible_email' AND is_active AND archived_at IS NULL;
 IF original_id IS NULL OR (role_name='advisor' AND original_id=auth.uid()) OR NOT coalesce(private.la_rep_member_v133(auth.uid(),original_id),false) THEN RETURN false;END IF;
 IF t->>'case_id' IS NOT NULL AND NOT private.la_wf_access_before_rep_v133((t->>'case_id')::uuid,true) THEN RETURN false;END IF;
 RETURN true;
END;$$;

CREATE FUNCTION private.la_task_representation_v133(p_action text,p_data jsonb DEFAULT '{}') RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE me public.profiles%rowtype;original public.profiles%rowtype;deputy public.profiles%rowtype;r private.la_task_representations_v133%rowtype;t jsonb;src text;task_id uuid;rid uuid;people jsonb;can_assign boolean;can_finish boolean;can_cancel boolean;can_read_task boolean;deadline timestamptz;
BEGIN
 SELECT * INTO me FROM public.profiles WHERE id=auth.uid() AND is_active AND archived_at IS NULL AND role IN('admin','backoffice','advisor');
 IF me.id IS NULL OR NOT EXISTS(SELECT 1 FROM public.staff_access s WHERE lower(s.email)=lower(me.email) AND s.role=me.role AND s.is_active) OR NOT private.la_crm_session_open_v132() THEN RAISE EXCEPTION USING ERRCODE='42501',MESSAGE='Die CRM-Sitzung ist gesperrt oder abgelaufen.';END IF;
 IF jsonb_typeof(p_data) IS DISTINCT FROM 'object' OR octet_length(p_data::text)>12000 THEN RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Ungültige Vertretungsangaben.';END IF;
 IF p_action IN('complete','cancel') THEN
  rid:=nullif(p_data->>'representation_id','')::uuid;SELECT * INTO r FROM private.la_task_representations_v133 WHERE id=rid FOR UPDATE;
  IF r.id IS NULL OR NOT(me.role IN('admin','backoffice') OR me.id IN(r.deputy_profile_id,r.appointed_by)) THEN RAISE EXCEPTION USING ERRCODE='42501',MESSAGE='Diese Vertretung ist nicht verfügbar.';END IF;
  IF r.status<>'active' THEN RETURN jsonb_build_object('saved',true,'already_ended',true,'status',r.status);END IF;
  IF coalesce((p_data->>'revision')::integer,-1)<>r.revision THEN RAISE EXCEPTION USING ERRCODE='40001',MESSAGE='Die Vertretung wurde geändert. Bitte neu laden.';END IF;
  IF p_action='complete' AND (p_data->>'confirmed' IS DISTINCT FROM 'true' OR char_length(trim(coalesce(p_data->>'result_note','')))<5 OR char_length(p_data->>'result_note')>1500 OR NOT private.la_rep_effective_v133(r)) THEN RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Bitte die tatsächliche Erledigung bestätigen und das Ergebnis kurz dokumentieren.';END IF;
  IF p_action='cancel' AND (NOT(me.role IN('admin','backoffice') OR me.id=r.appointed_by) OR char_length(trim(coalesce(p_data->>'result_note','')))<10 OR char_length(p_data->>'result_note')>1500) THEN RAISE EXCEPTION USING ERRCODE='42501',MESSAGE='Eine Aufhebung benötigt die zuständige Führungskraft oder Admin/Backoffice und einen dokumentierten Grund.';END IF;
  UPDATE private.la_task_representations_v133 SET status=CASE WHEN p_action='complete' THEN 'completed' ELSE 'cancelled' END,result_note=trim(p_data->>'result_note'),ended_reason=CASE WHEN p_action='complete' THEN 'task_completed' ELSE 'cancelled' END,ended_at=clock_timestamp(),updated_at=clock_timestamp(),updated_by=me.id,revision=revision+1 WHERE id=r.id;
  RETURN jsonb_build_object('saved',true);
 END IF;
 IF p_action NOT IN('options','assign') THEN RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Unbekannte Vertretungsaktion.';END IF;
 src:=p_data->>'source';task_id:=nullif(p_data->>'task_id','')::uuid;
 IF src NOT IN('case','action') OR task_id IS NULL THEN RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Bitte eine verfügbare Aufgabe wählen.';END IF;
 PERFORM pg_advisory_xact_lock(hashtext('la_task_rep_v133'),hashtext(src||':'||task_id::text));
 IF src='case' THEN PERFORM 1 FROM private.la_workflow_cases_v91 WHERE id=task_id FOR UPDATE;ELSE PERFORM 1 FROM private.la_qm_actions_v100 WHERE id=task_id FOR UPDATE;END IF;
 t:=private.la_rep_task_v133(src,task_id);can_assign:=private.la_rep_can_assign_v133(src,task_id);
 SELECT * INTO r FROM private.la_task_representations_v133 x WHERE x.source=src AND CASE WHEN src='case' THEN x.case_id ELSE x.action_id END=task_id ORDER BY (x.status='active') DESC,x.created_at DESC LIMIT 1 FOR UPDATE;
 IF NOT can_assign AND (r.id IS NULL OR NOT(me.role IN('admin','backoffice') OR me.id IN(r.original_profile_id,r.deputy_profile_id,r.appointed_by))) THEN RAISE EXCEPTION USING ERRCODE='42501',MESSAGE='Diese Aufgabe gehört nicht zu deinem Vertretungsbereich.';END IF;
 IF t IS NULL AND p_action='assign' THEN RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Die Aufgabe ist bereits erledigt oder nicht verfügbar.';END IF;
 can_read_task:=CASE WHEN src='case' THEN coalesce(private.la_wf_access_v91(task_id),false) ELSE (me.role IN('admin','backoffice') OR t->>'responsible_email'=lower(me.email) OR private.la_team_advisor_access_v132(t->>'responsible_email') OR private.la_rep_action_access_v133(task_id)) AND (t->>'case_id' IS NULL OR private.la_wf_access_v91((t->>'case_id')::uuid)) END;
 IF p_action='options' AND r.id IS NOT NULL AND (t IS NULL OR NOT coalesce(can_read_task,false)) THEN t:=jsonb_build_object('source',src,'id',task_id,'title','Vertretungsauftrag','description',r.assignment_text,'responsible_email',r.original_email);END IF;
 can_finish:=r.id IS NOT NULL AND private.la_rep_effective_v133(r) AND (me.role IN('admin','backoffice') OR me.id IN(r.deputy_profile_id,r.appointed_by));
 can_cancel:=r.id IS NOT NULL AND r.status='active' AND (me.role IN('admin','backoffice') OR me.id=r.appointed_by);
 SELECT coalesce(jsonb_agg(jsonb_build_object('id',p.id,'name',coalesce(nullif(p.full_name,''),p.email),'email',p.email) ORDER BY p.full_name,p.email),'[]') INTO people FROM public.profiles p JOIN public.staff_access s ON lower(s.email)=lower(p.email) AND s.role=p.role AND s.is_active
 WHERE can_assign AND p.role IN('admin','advisor') AND p.is_active AND p.archived_at IS NULL AND lower(p.email)<>t->>'responsible_email' AND private.la_rep_member_v133(me.id,p.id)
 AND (t->>'case_id' IS NULL OR NOT EXISTS(SELECT 1 FROM private.la_workflow_cases_v91 c WHERE c.id=(t->>'case_id')::uuid AND c.restricted) OR EXISTS(SELECT 1 FROM private.la_workspace_grants_v93 g WHERE g.case_id=(t->>'case_id')::uuid AND lower(g.email)=lower(p.email) AND g.access='write'));
 IF p_action='options' THEN RETURN jsonb_build_object('task',t,'people',people,'representation',CASE WHEN r.id IS NOT NULL THEN to_jsonb(r)||jsonb_build_object('original_name',(SELECT coalesce(nullif(full_name,''),email) FROM public.profiles WHERE id=r.original_profile_id),'deputy_name',(SELECT coalesce(nullif(full_name,''),email) FROM public.profiles WHERE id=r.deputy_profile_id)) END,'history',coalesce((SELECT jsonb_agg(to_jsonb(h)||jsonb_build_object('original_name',(SELECT coalesce(nullif(full_name,''),email) FROM public.profiles WHERE id=h.original_profile_id),'deputy_name',(SELECT coalesce(nullif(full_name,''),email) FROM public.profiles WHERE id=h.deputy_profile_id)) ORDER BY h.created_at DESC) FROM (SELECT x.* FROM private.la_task_representations_v133 x WHERE x.source=src AND CASE WHEN src='case' THEN x.case_id ELSE x.action_id END=task_id AND (can_assign OR me.role IN('admin','backoffice') OR me.id IN(x.original_profile_id,x.deputy_profile_id,x.appointed_by)) ORDER BY x.created_at DESC LIMIT 50) h),'[]'),'can_assign',can_assign AND (r.id IS NULL OR NOT private.la_rep_effective_v133(r)),'can_finish',can_finish,'can_cancel',can_cancel);END IF;
 IF NOT can_assign THEN RAISE EXCEPTION USING ERRCODE='42501',MESSAGE='Nur die zuständige Führungskraft oder Admin/Backoffice kann die Vertretung einsetzen.';END IF;
 IF (t->>'revision')::integer<>coalesce((p_data->>'task_revision')::integer,-1) THEN RAISE EXCEPTION USING ERRCODE='40001',MESSAGE='Die Aufgabe wurde geändert. Bitte neu laden.';END IF;
 IF r.id IS NOT NULL AND private.la_rep_effective_v133(r) THEN RAISE EXCEPTION USING ERRCODE='40001',MESSAGE='Für diese Aufgabe besteht bereits eine aktive Vertretung.';END IF;
 IF p_data->>'deadline_at_risk' IS DISTINCT FROM 'true' OR coalesce(p_data->>'reason_code','') NOT IN('absence','capacity','other') OR char_length(trim(coalesce(p_data->>'deadline_reason',''))) NOT BETWEEN 10 AND 1000 OR char_length(trim(coalesce(p_data->>'assignment_text',''))) NOT BETWEEN 5 AND 1000 THEN RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Vertretung nur mit relevantem Grund, konkreter Aufgabe und dokumentierter Fristgefährdung.';END IF;
 deadline:=nullif(p_data->>'required_by','')::timestamptz;IF deadline IS NULL OR NOT isfinite(deadline) THEN RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Bitte den erforderlichen Erledigungszeitpunkt angeben.';END IF;
 SELECT * INTO deputy FROM public.profiles WHERE id=nullif(p_data->>'deputy_profile_id','')::uuid AND id IN(SELECT (x->>'id')::uuid FROM jsonb_array_elements(people) x);
 IF deputy.id IS NULL THEN RAISE EXCEPTION USING ERRCODE='42501',MESSAGE='Bitte eine aktive Vertretung aus deiner eigenen Struktur wählen.';END IF;
 SELECT * INTO original FROM public.profiles WHERE lower(email)=t->>'responsible_email' AND is_active AND archived_at IS NULL;
 IF r.id IS NOT NULL AND r.status='active' THEN UPDATE private.la_task_representations_v133 SET status='cancelled',ended_reason='context_changed',ended_at=clock_timestamp(),updated_at=clock_timestamp(),updated_by=me.id,revision=revision+1 WHERE id=r.id;END IF;
 INSERT INTO private.la_task_representations_v133(source,case_id,action_id,customer_id,step_id,original_profile_id,deputy_profile_id,appointed_by,original_email,deputy_email,assignment_text,reason_code,deadline_reason,required_by,deadline_at_risk,updated_by)
 VALUES(src,(t->>'case_id')::uuid,CASE WHEN src='action' THEN task_id END,(t->>'customer_id')::uuid,t->>'step_id',original.id,deputy.id,me.id,lower(original.email),lower(deputy.email),trim(p_data->>'assignment_text'),p_data->>'reason_code',trim(p_data->>'deadline_reason'),deadline,true,me.id) RETURNING id INTO rid;
 RETURN jsonb_build_object('saved',true,'representation_id',rid);
END;$$;
CREATE FUNCTION public.la_task_representation_v133(p_action text,p_data jsonb DEFAULT '{}') RETURNS jsonb LANGUAGE sql SECURITY INVOKER SET search_path='' AS $$SELECT private.la_task_representation_v133(p_action,p_data);$$;
REVOKE ALL ON FUNCTION public.la_task_representation_v133(text,jsonb),private.la_task_representation_v133(text,jsonb) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.la_task_representation_v133(text,jsonb),private.la_task_representation_v133(text,jsonb) TO authenticated;

CREATE FUNCTION private.la_rep_source_changed_v133() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE r private.la_task_representations_v133%rowtype;done boolean;cancelled boolean;
BEGIN
 FOR r IN SELECT x.* FROM private.la_task_representations_v133 x WHERE x.status='active' AND ((TG_TABLE_NAME='la_workflow_cases_v91' AND x.source='case' AND x.case_id=OLD.id) OR (TG_TABLE_NAME='la_qm_actions_v100' AND x.source='action' AND x.action_id=OLD.id)) FOR UPDATE LOOP
  done:=false;cancelled:=false;
  IF TG_TABLE_NAME='la_workflow_cases_v91' THEN
   done:=NEW.lifecycle='closed' OR (coalesce(OLD.steps->r.step_id->>'status','open') NOT IN('done','na') AND NEW.steps->r.step_id->>'status' IN('done','na'));
   cancelled:=NEW.owner_email IS DISTINCT FROM OLD.owner_email OR NEW.customer_id IS DISTINCT FROM OLD.customer_id OR NEW.person_key IS DISTINCT FROM OLD.person_key OR (NOT done AND private.la_wf_phase_v91(NEW.kind,NEW.steps,NEW.template) IS DISTINCT FROM r.step_id);
  ELSE
   done:=NEW.status IN('verification','closed','na');
   cancelled:=NEW.responsible_email IS DISTINCT FROM OLD.responsible_email OR NEW.case_id IS DISTINCT FROM OLD.case_id;
  END IF;
  IF done OR cancelled THEN UPDATE private.la_task_representations_v133 SET status=CASE WHEN cancelled THEN 'cancelled' ELSE 'completed' END,ended_reason=CASE WHEN cancelled THEN 'task_changed' ELSE 'task_completed' END,ended_at=clock_timestamp(),updated_at=clock_timestamp(),updated_by=auth.uid(),revision=revision+1 WHERE id=r.id;END IF;
 END LOOP;RETURN NEW;
END;$$;
CREATE TRIGGER la_rep_case_finished_v133 AFTER UPDATE ON private.la_workflow_cases_v91 FOR EACH ROW EXECUTE FUNCTION private.la_rep_source_changed_v133();
CREATE TRIGGER la_rep_action_finished_v133 AFTER UPDATE ON private.la_qm_actions_v100 FOR EACH ROW EXECUTE FUNCTION private.la_rep_source_changed_v133();

CREATE FUNCTION private.la_rep_context_v133(p_case uuid) RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $$
DECLARE r private.la_task_representations_v133%rowtype;
BEGIN
 r:=private.la_rep_current_v133('case',p_case);IF r.id IS NULL THEN RETURN NULL;END IF;
 IF NOT(private.la_management_role_v100() IN('admin','backoffice') OR auth.uid() IN(r.original_profile_id,r.deputy_profile_id,r.appointed_by) OR private.la_team_advisor_access_v132(r.original_email)) THEN RETURN NULL;END IF;
 RETURN jsonb_build_object('id',r.id,'step_id',r.step_id,'assignment_text',r.assignment_text,'required_by',r.required_by,'original_name',(SELECT coalesce(nullif(full_name,''),email) FROM public.profiles WHERE id=r.original_profile_id),'deputy_name',(SELECT coalesce(nullif(full_name,''),email) FROM public.profiles WHERE id=r.deputy_profile_id),'deputy_only',auth.uid()=r.deputy_profile_id AND NOT coalesce(private.la_wf_access_before_rep_v133(p_case,true),false));
END;$$;
CREATE FUNCTION private.la_rep_history_visible_v133(p_case uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 SELECT EXISTS(SELECT 1 FROM private.la_task_representations_v133 r WHERE r.source='case' AND r.case_id=p_case AND (private.la_management_role_v100() IN('admin','backoffice') OR auth.uid() IN(r.original_profile_id,r.deputy_profile_id,r.appointed_by) OR private.la_team_advisor_access_v132(r.original_email)));
$$;
CREATE FUNCTION private.la_rep_action_context_v133(p_action uuid) RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $$
DECLARE r private.la_task_representations_v133%rowtype;
BEGIN
 r:=private.la_rep_current_v133('action',p_action);IF r.id IS NULL THEN RETURN NULL;END IF;
 RETURN jsonb_build_object('assignment_text',r.assignment_text,'original_name',(SELECT coalesce(nullif(full_name,''),email) FROM public.profiles WHERE id=r.original_profile_id),'deputy_name',(SELECT coalesce(nullif(full_name,''),email) FROM public.profiles WHERE id=r.deputy_profile_id),'required_by',r.required_by);
END;$$;
CREATE FUNCTION private.la_rep_ended_v133(p_case uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 SELECT EXISTS(SELECT 1 FROM private.la_task_representations_v133 r WHERE r.source='case' AND r.case_id=p_case AND r.deputy_profile_id=auth.uid() AND r.status<>'active' AND r.ended_at>=transaction_timestamp());
$$;
CREATE FUNCTION private.la_rep_workflow_guard_v133(p_action text,p_data jsonb) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE cid uuid;r private.la_task_representations_v133%rowtype;f private.la_workflow_files_v91%rowtype;
BEGIN
 IF p_action IN('get','customer_export','bootstrap','list','customers','summaries') THEN RETURN;END IF;
 IF p_action IN('file_confirm','file_delete') THEN SELECT * INTO f FROM private.la_workflow_files_v91 WHERE id=nullif(p_data->>'id','')::uuid;cid:=f.case_id;
 ELSE cid:=coalesce(nullif(p_data->>'case_id',''),nullif(p_data->>'id',''))::uuid;END IF;
 IF cid IS NULL OR coalesce(private.la_wf_access_before_rep_v133(cid,true),false) THEN RETURN;END IF;
 r:=private.la_rep_current_v133('case',cid);IF r.id IS NULL OR r.deputy_profile_id IS DISTINCT FROM auth.uid() THEN RETURN;END IF;
 IF p_action IN('step_save','file_reserve') AND p_data->>'step_id'=r.step_id THEN RETURN;END IF;
 IF p_action IN('file_confirm','file_delete') AND f.step_id=r.step_id THEN RETURN;END IF;
 RAISE EXCEPTION USING ERRCODE='42501',MESSAGE='Die Vertretung gilt für die übernommene Aufgabe im angezeigten Prozessschritt. Betreuung und andere Vorgangsdaten bleiben unverändert.';
END;$$;
CREATE FUNCTION private.la_rep_file_guard_v133() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE cid uuid;r private.la_task_representations_v133%rowtype;sid text;
BEGIN
 IF TG_OP='INSERT' THEN cid:=NEW.case_id;sid:=NEW.step_id;ELSIF TG_OP='DELETE' THEN cid:=OLD.case_id;sid:=OLD.step_id;ELSE cid:=OLD.case_id;sid:=NEW.step_id;END IF;
 IF cid IS NOT NULL AND NOT coalesce(private.la_wf_access_before_rep_v133(cid,true),false) THEN
  r:=private.la_rep_current_v133('case',cid);
  IF r.id IS NOT NULL AND r.deputy_profile_id=auth.uid() AND (sid IS DISTINCT FROM r.step_id OR (TG_OP='UPDATE' AND (NEW.case_id IS DISTINCT FROM OLD.case_id OR NEW.step_id IS DISTINCT FROM OLD.step_id))) THEN RAISE EXCEPTION USING ERRCODE='42501',MESSAGE='Die Unterlage muss zum übernommenen Prozessschritt gehören.';END IF;
 END IF;
 IF TG_OP='DELETE' THEN RETURN OLD;ELSE RETURN NEW;END IF;
END;$$;
CREATE TRIGGER la_rep_file_guard_v133 BEFORE INSERT OR UPDATE OR DELETE ON private.la_workflow_files_v91 FOR EACH ROW EXECUTE FUNCTION private.la_rep_file_guard_v133();
CREATE TRIGGER la_rep_document_guard_v133 BEFORE INSERT OR UPDATE OR DELETE ON private.la_process_document_uses_v120 FOR EACH ROW EXECUTE FUNCTION private.la_rep_file_guard_v133();

DO $patch$
DECLARE src text;old_part text;
BEGIN
 SELECT pg_get_functiondef('private.la_workflow_dispatch_v116(text,jsonb)'::regprocedure) INTO src;
 old_part:=' result:=private.la_workflow_dispatch_base_v120(p_action,p_data);';
 IF strpos(src,old_part)=0 THEN RAISE EXCEPTION 'Unexpected workflow dispatch';END IF;
 src:=replace(src,old_part,' PERFORM private.la_rep_workflow_guard_v133(p_action,p_data);'||E'\n'||old_part);
 old_part:=' END IF;RETURN result;';
 IF strpos(src,old_part)=0 THEN RAISE EXCEPTION 'Unexpected workflow result';END IF;
 src:=replace(src,old_part,E' END IF;\n IF p_action=''get'' AND result#>>''{case,kind}''=''customer'' THEN result:=jsonb_set(result,''{case}'',result->''case''||jsonb_build_object(''task_representation'',private.la_rep_context_v133((result#>>''{case,id}'')::uuid),''has_task_representation'',private.la_rep_history_visible_v133((result#>>''{case,id}'')::uuid)));\n ELSIF p_action=''step_save'' THEN result:=result||jsonb_build_object(''representation_ended'',private.la_rep_ended_v133(nullif(p_data->>''id'','''')::uuid));END IF;RETURN result;');
 EXECUTE src;
 SELECT pg_get_functiondef('private.la_management_v100(text,jsonb)'::regprocedure) INTO src;
 old_part:='AND NOT private.la_team_advisor_access_v132(a.responsible_email)';
 IF strpos(src,old_part)=0 THEN RAISE EXCEPTION 'Unexpected action delegation guard';END IF;
 src:=replace(src,old_part,old_part||' AND NOT private.la_rep_action_access_v133(a.id)');
 old_part:='END IF;RETURN to_jsonb(a);';IF strpos(src,old_part)=0 THEN RAISE EXCEPTION 'Unexpected action representation context';END IF;src:=replace(src,old_part,'END IF;RETURN to_jsonb(a)||jsonb_build_object(''task_representation'',private.la_rep_action_context_v133(a.id));');
 EXECUTE src;
 SELECT pg_get_functiondef('private.la_team_workdesk_v132(jsonb)'::regprocedure) INTO src;
 old_part:='OR private.la_team_advisor_access_v132(a.responsible_email))';
 IF strpos(src,old_part)=0 THEN RAISE EXCEPTION 'Unexpected workdesk action scope';END IF;
 src:=replace(src,old_part,'OR private.la_team_advisor_access_v132(a.responsible_email) OR private.la_rep_action_access_v133(a.id))');
 old_part:=' ),scoped AS(';
 IF strpos(src,old_part)=0 THEN RAISE EXCEPTION 'Unexpected workdesk scope';END IF;
 src:=replace(src,old_part,$replace$ ),effective AS(
  SELECT t.source,t.id,t.kind,t.person_key,t.person_name,t.title,coalesce(r.assignment_text,t.next_action) next_action,
   coalesce(p.email,t.responsible_email) responsible_email,coalesce(r.required_by,t.due_at) due_at,t.status,t.phase,t.iso_point,
   t.responsible_email original_responsible_email,r.id representation_id,r.original_profile_id,r.appointed_by,
   CASE WHEN r.id IS NOT NULL THEN (SELECT coalesce(nullif(full_name,''),email) FROM public.profiles WHERE id=r.original_profile_id) END original_responsible_name,
   private.la_rep_can_assign_v133(t.source,t.id) can_represent,
   EXISTS(SELECT 1 FROM private.la_task_representations_v133 h WHERE h.source=t.source AND (CASE WHEN t.source='case' THEN h.case_id ELSE h.action_id END)=t.id AND (manager OR auth.uid() IN(h.original_profile_id,h.deputy_profile_id,h.appointed_by))) can_manage_representation
  FROM candidates t LEFT JOIN LATERAL private.la_rep_current_v133(t.source,t.id) r ON t.source IN('case','action')
  LEFT JOIN public.profiles p ON p.id=r.deputy_profile_id
 ),scoped AS($replace$);
 old_part:='CASE WHEN manager THEN lower(t.responsible_email) IS DISTINCT FROM actor_email ELSE private.la_team_advisor_access_v132(t.responsible_email) END AS is_team,';
 IF strpos(src,old_part)=0 THEN RAISE EXCEPTION 'Unexpected workdesk team decision';END IF;
 src:=replace(src,old_part,'(lower(t.responsible_email) IS DISTINCT FROM actor_email AND (manager OR private.la_team_advisor_access_v132(t.responsible_email) OR private.la_team_advisor_access_v132(t.original_responsible_email) OR auth.uid()=t.original_profile_id OR auth.uid()=t.appointed_by)) AS is_team,');
 src:=replace(src,'FROM candidates t'||E'\n )','FROM effective t'||E'\n )');
 src:=replace(src,'''can_team'',v_can_team,''own_count''','''can_team'',(v_can_team OR v_team>0),''own_count''');
 EXECUTE src;
END;
$patch$;

REVOKE ALL ON FUNCTION private.la_rep_member_v133(uuid,uuid),private.la_rep_task_v133(text,uuid),private.la_rep_effective_v133(private.la_task_representations_v133),private.la_rep_current_v133(text,uuid),private.la_rep_action_access_v133(uuid),private.la_rep_can_assign_v133(text,uuid),private.la_rep_source_changed_v133(),private.la_rep_context_v133(uuid),private.la_rep_ended_v133(uuid),private.la_rep_workflow_guard_v133(text,jsonb),private.la_rep_file_guard_v133(),private.la_rep_history_visible_v133(uuid),private.la_rep_action_context_v133(uuid) FROM PUBLIC,anon,authenticated,service_role;
