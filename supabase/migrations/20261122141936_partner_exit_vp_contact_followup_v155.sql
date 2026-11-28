-- P06-D07: after three actual failed BO contacts the current VP owns follow-up, without an Admin decision.
ALTER TABLE private.la_handover_customer_info_v153 ADD vp_followup_at timestamptz,ADD next_contact_on date;
CREATE TABLE private.la_handover_contacts_v155(
 id uuid PRIMARY KEY,info_id uuid NOT NULL REFERENCES private.la_handover_customer_info_v153(id) ON DELETE CASCADE,
 customer_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,advisor_email text NOT NULL,
 contacted_on date NOT NULL,channel text NOT NULL CHECK(channel IN('phone','meeting','video','email','letter')),note text NOT NULL CHECK(length(note) BETWEEN 3 AND 1000),
 actor_role text NOT NULL CHECK(actor_role IN('admin','backoffice','advisor')),created_by uuid NOT NULL,created_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
CREATE INDEX la_handover_contacts_info_v155 ON private.la_handover_contacts_v155(info_id,advisor_email);
ALTER TABLE private.la_handover_contacts_v155 ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON private.la_handover_contacts_v155 FROM PUBLIC,anon,authenticated,service_role;
SELECT private.la_business_audit_attach_v95('private.la_handover_contacts_v155'::regclass);
CREATE FUNCTION private.la_contact_owner_v155(r private.la_handover_customer_info_v153,h private.la_vp_handovers_v143) RETURNS text LANGUAGE sql STABLE SET search_path='' AS $$
 SELECT coalesce(CASE WHEN r.vp_followup_at IS NOT NULL THEN(SELECT lower(a.advisor_email) FROM public.la_customer_advisors_v28 a JOIN public.profiles p ON lower(p.email)=lower(a.advisor_email) JOIN public.staff_access s ON lower(s.email)=lower(p.email) AND s.role=p.role AND s.is_active WHERE a.customer_id=r.customer_id AND p.is_active AND p.archived_at IS NULL AND p.role IN('advisor','admin','backoffice') LIMIT 1) END,h.interim_email);
$$;
ALTER FUNCTION private.la_handover_customer_info_json_v153(private.la_vp_handovers_v143) RENAME TO la_handover_customer_info_base_v155;
CREATE FUNCTION private.la_handover_customer_info_json_v153(h private.la_vp_handovers_v143) RETURNS jsonb LANGUAGE sql STABLE SET search_path='' AS $$
 WITH b AS(SELECT private.la_handover_customer_info_base_v155(h) d),rows AS(
 SELECT x||jsonb_build_object('bo_attempt_count',(SELECT count(*) FROM private.la_handover_contacts_v155 e WHERE e.info_id=r.id AND lower(e.advisor_email)=lower(x->>'current_advisor_email') AND e.actor_role IN('admin','backoffice')),
 'vp_followup',r.vp_followup_at IS NOT NULL,'responsible_email',private.la_contact_owner_v155(r,h),'responsible_name',(SELECT coalesce(nullif(p.full_name,''),p.email) FROM public.profiles p WHERE lower(p.email)=lower(private.la_contact_owner_v155(r,h)) LIMIT 1),
 'next_contact_on',CASE WHEN lower(r.advisor_email)<>lower(coalesce(x->>'current_advisor_email','')) THEN(x->>'first_attempt_due_on')::date ELSE coalesce(r.next_contact_on,(x->>'first_attempt_due_on')::date) END) v
 FROM b,jsonb_array_elements(d->'rows')x JOIN private.la_handover_customer_info_v153 r ON r.id=(x->>'id')::uuid)
 SELECT d||jsonb_build_object('rows',coalesce((SELECT jsonb_agg(v) FROM rows),'[]')) FROM b;
$$;

CREATE FUNCTION private.la_contact_save_v155(data jsonb) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE me uuid:=auth.uid();role_name text:=private.la_management_role_v100();my_email text;h private.la_vp_handovers_v143%rowtype;r private.la_handover_customer_info_v153%rowtype;event private.la_handover_contacts_v155%rowtype;day date;state text;channel_name text;txt text;current_email text;assigned_on date;attempt uuid;counted integer;
BEGIN
 IF coalesce(role_name,'') NOT IN('admin','backoffice','advisor') OR NOT private.la_crm_session_open_v132() THEN RAISE EXCEPTION USING ERRCODE='42501',MESSAGE='Bitte die CRM-Sitzung entsperren.';END IF;
 IF jsonb_typeof(data) IS DISTINCT FROM 'object' OR octet_length(data::text)>6000 THEN RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Ungültige Kundeninformation.';END IF;
 SELECT lower(email) INTO my_email FROM public.profiles WHERE id=me;
 SELECT * INTO h FROM private.la_vp_handovers_v143 WHERE id=nullif(data->>'id','')::uuid FOR UPDATE;
 IF h.id IS NULL OR h.state<>'assigned' THEN RAISE EXCEPTION USING ERRCODE='42501',MESSAGE='Zuerst den tatsächlichen neuen VP zuordnen.';END IF;
 IF h.exit_closed_at IS NOT NULL THEN RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Den Gesamtabschluss zuerst durch die Geschäftsführung erneut öffnen.';END IF;
 SELECT * INTO r FROM private.la_handover_customer_info_v153 WHERE id=nullif(data->>'info_id','')::uuid AND handover_id=h.id FOR UPDATE;
 IF r.id IS NULL THEN RAISE EXCEPTION USING ERRCODE='42501',MESSAGE='Diese Kundeninformation gehört nicht zu diesem Partner-Exit.';END IF;
 SELECT lower(advisor_email),(updated_at AT TIME ZONE 'Europe/Berlin')::date INTO current_email,assigned_on FROM public.la_customer_advisors_v28 WHERE customer_id=r.customer_id FOR UPDATE;
 IF role_name='advisor' AND(r.vp_followup_at IS NULL OR NOT coalesce(private.la_wide_access_v93(r.customer_id,true),false) OR NOT coalesce(current_email=my_email OR private.la_team_advisor_access_v132(current_email),false)) THEN RAISE EXCEPTION USING ERRCODE='42501',MESSAGE='Die Kontaktnachverfolgung gehört zum aktuell zugeordneten VP.';END IF;
 IF current_email IS NULL OR lower(coalesce(data->>'advisor_email',''))<>current_email THEN RAISE EXCEPTION USING ERRCODE='40001',MESSAGE='Die Beraterzuordnung wurde geändert. Bitte neu laden und den aktuellen Ansprechpartner prüfen.';END IF;
 state:=data->>'status';day:=nullif(data->>'contacted_on','')::date;channel_name:=data->>'channel';txt:=trim(coalesce(data->>'note',''));attempt:=nullif(data->>'attempt_id','')::uuid;
 IF state IS NULL OR state NOT IN('open','attempted','informed') OR(role_name='advisor' AND state='open') OR length(txt) NOT BETWEEN 3 AND 1000 OR(state<>'open' AND(day IS NULL OR NOT isfinite(day) OR day<greatest((h.assigned_at AT TIME ZONE 'Europe/Berlin')::date,assigned_on) OR day>(now() AT TIME ZONE 'Europe/Berlin')::date OR channel_name IS NULL OR channel_name NOT IN('phone','meeting','video','email','letter'))) OR(state='informed' AND data->'confirmed' IS DISTINCT FROM 'true'::jsonb) THEN RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Tatsächliches Kontaktdatum ab Beraterwechsel, Kontaktweg und kurze Notiz eintragen; erfolgte persönliche Information ausdrücklich bestätigen.';END IF;
 IF state='attempted' AND attempt IS NOT NULL THEN
  SELECT * INTO event FROM private.la_handover_contacts_v155 WHERE id=attempt;
  IF event.id IS NOT NULL THEN
   IF event.info_id<>r.id OR event.created_by<>me OR event.contacted_on<>day OR event.channel<>channel_name OR event.note<>txt THEN RAISE EXCEPTION USING ERRCODE='40001',MESSAGE='Dieser Kontaktversuch wurde bereits anders gespeichert.';END IF;
   RETURN private.la_handover_json_v143(h);
  END IF;
 END IF;
 IF r.revision<>coalesce((data->>'revision')::integer,-1) THEN RAISE EXCEPTION USING ERRCODE='40001',MESSAGE='Die Kundeninformation wurde geändert. Bitte neu laden.';END IF;
 UPDATE private.la_handover_customer_info_v153 SET status=state,contacted_on=CASE WHEN state='open' THEN NULL ELSE day END,channel=CASE WHEN state='open' THEN NULL ELSE channel_name END,note=txt,advisor_email=current_email,revision=revision+1,updated_by=me,updated_at=clock_timestamp() WHERE id=r.id RETURNING * INTO r;
 IF state='attempted' AND attempt IS NOT NULL THEN
  INSERT INTO private.la_handover_contacts_v155(id,info_id,customer_id,advisor_email,contacted_on,channel,note,actor_role,created_by) VALUES(attempt,r.id,r.customer_id,current_email,day,channel_name,txt,role_name,me);
  SELECT count(*) INTO counted FROM private.la_handover_contacts_v155 e WHERE e.info_id=r.id AND lower(e.advisor_email)=current_email AND e.actor_role IN('admin','backoffice');
  UPDATE private.la_handover_customer_info_v153 SET next_contact_on=private.la_vp_return_next_workday_v151(day+1),vp_followup_at=CASE WHEN counted>=3 THEN coalesce(vp_followup_at,clock_timestamp()) ELSE vp_followup_at END WHERE id=r.id;
 END IF;
 UPDATE private.la_vp_handovers_v143 SET revision=revision+1,exit_revision=exit_revision+1,updated_by=me,updated_at=clock_timestamp() WHERE id=h.id RETURNING * INTO h;
 RETURN private.la_handover_json_v143(h);
END;$$;
-- Existing staff API must never return a whole exit to advisors.
CREATE OR REPLACE FUNCTION private.la_handover_customer_info_save_v153(data jsonb) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN IF coalesce(private.la_management_role_v100(),'') NOT IN('admin','backoffice') THEN RAISE EXCEPTION USING ERRCODE='42501',MESSAGE='Partner-Exit öffnen Admin und Backoffice.';END IF;RETURN private.la_contact_save_v155(data);END;$$;
CREATE FUNCTION private.la_contact_followup_v155(p_action text,p_data jsonb) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE r private.la_handover_customer_info_v153%rowtype;h private.la_vp_handovers_v143%rowtype;current_email text;my_email text;role_name text:=private.la_management_role_v100();result jsonb;
BEGIN
 IF coalesce(role_name,'') NOT IN('admin','backoffice','advisor') OR NOT private.la_crm_session_open_v132() THEN RAISE EXCEPTION USING ERRCODE='42501',MESSAGE='Bitte die CRM-Sitzung entsperren.';END IF;
 SELECT * INTO r FROM private.la_handover_customer_info_v153 WHERE id=nullif(p_data->>'info_id','')::uuid;
 SELECT * INTO h FROM private.la_vp_handovers_v143 WHERE id=r.handover_id;
 SELECT lower(advisor_email) INTO current_email FROM public.la_customer_advisors_v28 WHERE customer_id=r.customer_id;
 SELECT lower(email) INTO my_email FROM public.profiles WHERE id=auth.uid();
 IF r.id IS NULL OR h.state<>'assigned' OR(role_name='advisor' AND(r.vp_followup_at IS NULL OR NOT coalesce(private.la_wide_access_v93(r.customer_id,true),false) OR NOT coalesce(current_email=my_email OR private.la_team_advisor_access_v132(current_email),false))) THEN RAISE EXCEPTION USING ERRCODE='42501',MESSAGE='Diese Kontaktnachverfolgung ist für dich nicht freigegeben.';END IF;
 IF p_action='save' THEN PERFORM private.la_contact_save_v155(p_data||jsonb_build_object('id',h.id,'info_id',r.id));SELECT * INTO h FROM private.la_vp_handovers_v143 WHERE id=h.id;
 ELSIF p_action<>'get' THEN RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Unbekannte Kontaktnachverfolgung.';END IF;
 SELECT x INTO result FROM jsonb_array_elements(private.la_handover_customer_info_json_v153(h)->'rows')x WHERE x->>'id'=r.id::text;
 RETURN result||jsonb_build_object('closed',h.exit_closed_at IS NOT NULL,'assigned_at',h.assigned_at);
END;$$;
CREATE FUNCTION public.la_contact_followup_v155(p_action text,p_data jsonb DEFAULT '{}') RETURNS jsonb LANGUAGE sql SECURITY INVOKER SET search_path='' AS $$SELECT private.la_contact_followup_v155(p_action,p_data);$$;
REVOKE ALL ON FUNCTION public.la_contact_followup_v155(text,jsonb),private.la_contact_followup_v155(text,jsonb) FROM PUBLIC,anon,service_role;
GRANT EXECUTE ON FUNCTION public.la_contact_followup_v155(text,jsonb),private.la_contact_followup_v155(text,jsonb) TO authenticated;
REVOKE ALL ON FUNCTION private.la_contact_save_v155(jsonb),private.la_contact_owner_v155(private.la_handover_customer_info_v153,private.la_vp_handovers_v143),private.la_handover_customer_info_base_v155(private.la_vp_handovers_v143),private.la_handover_customer_info_json_v153(private.la_vp_handovers_v143),private.la_handover_customer_info_save_v153(jsonb) FROM PUBLIC,anon,authenticated,service_role;

ALTER FUNCTION private.la_team_workdesk_v132(jsonb) RENAME TO la_team_workdesk_base_v155;
REVOKE ALL ON FUNCTION private.la_team_workdesk_base_v155(jsonb) FROM PUBLIC,anon,authenticated,service_role;
CREATE FUNCTION private.la_team_workdesk_v132(p_data jsonb) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE b jsonb;items jsonb;h private.la_vp_handovers_v143%rowtype;row jsonb;own boolean;visible boolean;owner_email text;my_email text;manager boolean:=private.la_management_role_v100() IN('admin','backoffice');own_n integer:=0;team_n integer:=0;old_own integer:=0;old_team integer:=0;
BEGIN
 b:=private.la_team_workdesk_base_v155(p_data);SELECT lower(email) INTO my_email FROM public.profiles WHERE id=auth.uid();
 SELECT coalesce(jsonb_agg(i),'[]') INTO items FROM jsonb_array_elements(b->'items')i WHERE i->>'source'<>'handover_customer_info';
 FOR h IN SELECT * FROM private.la_vp_handovers_v143 WHERE state='assigned' AND exit_closed_at IS NULL LOOP
  IF manager AND(private.la_handover_customer_info_json_v153(h)->>'pending_count')::integer>0 THEN IF h.interim_id=auth.uid() THEN old_own:=old_own+1;ELSE old_team:=old_team+1;END IF;END IF;
  FOR row IN SELECT * FROM jsonb_array_elements(private.la_handover_customer_info_json_v153(h)->'rows') LOOP
   IF NOT(row->>'pending')::boolean THEN CONTINUE;END IF;
   owner_email:=row->>'responsible_email';own:=owner_email=my_email;visible:=manager OR((own OR private.la_team_advisor_access_v132(owner_email)) AND private.la_wide_access_v93((row->>'customer_id')::uuid,true));
   IF NOT coalesce(visible,false) THEN CONTINUE;END IF;
   IF own THEN own_n:=own_n+1;ELSE team_n:=team_n+1;END IF;
   IF b->>'scope'='legacy_all' OR(b->>'scope'='own' AND own) OR(b->>'scope'='team' AND NOT own) THEN
    items:=items||jsonb_build_array(jsonb_build_object('source','handover_customer_followup','id',row->>'id','kind','customer_contact','person_key',row->>'customer_id','person_name',row->>'customer_name','title',CASE WHEN(row->>'vp_followup')::boolean THEN 'Kundenkontakt nach Beraterwechsel übernehmen' ELSE 'Kunden über neuen VP informieren' END,'next_action',CASE WHEN(row->>'vp_followup')::boolean THEN 'Backoffice hat den Kunden nicht erreicht. Weitere Kontaktaufnahme dokumentieren.' ELSE 'Kunden persönlich informieren; tatsächlichen Kontakt oder neuen erfolglosen Versuch dokumentieren.' END,'responsible_email',owner_email,'responsible_name',row->>'responsible_name','due_at',row->>'next_contact_on','status','open','can_represent',false,'can_manage_representation',false));
   END IF;
  END LOOP;
 END LOOP;
 RETURN b||jsonb_build_object('items',items,'own_count',(b->>'own_count')::integer-old_own+own_n,'team_count',(b->>'team_count')::integer-old_team+team_n,'can_team',(b->>'can_team')::boolean OR team_n>0);
END;$$;
REVOKE ALL ON FUNCTION private.la_team_workdesk_v132(jsonb) FROM PUBLIC,anon,authenticated,service_role;
DO $$BEGIN EXECUTE pg_get_functiondef('private.la_handover_json_v143(private.la_vp_handovers_v143)'::regprocedure);EXECUTE pg_get_functiondef('private.la_vp_exit_snapshot_v148(private.la_vp_handovers_v143)'::regprocedure);EXECUTE pg_get_functiondef('private.la_management_v100(text,jsonb)'::regprocedure);END;$$;
NOTIFY pgrst,'reload schema';
