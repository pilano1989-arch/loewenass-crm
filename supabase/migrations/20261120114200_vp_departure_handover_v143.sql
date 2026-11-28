-- Explicitly recorded departure, temporary operational ownership, and Admin-controlled reassignment.
CREATE TABLE private.la_vp_handovers_v143(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),member_id uuid NOT NULL UNIQUE,profile_id uuid UNIQUE REFERENCES public.profiles(id) ON DELETE SET NULL,
 onboarding_case_id uuid REFERENCES private.la_workflow_cases_v91(id) ON DELETE SET NULL,
 vp_name text NOT NULL,vp_email text NOT NULL,phone text NOT NULL DEFAULT '',lead_id uuid,level integer NOT NULL DEFAULT 1,onboarding_partner_at timestamptz,
 left_on date NOT NULL,target_on date GENERATED ALWAYS AS(left_on+7) STORED,
 interim_id uuid REFERENCES public.profiles(id) ON DELETE SET NULL,interim_email text NOT NULL,
 customer_ids uuid[] NOT NULL DEFAULT '{}',case_ids uuid[] NOT NULL DEFAULT '{}',action_ids uuid[] NOT NULL DEFAULT '{}',request_ids uuid[] NOT NULL DEFAULT '{}',
 state text NOT NULL DEFAULT 'backoffice' CHECK(state IN('backoffice','assigned')),
 successor_id uuid REFERENCES public.profiles(id) ON DELETE SET NULL,successor_email text,assigned_at timestamptz,assigned_by uuid,assignment_counts jsonb NOT NULL DEFAULT '{}',
 note text NOT NULL DEFAULT '' CHECK(length(note)<=2000),revision integer NOT NULL DEFAULT 1,
 created_by uuid NOT NULL,updated_by uuid NOT NULL,created_at timestamptz NOT NULL DEFAULT clock_timestamp(),updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 CHECK(state<>'assigned' OR(successor_email IS NOT NULL AND assigned_at IS NOT NULL AND assigned_by IS NOT NULL))
);
CREATE INDEX la_vp_handover_pending_v143 ON private.la_vp_handovers_v143(target_on) WHERE state='backoffice';
ALTER TABLE private.la_vp_handovers_v143 ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON private.la_vp_handovers_v143 FROM PUBLIC,anon,authenticated,service_role;
SELECT private.la_business_audit_attach_v95('private.la_vp_handovers_v143'::regclass);

CREATE FUNCTION private.la_handover_scope_v143(h private.la_vp_handovers_v143) RETURNS jsonb LANGUAGE sql STABLE SET search_path='' AS $$
 SELECT jsonb_build_object(
 'customers',coalesce((SELECT jsonb_agg(a.customer_id ORDER BY a.customer_id) FROM public.la_customer_advisors_v28 a JOIN public.profiles p ON p.id=a.customer_id AND p.role='customer' AND p.is_active AND p.archived_at IS NULL WHERE a.customer_id=ANY(h.customer_ids) AND lower(a.advisor_email)=lower(h.vp_email)),'[]'),
 'cases',coalesce((SELECT jsonb_agg(c.id ORDER BY c.id) FROM private.la_workflow_cases_v91 c WHERE c.id=ANY(h.case_ids) AND c.kind='customer' AND c.lifecycle<>'closed' AND lower(c.owner_email)=lower(h.interim_email)),'[]'),
 'actions',coalesce((SELECT jsonb_agg(a.id ORDER BY a.id) FROM private.la_qm_actions_v100 a WHERE a.id=ANY(h.action_ids) AND a.status NOT IN('closed','na') AND lower(a.responsible_email)=lower(h.interim_email)),'[]'),
 'requests',coalesce((SELECT jsonb_agg(r.id ORDER BY r.id) FROM private.la_customer_requests_v134 r WHERE r.status='open' AND (r.id=ANY(h.request_ids) OR(r.routing_kind='auto' AND r.customer_id=ANY(h.customer_ids))) AND (r.assigned_id IS NULL OR r.assigned_id=h.interim_id)),'[]'));
