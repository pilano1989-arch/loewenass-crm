-- P06-D04: direct reporting lines move atomically to the departing VP's active Admin.
-- Indirect teams, career levels, customer ownership and existing history are preserved.
ALTER TABLE private.la_vp_handovers_v143 ADD COLUMN lead_member_ids uuid[] NOT NULL DEFAULT '{}',ADD COLUMN lead_interim_id uuid REFERENCES public.profiles(id) ON DELETE SET NULL;
ALTER TABLE private.la_team_reporting_v119 ADD COLUMN interim_handover_id uuid REFERENCES private.la_vp_handovers_v143(id) ON DELETE RESTRICT;
ALTER TABLE private.la_workflow_cases_v91 ADD COLUMN onboarding_interim_handover_id uuid REFERENCES private.la_vp_handovers_v143(id) ON DELETE RESTRICT;
CREATE INDEX la_reporting_interim_v152 ON private.la_team_reporting_v119(interim_handover_id) WHERE interim_handover_id IS NOT NULL;
CREATE INDEX la_onboarding_interim_v152 ON private.la_workflow_cases_v91(onboarding_interim_handover_id) WHERE onboarding_interim_handover_id IS NOT NULL;

CREATE FUNCTION private.la_partner_lead_pending_v152(hid uuid) RETURNS jsonb LANGUAGE sql STABLE SET search_path='' AS $$
 SELECT coalesce(jsonb_agg(jsonb_build_object('id',m.id,'name',m.name,'status',m.status,'case_id',m.case_id,'profile_id',m.profile_id,'lead_id',m.lead_id) ORDER BY m.name,m.id),'[]') FROM private.la_team_roster_v119 m
 LEFT JOIN private.la_workflow_cases_v91 c ON c.id=m.case_id LEFT JOIN private.la_team_reporting_v119 r ON r.id=m.profile_id
 WHERE m.status<>'ended' AND CASE WHEN m.case_id IS NOT NULL THEN c.onboarding_interim_handover_id=hid ELSE r.interim_handover_id=hid END;
$$;
CREATE FUNCTION private.la_partner_lead_capture_v152(hid uuid) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE h private.la_vp_handovers_v143%rowtype;m private.la_team_roster_v119%rowtype;ids uuid[]:='{}';
BEGIN
 IF private.la_management_role_v100() IS DISTINCT FROM 'admin' OR NOT private.la_crm_session_open_v132() THEN RAISE EXCEPTION USING ERRCODE='42501',MESSAGE='Die Geschäftsführung übernimmt die vorläufige Teamführung.';END IF;
 PERFORM pg_advisory_xact_lock(hashtext('la_team_structure_v119'));
 SELECT * INTO h FROM private.la_vp_handovers_v143 WHERE id=hid FOR UPDATE;
 IF h.id IS NULL OR h.lead_interim_id IS NOT NULL THEN RETURN;END IF;
 FOR m IN SELECT * FROM private.la_team_roster_v119 WHERE lead_id=h.profile_id AND status<>'ended' AND role='advisor' ORDER BY id LOOP
  PERFORM private.la_team_v119('reporting_save',jsonb_build_object('id',m.id,'revision',m.revision,'lead_id',auth.uid(),'level',m.level));
  IF m.case_id IS NOT NULL THEN UPDATE private.la_workflow_cases_v91 SET onboarding_interim_handover_id=h.id WHERE id=m.case_id;
  ELSE UPDATE private.la_team_reporting_v119 SET interim_handover_id=h.id,updated_by=auth.uid() WHERE id=m.profile_id;END IF;
  ids:=array_append(ids,m.id);
 END LOOP;
 UPDATE private.la_vp_handovers_v143 SET lead_member_ids=ids,lead_interim_id=auth.uid(),updated_by=auth.uid(),updated_at=clock_timestamp() WHERE id=h.id;
END;$$;

