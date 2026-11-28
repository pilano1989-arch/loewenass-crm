-- Optional customer setup: skipped steps never block normal app access.
CREATE TABLE private.la_customer_welcome_v126(
 customer_id uuid PRIMARY KEY REFERENCES public.profiles(id) ON DELETE CASCADE,
 steps jsonb NOT NULL DEFAULT '{}',revision integer NOT NULL DEFAULT 1,
 completed_at timestamptz,updated_at timestamptz NOT NULL DEFAULT now(),updated_by uuid NOT NULL
);
ALTER TABLE private.la_customer_welcome_v126 ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON private.la_customer_welcome_v126 FROM PUBLIC,anon,authenticated;
CREATE FUNCTION private.la_customer_welcome_v126(p_action text,p_data jsonb DEFAULT '{}') RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE actor uuid:=auth.uid();r private.la_customer_welcome_v126%rowtype;s jsonb;step_name text;status_name text;should_start boolean;
BEGIN
 IF actor IS NULL OR NOT EXISTS(SELECT 1 FROM public.profiles WHERE id=actor AND role='customer' AND is_active AND archived_at IS NULL) THEN RAISE EXCEPTION USING ERRCODE='42501',MESSAGE='Dieser Einstieg gehört zu deinem aktiven Kundenkonto.';END IF;
 IF jsonb_typeof(p_data) IS DISTINCT FROM 'object' OR octet_length(p_data::text)>1000 OR p_data-ARRAY['step','status','revision']<>'{}' THEN RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Ungültiger Einrichtungsstand.';END IF;
 SELECT * INTO r FROM private.la_customer_welcome_v126 WHERE customer_id=actor;
 IF p_action IN('get','status') THEN
  -- UI preference only. It grants no role, data access or qualification.
  SELECT coalesce(raw_user_meta_data->>'customer_welcome'='true',false) INTO should_start FROM auth.users WHERE id=actor;
  RETURN jsonb_build_object('steps',coalesce(r.steps,'{}'),'revision',coalesce(r.revision,0),'completed',r.completed_at IS NOT NULL,'should_start',coalesce(should_start,false) AND r.completed_at IS NULL);
 END IF;
 IF p_action NOT IN('step','skip_all') THEN RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Unbekannter Einrichtungsschritt.';END IF;
 PERFORM pg_advisory_xact_lock(hashtext('la_customer_welcome_v126'),hashtext(actor::text));SELECT * INTO r FROM private.la_customer_welcome_v126 WHERE customer_id=actor FOR UPDATE;
 IF coalesce(r.revision,0)<>coalesce((p_data->>'revision')::integer,-1) THEN RAISE EXCEPTION USING ERRCODE='40001',MESSAGE='Der Einrichtungsstand wurde geändert. Bitte aktualisieren.';END IF;
 s:=coalesce(r.steps,'{}');
 IF p_action='step' THEN
  step_name:=p_data->>'step';status_name:=p_data->>'status';
  IF step_name IS NULL OR step_name NOT IN('goals','personal','contracts') OR status_name IS NULL OR status_name NOT IN('done','skipped') THEN RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Bitte einen gültigen Schritt wählen.';END IF;
  s:=s||jsonb_build_object(step_name,status_name);
 ELSE
  FOREACH step_name IN ARRAY ARRAY['goals','personal','contracts'] LOOP IF NOT s?step_name THEN s:=s||jsonb_build_object(step_name,'skipped');END IF;END LOOP;
 END IF;
 INSERT INTO private.la_customer_welcome_v126(customer_id,steps,completed_at,updated_by) VALUES(actor,s,CASE WHEN s?&ARRAY['goals','personal','contracts'] THEN now() END,actor)
 ON CONFLICT(customer_id) DO UPDATE SET steps=excluded.steps,completed_at=excluded.completed_at,updated_by=actor,updated_at=now(),revision=private.la_customer_welcome_v126.revision+1 RETURNING * INTO r;
 RETURN jsonb_build_object('steps',r.steps,'revision',r.revision,'completed',r.completed_at IS NOT NULL,'should_start',false);
END;$$;
CREATE FUNCTION public.la_customer_welcome_v126(p_action text,p_data jsonb DEFAULT '{}') RETURNS jsonb LANGUAGE sql SECURITY INVOKER SET search_path='' AS $$ SELECT private.la_customer_welcome_v126(p_action,p_data);$$;
REVOKE ALL ON FUNCTION private.la_customer_welcome_v126(text,jsonb),public.la_customer_welcome_v126(text,jsonb) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION private.la_customer_welcome_v126(text,jsonb),public.la_customer_welcome_v126(text,jsonb) TO authenticated;
SELECT private.la_business_audit_attach_v95('private.la_customer_welcome_v126'::regclass);
CREATE FUNCTION private.la_customer_welcome_clear_v126() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$ BEGIN
 IF OLD.state='clearing' AND NEW.state='minimal' THEN DELETE FROM private.la_customer_welcome_v126 WHERE customer_id=NEW.customer_id;END IF;RETURN NEW;
END;$$;
REVOKE ALL ON FUNCTION private.la_customer_welcome_clear_v126() FROM PUBLIC,anon,authenticated;
CREATE TRIGGER la_customer_welcome_clear_v126 AFTER UPDATE ON public.la_deleted_customers_v61 FOR EACH ROW EXECUTE FUNCTION private.la_customer_welcome_clear_v126();
ALTER FUNCTION private.la_workflow_export_v91(uuid) RENAME TO la_workflow_export_base_v126;
CREATE FUNCTION private.la_workflow_export_v91(p_customer_id uuid) RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 SELECT private.la_workflow_export_base_v126(p_customer_id)||jsonb_build_object('customer_welcome',(SELECT jsonb_build_object('steps',steps,'completed_at',completed_at,'updated_at',updated_at) FROM private.la_customer_welcome_v126 WHERE customer_id=p_customer_id));
$$;
REVOKE ALL ON FUNCTION private.la_workflow_export_base_v126(uuid),private.la_workflow_export_v91(uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION private.la_workflow_export_base_v126(uuid),private.la_workflow_export_v91(uuid) TO service_role;
CREATE OR REPLACE FUNCTION public.la_workflow_export_v91(p_customer_id uuid) RETURNS jsonb LANGUAGE sql STABLE SECURITY INVOKER SET search_path='' AS $$SELECT private.la_workflow_export_v91(p_customer_id);$$;
NOTIFY pgrst,'reload schema';