$$;
CREATE FUNCTION private.la_handover_json_v143(h private.la_vp_handovers_v143) RETURNS jsonb LANGUAGE sql STABLE SET search_path='' AS $$
 WITH scope AS(SELECT private.la_handover_scope_v143(h) s)
 SELECT to_jsonb(h)||jsonb_build_object('interim_name',(SELECT coalesce(nullif(full_name,''),email) FROM public.profiles WHERE id=h.interim_id),'successor_name',(SELECT coalesce(nullif(full_name,''),email) FROM public.profiles WHERE id=h.successor_id),'scope_hash',md5(s::text),'counts',jsonb_build_object('customers',jsonb_array_length(s->'customers'),'cases',jsonb_array_length(s->'cases'),'actions',jsonb_array_length(s->'actions'),'requests',jsonb_array_length(s->'requests'),'onboarding',(SELECT count(*) FROM private.la_workflow_cases_v91 c WHERE c.id=ANY(h.case_ids) AND c.kind='onboarding' AND c.lifecycle<>'closed')),'protected_cases',(SELECT coalesce(jsonb_agg(jsonb_build_object('id',c.id,'name',c.person_name,'title',c.title)),'[]') FROM private.la_workflow_cases_v91 c WHERE c.id=ANY(h.case_ids) AND c.restricted AND c.lifecycle<>'closed'),'overdue',h.state='backoffice' AND h.target_on<(now() AT TIME ZONE 'Europe/Berlin')::date) FROM scope;
$$;
REVOKE ALL ON FUNCTION private.la_handover_scope_v143(private.la_vp_handovers_v143),private.la_handover_json_v143(private.la_vp_handovers_v143) FROM PUBLIC,anon,authenticated,service_role;