-- The existing entry point keeps its actual-date, PIN, blocking and BO checks.
DO $capture$
DECLARE src text;anchor text:='  UPDATE public.staff_access SET is_active=false WHERE lower(email)=h.vp_email;';
BEGIN
 SELECT pg_get_functiondef('private.la_vp_handover_v143(text,jsonb)'::regprocedure) INTO src;
 IF strpos(src,anchor)=0 THEN RAISE EXCEPTION 'Unexpected partner exit entry';END IF;
 src:=replace(src,anchor,'  PERFORM private.la_partner_lead_capture_v152(h.id);'||E'\n'||anchor);
 src:=replace(src,'RETURN private.la_handover_json_v143(h);','SELECT * INTO h FROM private.la_vp_handovers_v143 WHERE id=h.id;RETURN private.la_handover_json_v143(h);');EXECUTE src;
END;$capture$;

-- Only Admin may change a provisional reporting line; level-only edits retain its marker.
CREATE FUNCTION private.la_partner_lead_guard_v152() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE old_marker uuid;new_marker uuid;changed boolean;
BEGIN
 IF TG_TABLE_NAME='la_team_reporting_v119' THEN old_marker:=OLD.interim_handover_id;new_marker:=NEW.interim_handover_id;changed:=NEW.lead_profile_id IS DISTINCT FROM OLD.lead_profile_id;
 ELSE old_marker:=OLD.onboarding_interim_handover_id;new_marker:=NEW.onboarding_interim_handover_id;changed:=NEW.onboarding_lead_id IS DISTINCT FROM OLD.onboarding_lead_id;END IF;
 IF old_marker IS NOT NULL AND (changed OR old_marker IS DISTINCT FROM new_marker) THEN
  IF private.la_management_role_v100() IS DISTINCT FROM 'admin' OR NOT private.la_crm_session_open_v132() THEN RAISE EXCEPTION USING ERRCODE='42501',MESSAGE='Die vorläufige Teamführung legt ausschließlich die Geschäftsführung endgültig fest.';END IF;
  IF TG_TABLE_NAME='la_team_reporting_v119' THEN NEW.interim_handover_id:=NULL;ELSE NEW.onboarding_interim_handover_id:=NULL;END IF;
 END IF;RETURN NEW;
END;$$;
CREATE TRIGGER la_partner_lead_guard_v152 BEFORE UPDATE ON private.la_team_reporting_v119 FOR EACH ROW EXECUTE FUNCTION private.la_partner_lead_guard_v152();
CREATE TRIGGER la_partner_lead_guard_v152 BEFORE UPDATE ON private.la_workflow_cases_v91 FOR EACH ROW EXECUTE FUNCTION private.la_partner_lead_guard_v152();

CREATE FUNCTION private.la_partner_lead_assign_v152(data jsonb) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE h private.la_vp_handovers_v143%rowtype;pending jsonb;m private.la_team_roster_v119%rowtype;target uuid;scope text;
BEGIN
 IF private.la_management_role_v100() IS DISTINCT FROM 'admin' OR NOT private.la_crm_session_open_v132() THEN RAISE EXCEPTION USING ERRCODE='42501',MESSAGE='Die Geschäftsführung legt die neue Teamführung fest.';END IF;
 PERFORM pg_advisory_xact_lock(hashtext('la_team_structure_v119'));
 SELECT * INTO h FROM private.la_vp_handovers_v143 WHERE id=nullif(data->>'id','')::uuid FOR UPDATE;
 IF h.id IS NULL THEN RAISE EXCEPTION USING ERRCODE='42501',MESSAGE='Partner-Exit nicht verfügbar.';END IF;
 pending:=private.la_partner_lead_pending_v152(h.id);scope:=md5(pending::text);
 IF data->'confirmed' IS DISTINCT FROM 'true'::jsonb OR data->>'lead_scope_hash' IS DISTINCT FROM scope THEN RAISE EXCEPTION USING ERRCODE='40001',MESSAGE='Teamübergabe neu laden und bestätigen.';END IF;
 target:=nullif(data->>'lead_id','')::uuid;PERFORM private.la_team_validate_lead_v119(target);
 FOR m IN SELECT * FROM private.la_team_roster_v119 WHERE id::text IN(SELECT x->>'id' FROM jsonb_array_elements(pending)x) ORDER BY id LOOP
  PERFORM private.la_team_v119('reporting_save',jsonb_build_object('id',m.id,'revision',m.revision,'lead_id',target,'level',m.level));
  IF m.case_id IS NOT NULL THEN UPDATE private.la_workflow_cases_v91 SET onboarding_interim_handover_id=NULL WHERE id=m.case_id;
  ELSE UPDATE private.la_team_reporting_v119 SET interim_handover_id=NULL,updated_by=auth.uid() WHERE id=m.profile_id;END IF;
 END LOOP;
 UPDATE private.la_vp_handovers_v143 SET revision=revision+1,updated_by=auth.uid(),updated_at=clock_timestamp() WHERE id=h.id RETURNING * INTO h;
 RETURN private.la_handover_json_v143(h);
