-- P06-D10: short specialist result and next customer action in the existing case.
ALTER TABLE private.la_specialist_acceptances_v156
 ADD COLUMN followup_result text CHECK(followup_result IS NULL OR length(trim(followup_result)) BETWEEN 1 AND 1500),
 ADD COLUMN followup_next_action text CHECK(followup_next_action IS NULL OR length(trim(followup_next_action)) BETWEEN 1 AND 500),
 ADD COLUMN followup_result_by uuid,
 ADD COLUMN followup_result_at timestamptz,
 ADD CONSTRAINT la_specialist_result_v158 CHECK((followup_result IS NULL)=(followup_next_action IS NULL) AND (followup_result IS NULL)=(followup_result_by IS NULL) AND (followup_result IS NULL)=(followup_result_at IS NULL));
-- Historical receipts have no invented outcome. Their result can be consciously supplemented.
CREATE OR REPLACE FUNCTION private.la_specialist_acceptance_v156(p_action text,p_data jsonb) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE c private.la_workflow_cases_v91%rowtype;r private.la_specialist_acceptances_v156%rowtype;me uuid:=auth.uid();editable boolean;d date;person text;reason text;followup date;today date:=(now() AT TIME ZONE 'Europe/Berlin')::date;result_note text;next_step text;
BEGIN
 IF coalesce(private.la_management_role_v100(),'') NOT IN('admin','backoffice','advisor') OR NOT private.la_crm_session_open_v132() THEN RAISE EXCEPTION USING ERRCODE='42501',MESSAGE='Bitte die CRM-Sitzung entsperren.';END IF;
 IF p_action IS NULL OR p_action NOT IN('get','save','revoke','followup_done','followup_reopen','followup_result_save') OR jsonb_typeof(p_data) IS DISTINCT FROM 'object' OR octet_length(p_data::text)>16000 THEN RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Ungültige Spezialistenübergabe.';END IF;
 SELECT * INTO c FROM private.la_workflow_cases_v91 WHERE id=nullif(p_data->>'case_id','')::uuid FOR UPDATE;
 IF c.id IS NULL OR c.kind<>'customer' OR NOT coalesce(private.la_wf_access_v91(c.id,false),false) OR NOT coalesce(private.la_wf_access_before_rep_v133(c.id,false),false) THEN RAISE EXCEPTION USING ERRCODE='42501',MESSAGE='Dieser Kundenvorgang ist für dich nicht verfügbar.';END IF;
 editable:=c.lifecycle<>'closed' AND coalesce(private.la_wf_access_v91(c.id,true),false) AND coalesce(private.la_wf_access_before_rep_v133(c.id,true),false);
 SELECT * INTO r FROM private.la_specialist_acceptances_v156 WHERE case_id=c.id FOR UPDATE;
 IF p_action<>'get' THEN
  IF NOT editable THEN RAISE EXCEPTION USING ERRCODE='42501',MESSAGE='Die Annahme lässt sich nur mit vollständigem Bearbeitungsrecht im offenen Kundenvorgang dokumentieren.';END IF;
  IF c.revision<>coalesce((p_data->>'case_revision')::integer,-1) OR coalesce(r.revision,0)<>coalesce((p_data->>'revision')::integer,-1) THEN RAISE EXCEPTION USING ERRCODE='40001',MESSAGE='Der Vorgang oder die Annahme wurde geändert. Bitte neu laden.';END IF;
  IF p_action='save' THEN
   d:=nullif(p_data->>'accepted_on','')::date;person:=trim(coalesce(p_data->>'contact_name',''));
   IF p_data->'confirmed' IS DISTINCT FROM 'true'::jsonb OR d IS NULL OR NOT isfinite(d) OR d>(now() AT TIME ZONE 'Europe/Berlin')::date OR length(person) NOT BETWEEN 1 AND 160 THEN RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Tatsächliches Annahmedatum und Ansprechpartner eintragen und die Annahme ausdrücklich bestätigen.';END IF;
   followup:=nullif(p_data->>'followup_on','')::date;
   IF followup IS NULL OR NOT isfinite(followup) OR followup<d OR (followup<today AND (r.status IS DISTINCT FROM 'accepted' OR r.followup_on IS DISTINCT FROM followup)) THEN RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Ein gültiges Datum für die Rückmeldung ab heute und nicht vor der Annahme festlegen.';END IF;
   INSERT INTO private.la_specialist_acceptances_v156(case_id,status,contact_name,accepted_on,recorded_by,created_by,updated_by,followup_on) VALUES(c.id,'accepted',person,d,me,me,me,followup)
    ON CONFLICT(case_id) DO UPDATE SET status='accepted',contact_name=excluded.contact_name,accepted_on=excluded.accepted_on,recorded_by=me,recorded_at=clock_timestamp(),revoked_reason='',followup_on=excluded.followup_on,
     followup_received_at=CASE WHEN la_specialist_acceptances_v156.status='accepted' AND la_specialist_acceptances_v156.followup_on=excluded.followup_on THEN la_specialist_acceptances_v156.followup_received_at END,
     followup_received_by=CASE WHEN la_specialist_acceptances_v156.status='accepted' AND la_specialist_acceptances_v156.followup_on=excluded.followup_on THEN la_specialist_acceptances_v156.followup_received_by END,
     followup_result=CASE WHEN la_specialist_acceptances_v156.status='accepted' AND la_specialist_acceptances_v156.followup_on=excluded.followup_on THEN la_specialist_acceptances_v156.followup_result END,
     followup_next_action=CASE WHEN la_specialist_acceptances_v156.status='accepted' AND la_specialist_acceptances_v156.followup_on=excluded.followup_on THEN la_specialist_acceptances_v156.followup_next_action END,
     followup_result_by=CASE WHEN la_specialist_acceptances_v156.status='accepted' AND la_specialist_acceptances_v156.followup_on=excluded.followup_on THEN la_specialist_acceptances_v156.followup_result_by END,
     followup_result_at=CASE WHEN la_specialist_acceptances_v156.status='accepted' AND la_specialist_acceptances_v156.followup_on=excluded.followup_on THEN la_specialist_acceptances_v156.followup_result_at END,
     revision=la_specialist_acceptances_v156.revision+1,updated_by=me,updated_at=clock_timestamp();
   PERFORM private.la_wf_event_v91(c.id,'Annahme durch Spezialisten dokumentiert','{}');
  ELSIF p_action IN('followup_done','followup_reopen','followup_result_save') THEN
   IF r.id IS NULL OR r.status<>'accepted' OR r.followup_on IS NULL OR p_data->'confirmed' IS DISTINCT FROM 'true'::jsonb OR (p_action='followup_done' AND r.followup_received_at IS NOT NULL) OR (p_action IN('followup_reopen','followup_result_save') AND r.followup_received_at IS NULL) THEN RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Den aktuellen Rückmeldungsstand ausdrücklich bestätigen.';END IF;
   IF p_action<>'followup_reopen' THEN
    result_note:=trim(coalesce(p_data->>'followup_result',''));next_step:=trim(coalesce(p_data->>'followup_next_action',''));
    IF jsonb_typeof(p_data->'followup_result') IS DISTINCT FROM 'string' OR jsonb_typeof(p_data->'followup_next_action') IS DISTINCT FROM 'string' OR length(result_note) NOT BETWEEN 1 AND 1500 OR length(next_step) NOT BETWEEN 1 AND 500 THEN RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Ergebnis der Rückmeldung und nächsten Kundenschritt kurz eintragen.';END IF;
   END IF;
   UPDATE private.la_specialist_acceptances_v156 SET
    followup_received_at=CASE WHEN p_action='followup_done' THEN clock_timestamp() WHEN p_action='followup_reopen' THEN NULL ELSE followup_received_at END,
    followup_received_by=CASE WHEN p_action='followup_done' THEN me WHEN p_action='followup_reopen' THEN NULL ELSE followup_received_by END,
    followup_result=CASE WHEN p_action='followup_reopen' THEN followup_result ELSE result_note END,
    followup_next_action=CASE WHEN p_action='followup_reopen' THEN followup_next_action ELSE next_step END,
    followup_result_by=CASE WHEN p_action='followup_reopen' THEN followup_result_by ELSE me END,
    followup_result_at=CASE WHEN p_action='followup_reopen' THEN followup_result_at ELSE clock_timestamp() END,
    revision=revision+1,updated_by=me,updated_at=clock_timestamp() WHERE id=r.id;
   PERFORM private.la_wf_event_v91(c.id,CASE WHEN p_action='followup_done' THEN 'Rückmeldung des Spezialisten mit Ergebnis und nächstem Kundenschritt dokumentiert' WHEN p_action='followup_result_save' THEN 'Ergebnis der Spezialistenrückmeldung aktualisiert' ELSE 'Spezialistenrückmeldung wieder offen' END,'{}');

  ELSE
   reason:=trim(coalesce(p_data->>'reason',''));
   IF r.id IS NULL OR r.status<>'accepted' OR length(reason) NOT BETWEEN 3 AND 1000 THEN RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Den Grund für die Rücknahme der Bestätigung kurz festhalten.';END IF;
   UPDATE private.la_specialist_acceptances_v156 SET status='revoked',revoked_reason=reason,revision=revision+1,recorded_by=me,recorded_at=clock_timestamp(),updated_by=me,updated_at=clock_timestamp() WHERE id=r.id;
   PERFORM private.la_wf_event_v91(c.id,'Bestätigung der Spezialistenannahme zurückgenommen','{}');
  END IF;
  -- Receipt/result save updates the existing next action atomically. Ownership, process steps, dates and access stay untouched.
  UPDATE private.la_workflow_cases_v91 SET next_action=CASE WHEN p_action IN('followup_done','followup_result_save') THEN next_step ELSE next_action END,revision=revision+1,updated_at=clock_timestamp() WHERE id=c.id RETURNING * INTO c;
  SELECT * INTO r FROM private.la_specialist_acceptances_v156 WHERE case_id=c.id;
 END IF;
 RETURN jsonb_build_object('case_id',c.id,'case_revision',c.revision,'can_edit',editable,'next_action',c.next_action,'owner_email',c.owner_email,'owner_name',(SELECT coalesce(nullif(full_name,''),email) FROM public.profiles WHERE lower(email)=lower(c.owner_email) LIMIT 1),
 'acceptance',CASE WHEN r.id IS NULL THEN NULL ELSE to_jsonb(r)||jsonb_build_object('recorded_by_name',(SELECT coalesce(nullif(full_name,''),email) FROM public.profiles WHERE id=r.recorded_by),'followup_received_by_name',(SELECT coalesce(nullif(full_name,''),email) FROM public.profiles WHERE id=r.followup_received_by),'followup_result_by_name',(SELECT coalesce(nullif(full_name,''),email) FROM public.profiles WHERE id=r.followup_result_by)) END);
END;$$;

NOTIFY pgrst,'reload schema';
