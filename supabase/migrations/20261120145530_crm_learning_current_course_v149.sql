-- Keep historical course evidence; accept current role-specific help and learning topics.
CREATE OR REPLACE FUNCTION private.la_crm_learning_v99(p_action text,p_data jsonb DEFAULT '{}') RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE actor uuid:=auth.uid();role_name text;r private.la_crm_learning_v99%rowtype;allowed text[];values_array text[];course_v integer;
BEGIN
 SELECT p.role INTO role_name FROM public.profiles p JOIN public.staff_access s ON lower(s.email)=lower(p.email) AND s.role=p.role AND s.is_active
 WHERE p.id=actor AND p.is_active AND p.archived_at IS NULL AND p.role IN('admin','backoffice','advisor');
 IF actor IS NULL OR role_name IS NULL THEN RAISE EXCEPTION USING ERRCODE='42501',MESSAGE='Der CRM-Einstieg ist nur für aktive interne Zugänge verfügbar.';END IF;
 IF jsonb_typeof(p_data) IS DISTINCT FROM 'object' OR octet_length(p_data::text)>4000 THEN RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Ungültiger CRM-Lernstand.';END IF;
 course_v:=coalesce((p_data->>'course_version')::integer,1);IF course_v NOT BETWEEN 1 AND 6 THEN RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Unbekannte Kursfassung.';END IF;
 IF p_action NOT IN('get','save') THEN RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Unbekannte Aktion für den CRM-Einstieg.';END IF;
 IF p_action='save' THEN PERFORM pg_advisory_xact_lock(hashtext('loewenass_crm_learning_v99'),hashtext(actor::text));END IF;
 SELECT * INTO r FROM private.la_crm_learning_v99 WHERE user_id=actor AND course_role=role_name AND course_version=course_v;
 IF p_action='save' THEN
  IF jsonb_typeof(p_data->'completed') IS DISTINCT FROM 'array' OR jsonb_typeof(p_data->'welcome_dismissed') IS DISTINCT FROM 'boolean' THEN RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Bitte einen gültigen Kursstand übermitteln.';END IF;
  IF coalesce((p_data->>'revision')::integer,-1)<>coalesce(r.revision,0) THEN RAISE EXCEPTION USING ERRCODE='40001',MESSAGE='Dein Lernstand wurde in einer anderen Ansicht geändert. Bitte aktualisieren und erneut markieren.';END IF;
  allowed:=ARRAY['orientation','customer','process','documents','communication','security','contracts','claims','relations','portals','partner-onboarding','keys','team-demo'];
  IF course_v>=3 THEN allowed:=allowed||ARRAY['customer-budget'];END IF;
  IF course_v>=5 THEN allowed:=allowed||ARRAY['customer-app-documents'];END IF;
  IF course_v>=6 THEN allowed:=allowed||ARRAY['customer-app-entry'];END IF;
  IF role_name IN('admin','backoffice') THEN allowed:=allowed||ARRAY['quality','headquarter','access','offboarding','investments','referrals'];END IF;
  IF role_name='admin' THEN allowed:=allowed||ARRAY['journal'];END IF;
  IF jsonb_array_length(p_data->'completed')>32 OR EXISTS(SELECT 1 FROM jsonb_array_elements(p_data->'completed') e WHERE jsonb_typeof(e)<>'string' OR NOT ((e#>>'{}')=ANY(allowed))) THEN RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Der Lernstand enthält ein unbekanntes oder für deine Rolle nicht vorgesehenes Thema.';END IF;
  SELECT coalesce(array_agg(DISTINCT v ORDER BY v),'{}') INTO values_array FROM jsonb_array_elements_text(p_data->'completed') v;
  IF r.id IS NULL THEN
   INSERT INTO private.la_crm_learning_v99(user_id,course_role,course_version,completed,welcome_dismissed,created_by,updated_by) VALUES(actor,role_name,course_v,values_array,(p_data->>'welcome_dismissed')::boolean,actor,actor) RETURNING * INTO r;
  ELSIF (r.completed,r.welcome_dismissed) IS DISTINCT FROM (values_array,(p_data->>'welcome_dismissed')::boolean) THEN
   UPDATE private.la_crm_learning_v99 SET completed=values_array,welcome_dismissed=(p_data->>'welcome_dismissed')::boolean,revision=revision+1,updated_by=actor,updated_at=now() WHERE id=r.id RETURNING * INTO r;
  END IF;
 END IF;
 RETURN jsonb_build_object('role',role_name,'course_version',course_v,'completed',coalesce(r.completed,'{}'),'welcome_dismissed',coalesce(r.welcome_dismissed,false),'revision',coalesce(r.revision,0),'updated_at',r.updated_at);
END;$$;


NOTIFY pgrst,'reload schema';