END;$$;

ALTER FUNCTION private.la_handover_json_v143(private.la_vp_handovers_v143) RENAME TO la_handover_json_base_v152;
CREATE FUNCTION private.la_handover_json_v143(h private.la_vp_handovers_v143) RETURNS jsonb LANGUAGE sql STABLE SET search_path='' AS $$
 WITH p AS(SELECT private.la_partner_lead_pending_v152(h.id) items)
 SELECT private.la_handover_json_base_v152(h)||jsonb_build_object('leadership',jsonb_build_object('captured_count',cardinality(h.lead_member_ids),'pending',items,'scope_hash',md5(items::text),'interim_name',(SELECT coalesce(nullif(full_name,''),email) FROM public.profiles WHERE id=h.lead_interim_id),'interim_id',h.lead_interim_id)) FROM p;
$$;
ALTER FUNCTION private.la_vp_exit_snapshot_v148(private.la_vp_handovers_v143) RENAME TO la_vp_exit_snapshot_base_v152;
CREATE FUNCTION private.la_vp_exit_snapshot_v148(h private.la_vp_handovers_v143) RETURNS jsonb LANGUAGE sql STABLE SET search_path='' AS $$
 WITH b AS(SELECT private.la_vp_exit_snapshot_base_v152(h) data,jsonb_array_length(private.la_partner_lead_pending_v152(h.id))=0 team_done)
 SELECT data||jsonb_build_object('ready',(data->>'ready')::boolean AND team_done,'closed',(data->>'closed')::boolean AND team_done,'needs_review',h.exit_closed_at IS NOT NULL AND(NOT(data->>'ready')::boolean OR NOT team_done)) FROM b;
$$;
ALTER FUNCTION private.la_vp_handover_v143(text,jsonb) RENAME TO la_vp_handover_base_v152;
CREATE FUNCTION private.la_vp_handover_v143(p_action text,p_data jsonb DEFAULT '{}') RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
 IF p_action='lead_assign' THEN
  IF jsonb_typeof(p_data) IS DISTINCT FROM 'object' OR octet_length(p_data::text)>12000 THEN RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Ungültige Teamübergabe.';END IF;
  RETURN private.la_partner_lead_assign_v152(p_data);
 END IF;
 RETURN private.la_vp_handover_base_v152(p_action,p_data);
END;$$;
REVOKE ALL ON FUNCTION private.la_vp_handover_v143(text,jsonb) FROM PUBLIC,anon,service_role;
GRANT EXECUTE ON FUNCTION private.la_vp_handover_v143(text,jsonb) TO authenticated;

-- Staff API decorates existing roster data; it never returns unrelated branch members.
ALTER FUNCTION private.la_team_v119(text,jsonb) RENAME TO la_team_base_v152;
CREATE FUNCTION private.la_team_v119(p_action text,p_data jsonb DEFAULT '{}') RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE result jsonb;items jsonb;m jsonb;marker uuid;
BEGIN
 result:=private.la_team_base_v152(p_action,p_data);
 IF p_action='list' THEN
  items:='[]';FOR m IN SELECT * FROM jsonb_array_elements(result->'members') LOOP
   SELECT CASE WHEN m->>'case_id' IS NOT NULL THEN(SELECT onboarding_interim_handover_id FROM private.la_workflow_cases_v91 WHERE id=(m->>'case_id')::uuid) ELSE(SELECT interim_handover_id FROM private.la_team_reporting_v119 WHERE id=(m->>'profile_id')::uuid) END INTO marker;
   items:=items||jsonb_build_array(m||jsonb_build_object('lead_provisional',marker IS NOT NULL));
  END LOOP;result:=jsonb_set(result,'{members}',items);
 ELSIF p_action='get' THEN
  m:=result->'member';SELECT CASE WHEN m->>'case_id' IS NOT NULL THEN(SELECT onboarding_interim_handover_id FROM private.la_workflow_cases_v91 WHERE id=(m->>'case_id')::uuid) ELSE(SELECT interim_handover_id FROM private.la_team_reporting_v119 WHERE id=(m->>'profile_id')::uuid) END INTO marker;
  result:=jsonb_set(result,'{member}',m||jsonb_build_object('lead_provisional',marker IS NOT NULL));
  IF marker IS NOT NULL AND private.la_management_role_v100()<>'admin' THEN result:=result||jsonb_build_object('can_manage_reporting',false);END IF;
 END IF;RETURN result;
