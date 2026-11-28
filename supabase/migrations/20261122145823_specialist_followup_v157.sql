-- P06-D09: individual specialist reminder, using the existing case/workdesk without changing its original reminder or external deadline.
ALTER TABLE private.la_specialist_acceptances_v156
 ADD COLUMN followup_on date CHECK(followup_on IS NULL OR (isfinite(followup_on) AND followup_on>=accepted_on)),
 ADD COLUMN followup_received_at timestamptz,
 ADD COLUMN followup_received_by uuid,
 ADD CONSTRAINT la_specialist_receipt_v157 CHECK((followup_received_at IS NULL)=(followup_received_by IS NULL) AND (followup_received_at IS NULL OR followup_on IS NOT NULL));
-- Historical acceptances retain NULL; no invented date or receipt is backfilled.
CREATE OR REPLACE FUNCTION private.la_specialist_acceptance_v156(p_action text,p_data jsonb) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE c private.la_workflow_cases_v91%rowtype;r private.la_specialist_acceptances_v156%rowtype;me uuid:=auth.uid();editable boolean;d date;person text;reason text;followup date;today date:=(now() AT TIME ZONE 'Europe/Berlin')::date;
BEGIN
 IF coalesce(private.la_management_role_v100(),'') NOT IN('admin','backoffice','advisor') OR NOT private.la_crm_session_open_v132() THEN RAISE EXCEPTION USING ERRCODE='42501',MESSAGE='Bitte die CRM-Sitzung entsperren.';END IF;
 IF p_action IS NULL OR p_action NOT IN('get','save','revoke','followup_done','followup_reopen') OR jsonb_typeof(p_data) IS DISTINCT FROM 'object' OR octet_length(p_data::text)>6000 THEN RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Ungültige Spezialistenübergabe.';END IF;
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
     revision=la_specialist_acceptances_v156.revision+1,updated_by=me,updated_at=clock_timestamp();
   PERFORM private.la_wf_event_v91(c.id,'Annahme durch Spezialisten dokumentiert','{}');
  ELSIF p_action IN('followup_done','followup_reopen') THEN
   IF r.id IS NULL OR r.status<>'accepted' OR r.followup_on IS NULL OR p_data->'confirmed' IS DISTINCT FROM 'true'::jsonb OR (p_action='followup_done' AND r.followup_received_at IS NOT NULL) OR (p_action='followup_reopen' AND r.followup_received_at IS NULL) THEN RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Den aktuellen Rückmeldungsstand ausdrücklich bestätigen.';END IF;
   UPDATE private.la_specialist_acceptances_v156 SET followup_received_at=CASE WHEN p_action='followup_done' THEN clock_timestamp() END,followup_received_by=CASE WHEN p_action='followup_done' THEN me END,revision=revision+1,updated_by=me,updated_at=clock_timestamp() WHERE id=r.id;
   PERFORM private.la_wf_event_v91(c.id,CASE WHEN p_action='followup_done' THEN 'Rückmeldung des Spezialisten als erhalten dokumentiert' ELSE 'Spezialistenrückmeldung wieder offen' END,'{}');
  ELSE
   reason:=trim(coalesce(p_data->>'reason',''));
   IF r.id IS NULL OR r.status<>'accepted' OR length(reason) NOT BETWEEN 3 AND 1000 THEN RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Den Grund für die Rücknahme der Bestätigung kurz festhalten.';END IF;
   UPDATE private.la_specialist_acceptances_v156 SET status='revoked',revoked_reason=reason,revision=revision+1,recorded_by=me,recorded_at=clock_timestamp(),updated_by=me,updated_at=clock_timestamp() WHERE id=r.id;
   PERFORM private.la_wf_event_v91(c.id,'Bestätigung der Spezialistenannahme zurückgenommen','{}');
  END IF;
  -- Only the case revision changes. Owner, customer mapping, steps, deadlines and access stay untouched.
  UPDATE private.la_workflow_cases_v91 SET revision=revision+1,updated_at=clock_timestamp() WHERE id=c.id RETURNING * INTO c;
  SELECT * INTO r FROM private.la_specialist_acceptances_v156 WHERE case_id=c.id;
 END IF;
 RETURN jsonb_build_object('case_id',c.id,'case_revision',c.revision,'can_edit',editable,'owner_email',c.owner_email,'owner_name',(SELECT coalesce(nullif(full_name,''),email) FROM public.profiles WHERE lower(email)=lower(c.owner_email) LIMIT 1),
 'acceptance',CASE WHEN r.id IS NULL THEN NULL ELSE to_jsonb(r)||jsonb_build_object('recorded_by_name',(SELECT coalesce(nullif(full_name,''),email) FROM public.profiles WHERE id=r.recorded_by),'followup_received_by_name',(SELECT coalesce(nullif(full_name,''),email) FROM public.profiles WHERE id=r.followup_received_by)) END);
