-- Personal, role-specific CRM learning. Self-reported progress is not competency approval.
CREATE TABLE private.la_crm_learning_v99 (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 user_id uuid NOT NULL,
 course_role text NOT NULL CHECK(course_role IN('admin','backoffice','advisor')),
 course_version integer NOT NULL DEFAULT 1 CHECK(course_version>0),
 completed text[] NOT NULL DEFAULT '{}' CHECK(cardinality(completed)<=32),
 welcome_dismissed boolean NOT NULL DEFAULT false,
 revision integer NOT NULL DEFAULT 1,
 created_by uuid NOT NULL,
 updated_by uuid NOT NULL,
 created_at timestamptz NOT NULL DEFAULT now(),
 updated_at timestamptz NOT NULL DEFAULT now(),
 UNIQUE(user_id,course_role,course_version)
);
ALTER TABLE private.la_crm_learning_v99 ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON private.la_crm_learning_v99 FROM PUBLIC,anon,authenticated,service_role;

-- Same automatic field comparison as the central audit, scoped label for learning.
CREATE FUNCTION private.la_crm_learning_audit_v99() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE o jsonb:=CASE WHEN TG_OP='INSERT' THEN '{}'::jsonb ELSE to_jsonb(OLD) END;n jsonb:=CASE WHEN TG_OP='DELETE' THEN '{}'::jsonb ELSE to_jsonb(NEW) END;r jsonb:=CASE WHEN TG_OP='DELETE' THEN to_jsonb(OLD) ELSE to_jsonb(NEW) END;fields text[];
BEGIN
 SELECT coalesce(array_agg(key ORDER BY key),'{}') INTO fields FROM jsonb_object_keys(o||n) key WHERE o->key IS DISTINCT FROM n->key AND key NOT IN('created_at','updated_at','revision','created_by','updated_by');
 IF cardinality(fields)>0 THEN PERFORM private.la_v35_write_event('staff','business_'||lower(TG_OP),'Persönlicher CRM-Lernstand '||CASE TG_OP WHEN 'INSERT' THEN 'angelegt' WHEN 'DELETE' THEN 'entfernt' ELSE 'geändert' END,auth.uid(),NULL,'la_crm_learning_v99',r->>'id',fields,NULL);END IF;
 IF TG_OP='DELETE' THEN RETURN OLD;ELSE RETURN NEW;END IF;
END;$$;
REVOKE ALL ON FUNCTION private.la_crm_learning_audit_v99() FROM PUBLIC,anon,authenticated,service_role;
CREATE OR REPLACE TRIGGER la_business_audit_v95 AFTER INSERT OR UPDATE OR DELETE ON private.la_crm_learning_v99 FOR EACH ROW EXECUTE FUNCTION private.la_crm_learning_audit_v99();

CREATE FUNCTION private.la_crm_learning_v99(p_action text,p_data jsonb DEFAULT '{}') RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE actor uuid:=auth.uid();role_name text;r private.la_crm_learning_v99%rowtype;allowed text[];values_array text[];
BEGIN
 SELECT p.role INTO role_name FROM public.profiles p JOIN public.staff_access s ON lower(s.email)=lower(p.email) AND s.role=p.role AND s.is_active
 WHERE p.id=actor AND p.is_active AND p.archived_at IS NULL AND p.role IN('admin','backoffice','advisor');
 IF actor IS NULL OR role_name IS NULL THEN RAISE EXCEPTION USING ERRCODE='42501',MESSAGE='Der CRM-Einstieg ist nur für aktive interne Zugänge verfügbar.';END IF;
 IF jsonb_typeof(p_data) IS DISTINCT FROM 'object' OR octet_length(p_data::text)>4000 THEN RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Ungültiger CRM-Lernstand.';END IF;
 IF p_action NOT IN('get','save') THEN RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Unbekannte Aktion für den CRM-Einstieg.';END IF;
 IF p_action='save' THEN PERFORM pg_advisory_xact_lock(hashtext('loewenass_crm_learning_v99'),hashtext(actor::text));END IF;
 SELECT * INTO r FROM private.la_crm_learning_v99 WHERE user_id=actor AND course_role=role_name AND course_version=1;
 IF p_action='save' THEN
  IF coalesce((p_data->>'course_version')::integer,0)<>1 OR jsonb_typeof(p_data->'completed') IS DISTINCT FROM 'array' OR jsonb_typeof(p_data->'welcome_dismissed') IS DISTINCT FROM 'boolean' THEN RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Bitte einen gültigen Kursstand übermitteln.';END IF;
  IF coalesce((p_data->>'revision')::integer,-1)<>coalesce(r.revision,0) THEN RAISE EXCEPTION USING ERRCODE='40001',MESSAGE='Dein Lernstand wurde in einer anderen Ansicht geändert. Bitte aktualisieren und erneut markieren.';END IF;
  allowed:=ARRAY['orientation','customer','process','documents','communication','security','contracts','claims','relations','portals','partner-onboarding','keys','team-demo'];
  IF role_name IN('admin','backoffice') THEN allowed:=allowed||ARRAY['quality','headquarter','access','offboarding','investments','referrals'];END IF;
  IF role_name='admin' THEN allowed:=allowed||ARRAY['journal'];END IF;
  IF jsonb_array_length(p_data->'completed')>32 OR EXISTS(SELECT 1 FROM jsonb_array_elements(p_data->'completed') e WHERE jsonb_typeof(e)<>'string' OR NOT ((e#>>'{}')=ANY(allowed))) THEN RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Der Lernstand enthält ein unbekanntes oder für deine Rolle nicht vorgesehenes Thema.';END IF;
  SELECT coalesce(array_agg(DISTINCT v ORDER BY v),'{}') INTO values_array FROM jsonb_array_elements_text(p_data->'completed') v;
  IF r.id IS NULL THEN
   INSERT INTO private.la_crm_learning_v99(user_id,course_role,completed,welcome_dismissed,created_by,updated_by) VALUES(actor,role_name,values_array,(p_data->>'welcome_dismissed')::boolean,actor,actor) RETURNING * INTO r;
  ELSIF (r.completed,r.welcome_dismissed) IS DISTINCT FROM (values_array,(p_data->>'welcome_dismissed')::boolean) THEN
   UPDATE private.la_crm_learning_v99 SET completed=values_array,welcome_dismissed=(p_data->>'welcome_dismissed')::boolean,revision=revision+1,updated_by=actor,updated_at=now() WHERE id=r.id RETURNING * INTO r;
  END IF;
 END IF;
 RETURN jsonb_build_object('role',role_name,'course_version',1,'completed',coalesce(r.completed,'{}'),'welcome_dismissed',coalesce(r.welcome_dismissed,false),'revision',coalesce(r.revision,0),'updated_at',r.updated_at);
END;$$;
CREATE FUNCTION public.la_crm_learning_v99(p_action text,p_data jsonb DEFAULT '{}') RETURNS jsonb LANGUAGE sql SECURITY INVOKER SET search_path='' AS $$SELECT private.la_crm_learning_v99(p_action,p_data);$$;
REVOKE ALL ON FUNCTION public.la_crm_learning_v99(text,jsonb),private.la_crm_learning_v99(text,jsonb) FROM PUBLIC,anon,service_role;
GRANT EXECUTE ON FUNCTION public.la_crm_learning_v99(text,jsonb),private.la_crm_learning_v99(text,jsonb) TO authenticated;
NOTIFY pgrst,'reload schema';
