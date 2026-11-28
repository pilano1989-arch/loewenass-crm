-- Team membership reuses the applicant record; configuration and execution share one source.
ALTER TABLE private.la_workflow_cases_v91
 ADD COLUMN onboarding_lead_id uuid REFERENCES public.profiles(id) ON DELETE RESTRICT,
 ADD COLUMN onboarding_profile_id uuid UNIQUE REFERENCES public.profiles(id) ON DELETE SET NULL,
 ADD COLUMN onboarding_partner_at timestamptz,ADD COLUMN onboarding_partner_by uuid,
 ADD COLUMN onboarding_level integer NOT NULL DEFAULT 1 CHECK(onboarding_level BETWEEN 1 AND 9);
CREATE INDEX la_onboarding_lead_v119 ON private.la_workflow_cases_v91(onboarding_lead_id) WHERE kind='onboarding';
CREATE TABLE private.la_team_reporting_v119(
 id uuid PRIMARY KEY REFERENCES public.profiles(id) ON DELETE CASCADE,
 lead_profile_id uuid REFERENCES public.profiles(id) ON DELETE RESTRICT,level integer NOT NULL DEFAULT 1 CHECK(level BETWEEN 1 AND 9),
 revision integer NOT NULL DEFAULT 1,updated_by uuid NOT NULL,updated_at timestamptz NOT NULL DEFAULT now(),CHECK(id IS DISTINCT FROM lead_profile_id)
);
CREATE INDEX la_team_reporting_lead_v119 ON private.la_team_reporting_v119(lead_profile_id);
ALTER TABLE private.la_team_reporting_v119 ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON private.la_team_reporting_v119 FROM PUBLIC,anon,authenticated,service_role;

CREATE VIEW private.la_team_roster_v119 WITH(security_invoker=true) AS
 WITH cases AS(SELECT c.id,c.person_name,c.person_email,c.phone,c.onboarding_lead_id,c.onboarding_partner_at,c.onboarding_level,c.revision,c.onboarding_abort,c.lifecycle,coalesce(c.onboarding_profile_id,f.partner_profile_id) AS linked_profile FROM private.la_workflow_cases_v91 c LEFT JOIN private.la_partner_forms_v114 f ON f.case_id=c.id WHERE c.kind='onboarding'),
 staff AS(SELECT p.* FROM public.profiles p JOIN public.staff_access s ON lower(s.email)=lower(p.email) AND s.role=p.role AND s.is_active WHERE p.is_active AND p.archived_at IS NULL AND p.role IN('admin','backoffice','advisor'))
 SELECT p.id,p.id AS profile_id,c.id AS case_id,coalesce(c.onboarding_lead_id,r.lead_profile_id) AS lead_id,
 CASE WHEN c.id IS NOT NULL AND c.onboarding_partner_at IS NULL THEN coalesce(nullif(c.person_name,''),nullif(p.full_name,''),p.email) ELSE coalesce(nullif(p.full_name,''),c.person_name,p.email) END AS name,CASE WHEN c.id IS NOT NULL AND c.onboarding_partner_at IS NULL THEN coalesce(nullif(c.person_email,''),p.email) ELSE p.email END AS email,coalesce(nullif(c.phone,''),p.phone,'') AS phone,p.role,
 CASE WHEN c.onboarding_abort IS NOT NULL THEN 'ended' WHEN c.id IS NULL OR c.onboarding_partner_at IS NOT NULL THEN 'active' WHEN c.lifecycle='closed' THEN 'ended' ELSE 'onboarding' END AS status,
 CASE WHEN c.id IS NOT NULL THEN c.onboarding_level ELSE coalesce(r.level,1) END AS level,coalesce(c.revision,r.revision,0) AS revision,true AS is_active,c.onboarding_partner_at
 FROM staff p LEFT JOIN cases c ON c.linked_profile=p.id LEFT JOIN private.la_team_reporting_v119 r ON r.id=p.id
 UNION ALL
 SELECT c.id,c.linked_profile,c.id,c.onboarding_lead_id,c.person_name,c.person_email,c.phone,'advisor',
 CASE WHEN c.onboarding_abort IS NOT NULL THEN 'ended' WHEN c.onboarding_partner_at IS NOT NULL THEN 'active' WHEN c.lifecycle='closed' THEN 'ended' ELSE 'onboarding' END,
 c.onboarding_level,c.revision,true,c.onboarding_partner_at FROM cases c WHERE NOT EXISTS(SELECT 1 FROM staff p WHERE p.id=c.linked_profile);
REVOKE ALL ON private.la_team_roster_v119 FROM PUBLIC,anon,authenticated,service_role;

CREATE FUNCTION private.la_team_branch_v119(root_id uuid) RETURNS SETOF uuid LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 WITH RECURSIVE branch(id) AS(SELECT root_id UNION SELECT r.profile_id FROM private.la_team_roster_v119 r JOIN branch b ON r.lead_id=b.id WHERE r.profile_id IS NOT NULL AND r.status<>'ended') SELECT id FROM branch;
$$;
CREATE FUNCTION private.la_team_assert_v119() RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE role_name text:=private.la_management_role_v100();rest jsonb;
BEGIN
 IF auth.uid() IS NULL OR role_name IS NULL THEN RAISE EXCEPTION USING ERRCODE='42501',MESSAGE='Kein Zugriff auf die Teamstruktur.';END IF;
 rest:=private.la_crm_rest_v80('status',NULL);IF rest->>'ok' IS DISTINCT FROM 'true' OR rest->>'locked' IS DISTINCT FROM 'false' THEN RAISE EXCEPTION USING ERRCODE='42501',MESSAGE='Die CRM-Sitzung ist gesperrt oder abgelaufen.';END IF;RETURN role_name;
END;$$;
CREATE FUNCTION private.la_team_leaders_v119() RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 SELECT coalesce(jsonb_agg(jsonb_build_object('id',r.profile_id,'name',r.name,'email',r.email) ORDER BY r.name,r.profile_id),'[]') FROM private.la_team_roster_v119 r WHERE private.la_management_role_v100() IS NOT NULL AND r.profile_id IS NOT NULL AND r.role IN('admin','advisor') AND r.status='active' AND (private.la_management_role_v100() IN('admin','backoffice') OR r.profile_id IN(SELECT private.la_team_branch_v119(auth.uid())));
$$;
CREATE FUNCTION private.la_team_validate_lead_v119(p_lead_id uuid,member_profile uuid DEFAULT NULL) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE role_name text:=private.la_management_role_v100();
BEGIN
 IF p_lead_id IS NULL OR NOT EXISTS(SELECT 1 FROM private.la_team_roster_v119 r WHERE r.profile_id=p_lead_id AND r.role IN('admin','advisor') AND r.status='active') THEN RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Bitte eine aktive Führungskraft aus dem bestehenden Vertrieb auswählen.';END IF;
 IF member_profile IS NOT NULL AND p_lead_id IN(SELECT private.la_team_branch_v119(member_profile)) THEN RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Die Zuordnung würde einen Kreis in der Teamstruktur bilden.';END IF;
END;$$;

ALTER FUNCTION private.la_wf_access_v91(uuid,boolean) RENAME TO la_wf_access_base_v119;
CREATE FUNCTION private.la_wf_access_v91(p_case uuid,p_write boolean DEFAULT false) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 SELECT coalesce(private.la_wf_access_base_v119(p_case,p_write) OR (private.la_management_role_v100()='advisor' AND EXISTS(SELECT 1 FROM private.la_workflow_cases_v91 c WHERE c.id=p_case AND c.kind='onboarding' AND c.onboarding_lead_id IN(SELECT private.la_team_branch_v119(auth.uid())))) OR (NOT p_write AND private.la_management_role_v100() IS NOT NULL AND EXISTS(SELECT 1 FROM private.la_workflow_cases_v91 c LEFT JOIN private.la_partner_forms_v114 f ON f.case_id=c.id WHERE c.id=p_case AND c.kind='onboarding' AND coalesce(c.onboarding_profile_id,f.partner_profile_id)=auth.uid())),false);
$$;
CREATE FUNCTION private.la_team_case_guard_v119() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE bound_id uuid;
BEGIN
 IF NEW.kind<>'onboarding' THEN RETURN NEW;END IF;
 IF TG_OP='INSERT' AND EXISTS(SELECT 1 FROM public.profiles p WHERE p.id=NEW.id) THEN RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Die Bewerberkennung wird bereits für einen Systemzugang verwendet.';END IF;
 IF TG_OP='INSERT' AND private.la_management_role_v100()='advisor' AND NEW.onboarding_lead_id NOT IN(SELECT private.la_team_branch_v119(auth.uid())) THEN RAISE EXCEPTION USING ERRCODE='42501',MESSAGE='Eine Führungskraft aus deiner eigenen Struktur auswählen.';END IF;
 IF TG_OP='INSERT' OR NEW.onboarding_lead_id IS DISTINCT FROM OLD.onboarding_lead_id OR NEW.onboarding_profile_id IS DISTINCT FROM OLD.onboarding_profile_id THEN
  PERFORM pg_advisory_xact_lock(hashtext('la_team_structure_v119'));
  SELECT coalesce(NEW.onboarding_profile_id,f.partner_profile_id) INTO bound_id FROM (SELECT 1) seed LEFT JOIN private.la_partner_forms_v114 f ON f.case_id=NEW.id;
  IF TG_OP='INSERT' OR NEW.onboarding_lead_id IS NOT NULL THEN PERFORM private.la_team_validate_lead_v119(NEW.onboarding_lead_id,bound_id);END IF;
  IF NEW.onboarding_profile_id IS NOT NULL AND EXISTS(SELECT 1 FROM private.la_partner_forms_v114 f WHERE f.partner_profile_id=NEW.onboarding_profile_id AND f.case_id<>NEW.id) THEN RAISE EXCEPTION USING ERRCODE='23505',MESSAGE='Dieses Konto ist bereits einer anderen Person zugeordnet.';END IF;
 END IF;
 IF TG_OP='UPDATE' AND OLD.onboarding_partner_at IS NOT NULL AND (NEW.onboarding_partner_at IS DISTINCT FROM OLD.onboarding_partner_at OR NEW.lifecycle<>'closed' OR NEW.steps IS DISTINCT FROM OLD.steps OR NEW.template IS DISTINCT FROM OLD.template OR NEW.onboarding_fields IS DISTINCT FROM OLD.onboarding_fields OR NEW.onboarding_template_files IS DISTINCT FROM OLD.onboarding_template_files OR NEW.person_name IS DISTINCT FROM OLD.person_name OR NEW.person_email IS DISTINCT FROM OLD.person_email OR NEW.phone IS DISTINCT FROM OLD.phone OR NEW.owner_email IS DISTINCT FROM OLD.owner_email OR NEW.next_action IS DISTINCT FROM OLD.next_action OR NEW.due_at IS DISTINCT FROM OLD.due_at OR NEW.onboarding_partner_by IS DISTINCT FROM OLD.onboarding_partner_by OR NEW.onboarding_abort IS NOT NULL) THEN RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Die abgeschlossene Einarbeitung bleibt als Nachweis erhalten. Die Person wird im Team verwaltet.';END IF;
 RETURN NEW;
