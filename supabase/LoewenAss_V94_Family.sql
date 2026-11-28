CREATE TABLE private.la_customer_family_v94(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),person_key uuid NOT NULL,name text NOT NULL,relationship text NOT NULL,email text NOT NULL DEFAULT '',phone text NOT NULL DEFAULT '',notes text NOT NULL DEFAULT '',linked_person_key uuid,revision integer NOT NULL DEFAULT 1,updated_by uuid NOT NULL,updated_at timestamptz NOT NULL DEFAULT now(),CHECK(linked_person_key IS DISTINCT FROM person_key));
CREATE INDEX ON private.la_customer_family_v94(person_key,updated_at);
CREATE INDEX ON private.la_customer_family_v94(linked_person_key);
ALTER TABLE private.la_customer_family_v94 ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON private.la_customer_family_v94 FROM PUBLIC,anon,authenticated;
CREATE FUNCTION private.la_family_access_v94(k uuid,w boolean DEFAULT false) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 SELECT private.la_wf_role_v91() IS NOT NULL AND (
 (EXISTS(SELECT 1 FROM public.profiles p WHERE p.id=k AND p.role='customer' AND p.archived_at IS NULL) AND private.la_wide_access_v93(k,w)) OR
 EXISTS(SELECT 1 FROM private.la_workflow_cases_v91 c WHERE c.id=k AND c.person_key=k AND c.kind='customer' AND c.customer_id IS NULL AND private.la_wf_access_v91(c.id,w)));
$$;
CREATE FUNCTION private.la_family_v94(p_action text,p_data jsonb DEFAULT '{}') RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE k uuid:=nullif(p_data->>'person_key','')::uuid;actor uuid:=auth.uid();f private.la_customer_family_v94%rowtype;target uuid;v jsonb;write_action boolean:=p_action IN('save','delete');
BEGIN
 IF actor IS NULL OR jsonb_typeof(p_data) IS DISTINCT FROM 'object' OR octet_length(p_data::text)>10000 OR NOT coalesce(private.la_family_access_v94(k,write_action),false) THEN RAISE EXCEPTION USING ERRCODE='42501',MESSAGE='Keine Berechtigung für die Angehörigen dieser Kundenakte.';END IF;
 IF p_action='save' THEN
  SELECT * INTO f FROM private.la_customer_family_v94 WHERE id=(p_data->>'id')::uuid FOR UPDATE;
  IF FOUND AND (f.person_key<>k OR f.revision<>coalesce((p_data->>'revision')::integer,-1)) THEN RAISE EXCEPTION USING ERRCODE='40001',MESSAGE='Bitte den Angehörigeneintrag aktualisieren.';END IF;
  IF char_length(trim(coalesce(p_data->>'name',''))) NOT BETWEEN 1 AND 160 OR char_length(trim(coalesce(p_data->>'relationship',''))) NOT BETWEEN 1 AND 80 OR char_length(coalesce(p_data->>'email',''))>254 OR char_length(coalesce(p_data->>'phone',''))>80 OR char_length(coalesce(p_data->>'notes',''))>1500 THEN RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Bitte Name, Beziehung und gültige Kontaktdaten angeben.';END IF;
  target:=CASE WHEN p_data ? 'linked_person_key' THEN nullif(p_data->>'linked_person_key','')::uuid ELSE f.linked_person_key END;
  IF target=k THEN RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Ein Kunde kann nicht mit sich selbst verknüpft werden.';END IF;
  IF target IS DISTINCT FROM f.linked_person_key AND target IS NOT NULL AND (NOT coalesce(private.la_person_access_v93(target),false) OR NOT EXISTS(SELECT 1 FROM public.profiles p WHERE p.id=target AND p.role='customer' AND p.archived_at IS NULL)) THEN RAISE EXCEPTION USING ERRCODE='42501',MESSAGE='Diese Kundenakte ist für eine Verknüpfung nicht verfügbar.';END IF;
  INSERT INTO private.la_customer_family_v94(id,person_key,name,relationship,email,phone,notes,linked_person_key,updated_by)
  VALUES((p_data->>'id')::uuid,k,trim(p_data->>'name'),trim(p_data->>'relationship'),trim(coalesce(p_data->>'email','')),trim(coalesce(p_data->>'phone','')),trim(coalesce(p_data->>'notes','')),target,actor)
  ON CONFLICT(id) DO UPDATE SET name=excluded.name,relationship=excluded.relationship,email=excluded.email,phone=excluded.phone,notes=excluded.notes,linked_person_key=excluded.linked_person_key,revision=private.la_customer_family_v94.revision+1,updated_by=actor,updated_at=now();
  PERFORM private.la_v35_write_event('betrieb','customer_family_saved','Angehörigeneintrag gespeichert',actor,(SELECT p.id FROM public.profiles p WHERE p.id=k),'customer_family',p_data->>'id','{}',NULL);
 ELSIF p_action='delete' THEN
  DELETE FROM private.la_customer_family_v94 WHERE id=(p_data->>'id')::uuid AND person_key=k AND revision=(p_data->>'revision')::integer;
  IF NOT FOUND THEN RAISE EXCEPTION USING ERRCODE='40001',MESSAGE='Bitte den Angehörigeneintrag aktualisieren.';END IF;
  PERFORM private.la_v35_write_event('betrieb','customer_family_deleted','Angehörigeneintrag entfernt',actor,(SELECT p.id FROM public.profiles p WHERE p.id=k),'customer_family',p_data->>'id','{}',NULL);
 ELSIF p_action<>'list' THEN RAISE EXCEPTION 'Unbekannte Aktion.';END IF;
 RETURN jsonb_build_object('can_edit',private.la_family_access_v94(k,true),'rows',coalesce((SELECT jsonb_agg((to_jsonb(m)-'linked_person_key')||jsonb_build_object('has_link',m.linked_person_key IS NOT NULL,'can_load',m.linked_person_key IS NOT NULL AND coalesce(private.la_person_access_v93(m.linked_person_key),false) AND EXISTS(SELECT 1 FROM public.profiles p WHERE p.id=m.linked_person_key AND p.role='customer' AND p.archived_at IS NULL),'linked_person_key',CASE WHEN private.la_person_access_v93(m.linked_person_key) THEN m.linked_person_key END) ORDER BY m.name) FROM private.la_customer_family_v94 m WHERE m.person_key=k),'[]'));
