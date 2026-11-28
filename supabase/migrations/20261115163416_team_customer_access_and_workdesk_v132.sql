-- Derive customer access and workdesk scope from the existing managed team tree.
-- No membership, customer assignment, business record or release journal entry is created.
CREATE FUNCTION private.la_crm_session_open_v132() RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 SELECT EXISTS(
  SELECT 1 FROM auth.sessions s
  JOIN private.la_crm_rest_sessions_v80 r ON r.session_id=s.id AND r.user_id=s.user_id
  JOIN private.la_crm_pin_v80 p ON p.user_id=s.user_id AND p.pin_version=r.verified_pin_version
  WHERE s.user_id=auth.uid() AND s.id=CASE WHEN auth.jwt()->>'session_id' ~ '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$' THEN (auth.jwt()->>'session_id')::uuid END
   AND NOT r.locked AND s.created_at>now()-interval '12 hours' AND (s.not_after IS NULL OR s.not_after>now())
 );
$$;

CREATE FUNCTION private.la_team_advisor_access_v132(p_email text) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 SELECT private.la_crm_session_open_v132() AND EXISTS(
  SELECT 1 FROM public.profiles me
  JOIN public.staff_access ms ON lower(ms.email)=lower(me.email) AND ms.role=me.role AND ms.is_active
  JOIN public.profiles vp ON lower(vp.email)=lower(p_email) AND vp.id<>me.id AND vp.role='advisor' AND vp.is_active AND vp.archived_at IS NULL
  JOIN public.staff_access vs ON lower(vs.email)=lower(vp.email) AND vs.role=vp.role AND vs.is_active
  WHERE me.id=auth.uid() AND me.role='advisor' AND me.is_active AND me.archived_at IS NULL
   AND vp.id IN(SELECT private.la_team_branch_v119(me.id))
 );
$$;

CREATE OR REPLACE FUNCTION private.la_wide_access_v93(k uuid,w boolean DEFAULT false) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 SELECT private.la_wf_role_v91() IN('admin','backoffice') OR EXISTS(
  SELECT 1 FROM public.profiles me JOIN public.profiles p ON p.id=k AND p.role='customer' AND p.archived_at IS NULL AND p.is_active
  WHERE me.id=auth.uid() AND me.role='advisor' AND me.is_active AND me.archived_at IS NULL AND (
   EXISTS(SELECT 1 FROM public.la_customer_advisors_v28 a WHERE a.customer_id=k AND (lower(a.advisor_email)=lower(me.email) OR private.la_team_advisor_access_v132(a.advisor_email)))
   OR EXISTS(SELECT 1 FROM private.la_workspace_grants_v93 g WHERE g.person_key=k AND g.case_id IS NULL AND lower(g.email)=lower(me.email) AND (NOT w OR g.access='write'))
  )
 );
$$;

CREATE OR REPLACE FUNCTION private.la_wf_access_v91(p_case uuid,p_write boolean DEFAULT false) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 SELECT coalesce(
  private.la_wf_access_base_v119(p_case,p_write)
  OR (private.la_management_role_v100()='advisor' AND EXISTS(SELECT 1 FROM private.la_workflow_cases_v91 c WHERE c.id=p_case AND c.kind='onboarding' AND c.onboarding_lead_id IN(SELECT private.la_team_branch_v119(auth.uid()))))
  OR (NOT p_write AND private.la_management_role_v100() IS NOT NULL AND EXISTS(SELECT 1 FROM private.la_workflow_cases_v91 c LEFT JOIN private.la_partner_forms_v114 f ON f.case_id=c.id WHERE c.id=p_case AND c.kind='onboarding' AND coalesce(c.onboarding_profile_id,f.partner_profile_id)=auth.uid()))
  OR EXISTS(
   SELECT 1 FROM private.la_workflow_cases_v91 c WHERE c.id=p_case AND c.kind='customer' AND NOT c.restricted
    AND (c.customer_id IS NULL OR EXISTS(SELECT 1 FROM public.profiles p WHERE p.id=c.customer_id AND p.role='customer' AND p.is_active AND p.archived_at IS NULL))
    AND (private.la_team_advisor_access_v132(c.owner_email) OR EXISTS(SELECT 1 FROM public.la_customer_advisors_v28 a WHERE a.customer_id=c.customer_id AND private.la_team_advisor_access_v132(a.advisor_email)))
  ),false);