END;$$;
REVOKE ALL ON FUNCTION private.la_team_v119(text,jsonb) FROM PUBLIC,anon,service_role;
GRANT EXECUTE ON FUNCTION private.la_team_v119(text,jsonb) TO authenticated;
REVOKE ALL ON FUNCTION private.la_partner_lead_pending_v152(uuid),private.la_partner_lead_capture_v152(uuid),private.la_partner_lead_guard_v152(),private.la_partner_lead_assign_v152(jsonb),private.la_handover_json_base_v152(private.la_vp_handovers_v143),private.la_handover_json_v143(private.la_vp_handovers_v143),private.la_vp_exit_snapshot_base_v152(private.la_vp_handovers_v143),private.la_vp_exit_snapshot_v148(private.la_vp_handovers_v143),private.la_vp_handover_base_v152(text,jsonb),private.la_team_base_v152(text,jsonb) FROM PUBLIC,anon,authenticated,service_role;
DO $refresh$ BEGIN EXECUTE pg_get_functiondef('public.la_vp_handover_v143(text,jsonb)'::regprocedure);EXECUTE pg_get_functiondef('public.la_team_v119(text,jsonb)'::regprocedure);END;$refresh$;
ALTER FUNCTION private.la_team_workdesk_v132(jsonb) RENAME TO la_team_workdesk_base_v152;
REVOKE ALL ON FUNCTION private.la_team_workdesk_base_v152(jsonb) FROM PUBLIC,anon,authenticated,service_role;
CREATE FUNCTION private.la_team_workdesk_v132(p_data jsonb) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE b jsonb;h private.la_vp_handovers_v143%rowtype;items jsonb;own boolean;own_n integer:=0;team_n integer:=0;
BEGIN
 b:=private.la_team_workdesk_base_v152(p_data);IF private.la_management_role_v100() IS DISTINCT FROM 'admin' THEN RETURN b;END IF;items:=b->'items';
 FOR h IN SELECT * FROM private.la_vp_handovers_v143 WHERE jsonb_array_length(private.la_partner_lead_pending_v152(id))>0 LOOP
  own:=h.lead_interim_id=auth.uid();IF own THEN own_n:=own_n+1;ELSE team_n:=team_n+1;END IF;
  IF b->>'scope'='legacy_all' OR(b->>'scope'='own' AND own) OR(b->>'scope'='team' AND NOT own) THEN
   items:=items||jsonb_build_array(jsonb_build_object('source','partner_exit_lead','id',h.id,'kind','vp_exit','person_key',NULL,'person_name',h.vp_name,'title','Teamführung endgültig festlegen','next_action','Vorläufig übernommene Partner prüfen und die neue Führungskraft bestätigen.','responsible_email',(SELECT email FROM public.profiles WHERE id=h.lead_interim_id),'responsible_name','Geschäftsführung','due_at',NULL,'status','open','can_represent',false,'can_manage_representation',false));
  END IF;
 END LOOP;RETURN b||jsonb_build_object('items',items,'own_count',(b->>'own_count')::integer+own_n,'team_count',(b->>'team_count')::integer+team_n);
END;$$;
REVOKE ALL ON FUNCTION private.la_team_workdesk_v132(jsonb) FROM PUBLIC,anon,authenticated,service_role;
DO $refresh$ BEGIN EXECUTE pg_get_functiondef('private.la_management_v100(text,jsonb)'::regprocedure);END;$refresh$;
NOTIFY pgrst,'reload schema';