CREATE FUNCTION private.la_vp_handover_v143(p_action text,p_data jsonb DEFAULT '{}') RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE me uuid:=auth.uid();role_name text:=private.la_management_role_v100();h private.la_vp_handovers_v143%rowtype;m private.la_team_roster_v119%rowtype;interim public.profiles%rowtype;successor public.profiles%rowtype;day date;scope jsonb;cid uuid;blocked integer;
BEGIN
 IF role_name IS NULL OR role_name NOT IN('admin','backoffice') OR NOT private.la_crm_session_open_v132() THEN RAISE EXCEPTION USING ERRCODE='42501',MESSAGE='Übergaben sind mit entsperrter CRM-Sitzung für Admin und Backoffice verfügbar.';END IF;
 IF p_action IS NULL OR p_action NOT IN('list','get','begin','assign') OR jsonb_typeof(p_data) IS DISTINCT FROM 'object' OR octet_length(p_data::text)>12000 THEN RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Ungültige Übergabeangaben.';END IF;
 IF p_action='list' THEN RETURN jsonb_build_object('can_assign',role_name='admin','handovers',coalesce((SELECT jsonb_agg(private.la_handover_json_v143(x)) FROM(SELECT * FROM private.la_vp_handovers_v143 ORDER BY(state='backoffice') DESC,CASE WHEN state='backoffice' THEN target_on END,created_at DESC LIMIT 200)x),'[]'),
 'members',CASE WHEN role_name='admin' THEN coalesce((SELECT jsonb_agg(jsonb_build_object('id',m.id,'name',m.name,'email',m.email)) FROM private.la_team_roster_v119 m WHERE m.role='advisor' AND m.status='active' AND NOT EXISTS(SELECT 1 FROM private.la_vp_handovers_v143 x WHERE x.member_id=m.id OR x.profile_id=m.profile_id OR x.onboarding_case_id=m.case_id)),'[]') ELSE '[]' END,
 'interims',coalesce((SELECT jsonb_agg(jsonb_build_object('id',p.id,'name',coalesce(nullif(p.full_name,''),p.email),'email',p.email,'role',p.role) ORDER BY(p.role='backoffice') DESC,p.full_name,p.id) FROM public.profiles p JOIN public.staff_access s ON lower(s.email)=lower(p.email) AND s.role=p.role AND s.is_active WHERE p.is_active AND p.archived_at IS NULL AND (p.role='backoffice' OR(p.role='admin' AND p.id=me))),'[]'),
 'successors',coalesce((SELECT jsonb_agg(jsonb_build_object('id',p.id,'name',coalesce(nullif(p.full_name,''),p.email),'email',p.email) ORDER BY p.full_name,p.id) FROM public.profiles p WHERE private.la_routing_staff_v134(p.id)),'[]'));
 END IF;
 IF p_action='begin' THEN
  IF role_name<>'admin' THEN RAISE EXCEPTION USING ERRCODE='42501',MESSAGE='Das Ausscheiden erfasst ausschließlich die Geschäftsführung.';END IF;
  PERFORM pg_advisory_xact_lock(hashtext('la_team_structure_v119'));
  SELECT * INTO h FROM private.la_vp_handovers_v143 WHERE member_id=nullif(p_data->>'member_id','')::uuid;
  IF h.id IS NOT NULL THEN RETURN private.la_handover_json_v143(h);END IF;
  SELECT * INTO m FROM private.la_team_roster_v119 WHERE id=nullif(p_data->>'member_id','')::uuid;
  IF m.id IS NULL OR m.role<>'advisor' OR m.status<>'active' OR m.profile_id=me OR length(trim(coalesce(m.email,'')))<3 THEN RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Einen tatsächlichen aktiven VP mit gültiger E-Mailadresse auswählen.';END IF;
  day:=nullif(p_data->>'left_on','')::date;
  IF day IS NULL OR NOT isfinite(day) OR day> (now() AT TIME ZONE 'Europe/Berlin')::date OR day<date '2000-01-01' OR p_data->'confirmed' IS DISTINCT FROM 'true'::jsonb OR length(coalesce(p_data->>'note',''))>2000 THEN RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Tatsächliches Ausscheidedatum angeben und sofortige Zugangssperre sowie vorläufige Übernahme bestätigen.';END IF;
  SELECT p.* INTO interim FROM public.profiles p JOIN public.staff_access s ON lower(s.email)=lower(p.email) AND s.role=p.role AND s.is_active WHERE p.id=nullif(p_data->>'interim_id','')::uuid AND p.is_active AND p.archived_at IS NULL AND (p.role='backoffice' OR(p.role='admin' AND p.id=me));
  IF interim.id IS NULL THEN RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Eine aktive Person im Backoffice oder die Geschäftsführung für die Übergangszeit auswählen.';END IF;
  -- Serialize customer intake before capturing work and disabling the departing advisor.
  FOR cid IN SELECT a.customer_id FROM public.la_customer_advisors_v28 a WHERE lower(a.advisor_email)=lower(m.email) UNION SELECT r.customer_id FROM private.la_customer_requests_v134 r WHERE r.status='open' AND r.assigned_id=m.profile_id AND r.customer_id IS NOT NULL ORDER BY 1 LOOP
   PERFORM pg_advisory_xact_lock(hashtext('la_customer_intake_v134'),hashtext(cid::text));
  END LOOP;
  INSERT INTO private.la_vp_handovers_v143(member_id,profile_id,onboarding_case_id,vp_name,vp_email,phone,lead_id,level,onboarding_partner_at,left_on,interim_id,interim_email,note,created_by,updated_by,customer_ids,case_ids,action_ids,request_ids)
  VALUES(m.id,m.profile_id,m.case_id,m.name,lower(m.email),m.phone,m.lead_id,m.level,m.onboarding_partner_at,day,interim.id,lower(interim.email),trim(coalesce(p_data->>'note','')),me,me,
   ARRAY(SELECT a.customer_id FROM public.la_customer_advisors_v28 a WHERE lower(a.advisor_email)=lower(m.email)),
   ARRAY(SELECT c.id FROM private.la_workflow_cases_v91 c WHERE lower(c.owner_email)=lower(m.email) AND c.lifecycle<>'closed'),
   ARRAY(SELECT a.id FROM private.la_qm_actions_v100 a WHERE lower(a.responsible_email)=lower(m.email) AND a.status NOT IN('closed','na') AND a.deadline_detected_at IS NULL),
   ARRAY(SELECT r.id FROM private.la_customer_requests_v134 r WHERE r.status='open' AND r.assigned_id=m.profile_id)) RETURNING * INTO h;
  UPDATE private.la_task_representations_v133 SET status='cancelled',ended_reason='vp_departure',ended_at=clock_timestamp(),result_note='Ausscheiden: vorläufige operative Übernahme durch Backoffice.',revision=revision+1,updated_by=me,updated_at=clock_timestamp() WHERE status='active' AND (case_id=ANY(h.case_ids) OR action_id=ANY(h.action_ids));
  UPDATE private.la_workflow_cases_v91 SET owner_email=h.interim_email,revision=revision+1,updated_at=clock_timestamp() WHERE id=ANY(h.case_ids) AND lifecycle<>'closed' AND lower(owner_email)=h.vp_email;
  UPDATE private.la_qm_actions_v100 SET responsible_email=h.interim_email,revision=revision+1,updated_by=me,updated_at=clock_timestamp() WHERE id=ANY(h.action_ids) AND status NOT IN('closed','na') AND lower(responsible_email)=h.vp_email;
  UPDATE private.la_customer_requests_v134 SET assigned_id=NULL,intake_role='backoffice',revision=revision+1,updated_by=me,updated_at=clock_timestamp() WHERE id=ANY(h.request_ids) AND status='open' AND assigned_id=m.profile_id;
  UPDATE public.staff_access SET is_active=false WHERE lower(email)=h.vp_email;
  UPDATE public.profiles SET is_active=false WHERE id=m.profile_id AND role='advisor';
  DELETE FROM auth.sessions WHERE user_id=m.profile_id;
  RETURN private.la_handover_json_v143(h);
 END IF;
 SELECT * INTO h FROM private.la_vp_handovers_v143 WHERE id=nullif(p_data->>'id','')::uuid FOR UPDATE;
 IF h.id IS NULL THEN RAISE EXCEPTION USING ERRCODE='42501',MESSAGE='Diese Übergabe ist nicht verfügbar.';END IF;
 IF p_action='get' THEN RETURN private.la_handover_json_v143(h);END IF;
 IF role_name<>'admin' THEN RAISE EXCEPTION USING ERRCODE='42501',MESSAGE='Die dauerhafte Neuzuordnung bestätigt ausschließlich die Geschäftsführung.';END IF;
 IF h.state='assigned' THEN IF h.successor_id=nullif(p_data->>'successor_id','')::uuid THEN RETURN private.la_handover_json_v143(h);END IF;RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Diese Betreuungszuordnung wurde bereits abgeschlossen.';END IF;
 IF h.revision<>coalesce((p_data->>'revision')::integer,-1) OR p_data->'confirmed' IS DISTINCT FROM 'true'::jsonb THEN RAISE EXCEPTION USING ERRCODE='40001',MESSAGE='Übergabestand neu laden und die konkrete Neuzuordnung bestätigen.';END IF;
 SELECT * INTO successor FROM public.profiles WHERE id=nullif(p_data->>'successor_id','')::uuid AND id IS DISTINCT FROM h.profile_id AND private.la_routing_staff_v134(id);
 IF successor.id IS NULL THEN RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Einen aktiven zur Kundenbetreuung freigegebenen neuen VP auswählen.';END IF;
 -- Incoming customer requests take the same advisory lock before reading the advisor mapping.
 FOR cid IN SELECT unnest(h.customer_ids) ORDER BY 1 LOOP PERFORM pg_advisory_xact_lock(hashtext('la_customer_intake_v134'),hashtext(cid::text));END LOOP;
 PERFORM 1 FROM private.la_workflow_cases_v91 WHERE id=ANY(h.case_ids) ORDER BY id FOR UPDATE;
 scope:=private.la_handover_scope_v143(h);
 IF p_data->>'scope_hash' IS DISTINCT FROM md5(scope::text) THEN RAISE EXCEPTION USING ERRCODE='40001',MESSAGE='Der zu übertragende Bestand hat sich geändert. Bitte neu laden und prüfen.';END IF;
 SELECT count(*) INTO blocked FROM private.la_workflow_cases_v91 c WHERE (c.id::text IN(SELECT jsonb_array_elements_text(scope->'cases')) OR c.id IN(SELECT a.case_id FROM private.la_qm_actions_v100 a WHERE a.id::text IN(SELECT jsonb_array_elements_text(scope->'actions')))) AND c.restricted AND NOT EXISTS(SELECT 1 FROM private.la_workspace_grants_v93 g WHERE g.case_id=c.id AND lower(g.email)=lower(successor.email) AND g.access='write');
 IF blocked>0 THEN RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Für geschützte Vorgänge zuerst die gezielte Freigabe für den neuen VP im Reiter Berechtigungen prüfen und erteilen.';END IF;
 UPDATE public.la_customer_advisors_v28 SET advisor_email=lower(successor.email),updated_by=me,updated_at=clock_timestamp() WHERE customer_id::text IN(SELECT jsonb_array_elements_text(scope->'customers')) AND lower(advisor_email)=h.vp_email;
 UPDATE private.la_workflow_cases_v91 SET owner_email=lower(successor.email),revision=revision+1,updated_at=clock_timestamp() WHERE id::text IN(SELECT jsonb_array_elements_text(scope->'cases')) AND lower(owner_email)=h.interim_email AND lifecycle<>'closed';
 UPDATE private.la_qm_actions_v100 SET responsible_email=lower(successor.email),revision=revision+1,updated_by=me,updated_at=clock_timestamp() WHERE id::text IN(SELECT jsonb_array_elements_text(scope->'actions')) AND lower(responsible_email)=h.interim_email AND status NOT IN('closed','na');
 UPDATE private.la_customer_requests_v134 SET assigned_id=successor.id,intake_role='advisor',routing_kind='manual',revision=revision+1,updated_by=me,updated_at=clock_timestamp() WHERE id::text IN(SELECT jsonb_array_elements_text(scope->'requests')) AND status='open' AND (assigned_id IS NULL OR assigned_id=h.interim_id);
 UPDATE private.la_vp_handovers_v143 SET state='assigned',successor_id=successor.id,successor_email=lower(successor.email),assigned_at=clock_timestamp(),assigned_by=me,assignment_counts=jsonb_build_object('customers',jsonb_array_length(scope->'customers'),'cases',jsonb_array_length(scope->'cases'),'actions',jsonb_array_length(scope->'actions'),'requests',jsonb_array_length(scope->'requests')),revision=revision+1,updated_by=me,updated_at=clock_timestamp() WHERE id=h.id RETURNING * INTO h;
 RETURN private.la_handover_json_v143(h);