$$;

CREATE FUNCTION private.la_team_workdesk_v132(p_data jsonb) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE role_name text:=private.la_management_role_v100();actor_email text;manager boolean;v_scope text;v_items jsonb;v_own integer;v_team integer;v_can_team boolean;
BEGIN
 IF role_name IS NULL OR NOT private.la_crm_session_open_v132() THEN RAISE EXCEPTION USING ERRCODE='42501',MESSAGE='Die CRM-Sitzung ist gesperrt oder abgelaufen.';END IF;
 SELECT lower(email) INTO actor_email FROM public.profiles WHERE id=auth.uid();manager:=role_name IN('admin','backoffice');
 v_scope:=CASE WHEN p_data ? 'scope' THEN p_data->>'scope' WHEN manager AND coalesce((p_data->>'all')::boolean,false) THEN 'legacy_all' ELSE 'own' END;
 IF v_scope IS NULL OR (v_scope NOT IN('own','team') AND NOT(v_scope='legacy_all' AND manager AND NOT(p_data ? 'scope'))) THEN RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Bitte eigene Aufgaben oder Team-Aufgaben wählen.';END IF;
 v_can_team:=manager OR EXISTS(SELECT 1 FROM private.la_team_roster_v119 r WHERE private.la_team_advisor_access_v132(r.email));
 WITH candidates AS(
  SELECT 'case'::text source,c.id,c.kind,c.person_key,c.person_name,c.title,c.next_action,c.owner_email responsible_email,c.due_at,c.lifecycle status,private.la_wf_phase_v91(c.kind,c.steps,c.template) phase,NULL::text iso_point
   FROM private.la_workflow_cases_v91 c WHERE private.la_wf_access_v91(c.id) AND c.lifecycle<>'closed'
  UNION ALL SELECT 'action',a.id,'quality',NULL,NULL,a.title,CASE WHEN a.status='verification' THEN 'Umsetzung anhand des Erfolgskriteriums nachprüfen' ELSE coalesce(nullif(a.description,''),a.title) END,a.responsible_email,((a.due_on+1)::timestamp AT TIME ZONE 'Europe/Berlin')-interval '1 minute',a.status,NULL,a.iso_point
   FROM private.la_qm_actions_v100 a WHERE a.status NOT IN('closed','na') AND (manager OR lower(a.responsible_email)=actor_email OR private.la_team_advisor_access_v132(a.responsible_email)) AND (a.case_id IS NULL OR private.la_wf_access_v91(a.case_id))
  UNION ALL SELECT 'rating',q.id,'quality',c.person_key,c.person_name,'Kundenbewertung prüfen','Bewertung fachlich prüfen und Ergebnis dokumentieren',q.responsible_email,q.due_at,q.status,NULL,NULL
   FROM private.la_workflow_quality_v91 q JOIN private.la_workflow_cases_v91 c ON c.id=q.case_id WHERE manager AND private.la_wf_access_v91(c.id) AND q.status<>'closed' AND NOT EXISTS(SELECT 1 FROM private.la_qm_actions_v100 a WHERE a.status NOT IN('closed','na') AND (a.proof_id=q.proof_id OR a.last_proof_id=q.proof_id))
  UNION ALL SELECT 'iso',i.id,'iso',NULL,NULL,p.value->>'title',p.value->>'next_action',i.responsible_email,((i.due_on+1)::timestamp AT TIME ZONE 'Europe/Berlin')-interval '1 minute',i.status,NULL,i.point_id
   FROM private.la_iso_reviews_v100 i JOIN LATERAL jsonb_array_elements(private.la_iso_catalog_v100()) p(value) ON p.value->>'id'=i.point_id WHERE manager AND i.status NOT IN('verified','na')
 ),scoped AS(
  SELECT t.*,coalesce(lower(t.responsible_email)=actor_email,false) AS is_own,
   CASE WHEN manager THEN lower(t.responsible_email) IS DISTINCT FROM actor_email ELSE private.la_team_advisor_access_v132(t.responsible_email) END AS is_team,
   (SELECT coalesce(nullif(p.full_name,''),p.email) FROM public.profiles p WHERE lower(p.email)=lower(t.responsible_email) LIMIT 1) AS responsible_name
   FROM candidates t
 )
 SELECT coalesce(jsonb_agg(to_jsonb(s)-'is_own'-'is_team' ORDER BY s.due_at NULLS FIRST,s.id) FILTER(WHERE (v_scope='own' AND s.is_own) OR (v_scope='team' AND s.is_team) OR (v_scope='legacy_all' AND (s.is_own OR s.is_team))),'[]'),
  count(*) FILTER(WHERE s.is_own),count(*) FILTER(WHERE s.is_team) INTO v_items,v_own,v_team FROM scoped s;
 RETURN jsonb_build_object('items',v_items,'scope',v_scope,'all',v_scope='legacy_all','can_team',v_can_team,'own_count',v_own,'team_count',v_team);
