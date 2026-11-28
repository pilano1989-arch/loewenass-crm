-- P06-D08: record the specialist's actual acceptance, without transferring customer care or access.
CREATE TABLE private.la_specialist_acceptances_v156(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),case_id uuid NOT NULL UNIQUE REFERENCES private.la_workflow_cases_v91(id) ON DELETE CASCADE,
 status text NOT NULL CHECK(status IN('accepted','revoked')),contact_name text NOT NULL CHECK(length(trim(contact_name)) BETWEEN 1 AND 160),accepted_on date NOT NULL CHECK(isfinite(accepted_on)),
 recorded_by uuid NOT NULL,recorded_at timestamptz NOT NULL DEFAULT clock_timestamp(),revoked_reason text NOT NULL DEFAULT '' CHECK(length(revoked_reason)<=1000),
 revision integer NOT NULL DEFAULT 1,created_by uuid NOT NULL,updated_by uuid NOT NULL,created_at timestamptz NOT NULL DEFAULT clock_timestamp(),updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 CHECK(status<>'revoked' OR length(trim(revoked_reason)) BETWEEN 3 AND 1000)
);
ALTER TABLE private.la_specialist_acceptances_v156 ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON private.la_specialist_acceptances_v156 FROM PUBLIC,anon,authenticated,service_role;
SELECT private.la_business_audit_attach_v95('private.la_specialist_acceptances_v156'::regclass);
CREATE FUNCTION private.la_specialist_acceptance_v156(p_action text,p_data jsonb) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE c private.la_workflow_cases_v91%rowtype;r private.la_specialist_acceptances_v156%rowtype;me uuid:=auth.uid();editable boolean;d date;person text;reason text;
BEGIN
 IF coalesce(private.la_management_role_v100(),'') NOT IN('admin','backoffice','advisor') OR NOT private.la_crm_session_open_v132() THEN RAISE EXCEPTION USING ERRCODE='42501',MESSAGE='Bitte die CRM-Sitzung entsperren.';END IF;
 IF p_action IS NULL OR p_action NOT IN('get','save','revoke') OR jsonb_typeof(p_data) IS DISTINCT FROM 'object' OR octet_length(p_data::text)>6000 THEN RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Ungültige Spezialistenübergabe.';END IF;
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
   INSERT INTO private.la_specialist_acceptances_v156(case_id,status,contact_name,accepted_on,recorded_by,created_by,updated_by) VALUES(c.id,'accepted',person,d,me,me,me)
    ON CONFLICT(case_id) DO UPDATE SET status='accepted',contact_name=excluded.contact_name,accepted_on=excluded.accepted_on,recorded_by=me,recorded_at=clock_timestamp(),revoked_reason='',revision=la_specialist_acceptances_v156.revision+1,updated_by=me,updated_at=clock_timestamp();
   PERFORM private.la_wf_event_v91(c.id,'Annahme durch Spezialisten dokumentiert','{}');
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
 'acceptance',CASE WHEN r.id IS NULL THEN NULL ELSE to_jsonb(r)||jsonb_build_object('recorded_by_name',(SELECT coalesce(nullif(full_name,''),email) FROM public.profiles WHERE id=r.recorded_by)) END);
END;$$;
CREATE FUNCTION public.la_specialist_acceptance_v156(p_action text,p_data jsonb DEFAULT '{}') RETURNS jsonb LANGUAGE sql SECURITY INVOKER SET search_path='' AS $$SELECT private.la_specialist_acceptance_v156(p_action,p_data);$$;
REVOKE ALL ON FUNCTION public.la_specialist_acceptance_v156(text,jsonb),private.la_specialist_acceptance_v156(text,jsonb) FROM PUBLIC,anon,service_role;
GRANT EXECUTE ON FUNCTION public.la_specialist_acceptance_v156(text,jsonb),private.la_specialist_acceptance_v156(text,jsonb) TO authenticated;
NOTIFY pgrst,'reload schema';