END;$$;

ALTER FUNCTION private.la_team_workdesk_v132(jsonb) RENAME TO la_team_workdesk_base_v157;
REVOKE ALL ON FUNCTION private.la_team_workdesk_base_v157(jsonb) FROM PUBLIC,anon,authenticated,service_role;
CREATE FUNCTION private.la_team_workdesk_v132(p_data jsonb) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE b jsonb;items jsonb;rec record;rep private.la_task_representations_v133%rowtype;my_email text;manager boolean:=private.la_management_role_v100() IN('admin','backoffice');own boolean;target timestamptz;own_n integer:=0;team_n integer:=0;
BEGIN
 b:=private.la_team_workdesk_base_v157(p_data);items:=b->'items';SELECT lower(email) INTO my_email FROM public.profiles WHERE id=auth.uid();
 FOR rec IN SELECT c.*,a.followup_on FROM private.la_workflow_cases_v91 c JOIN private.la_specialist_acceptances_v156 a ON a.case_id=c.id
  WHERE c.kind='customer' AND c.lifecycle<>'closed' AND a.status='accepted' AND a.followup_on IS NOT NULL AND a.followup_received_at IS NULL
   AND private.la_wf_access_v91(c.id,false) AND private.la_wf_access_before_rep_v133(c.id,false) LOOP
  own:=coalesce(lower(rec.owner_email)=my_email,false);
  IF NOT (own OR manager OR private.la_team_advisor_access_v132(rec.owner_email)) THEN CONTINUE;END IF;
  target:=((rec.followup_on+1)::timestamp AT TIME ZONE 'Europe/Berlin')-interval '1 minute';
  rep:=private.la_rep_current_v133('case',rec.id);
  IF rep.id IS NULL THEN
   -- Same workdesk item, unchanged counts. An earlier original reminder always wins.
   SELECT coalesce(jsonb_agg(CASE WHEN i->>'source'='case' AND i->>'id'=rec.id::text THEN i||jsonb_build_object('due_at',least(nullif(i->>'due_at','')::timestamptz,target),'specialist_followup_on',rec.followup_on,'next_action',coalesce(nullif(i->>'next_action',''),'Rückmeldung des Spezialisten nachverfolgen')) ELSE i END ORDER BY ord),'[]') INTO items FROM jsonb_array_elements(items) WITH ORDINALITY x(i,ord);
  ELSE
   -- A step-only deputy does not inherit this general customer-care duty or specialist data.
   IF own THEN own_n:=own_n+1;ELSE team_n:=team_n+1;END IF;
   IF b->>'scope'='legacy_all' OR(b->>'scope'='own' AND own) OR(b->>'scope'='team' AND NOT own) THEN
    items:=items||jsonb_build_array(jsonb_build_object('source','specialist_followup','id',rec.id,'kind','customer','person_key',rec.person_key,'person_name',rec.person_name,'title','Spezialistenrückmeldung: '||rec.title,'next_action','Rückmeldung des Spezialisten nachverfolgen','responsible_email',rec.owner_email,'responsible_name',(SELECT coalesce(nullif(full_name,''),email) FROM public.profiles WHERE lower(email)=lower(rec.owner_email) LIMIT 1),'due_at',target,'specialist_followup_on',rec.followup_on,'status',rec.lifecycle,'can_represent',false,'can_manage_representation',false));
   END IF;
  END IF;
 END LOOP;
 RETURN b||jsonb_build_object('items',items,'own_count',(b->>'own_count')::integer+own_n,'team_count',(b->>'team_count')::integer+team_n,'can_team',(b->>'can_team')::boolean OR team_n>0);
END;$$;
REVOKE ALL ON FUNCTION private.la_team_workdesk_v132(jsonb) FROM PUBLIC,anon,authenticated,service_role;
DO $$BEGIN EXECUTE pg_get_functiondef('private.la_management_v100(text,jsonb)'::regprocedure);END;$$;
NOTIFY pgrst,'reload schema';