END;$$;
CREATE FUNCTION public.la_vp_handover_v143(p_action text,p_data jsonb DEFAULT '{}') RETURNS jsonb LANGUAGE sql SECURITY INVOKER SET search_path='' AS $$SELECT private.la_vp_handover_v143(p_action,p_data);$$;
REVOKE ALL ON FUNCTION private.la_vp_handover_v143(text,jsonb),public.la_vp_handover_v143(text,jsonb) FROM PUBLIC,anon,service_role;
GRANT EXECUTE ON FUNCTION private.la_vp_handover_v143(text,jsonb),public.la_vp_handover_v143(text,jsonb) TO authenticated;

-- Retain departed staff in the ended-team view without duplicating their onboarding record.
DO $view$
DECLARE src text;
BEGIN
 src:=regexp_replace(pg_get_viewdef('private.la_team_roster_v119'::regclass,true),';\s*$','');
 EXECUTE 'CREATE OR REPLACE VIEW private.la_team_roster_v119 WITH(security_invoker=true) AS WITH original AS('||src||') SELECT m.id,m.profile_id,m.case_id,m.lead_id,m.name,m.email,m.phone,m.role,CASE WHEN h.id IS NOT NULL THEN ''ended'' ELSE m.status END status,m.level,m.revision,CASE WHEN h.id IS NOT NULL THEN false ELSE m.is_active END is_active,m.onboarding_partner_at FROM original m LEFT JOIN private.la_vp_handovers_v143 h ON h.member_id=m.id OR h.profile_id=m.profile_id OR h.onboarding_case_id=m.case_id UNION ALL SELECT h.member_id,h.profile_id,h.onboarding_case_id,h.lead_id,h.vp_name,h.vp_email,h.phone,''advisor'',''ended'',h.level,h.revision,false,h.onboarding_partner_at FROM private.la_vp_handovers_v143 h WHERE NOT EXISTS(SELECT 1 FROM original m WHERE m.id=h.member_id OR m.profile_id=h.profile_id OR m.case_id=h.onboarding_case_id)';