END;$$;
CREATE TRIGGER la_team_case_guard_v119 BEFORE INSERT OR UPDATE ON private.la_workflow_cases_v91 FOR EACH ROW EXECUTE FUNCTION private.la_team_case_guard_v119();
CREATE FUNCTION private.la_team_forms_guard_v119() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE c private.la_workflow_cases_v91%rowtype;
BEGIN
 PERFORM pg_advisory_xact_lock(hashtext('la_team_structure_v119'));SELECT * INTO c FROM private.la_workflow_cases_v91 WHERE id=NEW.case_id;
 IF NEW.partner_profile_id IS NOT NULL THEN
  IF EXISTS(SELECT 1 FROM private.la_workflow_cases_v91 other WHERE other.id<>NEW.case_id AND other.onboarding_profile_id=NEW.partner_profile_id) OR (c.onboarding_profile_id IS NOT NULL AND c.onboarding_profile_id<>NEW.partner_profile_id) THEN RAISE EXCEPTION USING ERRCODE='23505',MESSAGE='Dieses Konto gehört bereits zu einer anderen Teamzuordnung.';END IF;
  IF c.onboarding_lead_id IS NOT NULL THEN PERFORM private.la_team_validate_lead_v119(c.onboarding_lead_id,NEW.partner_profile_id);END IF;
 END IF;RETURN NEW;
END;$$;
CREATE TRIGGER la_team_forms_guard_v119 BEFORE INSERT OR UPDATE OF partner_profile_id ON private.la_partner_forms_v114 FOR EACH ROW EXECUTE FUNCTION private.la_team_forms_guard_v119();

CREATE FUNCTION private.la_team_complete_v119(cid uuid) RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE c private.la_workflow_cases_v91%rowtype;pid uuid;
BEGIN
 PERFORM pg_advisory_xact_lock(hashtext('la_team_structure_v119'));SELECT * INTO c FROM private.la_workflow_cases_v91 WHERE id=cid FOR UPDATE;
 IF c.kind<>'onboarding' OR NOT private.la_wf_access_v91(cid,true) OR c.onboarding_abort IS NOT NULL OR c.lifecycle='closed' THEN RETURN false;END IF;
 IF EXISTS(SELECT 1 FROM jsonb_array_elements(c.template->'steps') s WHERE coalesce(c.steps->(s->>'id')->>'status','open') NOT IN('done','na')) THEN RETURN false;END IF;
 SELECT partner_profile_id INTO pid FROM private.la_partner_forms_v114 WHERE case_id=cid;pid:=coalesce(c.onboarding_profile_id,pid);
 PERFORM private.la_team_validate_lead_v119(c.onboarding_lead_id,pid);
 UPDATE private.la_workflow_cases_v91 SET onboarding_profile_id=pid,onboarding_partner_at=now(),onboarding_partner_by=auth.uid(),lifecycle='closed',revision=revision+1,updated_at=now() WHERE id=cid;
 PERFORM private.la_wf_event_v91(cid,'Onboarding abgeschlossen · Vertriebspartner im Team',jsonb_build_object('team_member',coalesce(pid,cid)));
 RETURN true;
END;$$;

CREATE FUNCTION private.la_team_v119(p_action text,p_data jsonb DEFAULT '{}') RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE actor uuid:=auth.uid();role_name text:=private.la_team_assert_v119();manager boolean:=role_name IN('admin','backoffice');member private.la_team_roster_v119%rowtype;c private.la_workflow_cases_v91%rowtype;r private.la_team_reporting_v119%rowtype;
 mid uuid;lead_id uuid;level_value integer;account_id uuid;payload jsonb;search_text text:=left(trim(coalesce(p_data->>'search','')),160);status_value text:=coalesce(p_data->>'status','');
BEGIN
 IF jsonb_typeof(p_data) IS DISTINCT FROM 'object' OR octet_length(p_data::text)>8000 THEN RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Ungültige Teamangaben.';END IF;
 IF p_action='leaders' THEN RETURN private.la_team_leaders_v119();END IF;
 IF p_action='list' THEN
  IF status_value NOT IN('','active','onboarding','ended') THEN RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Ungültiger Teamstatus.';END IF;
  RETURN jsonb_build_object('can_manage',manager,'leaders',private.la_team_leaders_v119(),'members',coalesce((SELECT jsonb_agg(to_jsonb(x) ORDER BY x.name,x.id) FROM (SELECT m.*,coalesce(nullif(p.full_name,''),p.email) AS lead_name FROM private.la_team_roster_v119 m LEFT JOIN public.profiles p ON p.id=m.lead_id WHERE (manager OR m.profile_id=actor OR m.lead_id IN(SELECT private.la_team_branch_v119(actor))) AND (status_value<>'' AND m.status=status_value OR status_value='' AND m.status<>'ended') AND (search_text='' OR concat_ws(' ',m.name,m.email) ILIKE '%'||search_text||'%')) x),'[]'));
 END IF;
 mid:=nullif(p_data->>'id','')::uuid;
 SELECT * INTO member FROM private.la_team_roster_v119 m WHERE m.id=mid OR m.case_id=mid;
 IF member.id IS NULL OR NOT coalesce(manager OR member.profile_id=actor OR member.lead_id IN(SELECT private.la_team_branch_v119(actor)),false) THEN RAISE EXCEPTION USING ERRCODE='42501',MESSAGE='Diese Person gehört nicht zu deiner zugänglichen Teamstruktur.';END IF;
 IF p_action='get' THEN
  RETURN jsonb_build_object('member',to_jsonb(member),'can_manage',manager,'accounts',CASE WHEN role_name='admin' THEN coalesce((SELECT jsonb_agg(jsonb_build_object('id',p.id,'name',coalesce(nullif(p.full_name,''),p.email),'email',p.email) ORDER BY p.full_name,p.id) FROM public.profiles p JOIN public.staff_access a ON lower(a.email)=lower(p.email) AND a.role=p.role AND a.is_active WHERE p.is_active AND p.archived_at IS NULL AND p.role IN('admin','advisor') AND NOT EXISTS(SELECT 1 FROM private.la_workflow_cases_v91 other LEFT JOIN private.la_partner_forms_v114 f ON f.case_id=other.id WHERE other.id IS DISTINCT FROM member.case_id AND coalesce(other.onboarding_profile_id,f.partner_profile_id)=p.id)),'[]') ELSE '[]'::jsonb END,'leaders',private.la_team_leaders_v119(),'key_task',CASE WHEN member.case_id IS NOT NULL THEN private.la_key_task_v96(member.case_id)||jsonb_build_object('can_manage',manager) END,
  'assignments',coalesce((SELECT jsonb_agg(to_jsonb(a)||jsonb_build_object('key_number',k.key_number,'kind',k.kind,'label',k.label,'state',k.state) ORDER BY a.created_at DESC) FROM private.la_team_key_assignments_v96 a JOIN private.la_team_keys_v96 k ON k.id=a.key_id WHERE CASE WHEN member.case_id IS NOT NULL THEN a.case_id=member.case_id OR(member.profile_id IS NOT NULL AND a.recipient_user_id=member.profile_id) ELSE a.recipient_user_id=member.profile_id OR(a.recipient_user_id IS NULL AND lower(a.recipient_email)=lower(member.email)) END),'[]'));
 ELSIF p_action='complete' THEN
  IF member.case_id IS NULL OR NOT private.la_team_complete_v119(member.case_id) THEN RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Zuerst alle vorgesehenen Onboarding-Schritte abschließen.';END IF;RETURN jsonb_build_object('saved',true);
 ELSIF p_action='account_save' THEN
  IF role_name<>'admin' OR member.case_id IS NULL THEN RAISE EXCEPTION USING ERRCODE='42501',MESSAGE='Den CRM-Zugang ordnet der Admin einer Bewerber- oder Teamakte zu.';END IF;
  PERFORM pg_advisory_xact_lock(hashtext('la_team_structure_v119'));SELECT * INTO c FROM private.la_workflow_cases_v91 WHERE id=member.case_id FOR UPDATE;account_id:=nullif(p_data->>'profile_id','')::uuid;
  IF c.revision<>coalesce((p_data->>'revision')::int,-1) THEN RAISE EXCEPTION USING ERRCODE='40001',MESSAGE='Die Teamzuordnung wurde geändert. Bitte erneut laden.';END IF;
  IF account_id IS NULL OR NOT EXISTS(SELECT 1 FROM public.profiles p JOIN public.staff_access a ON lower(a.email)=lower(p.email) AND a.role=p.role AND a.is_active WHERE p.id=account_id AND p.is_active AND p.archived_at IS NULL AND p.role IN('admin','advisor')) THEN RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Bitte einen aktiven Vertriebspartnerzugang auswählen.';END IF;
  IF member.profile_id IS NOT NULL AND member.profile_id<>account_id THEN RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Ein bereits zugeordneter Zugang wird nicht auf eine andere Person übertragen.';END IF;
  PERFORM private.la_team_validate_lead_v119(c.onboarding_lead_id,account_id);
  UPDATE private.la_workflow_cases_v91 SET onboarding_profile_id=account_id,revision=revision+1,updated_at=now() WHERE id=c.id;
  UPDATE private.la_team_key_assignments_v96 SET recipient_user_id=account_id,revision=revision+1 WHERE case_id=c.id AND recipient_user_id IS NULL;
  RETURN jsonb_build_object('saved',true);
 ELSIF p_action='reporting_save' THEN
  IF NOT manager THEN RAISE EXCEPTION USING ERRCODE='42501',MESSAGE='Die Teamzuordnung verwalten Admin und Backoffice.';END IF;
  PERFORM pg_advisory_xact_lock(hashtext('la_team_structure_v119'));SELECT * INTO member FROM private.la_team_roster_v119 m WHERE m.id=mid OR m.case_id=mid;lead_id:=nullif(p_data->>'lead_id','')::uuid;level_value:=(p_data->>'level')::integer;
  IF level_value IS NULL OR level_value NOT BETWEEN 1 AND 9 THEN RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Bitte eine gültige Karrierestufe auswählen.';END IF;
  IF lead_id IS NULL AND (member.case_id IS NOT NULL OR member.role<>'admin') THEN RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Bitte eine Führungskraft auswählen.';END IF;
  IF lead_id IS NOT NULL THEN PERFORM private.la_team_validate_lead_v119(lead_id,member.profile_id);END IF;
  IF member.case_id IS NOT NULL THEN
   SELECT * INTO c FROM private.la_workflow_cases_v91 WHERE id=member.case_id FOR UPDATE;
   IF c.revision<>coalesce((p_data->>'revision')::int,-1) THEN RAISE EXCEPTION USING ERRCODE='40001',MESSAGE='Die Teamzuordnung wurde geändert. Bitte erneut laden.';END IF;
   UPDATE private.la_workflow_cases_v91 SET onboarding_lead_id=lead_id,onboarding_level=level_value,revision=revision+1,updated_at=now() WHERE id=c.id;
  ELSE
   SELECT * INTO r FROM private.la_team_reporting_v119 WHERE id=member.profile_id FOR UPDATE;
   IF coalesce(r.revision,0)<>coalesce((p_data->>'revision')::int,-1) THEN RAISE EXCEPTION USING ERRCODE='40001',MESSAGE='Die Teamzuordnung wurde geändert. Bitte erneut laden.';END IF;
   INSERT INTO private.la_team_reporting_v119(id,lead_profile_id,level,updated_by) VALUES(member.profile_id,lead_id,level_value,actor) ON CONFLICT(id) DO UPDATE SET lead_profile_id=excluded.lead_profile_id,level=excluded.level,revision=private.la_team_reporting_v119.revision+1,updated_by=actor,updated_at=now();
  END IF;RETURN jsonb_build_object('saved',true);
 END IF;RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Unbekannte Teamaktion.';