END;
$$;

-- Keep the existing entrypoint and every unrelated management guard intact.
DO $patch$
DECLARE src text;old_part text;new_part text;start_at integer;end_at integer;
BEGIN
 SELECT pg_get_functiondef('private.la_management_v100(text,jsonb)'::regprocedure) INTO src;
 start_at:=strpos(src,' IF p_action=''workdesk'' THEN');end_at:=strpos(substr(src,start_at),' IF NOT manager THEN');
 IF start_at=0 OR end_at=0 THEN RAISE EXCEPTION 'Unexpected management workdesk definition';END IF;
 old_part:=substr(src,start_at,end_at-1);
 src:=replace(src,old_part,E' IF p_action=''workdesk'' THEN RETURN private.la_team_workdesk_v132(p_data);END IF;\n');
 old_part:='(NOT manager AND lower(a.responsible_email) IS DISTINCT FROM actor_email)';
 new_part:='(NOT manager AND lower(a.responsible_email) IS DISTINCT FROM actor_email AND NOT private.la_team_advisor_access_v132(a.responsible_email))';
 IF strpos(src,old_part)=0 THEN RAISE EXCEPTION 'Unexpected action-read definition';END IF;src:=replace(src,old_part,new_part);
 old_part:='a.id IS NULL OR lower(a.responsible_email)<>actor_email OR';
 new_part:='a.id IS NULL OR (lower(a.responsible_email)<>actor_email AND NOT private.la_team_advisor_access_v132(a.responsible_email)) OR';
 IF strpos(src,old_part)=0 THEN RAISE EXCEPTION 'Unexpected action-write definition';END IF;src:=replace(src,old_part,new_part);
 old_part:='manager OR lower(s.email)=actor_email';
 IF strpos(src,old_part)=0 THEN RAISE EXCEPTION 'Unexpected owner-list definition';END IF;src:=replace(src,old_part,'manager OR lower(s.email)=actor_email OR private.la_team_advisor_access_v132(s.email)');
 EXECUTE src;
END;
$patch$;

REVOKE ALL ON FUNCTION private.la_crm_session_open_v132(),private.la_team_advisor_access_v132(text),private.la_team_workdesk_v132(jsonb) FROM PUBLIC,anon,authenticated,service_role;
COMMENT ON FUNCTION private.la_team_advisor_access_v132(text) IS 'Automatic access to active subordinate advisors from the centrally managed hierarchy; no new role or manual customer grant.';