END;$view$;

ALTER FUNCTION private.la_team_workdesk_v132(jsonb) RENAME TO la_team_workdesk_base_v143;
REVOKE ALL ON FUNCTION private.la_team_workdesk_base_v143(jsonb) FROM PUBLIC,anon,authenticated,service_role;
CREATE FUNCTION private.la_team_workdesk_v132(p_data jsonb) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE base jsonb;items jsonb;h private.la_vp_handovers_v143%rowtype;is_own boolean;own_n integer:=0;team_n integer:=0;role_name text:=private.la_management_role_v100();item jsonb;
BEGIN
 base:=private.la_team_workdesk_base_v143(p_data);items:=base->'items';IF role_name NOT IN('admin','backoffice') THEN RETURN base;END IF;
 FOR h IN SELECT * FROM private.la_vp_handovers_v143 WHERE state='backoffice' LOOP
  is_own:=role_name='admin' AND h.created_by=auth.uid();IF is_own THEN own_n:=own_n+1;ELSE team_n:=team_n+1;END IF;
  IF base->>'scope'='legacy_all' OR(base->>'scope'='own' AND is_own) OR(base->>'scope'='team' AND NOT is_own) THEN
   item:=jsonb_build_object('source','handover','id',h.id,'kind','handover','person_key',NULL,'person_name',h.vp_name,'title','Neuen VP zuordnen','next_action','Ziel: eine Woche nach Ausscheiden. Bis zur bestätigten Neuzuordnung bearbeitet das Backoffice die offenen Vorgänge.','responsible_email',(SELECT email FROM public.profiles WHERE id=h.created_by),'responsible_name','Geschäftsführung','due_at',((h.target_on+1)::timestamp AT TIME ZONE 'Europe/Berlin')-interval '1 minute','status','open','phase',NULL,'iso_point',NULL,'can_represent',false,'can_manage_representation',false);
   items:=items||jsonb_build_array(item);
  END IF;
 END LOOP;RETURN base||jsonb_build_object('items',items,'own_count',(base->>'own_count')::integer+own_n,'team_count',(base->>'team_count')::integer+team_n);