END;$$;
CREATE FUNCTION public.la_team_v119(p_action text,p_data jsonb DEFAULT '{}') RETURNS jsonb LANGUAGE sql SECURITY INVOKER SET search_path='' AS $$SELECT private.la_team_v119(p_action,p_data);$$;

ALTER FUNCTION private.la_workflow_dispatch_v116(text,jsonb) RENAME TO la_workflow_dispatch_base_v118;
CREATE FUNCTION private.la_workflow_dispatch_v116(p_action text,p_data jsonb DEFAULT '{}') RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE payload jsonb:=p_data;result jsonb;cid uuid;leader uuid;leader_email text;c private.la_workflow_cases_v91%rowtype;role_name text:=private.la_wf_role_v91();
BEGIN
 IF p_action='create' AND p_data->>'kind'='onboarding' THEN
  PERFORM private.la_team_assert_v119();PERFORM pg_advisory_xact_lock(hashtext('la_team_structure_v119'));leader:=nullif(p_data->>'onboarding_lead_id','')::uuid;PERFORM private.la_team_validate_lead_v119(leader);IF role_name='advisor' AND leader NOT IN(SELECT private.la_team_branch_v119(auth.uid())) THEN RAISE EXCEPTION USING ERRCODE='42501',MESSAGE='Eine Führungskraft aus deiner eigenen Struktur auswählen.';END IF;
  SELECT lower(email) INTO leader_email FROM public.profiles WHERE id=leader;payload:=payload||jsonb_build_object('owner_email',CASE WHEN role_name IN('admin','backoffice') THEN leader_email ELSE (SELECT lower(email) FROM public.profiles WHERE id=auth.uid()) END);
 ELSIF p_action='step_save' AND EXISTS(SELECT 1 FROM private.la_workflow_cases_v91 WHERE id=nullif(p_data->>'id','')::uuid AND kind='onboarding') THEN PERFORM private.la_team_assert_v119();
 ELSIF p_action='list' AND p_data->>'kind'='onboarding' AND coalesce(p_data->>'onboarding_scope','running') NOT IN('running','completed','aborted','all') THEN RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Ungültige Onboarding-Auswahl.';
 END IF;
 result:=private.la_workflow_dispatch_base_v118(p_action,payload);
 IF p_action='bootstrap' THEN result:=result||jsonb_build_object('onboarding_leaders',private.la_team_leaders_v119());
 ELSIF p_action='step_save' THEN cid:=nullif(p_data->>'id','')::uuid;IF EXISTS(SELECT 1 FROM private.la_workflow_cases_v91 WHERE id=cid AND kind='onboarding') THEN PERFORM private.la_team_complete_v119(cid);END IF;
 ELSIF p_action='get' AND result#>>'{case,kind}'='onboarding' THEN
  SELECT * INTO c FROM private.la_workflow_cases_v91 WHERE id=(result#>>'{case,id}')::uuid;
  IF c.onboarding_partner_at IS NOT NULL THEN result:=jsonb_set(result,'{case,steps}',c.steps);END IF;
  result:=jsonb_set(result,'{case}',result->'case'||jsonb_build_object('onboarding_lead_name',(SELECT coalesce(nullif(p.full_name,''),p.email) FROM public.profiles p WHERE p.id=c.onboarding_lead_id),'can_edit',coalesce((result#>>'{case,can_edit}')::boolean,false) AND c.onboarding_partner_at IS NULL));
 END IF;RETURN result;
END;$$;

ALTER FUNCTION private.la_onboarding_lifecycle_v118(text,jsonb) RENAME TO la_onboarding_lifecycle_base_v118;
CREATE FUNCTION private.la_onboarding_lifecycle_v118(p_action text,p_data jsonb DEFAULT '{}') RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE result jsonb;converted boolean;
BEGIN
 IF p_action IN('delete_prepare','delete_finish') AND private.la_management_role_v100()='admin' AND private.la_wf_access_v91(nullif(p_data->>'case_id','')::uuid,true) AND EXISTS(SELECT 1 FROM private.la_workflow_cases_v91 WHERE id=nullif(p_data->>'case_id','')::uuid AND onboarding_partner_at IS NOT NULL) THEN RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Diese Person ist bereits Vertriebspartner. Die Einarbeitung bleibt als Nachweis im Team erhalten.';END IF;
 result:=private.la_onboarding_lifecycle_base_v118(p_action,p_data);
 IF p_action='deletion_info' AND EXISTS(SELECT 1 FROM private.la_workflow_cases_v91 WHERE id=nullif(p_data->>'case_id','')::uuid AND onboarding_partner_at IS NOT NULL) THEN result:=result||jsonb_build_object('blocker','Diese Person ist bereits Vertriebspartner. Die Einarbeitung bleibt als Nachweis im Team erhalten.');END IF;RETURN result;
END;$$;

REVOKE ALL ON FUNCTION private.la_team_branch_v119(uuid),private.la_team_assert_v119(),private.la_team_leaders_v119(),private.la_team_validate_lead_v119(uuid,uuid),private.la_team_case_guard_v119(),private.la_team_forms_guard_v119(),private.la_team_complete_v119(uuid),private.la_team_v119(text,jsonb),public.la_team_v119(text,jsonb),private.la_workflow_dispatch_v116(text,jsonb),private.la_workflow_dispatch_base_v118(text,jsonb),private.la_onboarding_lifecycle_v118(text,jsonb),private.la_onboarding_lifecycle_base_v118(text,jsonb),private.la_wf_access_v91(uuid,boolean),private.la_wf_access_base_v119(uuid,boolean) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION private.la_team_v119(text,jsonb),public.la_team_v119(text,jsonb),private.la_workflow_dispatch_v116(text,jsonb),private.la_onboarding_lifecycle_v118(text,jsonb),private.la_wf_access_v91(uuid,boolean) TO authenticated;
NOTIFY pgrst,'reload schema';

-- Preserve existing customer logic; applicant insert and list use the shared team lifecycle.
CREATE OR REPLACE FUNCTION private.la_workflow_v91(p_action text,p_data jsonb DEFAULT '{}') RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE
 actor uuid:=(SELECT auth.uid());actor_role text:=private.la_wf_role_v91();actor_email text;
 c private.la_workflow_cases_v91%rowtype; settings private.la_workflow_settings_v91%rowtype;
 rating private.la_workflow_ratings_v91%rowtype;task private.la_workflow_quality_v91%rowtype;f private.la_workflow_files_v91%rowtype;
 cid uuid;newid uuid;stepid text;payload jsonb;definition jsonb;previous jsonb;checks jsonb;item jsonb;arr jsonb;result jsonb;
 i integer;j integer;v_status text;outcome text;reason text;v_email text;newscore numeric;oldscore numeric;proof uuid;
BEGIN
 IF actor IS NULL OR actor_role IS NULL THEN RAISE EXCEPTION USING ERRCODE='42501',MESSAGE='Kein Zugriff auf interne Prozesse.';END IF;
 IF p_data IS NULL OR jsonb_typeof(p_data)<>'object' OR octet_length(p_data::text)>80000 THEN RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Ungültige Prozessdaten.';END IF;
 SELECT lower(p.email) INTO actor_email FROM public.profiles p WHERE p.id=actor;
 SELECT * INTO settings FROM private.la_workflow_settings_v91 WHERE id=true;
 settings.templates:=jsonb_set(settings.templates,'{onboarding}',private.la_key_template_v96(settings.templates->'onboarding'));
 IF p_action='bootstrap' THEN
  RETURN jsonb_build_object('settings',to_jsonb(settings),'owners',coalesce((SELECT jsonb_agg(jsonb_build_object('email',s.email,'name',coalesce(nullif(s.full_name,''),s.email),'role',s.role) ORDER BY s.full_name) FROM public.staff_access s WHERE s.is_active AND (actor_role IN('admin','backoffice') OR lower(s.email)=actor_email)),'[]'::jsonb),'role',actor_role,'materials',coalesce((SELECT jsonb_agg(f0) FROM private.la_workflow_files_v91 f0 WHERE f0.case_id IS NULL AND (f0.confirmed OR f0.created_by=actor OR actor_role='admin')),'[]'::jsonb));
 ELSIF p_action='summaries' THEN
  IF actor_role NOT IN('admin','backoffice') OR jsonb_typeof(p_data->'customer_ids') IS DISTINCT FROM 'array' OR jsonb_array_length(p_data->'customer_ids')>1000 THEN RAISE EXCEPTION USING ERRCODE='42501',MESSAGE='Kein Zugriff auf diese Kundenübersicht.';END IF;
  RETURN coalesce((SELECT jsonb_object_agg(x.customer_id,x.data) FROM (SELECT DISTINCT ON(c0.customer_id) c0.customer_id,jsonb_build_object('count',count(*) OVER(PARTITION BY c0.customer_id),'phase',private.la_wf_phase_v91(c0.kind,c0.steps,c0.template),'next_action',c0.next_action,'due_at',c0.due_at) AS data FROM private.la_workflow_cases_v91 c0 WHERE c0.kind='customer' AND private.la_wf_access_v91(c0.id) AND c0.customer_id::text IN(SELECT jsonb_array_elements_text(p_data->'customer_ids')) ORDER BY c0.customer_id,(c0.lifecycle='active') DESC,c0.updated_at DESC)x),'{}'::jsonb);
 ELSIF p_action='customers' THEN
  IF actor_role NOT IN('admin','backoffice') THEN RAISE EXCEPTION USING ERRCODE='42501',MESSAGE='Kundenzuordnung ist nur für Admin und Backoffice möglich.';END IF;
  RETURN coalesce((SELECT jsonb_agg(x) FROM (SELECT p.id,p.full_name,p.email,p.phone FROM public.profiles p WHERE p.role='customer' AND p.is_active AND p.archived_at IS NULL AND (coalesce(p_data->>'search','')='' OR concat_ws(' ',p.full_name,p.email) ILIKE '%'||left(p_data->>'search',160)||'%') ORDER BY p.full_name LIMIT 50)x),'[]'::jsonb);
 ELSIF p_action='settings_save' THEN
  IF actor_role<>'admin' THEN RAISE EXCEPTION USING ERRCODE='42501',MESSAGE='Nur Admins dürfen Prozessvorlagen und Links ändern.';END IF;
  IF settings.revision<>coalesce((p_data->>'revision')::integer,-1) THEN RAISE EXCEPTION USING ERRCODE='40001',MESSAGE='Die Einstellungen wurden zwischenzeitlich geändert. Bitte aktualisieren.';END IF;
  IF coalesce(p_data->>'calendly_url','') !~ '^https://([a-zA-Z0-9-]+\.)?calendly\.com/[A-Za-z0-9/_?=&%#.+-]*$' OR (coalesce(p_data->>'provenexpert_url','')<>'' AND p_data->>'provenexpert_url' !~ '^https://([a-zA-Z0-9-]+\.)?provenexpert\.com/[A-Za-z0-9/_?=&%#.+-]*$') THEN RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Bitte gültige HTTPS-Links von Calendly und ProvenExpert verwenden.';END IF;
  payload:=p_data->'templates';
  payload:=jsonb_set(payload,'{onboarding}',private.la_key_template_v96(payload->'onboarding'));
  FOREACH v_status IN ARRAY ARRAY['customer','onboarding'] LOOP
   IF jsonb_typeof(payload->v_status->'steps') IS DISTINCT FROM 'array' OR jsonb_array_length(payload->v_status->'steps')<>8 THEN RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Jede Prozessvorlage benötigt ihre acht festgelegten Module.';END IF;
   FOR i IN 0..7 LOOP
    item:=payload->v_status->'steps'->i;
    IF item->>'id' IS DISTINCT FROM settings.templates->v_status->'steps'->i->>'id' OR char_length(trim(coalesce(item->>'title',''))) NOT BETWEEN 1 AND 100 OR char_length(coalesce(item->>'description',''))>1000 OR jsonb_typeof(item->'checks') IS DISTINCT FROM 'array' OR jsonb_array_length(item->'checks') NOT BETWEEN 1 AND (CASE WHEN v_status='onboarding' AND item->>'id'='day1' THEN 26 ELSE 25 END) THEN RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Bitte gültige Modultitel und 1 bis 25 Checkpunkte verwenden.';END IF;
    FOR definition IN SELECT value FROM jsonb_array_elements(item->'checks') LOOP
     IF (coalesce(definition->>'id','') !~ '^c[0-9]{1,3}$' AND NOT(v_status='onboarding' AND item->>'id'='day1' AND definition->>'id'='key_handover')) OR char_length(trim(coalesce(definition->>'label',''))) NOT BETWEEN 1 AND 200 THEN RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Ein Checkpunkt ist ungültig.';END IF;
    END LOOP;
    IF (SELECT count(DISTINCT value->>'id') FROM jsonb_array_elements(item->'checks'))<>jsonb_array_length(item->'checks') THEN RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Doppelte Checkpunkte sind nicht zulässig.';END IF;
   END LOOP;
   payload:=jsonb_set(payload,ARRAY[v_status,'version'],to_jsonb(settings.revision+1));
  END LOOP;
  UPDATE private.la_workflow_settings_v91 SET revision=revision+1,calendly_url=p_data->>'calendly_url',provenexpert_url=p_data->>'provenexpert_url',templates=payload,updated_at=now() WHERE id;
  PERFORM private.la_v35_write_event('betrieb','workflow_event','CRM-Prozessvorlagen und Links geändert',actor,null,'workflow_settings',null,'{}',jsonb_build_object('revision',settings.revision+1)::text);
  RETURN jsonb_build_object('saved',true);
 ELSIF p_action='list' THEN
  RETURN jsonb_build_object('rows',coalesce((SELECT jsonb_agg(x ORDER BY x.updated_at DESC,x.id) FROM (SELECT c0.*,count(*) OVER() AS total_count FROM private.la_workflow_cases_v91 c0 WHERE private.la_wf_access_v91(c0.id)
   AND c0.kind=coalesce(p_data->>'kind','customer') AND (c0.kind<>'onboarding' OR coalesce(p_data->>'onboarding_scope','running')='all' OR (coalesce(p_data->>'onboarding_scope','running')='running' AND c0.onboarding_partner_at IS NULL AND c0.onboarding_abort IS NULL AND c0.lifecycle<>'closed') OR (p_data->>'onboarding_scope'='completed' AND c0.onboarding_partner_at IS NOT NULL) OR (p_data->>'onboarding_scope'='aborted' AND c0.onboarding_abort IS NOT NULL)) AND (coalesce(p_data->>'customer_id','')='' OR c0.customer_id=(p_data->>'customer_id')::uuid)
   AND (coalesce(p_data->>'search','')='' OR concat_ws(' ',c0.person_name,c0.person_email,c0.title,c0.phone,c0.owner_email) ILIKE '%'||left(p_data->>'search',160)||'%')
   AND (coalesce(p_data->>'phase','')='' OR private.la_wf_phase_v91(c0.kind,c0.steps,c0.template)=p_data->>'phase')
   AND (coalesce(p_data->>'owner','')='' OR c0.owner_email=p_data->>'owner')
   AND (coalesce(p_data->>'lifecycle','')='' OR c0.lifecycle=p_data->>'lifecycle')
   AND (coalesce(p_data->>'outcome','')='' OR c0.steps->'qualify'->>'outcome'=p_data->>'outcome')
   AND (coalesce(p_data->>'unreviewed','false')<>'true' OR (c0.steps->'qualify'->>'outcome' IN('no_appointment','reschedule') AND c0.qualification_reviewed_at IS NULL))
   AND (coalesce(p_data->>'overdue','false')<>'true' OR (c0.due_at<now() AND c0.lifecycle<>'closed'))
   ORDER BY c0.updated_at DESC,c0.id LIMIT 50 OFFSET greatest(0,coalesce((p_data->>'offset')::integer,0)))x),'[]'::jsonb));
 ELSIF p_action='create' THEN
  cid:=(p_data->>'id')::uuid;
  SELECT * INTO c FROM private.la_workflow_cases_v91 WHERE id=cid;
  IF FOUND THEN IF c.created_by=actor THEN RETURN jsonb_build_object('id',cid);ELSE RAISE EXCEPTION USING ERRCODE='23505',MESSAGE='Diese Vorgangskennung ist bereits vergeben.';END IF;END IF;
  IF coalesce(p_data->>'kind','') NOT IN('customer','onboarding') OR char_length(trim(coalesce(p_data->>'person_name',''))) NOT BETWEEN 1 AND 160 OR char_length(trim(coalesce(p_data->>'title',''))) NOT BETWEEN 1 AND 160 OR char_length(coalesce(p_data->>'person_email',''))>254 OR char_length(coalesce(p_data->>'phone',''))>80 THEN RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Bitte Name, Vorgangstitel und gültige Kontaktdaten angeben.';END IF;
  v_email:=CASE WHEN actor_role IN('admin','backoffice') THEN lower(coalesce(nullif(p_data->>'owner_email',''),actor_email)) ELSE actor_email END;
  IF NOT EXISTS(SELECT 1 FROM public.staff_access s WHERE lower(s.email)=v_email AND s.is_active) THEN RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Die verantwortliche Person benötigt einen aktiven internen Zugang.';END IF;
  IF nullif(p_data->>'customer_id','') IS NOT NULL AND (actor_role NOT IN('admin','backoffice') OR p_data->>'kind'<>'customer' OR NOT EXISTS(SELECT 1 FROM public.profiles p WHERE p.id=(p_data->>'customer_id')::uuid AND p.role='customer' AND p.is_active AND p.archived_at IS NULL)) THEN RAISE EXCEPTION USING ERRCODE='42501',MESSAGE='Diese Kundenzuordnung ist nicht zulässig.';END IF;
  INSERT INTO private.la_workflow_cases_v91(id,kind,title,person_name,person_email,phone,customer_id,owner_email,template,created_by,onboarding_lead_id)
  VALUES(cid,p_data->>'kind',trim(p_data->>'title'),trim(p_data->>'person_name'),lower(trim(coalesce(p_data->>'person_email',''))),trim(coalesce(p_data->>'phone','')),nullif(p_data->>'customer_id','')::uuid,v_email,settings.templates->(p_data->>'kind'),actor,CASE WHEN p_data->>'kind'='onboarding' THEN nullif(p_data->>'onboarding_lead_id','')::uuid END);
  PERFORM private.la_wf_event_v91(cid,'Vorgang angelegt',jsonb_build_object('kind',p_data->>'kind'));
  RETURN jsonb_build_object('id',cid);
 ELSIF p_action IN('quality_list','quality_assign','quality_check_save') THEN
  IF actor_role NOT IN('admin','backoffice') THEN RAISE EXCEPTION USING ERRCODE='42501',MESSAGE='QM-Prüfaufträge sind nur für Admin und Backoffice zugänglich.';END IF;
  IF p_action='quality_list' THEN
   RETURN coalesce((SELECT jsonb_agg(x ORDER BY CASE WHEN x.status='closed' THEN 1 ELSE 0 END,x.due_at) FROM (SELECT q.*,c0.person_name,c0.title,r.score,r.feedback,'WF-'||left(q.case_id::text,8)||' · Bewertung' AS reference FROM private.la_workflow_quality_v91 q JOIN private.la_workflow_cases_v91 c0 ON c0.id=q.case_id JOIN private.la_workflow_ratings_v91 r ON r.id=q.rating_id WHERE private.la_wf_access_v91(c0.id) AND (coalesce(p_data->>'status','')='' OR q.status=p_data->>'status') ORDER BY CASE WHEN q.status='closed' THEN 1 ELSE 0 END,q.due_at LIMIT 100 OFFSET greatest(0,coalesce((p_data->>'offset')::integer,0)))x),'[]'::jsonb);
  END IF;
  SELECT * INTO task FROM private.la_workflow_quality_v91 WHERE id=(p_data->>'id')::uuid FOR UPDATE;
  IF NOT FOUND OR NOT private.la_wf_access_v91(task.case_id) THEN RAISE EXCEPTION USING ERRCODE='42501',MESSAGE='Der Prüfauftrag ist nicht verfügbar.';END IF;
  IF task.revision<>coalesce((p_data->>'revision')::integer,-1) THEN RAISE EXCEPTION USING ERRCODE='40001',MESSAGE='Der Prüfauftrag wurde zwischenzeitlich geändert. Bitte aktualisieren.';END IF;
  IF p_action='quality_assign' THEN
   v_email:=lower(p_data->>'responsible_email');IF NOT EXISTS(SELECT 1 FROM public.staff_access s WHERE lower(s.email)=v_email AND s.is_active AND s.role IN('admin','backoffice')) OR nullif(p_data->>'due_at','') IS NULL THEN RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Bitte QM-Verantwortung und Fälligkeit angeben.';END IF;
   UPDATE private.la_workflow_quality_v91 SET responsible_email=v_email,due_at=(p_data->>'due_at')::timestamptz,revision=revision+1,updated_at=now() WHERE id=task.id;
   PERFORM private.la_wf_event_v91(task.case_id,'QM-Prüfauftrag zugewiesen',jsonb_build_object('task_id',task.id,'responsible',v_email,'due_at',p_data->>'due_at'));
  ELSE
   payload:=p_data->'record';
   IF payload->>'reference' IS DISTINCT FROM 'WF-'||left(task.case_id::text,8)||' · Bewertung' OR nullif(payload->>'followUpOf','')::uuid IS DISTINCT FROM task.proof_id THEN RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Bitte den Prüfauftrag mit seinem aktuellen Ausgangsnachweis verwenden.';END IF;
   proof:=private.la_add_quality_check_v90(payload);
   v_status:=CASE WHEN EXISTS(SELECT 1 FROM jsonb_each_text(payload->'criteria') WHERE value='Abweichung') THEN 'followup' ELSE 'closed' END;
   UPDATE private.la_workflow_quality_v91 SET proof_id=proof,status=v_status,revision=revision+1,updated_at=now() WHERE id=task.id;
   PERFORM private.la_wf_event_v91(task.case_id,CASE WHEN v_status='closed' THEN 'QM-Prüfauftrag abgeschlossen' ELSE 'QM-Nachprüfung erforderlich' END,jsonb_build_object('task_id',task.id,'proof_id',proof));
  END IF;
  RETURN jsonb_build_object('saved',true);
 ELSIF p_action='notifications' THEN
  IF actor_role NOT IN('admin','backoffice') THEN RETURN '[]'::jsonb;END IF;
  RETURN coalesce((SELECT jsonb_agg(x) FROM (SELECT n.id,n.task_id,n.created_at,n.seen_at,'Bewertung unter vier Sternen · Qualitätscheck erforderlich' AS title FROM private.la_workflow_notifications_v91 n WHERE n.recipient_id=actor AND private.la_wf_access_v91((SELECT q.case_id FROM private.la_workflow_quality_v91 q WHERE q.id=n.task_id)) ORDER BY n.created_at DESC LIMIT 50)x),'[]'::jsonb);
 ELSIF p_action='notification_seen' THEN
  UPDATE private.la_workflow_notifications_v91 SET seen_at=now() WHERE id=(p_data->>'id')::uuid AND recipient_id=actor;RETURN jsonb_build_object('saved',true);
 ELSIF p_action='file_reserve' AND nullif(p_data->>'case_id','') IS NULL THEN
  IF actor_role<>'admin' THEN RAISE EXCEPTION USING ERRCODE='42501',MESSAGE='Nur Admins hinterlegen allgemeine Modulunterlagen.';END IF;
  IF NOT EXISTS(SELECT 1 FROM jsonb_array_elements(settings.templates->(p_data->>'kind')->'steps') s WHERE s->>'id'=p_data->>'step_id') THEN RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Das Modul ist ungültig.';END IF;
  cid:=NULL;
 ELSIF p_action IN('file_confirm') THEN
  SELECT * INTO f FROM private.la_workflow_files_v91 WHERE id=(p_data->>'id')::uuid;
  IF NOT FOUND OR (f.created_by<>actor AND actor_role NOT IN('admin','backoffice')) OR (f.case_id IS NOT NULL AND NOT private.la_wf_access_v91(f.case_id,true)) OR (f.case_id IS NULL AND actor_role<>'admin') THEN RAISE EXCEPTION USING ERRCODE='42501',MESSAGE='Kein Zugriff auf diesen Upload.';END IF;
  IF NOT EXISTS(SELECT 1 FROM storage.objects o WHERE o.bucket_id='loewenass-workflow-files' AND o.name=f.path AND (o.metadata->>'size')::bigint=f.size AND o.metadata->>'mimetype'='application/pdf') THEN RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Die PDF wurde noch nicht vollständig hochgeladen.';END IF;
  UPDATE private.la_workflow_files_v91 SET confirmed=true WHERE id=f.id;
  IF NOT f.confirmed AND f.case_id IS NOT NULL THEN PERFORM private.la_wf_event_v91(f.case_id,'PDF-Unterlage hinterlegt',jsonb_build_object('file_id',f.id,'step',f.step_id,'title',f.title));END IF;
  RETURN jsonb_build_object('saved',true);
 ELSE
  cid:=coalesce(nullif(p_data->>'case_id',''),nullif(p_data->>'id',''))::uuid;
  SELECT * INTO c FROM private.la_workflow_cases_v91 WHERE id=cid FOR UPDATE;
  IF NOT FOUND OR NOT private.la_wf_access_v91(cid,p_action NOT IN('get','customer_export')) THEN RAISE EXCEPTION USING ERRCODE='42501',MESSAGE='Dieser Vorgang ist für dein Konto nicht verfügbar.';END IF;
  IF c.kind='onboarding' THEN c.template:=private.la_key_template_v96(c.template);END IF;
  IF p_action='get' THEN
   IF c.kind='onboarding' THEN
    c.steps:=jsonb_set(c.steps,'{day1}',coalesce(c.steps->'day1','{}')||jsonb_build_object('checks',coalesce(c.steps->'day1'->'checks','{}')||jsonb_build_object('key_handover',private.la_key_resolved_v96(cid))));
   END IF;
   RETURN jsonb_build_object('key_task',CASE WHEN c.kind='onboarding' THEN private.la_key_task_v96(cid)||jsonb_build_object('can_manage',actor_role IN('admin','backoffice')) END,'case',to_jsonb(c)||jsonb_build_object('can_edit',private.la_wf_access_v91(cid,true),'can_approve',actor_role IN('admin','backoffice') OR (c.owner_email=actor_email AND c.person_email<>actor_email),'can_rate',actor_role='admin'),
    'rating',(SELECT to_jsonb(r) FROM private.la_workflow_ratings_v91 r WHERE r.case_id=cid),
    'files',coalesce((SELECT jsonb_agg(f0 ORDER BY f0.created_at DESC) FROM private.la_workflow_files_v91 f0 WHERE (f0.confirmed OR f0.created_by=actor OR actor_role IN('admin','backoffice')) AND (f0.case_id=cid OR (f0.case_id IS NULL AND f0.kind=c.kind))),'[]'::jsonb),
    'events',coalesce((SELECT jsonb_agg(e ORDER BY e.id DESC) FROM (SELECT e0.id,e0.event_label,e0.actor_name,e0.occurred_at,e0.details FROM private.la_workflow_events_v91 e0 WHERE e0.case_id=cid ORDER BY e0.id DESC LIMIT 100)e),'[]'::jsonb));
  END IF;
  IF p_action='rating_save' AND (actor_role<>'admin' OR c.kind<>'customer' OR c.case_type<>'consultation') THEN RAISE EXCEPTION USING ERRCODE='42501',MESSAGE='Nur Admins erfassen eingegangene Kundenbewertungen.';END IF;
  IF p_action='file_reserve' THEN NULL;
  ELSE
   IF c.revision<>coalesce((p_data->>'revision')::integer,-1) THEN RAISE EXCEPTION USING ERRCODE='40001',MESSAGE='Der Vorgang wurde zwischenzeitlich geändert. Bitte aktualisieren, damit keine Änderungen überschrieben werden.';END IF;
   IF p_action='case_save' THEN
    IF c.kind='onboarding' AND c.onboarding_abort IS NOT NULL THEN RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Der Bewerbungsprozess wurde abgebrochen und bleibt als Nachweis schreibgeschützt.';END IF;
    payload:=p_data->'case';v_email:=CASE WHEN actor_role IN('admin','backoffice') THEN lower(payload->>'owner_email') ELSE c.owner_email END;
    IF char_length(trim(coalesce(payload->>'title',''))) NOT BETWEEN 1 AND 160 OR char_length(trim(coalesce(payload->>'person_name',''))) NOT BETWEEN 1 AND 160 OR char_length(coalesce(payload->>'person_email',''))>254 OR char_length(coalesce(payload->>'phone',''))>80 OR char_length(coalesce(payload->>'next_action',''))>500 OR coalesce(payload->>'lifecycle','') NOT IN('active','paused','closed') OR NOT EXISTS(SELECT 1 FROM public.staff_access s WHERE lower(s.email)=v_email AND s.is_active) THEN RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Bitte gültige Kontakt-, Zuständigkeits- und Vorgangsdaten angeben.';END IF;
    IF c.lifecycle<>payload->>'lifecycle' AND trim(coalesce(p_data->>'reason',''))='' THEN RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Bitte den Grund für die Änderung des Vorgangsstatus dokumentieren.';END IF;
    IF c.customer_id IS DISTINCT FROM nullif(payload->>'customer_id','')::uuid THEN
     IF actor_role NOT IN('admin','backoffice') OR c.kind<>'customer' OR (nullif(payload->>'customer_id','') IS NOT NULL AND NOT EXISTS(SELECT 1 FROM public.profiles p WHERE p.id=nullif(payload->>'customer_id','')::uuid AND p.role='customer' AND p.is_active AND p.archived_at IS NULL)) THEN RAISE EXCEPTION USING ERRCODE='42501',MESSAGE='Diese Kundenzuordnung ist nicht zulässig.';END IF;
    END IF;
    IF c.kind='onboarding' AND lower(c.person_email) IS DISTINCT FROM lower(trim(coalesce(payload->>'person_email',''))) AND EXISTS(SELECT 1 FROM private.la_team_key_assignments_v96 WHERE case_id=cid AND returned_at IS NULL) THEN RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Für diese Onboardingakte ist ein Schlüssel ausgegeben. Bitte vor einer Änderung der Empfänger-E-Mail die Rückgabe klären.';END IF;
    UPDATE private.la_workflow_cases_v91 SET title=trim(payload->>'title'),person_name=trim(payload->>'person_name'),person_email=lower(trim(coalesce(payload->>'person_email',''))),phone=trim(coalesce(payload->>'phone','')),owner_email=v_email,customer_id=nullif(payload->>'customer_id','')::uuid,next_action=coalesce(payload->>'next_action',''),due_at=nullif(payload->>'due_at','')::timestamptz,lifecycle=payload->>'lifecycle',revision=revision+1,updated_at=now() WHERE id=cid;
    PERFORM private.la_wf_event_v91(cid,'Vorgang aktualisiert',jsonb_build_object('reason',left(coalesce(p_data->>'reason',''),500),'owner',v_email,'lifecycle',payload->>'lifecycle','next_action',payload->>'next_action','due_at',payload->>'due_at'));
   ELSIF p_action='qualification_review' THEN
    IF actor_role NOT IN('admin','backoffice') OR c.kind<>'customer' OR c.steps->'qualify'->>'outcome' NOT IN('no_appointment','reschedule') OR char_length(trim(coalesce(p_data->>'note',''))) NOT BETWEEN 1 AND 1000 THEN RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Bitte ein prüfbares Kontaktergebnis und eine Kontrollnotiz angeben.';END IF;
    UPDATE private.la_workflow_cases_v91 SET qualification_reviewed_at=now(),qualification_reviewed_by=actor,qualification_review_note=p_data->>'note',revision=revision+1,updated_at=now() WHERE id=cid;
    PERFORM private.la_wf_event_v91(cid,'Kontaktergebnis kontrolliert',jsonb_build_object('note',p_data->>'note'));
   ELSIF p_action='step_save' THEN
    stepid:=p_data->>'step_id';payload:=p_data->'step';previous:=coalesce(c.steps->stepid,'{}');
    SELECT value INTO definition FROM jsonb_array_elements(c.template->'steps') WHERE value->>'id'=stepid;
    IF definition IS NULL OR jsonb_typeof(payload) IS DISTINCT FROM 'object' OR char_length(coalesce(payload->>'notes',''))>4000 OR char_length(coalesce(payload->>'reason',''))>1000 OR coalesce(payload->>'status','') NOT IN('open','working','done','na') OR jsonb_typeof(payload->'checks') IS DISTINCT FROM 'object' THEN RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Die Angaben zu diesem Schritt sind ungültig.';END IF;
    v_status:=payload->>'status';checks:='{}';
    IF c.kind='onboarding' AND private.la_onboarding_feature_v118(definition,'keys') AND v_status IN('done','na') AND NOT private.la_key_resolved_v96(cid) THEN RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Bitte zuerst die Schlüssel- oder Transponderausgabe dokumentieren oder durch Admin / Backoffice als nicht erforderlich begründen.';END IF;
    FOR item IN SELECT value FROM jsonb_array_elements(definition->'checks') LOOP
     IF item->>'id'='key_handover' AND c.kind='onboarding' THEN
      checks:=checks||jsonb_build_object('key_handover',private.la_key_resolved_v96(cid));
     ELSIF item->>'id'='partner_forms' AND c.kind='onboarding' THEN
      checks:=checks||jsonb_build_object('partner_forms',private.la_partner_forms_resolved_v114(cid));
     ELSE
     IF coalesce(payload->'checks'->>(item->>'id'),'false') NOT IN('true','false') THEN RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Ein Checkpunkt hat einen ungültigen Wert.';END IF;
     IF payload ? 'measures' THEN
 IF coalesce(payload->'measures'->(item->>'id')->>'status','open') NOT IN('open','working','waiting','done','na') OR char_length(coalesce(payload->'measures'->(item->>'id')->>'reason',''))>1000 THEN RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Ungültiger Maßnahmenstatus.';END IF;
 IF payload->'measures'->(item->>'id')->>'status'='na' AND trim(coalesce(payload->'measures'->(item->>'id')->>'reason',''))='' THEN RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Bitte nicht erforderliche Maßnahmen kurz begründen.';END IF;
 checks:=checks||jsonb_build_object(item->>'id',coalesce(payload->'measures'->(item->>'id')->>'status','open') IN('done','na'));ELSE checks:=checks||jsonb_build_object(item->>'id',coalesce((payload->'checks'->>(item->>'id'))::boolean,false));END IF;
     END IF;
    END LOOP;
    IF v_status='done' AND NOT(c.kind='customer' AND c.case_type='consultation' AND stepid='qualify' AND coalesce(payload->>'outcome','') IN('no_appointment','reschedule')) AND EXISTS(SELECT 1 FROM jsonb_each_text(checks) WHERE value<>'true') THEN RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Bitte alle Checkpunkte erfüllen oder den Schritt mit Begründung als nicht erforderlich kennzeichnen.';END IF;
    IF v_status='na' AND trim(coalesce(payload->>'reason',''))='' THEN RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Bitte begründen, warum dieser Schritt nicht erforderlich ist.';END IF;
    IF previous->>'status' IN('done','na') AND v_status NOT IN('done','na') AND trim(coalesce(payload->>'reason',''))='' THEN RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Bitte den Grund für das Wiederöffnen dokumentieren.';END IF;
    IF v_status IN('done','na') THEN
     FOR item IN SELECT value FROM jsonb_array_elements(c.template->'steps') LOOP
      EXIT WHEN item->>'id'=stepid;
      IF coalesce(c.steps->(item->>'id')->>'status','open') NOT IN('done','na') THEN RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Bitte zuerst die vorherigen Schritte abschließen.';END IF;
     END LOOP;
    END IF;
    IF c.kind='customer' AND c.case_type='consultation' AND stepid='qualify' THEN
     outcome:=coalesce(payload->>'outcome','');
     IF v_status='na' OR (v_status='done' AND outcome NOT IN('appointment','reschedule','no_appointment')) THEN RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Bitte ein Kontaktergebnis auswählen.';END IF;
     IF v_status='done' AND outcome='appointment' AND nullif(payload->>'appointment_at','') IS NULL THEN RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Bitte den vereinbarten Termin festhalten.';END IF;
     IF v_status='done' AND outcome IN('reschedule','no_appointment') AND (trim(coalesce(payload->>'reason_code',''))='' OR trim(coalesce(payload->>'notes',''))='') THEN RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Ohne Termin sind Grund und Gesprächsnotiz erforderlich.';END IF;
     IF v_status='done' AND outcome='reschedule' AND c.due_at IS NULL THEN RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Bitte zuerst im Vorgang eine Wiedervorlage festlegen.';END IF;
    ELSIF c.kind='customer' AND c.case_type='consultation' AND v_status IN('done','na') AND c.steps->'qualify'->>'outcome' IS DISTINCT FROM 'appointment' THEN RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Ohne vereinbarten Termin bleibt der Vorgang in der Vorqualifizierung.';
    END IF;
    IF c.kind='customer' AND c.case_type='consultation' AND stepid='feedback' AND v_status='done' AND NOT EXISTS(SELECT 1 FROM private.la_workflow_ratings_v91 r WHERE r.case_id=cid) THEN RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Eine eingegangene Bewertung muss zuerst vom Admin erfasst werden. Ohne Rückmeldung kann der Schritt begründet entfallen.';END IF;
    IF c.kind='customer' AND c.case_type='consultation' AND stepid='care' AND v_status='done' AND (c.due_at IS NULL OR trim(c.next_action)='') THEN RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Bitte den nächsten Betreuungsschritt und die Wiedervorlage festlegen.';END IF;
    IF c.kind='onboarding' AND private.la_onboarding_feature_v118(definition,'approval') AND v_status IN('done','na') THEN
     IF NOT(actor_role IN('admin','backoffice') OR (c.owner_email=actor_email AND c.person_email<>actor_email)) OR (v_status='done' AND coalesce(payload->>'result','')<>'passed') THEN RAISE EXCEPTION USING ERRCODE='42501',MESSAGE='Die zuständige Führungskraft muss die Praxisprüfung als bestanden bestätigen.';END IF;
    END IF;
    IF char_length(coalesce(payload->>'reason_code',''))>160 OR char_length(coalesce(payload->>'result',''))>40 THEN RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Grund oder Ergebnis ist zu lang.';END IF;
    payload:=jsonb_build_object('status',v_status,'checks',checks,'measures',coalesce(payload->'measures','{}'::jsonb),'notes',coalesce(payload->>'notes',''),'reason',coalesce(payload->>'reason',''),'outcome',left(coalesce(payload->>'outcome',''),40),'reason_code',coalesce(payload->>'reason_code',''),'appointment_at',nullif(payload->>'appointment_at','')::timestamptz,'invited_on',nullif(payload->>'invited_on','')::date,'result',coalesce(payload->>'result',''),'completed_at',CASE WHEN v_status IN('done','na') THEN now() END,'completed_by',CASE WHEN v_status IN('done','na') THEN actor END);
    IF (previous->>'status' IN('done','na') AND v_status NOT IN('done','na')) OR (stepid='qualify' AND previous->>'outcome' IS DISTINCT FROM payload->>'outcome') THEN
     i:=0;
     FOR item IN SELECT value FROM jsonb_array_elements(c.template->'steps') LOOP
      IF item->>'id'=stepid THEN i:=1;CONTINUE;END IF;
      IF i=1 AND c.steps->(item->>'id')->>'status' IN('done','na') THEN c.steps:=jsonb_set(c.steps,ARRAY[item->>'id','status'],'"working"');END IF;
     END LOOP;
    END IF;
    UPDATE private.la_workflow_cases_v91 SET steps=jsonb_set(c.steps,ARRAY[stepid],payload),lifecycle=CASE WHEN kind='customer' AND case_type='consultation' AND stepid='qualify' AND v_status='done' AND outcome='no_appointment' THEN 'closed' WHEN kind='customer' AND case_type='consultation' AND stepid='qualify' AND v_status='done' AND outcome='reschedule' THEN 'paused' WHEN kind='customer' AND case_type='consultation' AND stepid='qualify' AND outcome='appointment' THEN 'active' WHEN case_type='claim' AND stepid='closure' AND v_status='done' THEN 'closed' WHEN case_type='claim' AND lifecycle='closed' AND v_status NOT IN('done','na') THEN 'active' ELSE lifecycle END,qualification_reviewed_at=CASE WHEN stepid='qualify' THEN NULL ELSE qualification_reviewed_at END,revision=revision+1,updated_at=now() WHERE id=cid;
    PERFORM private.la_wf_event_v91(cid,'Prozessschritt gespeichert',jsonb_build_object('step',definition->>'title','status',v_status,'reason',payload->>'reason','outcome',payload->>'outcome','result',payload->>'result'));
   ELSIF p_action='rating_save' THEN
    IF actor_role<>'admin' OR c.kind<>'customer' THEN RAISE EXCEPTION USING ERRCODE='42501',MESSAGE='Nur Admins erfassen eingegangene Kundenbewertungen.';END IF;
    newscore:=(p_data->>'score')::numeric;
    IF newscore IS NULL OR newscore<1 OR newscore>5 OR newscore<>round(newscore,2) OR nullif(p_data->>'rated_on','') IS NULL OR (p_data->>'rated_on')::date>(now() AT TIME ZONE 'Europe/Berlin')::date OR char_length(coalesce(p_data->>'feedback',''))>4000 OR char_length(trim(coalesce(p_data->>'source',''))) NOT BETWEEN 1 AND 500 THEN RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Bitte Sternezahl von 1 bis 5, tatsächliches Datum und Quellenverweis angeben.';END IF;
    SELECT * INTO rating FROM private.la_workflow_ratings_v91 WHERE case_id=cid;oldscore:=rating.score;
    IF rating.id IS NOT NULL AND rating.revision<>coalesce((p_data->>'rating_revision')::integer,-1) THEN RAISE EXCEPTION USING ERRCODE='40001',MESSAGE='Die Bewertung wurde zwischenzeitlich geändert. Bitte aktualisieren.';END IF;
    INSERT INTO private.la_workflow_ratings_v91(case_id,score,rated_on,feedback,source,created_by,updated_by) VALUES(cid,newscore,(p_data->>'rated_on')::date,coalesce(p_data->>'feedback',''),trim(p_data->>'source'),actor,actor)
    ON CONFLICT(case_id) DO UPDATE SET score=excluded.score,rated_on=excluded.rated_on,feedback=excluded.feedback,source=excluded.source,updated_by=actor,revision=private.la_workflow_ratings_v91.revision+1,updated_at=now() RETURNING * INTO rating;
    IF newscore<4 THEN
     INSERT INTO private.la_workflow_quality_v91(case_id,rating_id,responsible_email) VALUES(cid,rating.id,actor_email) ON CONFLICT(rating_id) DO NOTHING RETURNING * INTO task;
     IF task.id IS NULL THEN SELECT * INTO task FROM private.la_workflow_quality_v91 WHERE rating_id=rating.id;END IF;
     IF oldscore>=4 AND task.status='closed' THEN UPDATE private.la_workflow_quality_v91 SET status='open',due_at=now()+interval '1 day',revision=revision+1,updated_at=now() WHERE id=task.id;END IF;
     INSERT INTO private.la_workflow_notifications_v91(recipient_id,task_id) SELECT p.id,task.id FROM public.profiles p WHERE p.is_active AND p.archived_at IS NULL AND p.role IN('admin','backoffice') ON CONFLICT(recipient_id,task_id) DO UPDATE SET seen_at=CASE WHEN oldscore>=4 THEN NULL ELSE private.la_workflow_notifications_v91.seen_at END;
    END IF;
    UPDATE private.la_workflow_cases_v91 SET revision=revision+1,updated_at=now() WHERE id=cid;
    PERFORM private.la_wf_event_v91(cid,'Kundenbewertung erfasst',jsonb_build_object('rating_id',rating.id,'score',newscore,'previous_score',oldscore,'source',rating.source,'quality_check_required',newscore<4));
   ELSE RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Unbekannte Prozessaktion.';
   END IF;
   RETURN jsonb_build_object('saved',true);
  END IF;
 END IF;
 -- Reserved immutable PDF upload; no overwrite is permitted.
 IF p_action='file_reserve' THEN
  IF (p_data->>'size')::bigint NOT BETWEEN 1 AND 10485760 OR char_length(trim(coalesce(p_data->>'title',''))) NOT BETWEEN 1 AND 160 OR char_length(coalesce(p_data->>'filename','')) NOT BETWEEN 5 AND 200 OR lower(right(p_data->>'filename',4))<>'.pdf' THEN RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Bitte eine PDF-Datei bis 10 MB mit Titel auswählen.';END IF;
  IF cid IS NOT NULL AND NOT EXISTS(SELECT 1 FROM jsonb_array_elements(c.template->'steps') s WHERE s->>'id'=p_data->>'step_id') THEN RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Das Modul ist ungültig.';END IF;
  newid:=gen_random_uuid();
  INSERT INTO private.la_workflow_files_v91(id,case_id,kind,step_id,title,filename,path,size,created_by)
  VALUES(newid,cid,CASE WHEN cid IS NULL THEN p_data->>'kind' ELSE c.kind END,p_data->>'step_id',trim(p_data->>'title'),p_data->>'filename',CASE WHEN cid IS NULL THEN 'templates/' ELSE 'cases/'||cid::text||'/' END||newid::text||'.pdf',(p_data->>'size')::bigint,actor) RETURNING * INTO f;
  RETURN to_jsonb(f);
 END IF;
 RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Unbekannte Prozessaktion.';
END;
$$;

CREATE OR REPLACE FUNCTION private.la_team_keys_v96(p_action text,p_data jsonb DEFAULT '{}') RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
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
 manager:=role_name IN('admin','backoffice');IF p_action IN('save','issue','return') THEN PERFORM pg_advisory_xact_lock(hashtext('loewenass_hq_keys_v98'));END IF;cid:=nullif(p_data->>'case_id','')::uuid;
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
     WHERE (a.recipient_user_id=actor OR (a.recipient_user_id IS NULL AND lower(a.recipient_email)=actor_email) OR private.la_team_case_profile_v119(a.case_id)=actor)
     AND (search_text='' OR concat_ws(' ',k.key_number,k.label) ILIKE '%'||search_text||'%')
     ORDER BY a.created_at DESC LIMIT 100 OFFSET offset_value)x),'[]'::jsonb));
  END IF;
  RETURN jsonb_build_object('can_manage',true,'keys',coalesce((SELECT jsonb_agg(to_jsonb(x) ORDER BY x.key_number) FROM
   (SELECT k.*,(SELECT h.id FROM private.la_hq_items_v97 h WHERE h.key_id=k.id) AS inventory_id,EXISTS(SELECT 1 FROM private.la_team_key_assignments_v96 h WHERE h.key_id=k.id) AS has_history,CASE WHEN EXISTS(SELECT 1 FROM private.la_hq_items_v97 h WHERE h.key_id=k.id AND h.archived_at IS NOT NULL) THEN 'archived' WHEN k.state<>'active' THEN k.state WHEN a.id IS NOT NULL THEN 'issued' ELSE 'available' END AS display_state,
    CASE WHEN a.id IS NULL THEN NULL ELSE to_jsonb(a) END AS assignment,count(*) OVER() AS total_count
    FROM private.la_team_keys_v96 k LEFT JOIN private.la_team_key_assignments_v96 a ON a.key_id=k.id AND a.returned_at IS NULL
    WHERE (search_text='' OR concat_ws(' ',k.key_number,k.label,k.area,a.recipient_name,a.recipient_email) ILIKE '%'||search_text||'%')
    AND (coalesce(p_data->>'state','')='' OR p_data->>'state'=CASE WHEN EXISTS(SELECT 1 FROM private.la_hq_items_v97 h WHERE h.key_id=k.id AND h.archived_at IS NOT NULL) THEN 'archived' WHEN k.state<>'active' THEN k.state WHEN a.id IS NOT NULL THEN 'issued' ELSE 'available' END)
    ORDER BY k.key_number LIMIT 100 OFFSET offset_value)x),'[]'::jsonb));
 END IF;
 IF NOT manager THEN RAISE EXCEPTION USING ERRCODE='42501',MESSAGE='Ausgabe, Rückgabe und Verwaltung sind Admin und Backoffice vorbehalten.';END IF;
 IF p_action='choices' THEN
  RETURN jsonb_build_object('keys',coalesce((SELECT jsonb_agg(x ORDER BY x.key_number) FROM
   (SELECT k.id,k.key_number,k.kind,k.label,k.revision FROM private.la_team_keys_v96 k
    WHERE k.state='active' AND NOT EXISTS(SELECT 1 FROM private.la_hq_items_v97 h WHERE h.key_id=k.id AND h.archived_at IS NOT NULL) AND NOT EXISTS(SELECT 1 FROM private.la_team_key_assignments_v96 a WHERE a.key_id=k.id AND a.returned_at IS NULL)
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
   IF c.lifecycle='closed' AND c.onboarding_partner_at IS NULL THEN RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Die Onboardingakte ist beendet. Bitte vor der Ausgabe wieder öffnen.';END IF;
   recipient_name_value:=c.person_name;recipient_email_value:=lower(c.person_email);
  ELSE
   SELECT coalesce(nullif(s.full_name,''),s.email),lower(s.email) INTO recipient_name_value,recipient_email_value FROM public.staff_access s WHERE lower(s.email)=lower(trim(p_data->>'recipient_email')) AND s.is_active AND s.role IN('admin','backoffice','advisor');
   IF NOT FOUND THEN RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Bitte ein aktives Teammitglied oder eine Onboardingakte wählen.';END IF;
   SELECT count(*) INTO matches FROM private.la_workflow_cases_v91 w WHERE w.kind='onboarding' AND w.lifecycle<>'closed' AND lower(w.person_email)=recipient_email_value;
   IF matches>1 THEN RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Mehrere aktive Onboardingakten gefunden. Bitte die passende Onboardingakte direkt wählen.';END IF;
   IF matches=1 THEN SELECT w.id INTO cid FROM private.la_workflow_cases_v91 w WHERE w.kind='onboarding' AND w.lifecycle<>'closed' AND lower(w.person_email)=recipient_email_value;SELECT * INTO c FROM private.la_workflow_cases_v91 WHERE id=cid FOR UPDATE;IF c.lifecycle='closed' AND c.onboarding_partner_at IS NULL THEN RAISE EXCEPTION USING ERRCODE='40001',MESSAGE='Die Onboardingakte wurde zwischenzeitlich beendet. Bitte aktualisieren.';END IF;END IF;
  END IF;
  SELECT * INTO key_row FROM private.la_team_keys_v96 WHERE id=kid FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Dieser Schlüssel ist nicht verfügbar.';END IF;
  SELECT * INTO assignment FROM private.la_team_key_assignments_v96 WHERE id=aid;
  IF FOUND THEN
   IF assignment.issued_by=actor AND assignment.key_id=kid AND (cid IS NULL OR assignment.case_id=cid) AND assignment.issued_on=day_value AND assignment.issue_note=trim(coalesce(p_data->>'note','')) AND (cid IS NOT NULL OR lower(assignment.recipient_email)=lower(trim(coalesce(p_data->>'recipient_email','')))) THEN RETURN jsonb_build_object('saved',true);END IF;
   RAISE EXCEPTION USING ERRCODE='40001',MESSAGE='Diese Ausgabekennung wird bereits verwendet.';
  END IF;
  IF EXISTS(SELECT 1 FROM private.la_hq_items_v97 h WHERE h.key_id=kid AND h.archived_at IS NOT NULL) OR key_row.state<>'active' OR key_row.revision<>coalesce((p_data->>'revision')::integer,-1) OR EXISTS(SELECT 1 FROM private.la_team_key_assignments_v96 WHERE key_id=kid AND returned_at IS NULL) THEN RAISE EXCEPTION USING ERRCODE='40001',MESSAGE='Der Schlüssel ist nicht mehr verfügbar. Bitte aktualisieren.';END IF;
  IF day_value>today OR day_value<coalesce((SELECT max(returned_on) FROM private.la_team_key_assignments_v96 WHERE key_id=kid),day_value) OR char_length(coalesce(p_data->>'note',''))>1000 THEN RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Bitte ein tatsächliches Ausgabedatum und eine kurze Notiz verwenden.';END IF;
  SELECT coalesce(c.onboarding_profile_id,(SELECT partner_profile_id FROM private.la_partner_forms_v114 WHERE case_id=cid)) INTO person_id;
  IF person_id IS NULL THEN SELECT p.id INTO person_id FROM public.profiles p WHERE lower(p.email)=recipient_email_value AND p.role IN('admin','backoffice','advisor') AND p.is_active AND p.archived_at IS NULL LIMIT 1;END IF;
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

-- Personal key ownership uses the explicit account link, independent of email changes.
CREATE FUNCTION private.la_team_case_profile_v119(cid uuid) RETURNS uuid LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 SELECT coalesce(c.onboarding_profile_id,f.partner_profile_id) FROM private.la_workflow_cases_v91 c LEFT JOIN private.la_partner_forms_v114 f ON f.case_id=c.id WHERE c.id=cid AND c.kind='onboarding';
$$;
CREATE OR REPLACE FUNCTION private.la_key_resolved_v96(cid uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 SELECT EXISTS(SELECT 1 FROM private.la_team_key_assignments_v96 a WHERE (a.case_id=cid OR a.recipient_user_id=private.la_team_case_profile_v119(cid)) AND a.returned_at IS NULL) OR EXISTS(SELECT 1 FROM private.la_team_key_exemptions_v96 WHERE case_id=cid);
$$;
CREATE OR REPLACE FUNCTION private.la_key_task_v96(cid uuid) RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 SELECT jsonb_build_object('resolved',private.la_key_resolved_v96(cid),'status',CASE WHEN EXISTS(SELECT 1 FROM private.la_team_key_assignments_v96 a WHERE (a.case_id=cid OR a.recipient_user_id=private.la_team_case_profile_v119(cid)) AND a.returned_at IS NULL) THEN 'issued' WHEN EXISTS(SELECT 1 FROM private.la_team_key_exemptions_v96 WHERE case_id=cid) THEN 'na' ELSE 'open' END,'reason',coalesce((SELECT reason FROM private.la_team_key_exemptions_v96 WHERE case_id=cid),''),'assignments',coalesce((SELECT jsonb_agg(to_jsonb(a)||jsonb_build_object('key_number',k.key_number,'kind',k.kind,'label',k.label,'state',k.state) ORDER BY a.created_at DESC) FROM private.la_team_key_assignments_v96 a JOIN private.la_team_keys_v96 k ON k.id=a.key_id WHERE a.case_id=cid OR a.recipient_user_id=private.la_team_case_profile_v119(cid)),'[]'));
$$;
REVOKE ALL ON FUNCTION private.la_team_case_profile_v119(uuid) FROM PUBLIC,anon,authenticated,service_role;

-- Current personal forms remain maintainable without rewriting the completed training evidence.
CREATE OR REPLACE FUNCTION private.la_partner_forms_v114(p_action text,p_data jsonb DEFAULT '{}') RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE actor uuid:=auth.uid();role_name text:=private.la_management_role_v100();cid uuid;c private.la_workflow_cases_v91%rowtype;f private.la_partner_forms_v114%rowtype;
 manager boolean;can_manage boolean;partner_id uuid;email_value text;number_value text;manifest jsonb;entry jsonb;ids text[]:='{}';rest jsonb;
BEGIN
 IF actor IS NULL OR role_name IS NULL THEN RAISE EXCEPTION USING ERRCODE='42501',MESSAGE='Kein Zugriff auf persönliche Beraterformulare.';END IF;
 rest:=private.la_crm_rest_v80('status',NULL);
 IF rest->>'ok' IS DISTINCT FROM 'true' OR rest->>'locked' IS DISTINCT FROM 'false' THEN RAISE EXCEPTION USING ERRCODE='42501',MESSAGE='Die CRM-Sitzung ist gesperrt oder abgelaufen.';END IF;
 IF p_action NOT IN('get','save','prepared','resolve_self') OR jsonb_typeof(p_data) IS DISTINCT FROM 'object' OR octet_length(p_data::text)>10000 THEN RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Ungültige Formularaktion.';END IF;
 manager:=role_name IN('admin','backoffice');
 IF p_action='resolve_self' THEN
  SELECT x.* INTO f FROM private.la_partner_forms_v114 x JOIN private.la_workflow_cases_v91 w ON w.id=x.case_id WHERE x.partner_profile_id=actor AND x.checked_at IS NOT NULL AND x.prepared_revision=x.revision AND x.prepared_at IS NOT NULL AND lower(x.source_person_email)=lower(w.person_email);
  IF f.case_id IS NULL THEN RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Persönliche Formularangaben fehlen oder wurden geändert. Admin oder Backoffice muss den Dokumentensatz im Onboarding erstellen.';END IF;
  RETURN jsonb_build_object('case_id',f.case_id,'broker_email',f.broker_email,'broker_number',f.broker_number,'revision',f.revision);
 END IF;
 cid:=nullif(p_data->>'case_id','')::uuid;
 SELECT * INTO c FROM private.la_workflow_cases_v91 WHERE id=cid;
 IF c.id IS NULL OR c.kind<>'onboarding' OR NOT private.la_wf_access_v91(cid) THEN RAISE EXCEPTION USING ERRCODE='42501',MESSAGE='Diese Einarbeitungsakte ist nicht verfügbar.';END IF;
 can_manage:=manager AND private.la_wf_access_v91(cid,true) AND (c.lifecycle<>'closed' OR c.onboarding_partner_at IS NOT NULL);
 IF p_action='get' THEN SELECT * INTO f FROM private.la_partner_forms_v114 WHERE case_id=cid;
 ELSE
  IF NOT can_manage THEN RAISE EXCEPTION USING ERRCODE='42501',MESSAGE='Persönliche Formularangaben verwalten Admin und Backoffice in einer offenen Einarbeitungsakte oder beim aktiven Teammitglied.';END IF;
  PERFORM pg_advisory_xact_lock(hashtext('la_partner_forms_v114'),hashtext(cid::text));
  SELECT * INTO f FROM private.la_partner_forms_v114 WHERE case_id=cid FOR UPDATE;
  IF coalesce(f.revision,0)<>coalesce((p_data->>'revision')::integer,-1) THEN RAISE EXCEPTION USING ERRCODE='40001',MESSAGE='Formularangaben wurden geändert. Bitte erneut laden.';END IF;
  IF p_action='save' THEN
   email_value:=lower(trim(coalesce(p_data->>'broker_email','')));number_value:=trim(coalesce(p_data->>'broker_number',''));partner_id:=nullif(p_data->>'partner_profile_id','')::uuid;
   IF char_length(email_value) NOT BETWEEN 5 AND 120 OR email_value !~ '^[A-Za-z0-9.!#$%&''*+/=?^_`{|}~-]+@[A-Za-z0-9-]+(\.[A-Za-z0-9-]+)+$' OR number_value !~ '^[0-9][0-9 /.-]{1,39}$' OR p_data->'confirmed' IS DISTINCT FROM 'true'::jsonb THEN RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Geschäftliche E-Mailadresse und Vermittlernummer vollständig angeben und beide Angaben geprüft bestätigen.';END IF;
   IF partner_id IS NOT NULL AND NOT EXISTS(SELECT 1 FROM public.profiles p JOIN public.staff_access s ON lower(s.email)=lower(p.email) AND s.role=p.role AND s.is_active WHERE p.id=partner_id AND p.role IN('admin','advisor') AND p.is_active AND p.archived_at IS NULL) THEN RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Ein aktives Vertriebspartner- oder Admin-Konto zuordnen.';END IF;
   INSERT INTO private.la_partner_forms_v114(case_id,partner_profile_id,broker_email,broker_number,source_person_email,checked_by,created_by,updated_by)
   VALUES(cid,partner_id,email_value,number_value,c.person_email,actor,actor,actor)
   ON CONFLICT(case_id) DO UPDATE SET partner_profile_id=excluded.partner_profile_id,broker_email=excluded.broker_email,broker_number=excluded.broker_number,source_person_email=excluded.source_person_email,checked_by=actor,checked_at=now(),prepared_revision=NULL,prepared_at=NULL,prepared_by=NULL,prepared_manifest=NULL,revision=private.la_partner_forms_v114.revision+1,updated_by=actor,updated_at=now() RETURNING * INTO f;
  ELSE
   IF f.case_id IS NULL OR lower(f.source_person_email)<>lower(c.person_email) THEN RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Zuerst die aktuellen persönlichen Formularangaben prüfen und speichern.';END IF;
   manifest:=p_data->'manifest';
   IF jsonb_typeof(manifest) IS DISTINCT FROM 'array' OR jsonb_array_length(manifest)<>4 THEN RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Der Dokumentensatz muss alle vier Formulare enthalten.';END IF;
   FOR entry IN SELECT value FROM jsonb_array_elements(manifest) LOOP
    IF jsonb_typeof(entry) IS DISTINCT FROM 'object' OR NOT coalesce(entry->>'document_id','')=ANY(ARRAY['beitragserhoehung','beitragsreduzierung','einmalzahlung','kapitalentnahme']) OR entry->>'document_id'=ANY(ids) OR coalesce(entry->>'source_sha256','') !~ '^[a-f0-9]{64}$' OR coalesce(entry->>'pdf_sha256','') !~ '^[a-f0-9]{64}$' THEN RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Ungültiger oder unvollständiger Dokumentensatz.';END IF;
    ids:=array_append(ids,entry->>'document_id');
   END LOOP;
   UPDATE private.la_partner_forms_v114 SET prepared_revision=revision,prepared_at=now(),prepared_by=actor,prepared_manifest=manifest,updated_by=actor,updated_at=now() WHERE case_id=cid RETURNING * INTO f;
  END IF;
  IF c.onboarding_partner_at IS NULL AND c.steps?'day4' THEN UPDATE private.la_workflow_cases_v91 SET steps=jsonb_set(jsonb_set(steps,'{day4,checks}',coalesce(steps#>'{day4,checks}','{}')||jsonb_build_object('partner_forms',private.la_partner_forms_resolved_v114(cid))),'{day4,status}',CASE WHEN p_action='save' AND steps#>>'{day4,status}'='done' THEN '"open"'::jsonb ELSE coalesce(steps#>'{day4,status}','"open"') END),revision=revision+1,updated_at=now() WHERE id=cid;END IF;
 END IF;
 RETURN coalesce(to_jsonb(f),'{}')||jsonb_build_object('case_id',cid,'person_name',c.person_name,'suggested_email',c.person_email,'revision',coalesce(f.revision,0),'can_manage',can_manage,'resolved',private.la_partner_forms_resolved_v114(cid),'current_identity',f.case_id IS NOT NULL AND lower(f.source_person_email)=lower(c.person_email),
 'people',CASE WHEN manager THEN coalesce((SELECT jsonb_agg(jsonb_build_object('id',p.id,'name',p.full_name,'email',p.email) ORDER BY p.full_name) FROM public.profiles p JOIN public.staff_access s ON lower(s.email)=lower(p.email) AND s.role=p.role AND s.is_active WHERE p.is_active AND p.archived_at IS NULL AND p.role IN('admin','advisor')),'[]') ELSE '[]'::jsonb END);
END;$$;