END;$$;
CREATE FUNCTION public.la_family_v94(p_action text,p_data jsonb DEFAULT '{}') RETURNS jsonb LANGUAGE sql SECURITY INVOKER SET search_path='' AS $$SELECT private.la_family_v94(p_action,p_data);$$;
REVOKE ALL ON FUNCTION private.la_family_access_v94(uuid,boolean),private.la_family_v94(text,jsonb),public.la_family_v94(text,jsonb) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION private.la_family_v94(text,jsonb),public.la_family_v94(text,jsonb) TO authenticated;
CREATE FUNCTION private.la_family_cleanup_v94() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
 IF TG_TABLE_NAME='la_deleted_customers_v61' THEN
  IF OLD.state='clearing' AND NEW.state='minimal' THEN DELETE FROM private.la_customer_family_v94 WHERE person_key=NEW.customer_id;UPDATE private.la_customer_family_v94 SET linked_person_key=NULL,revision=revision+1 WHERE linked_person_key=NEW.customer_id;END IF;RETURN NEW;
 ELSIF TG_TABLE_NAME='profiles' THEN DELETE FROM private.la_customer_family_v94 WHERE person_key=OLD.id;UPDATE private.la_customer_family_v94 SET linked_person_key=NULL,revision=revision+1 WHERE linked_person_key=OLD.id;RETURN OLD;
 ELSE
  IF TG_OP='DELETE' THEN IF OLD.customer_id IS NULL AND OLD.person_key=OLD.id THEN DELETE FROM private.la_customer_family_v94 WHERE person_key=OLD.person_key;UPDATE private.la_customer_family_v94 SET linked_person_key=NULL,revision=revision+1 WHERE linked_person_key=OLD.person_key;END IF;RETURN OLD;END IF;
  IF OLD.customer_id IS NULL AND NEW.customer_id IS NOT NULL AND OLD.person_key IS DISTINCT FROM NEW.customer_id THEN UPDATE private.la_customer_family_v94 SET linked_person_key=NULL WHERE person_key=OLD.person_key AND linked_person_key=NEW.customer_id;UPDATE private.la_customer_family_v94 SET person_key=NEW.customer_id,revision=revision+1 WHERE person_key=OLD.person_key;UPDATE private.la_customer_family_v94 SET linked_person_key=CASE WHEN person_key=NEW.customer_id THEN NULL ELSE NEW.customer_id END,revision=revision+1 WHERE linked_person_key=OLD.person_key;END IF;RETURN NEW;
 END IF;
END;$$;
REVOKE ALL ON FUNCTION private.la_family_cleanup_v94() FROM PUBLIC,anon,authenticated;
CREATE TRIGGER la_family_archive_clear_v94 AFTER UPDATE ON public.la_deleted_customers_v61 FOR EACH ROW EXECUTE FUNCTION private.la_family_cleanup_v94();
CREATE TRIGGER la_family_profile_delete_v94 AFTER DELETE ON public.profiles FOR EACH ROW EXECUTE FUNCTION private.la_family_cleanup_v94();
CREATE TRIGGER la_family_account_link_v94 AFTER UPDATE OF customer_id ON private.la_workflow_cases_v91 FOR EACH ROW EXECUTE FUNCTION private.la_family_cleanup_v94();

CREATE OR REPLACE FUNCTION private.la_workflow_export_v91(p_customer_id uuid) RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 SELECT jsonb_build_object(
 'relatives',coalesce((SELECT jsonb_agg(to_jsonb(r)-'person_key'-'linked_person_key'-'updated_by') FROM private.la_customer_family_v94 r WHERE r.person_key=p_customer_id),'[]'::jsonb),
 'cases',coalesce((SELECT jsonb_agg(c) FROM private.la_workflow_cases_v91 c WHERE c.customer_id=p_customer_id),'[]'::jsonb),
 'ratings',coalesce((SELECT jsonb_agg(r) FROM private.la_workflow_ratings_v91 r JOIN private.la_workflow_cases_v91 c ON c.id=r.case_id WHERE c.customer_id=p_customer_id),'[]'::jsonb),
 'files',coalesce((SELECT jsonb_agg(f) FROM private.la_workflow_files_v91 f JOIN private.la_workflow_cases_v91 c ON c.id=f.case_id WHERE c.customer_id=p_customer_id AND f.confirmed),'[]'::jsonb),
 'purge_files',coalesce((SELECT jsonb_agg(jsonb_build_object('bucket','loewenass-workflow-files','path',f.path)) FROM private.la_workflow_files_v91 f JOIN private.la_workflow_cases_v91 c ON c.id=f.case_id WHERE c.customer_id=p_customer_id),'[]'::jsonb));
$$;
NOTIFY pgrst,'reload schema';

CREATE TRIGGER la_family_lead_delete_v94 AFTER DELETE ON private.la_workflow_cases_v91 FOR EACH ROW EXECUTE FUNCTION private.la_family_cleanup_v94();
