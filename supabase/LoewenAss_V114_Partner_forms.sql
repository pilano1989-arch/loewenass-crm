CREATE TABLE private.la_partner_forms_v114 (
 id uuid NOT NULL UNIQUE DEFAULT gen_random_uuid(),case_id uuid PRIMARY KEY REFERENCES private.la_workflow_cases_v91(id) ON DELETE CASCADE,
 partner_profile_id uuid UNIQUE REFERENCES public.profiles(id) ON DELETE SET NULL,
 broker_email text NOT NULL,broker_number text NOT NULL,source_person_email text NOT NULL,
 revision integer NOT NULL DEFAULT 1,checked_by uuid NOT NULL,checked_at timestamptz NOT NULL DEFAULT now(),
 prepared_revision integer,prepared_at timestamptz,prepared_by uuid,prepared_manifest jsonb,
 created_by uuid NOT NULL,updated_by uuid NOT NULL,created_at timestamptz NOT NULL DEFAULT now(),updated_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE private.la_partner_forms_v114 ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON private.la_partner_forms_v114 FROM PUBLIC,anon,authenticated,service_role;

CREATE FUNCTION private.la_partner_forms_resolved_v114(cid uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 SELECT EXISTS(SELECT 1 FROM private.la_partner_forms_v114 f JOIN private.la_workflow_cases_v91 c ON c.id=f.case_id
 JOIN public.profiles p ON p.id=f.partner_profile_id AND p.is_active AND p.archived_at IS NULL AND p.role IN('admin','advisor')
 JOIN public.staff_access s ON lower(s.email)=lower(p.email) AND s.role=p.role AND s.is_active
 WHERE f.case_id=cid AND f.prepared_revision=f.revision AND f.checked_at IS NOT NULL AND f.prepared_at IS NOT NULL AND lower(f.source_person_email)=lower(c.person_email));
$$;
REVOKE ALL ON FUNCTION private.la_partner_forms_resolved_v114(uuid) FROM PUBLIC,anon,authenticated,service_role;

CREATE FUNCTION private.la_partner_form_template_v114(t jsonb) RETURNS jsonb LANGUAGE sql IMMUTABLE SET search_path='' AS $$
 SELECT jsonb_set(t,'{steps}',coalesce((SELECT jsonb_agg(CASE WHEN x->>'id'='day4' AND NOT EXISTS(SELECT 1 FROM jsonb_array_elements(coalesce(x->'checks','[]')) k WHERE k->>'id'='partner_forms') THEN jsonb_set(x,'{checks}',coalesce(x->'checks','[]')||'[{"id":"partner_forms","label":"Persönliche Beraterformulare mit geprüfter E-Mailadresse und Vermittlernummer erstellt"}]') ELSE x END ORDER BY n) FROM jsonb_array_elements(t->'steps') WITH ORDINALITY q(x,n)),'[]'));
$$;
REVOKE ALL ON FUNCTION private.la_partner_form_template_v114(jsonb) FROM PUBLIC,anon,authenticated,service_role;

CREATE FUNCTION private.la_partner_forms_guard_v114() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE required_step boolean;ready boolean;
BEGIN
 IF NEW.kind<>'onboarding' THEN RETURN NEW;END IF;
 IF TG_OP='INSERT' OR coalesce(OLD.steps#>>'{day4,status}','open') NOT IN('done','na') OR EXISTS(SELECT 1 FROM jsonb_array_elements(OLD.template->'steps') x,jsonb_array_elements(x->'checks') k WHERE x->>'id'='day4' AND k->>'id'='partner_forms') THEN NEW.template:=private.la_partner_form_template_v114(NEW.template);END IF;
 SELECT EXISTS(SELECT 1 FROM jsonb_array_elements(NEW.template->'steps') x,jsonb_array_elements(x->'checks') k WHERE x->>'id'='day4' AND k->>'id'='partner_forms') INTO required_step;
 IF required_step THEN
  ready:=private.la_partner_forms_resolved_v114(NEW.id);
  IF TG_OP='UPDATE' AND NEW.person_email IS DISTINCT FROM OLD.person_email THEN ready:=false;IF NEW.steps#>>'{day4,status}'='done' THEN NEW.steps:=jsonb_set(NEW.steps,'{day4,status}','"open"');END IF;END IF;
  IF NEW.steps#>>'{day4,status}'='done' AND NOT ready THEN RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Vor Abschluss von Tag 4 die persönlichen Formularangaben prüfen, das CRM-Konto zuordnen und alle vier Beraterformulare erstellen.';END IF;
  IF NEW.steps?'day4' THEN NEW.steps:=jsonb_set(NEW.steps,'{day4,checks}',coalesce(NEW.steps#>'{day4,checks}','{}')||jsonb_build_object('partner_forms',ready));END IF;
 END IF;RETURN NEW;
END;$$;
REVOKE ALL ON FUNCTION private.la_partner_forms_guard_v114() FROM PUBLIC,anon,authenticated,service_role;
CREATE TRIGGER la_partner_forms_guard_v114 BEFORE INSERT OR UPDATE OF template,steps,person_email ON private.la_workflow_cases_v91 FOR EACH ROW EXECUTE FUNCTION private.la_partner_forms_guard_v114();

-- New cases receive the protected check on insert. Existing cases receive it
-- on their next real progress edit; no migration creates business evidence.

CREATE FUNCTION private.la_partner_forms_v114(p_action text,p_data jsonb DEFAULT '{}') RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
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
 can_manage:=manager AND private.la_wf_access_v91(cid,true) AND c.lifecycle<>'closed';
 IF p_action='get' THEN SELECT * INTO f FROM private.la_partner_forms_v114 WHERE case_id=cid;
 ELSE
  IF NOT can_manage THEN RAISE EXCEPTION USING ERRCODE='42501',MESSAGE='Persönliche Formularangaben verwalten Admin und Backoffice in einer offenen Einarbeitungsakte.';END IF;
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
  IF c.steps?'day4' THEN UPDATE private.la_workflow_cases_v91 SET steps=jsonb_set(jsonb_set(steps,'{day4,checks}',coalesce(steps#>'{day4,checks}','{}')||jsonb_build_object('partner_forms',private.la_partner_forms_resolved_v114(cid))),'{day4,status}',CASE WHEN p_action='save' AND steps#>>'{day4,status}'='done' THEN '"open"'::jsonb ELSE coalesce(steps#>'{day4,status}','"open"') END),revision=revision+1,updated_at=now() WHERE id=cid;END IF;
 END IF;
 RETURN coalesce(to_jsonb(f),'{}')||jsonb_build_object('case_id',cid,'person_name',c.person_name,'suggested_email',c.person_email,'revision',coalesce(f.revision,0),'can_manage',can_manage,'resolved',private.la_partner_forms_resolved_v114(cid),'current_identity',f.case_id IS NOT NULL AND lower(f.source_person_email)=lower(c.person_email),
 'people',CASE WHEN manager THEN coalesce((SELECT jsonb_agg(jsonb_build_object('id',p.id,'name',p.full_name,'email',p.email) ORDER BY p.full_name) FROM public.profiles p JOIN public.staff_access s ON lower(s.email)=lower(p.email) AND s.role=p.role AND s.is_active WHERE p.is_active AND p.archived_at IS NULL AND p.role IN('admin','advisor')),'[]') ELSE '[]'::jsonb END);
END;$$;
CREATE FUNCTION public.la_partner_forms_v114(p_action text,p_data jsonb DEFAULT '{}') RETURNS jsonb LANGUAGE sql SECURITY INVOKER SET search_path='' AS $$SELECT private.la_partner_forms_v114(p_action,p_data);$$;
REVOKE ALL ON FUNCTION private.la_partner_forms_v114(text,jsonb),public.la_partner_forms_v114(text,jsonb) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION private.la_partner_forms_v114(text,jsonb),public.la_partner_forms_v114(text,jsonb) TO authenticated;
NOTIFY pgrst,'reload schema';