END;$$;
REVOKE ALL ON FUNCTION private.la_team_workdesk_v132(jsonb) FROM PUBLIC,anon,authenticated,service_role;
DO $refresh$ BEGIN EXECUTE pg_get_functiondef('private.la_management_v100(text,jsonb)'::regprocedure);END;$refresh$;

ALTER FUNCTION private.la_advisor_contact_v123(text,jsonb) RENAME TO la_advisor_contact_base_v143;
REVOKE ALL ON FUNCTION private.la_advisor_contact_base_v143(text,jsonb) FROM PUBLIC,anon,authenticated,service_role;
CREATE FUNCTION private.la_advisor_contact_v123(p_action text,p_data jsonb DEFAULT '{}') RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE result jsonb;contact jsonb;
BEGIN
 result:=private.la_advisor_contact_base_v143(p_action,p_data);
 IF p_action='customer_contact' THEN
  SELECT jsonb_build_object('full_name','Backoffice Löwen Assurance','email',p.email,'mobile',s.mobile,'photo',NULL) INTO contact
  FROM private.la_vp_handovers_v143 h JOIN public.la_customer_advisors_v28 a ON a.customer_id=auth.uid() AND a.customer_id=ANY(h.customer_ids) AND lower(a.advisor_email)=h.vp_email
  JOIN public.profiles p ON p.id=h.interim_id AND p.is_active AND p.archived_at IS NULL AND p.role IN('admin','backoffice') JOIN public.staff_access s ON lower(s.email)=lower(p.email) AND s.is_active AND s.role=p.role
  WHERE h.state='backoffice' LIMIT 1;
  RETURN coalesce(contact,result);
 END IF;RETURN result;
END;$$;
CREATE OR REPLACE FUNCTION public.la_advisor_contact_v123(p_action text,p_data jsonb DEFAULT '{}') RETURNS jsonb LANGUAGE sql SECURITY INVOKER SET search_path='' AS $$SELECT private.la_advisor_contact_v123(p_action,p_data);$$;
REVOKE ALL ON FUNCTION private.la_advisor_contact_v123(text,jsonb),public.la_advisor_contact_v123(text,jsonb) FROM PUBLIC,anon,service_role;
GRANT EXECUTE ON FUNCTION private.la_advisor_contact_v123(text,jsonb),public.la_advisor_contact_v123(text,jsonb) TO authenticated;
NOTIFY pgrst,'reload schema';
