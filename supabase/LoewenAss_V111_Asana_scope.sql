-- Only the authenticated Edge backend may access this bridge. No task cache.
CREATE TABLE private.la_asana_members_v111 (
 id uuid NOT NULL UNIQUE DEFAULT gen_random_uuid(),
 profile_id uuid PRIMARY KEY REFERENCES public.profiles(id) ON DELETE CASCADE,
 asana_gid text NOT NULL UNIQUE CHECK(asana_gid ~ '^[0-9]{1,30}$'),
 asana_email text NOT NULL,asana_name text NOT NULL,active boolean NOT NULL DEFAULT true,
 updated_by uuid NOT NULL,updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE private.la_asana_projects_v111 (
 id uuid NOT NULL UNIQUE DEFAULT gen_random_uuid(),
 area text PRIMARY KEY CHECK(area IN('applications','amendments','processing','cancellations','claims')),
 project_gid text NOT NULL CHECK(project_gid ~ '^[0-9]{1,30}$'),
 section_gid text CHECK(section_gid ~ '^[0-9]{1,30}$'),active boolean NOT NULL DEFAULT true,
 updated_by uuid,updated_at timestamptz NOT NULL DEFAULT now()
);
-- Technical connection state is excluded from the business journal by name.
CREATE TABLE private.la_asana_credentials_v111 (
 singleton boolean PRIMARY KEY DEFAULT true CHECK(singleton),secret_id uuid,
 workspace_gid text NOT NULL DEFAULT '1205176550855992',revision bigint NOT NULL DEFAULT 0
);
INSERT INTO private.la_asana_credentials_v111(singleton) VALUES(true);
-- Initial technical routing is not a completed business action.
DROP TRIGGER IF EXISTS la_business_audit_v95 ON private.la_asana_projects_v111;
INSERT INTO private.la_asana_projects_v111(area,project_gid,section_gid) VALUES
 ('applications','1207078111212332',NULL),
 ('amendments','1205176708075905','1205315221235910'),
 ('processing','1205176708075905','1205315221235910'),
 ('cancellations','1206194991373336',NULL),
 ('claims','1205725954391292',NULL);
ALTER TABLE private.la_asana_members_v111 ENABLE ROW LEVEL SECURITY;
ALTER TABLE private.la_asana_projects_v111 ENABLE ROW LEVEL SECURITY;
ALTER TABLE private.la_asana_credentials_v111 ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON private.la_asana_members_v111,private.la_asana_projects_v111,private.la_asana_credentials_v111 FROM PUBLIC,anon,authenticated,service_role;

CREATE FUNCTION private.la_asana_backend_v111(p_action text,p_actor uuid,p_session uuid,p_data jsonb DEFAULT '{}') RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE r text;c private.la_asana_credentials_v111%rowtype;secret text;result jsonb;pid uuid;
BEGIN
 SELECT p.role INTO r FROM public.profiles p JOIN public.staff_access s ON lower(s.email)=lower(p.email) AND s.role=p.role AND s.is_active
 WHERE p.id=p_actor AND p.is_active AND p.archived_at IS NULL AND p.role IN('admin','backoffice','advisor');
 IF r IS NULL OR NOT EXISTS(SELECT 1 FROM auth.sessions a JOIN private.la_crm_rest_sessions_v80 x ON x.session_id=a.id AND x.user_id=a.user_id
 JOIN private.la_crm_pin_v80 n ON n.user_id=a.user_id
 WHERE a.id=p_session AND a.user_id=p_actor AND (a.not_after IS NULL OR a.not_after>now()) AND a.created_at+interval '12 hours'>now()
 AND NOT x.locked AND n.pin_hash IS NOT NULL AND x.verified_pin_version=n.pin_version)
 THEN RAISE EXCEPTION USING ERRCODE='42501',MESSAGE='Aktives internes Konto und entsperrte CRM-Sitzung erforderlich.';END IF;
 IF jsonb_typeof(p_data) IS DISTINCT FROM 'object' OR octet_length(p_data::text)>12000 THEN RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Ungültige Asana-Einstellung.';END IF;
 PERFORM set_config('request.jwt.claim.sub',p_actor::text,true);
 SELECT * INTO c FROM private.la_asana_credentials_v111 WHERE singleton FOR UPDATE;
 IF p_action NOT IN('context','status','connect','member_save','member_remove','project_save','disconnect') THEN RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Unbekannte Asana-Aktion.';END IF;
 IF p_action NOT IN('context','status') AND r<>'admin' THEN RAISE EXCEPTION USING ERRCODE='42501',MESSAGE='Asana-Zuordnung ändert nur der Admin.';END IF;
 IF p_action='connect' THEN
  IF char_length(coalesce(p_data->>'token','')) NOT BETWEEN 20 AND 2000 OR coalesce(p_data->>'workspace_gid','')<>c.workspace_gid THEN RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Asana-Verbindung ungültig.';END IF;
  pid:=p_actor;
  IF coalesce(p_data->>'gid','') !~ '^[0-9]{1,30}$' OR char_length(coalesce(p_data->>'email','')) NOT BETWEEN 3 AND 254 THEN RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Asana-Identität fehlt.';END IF;
  -- Do not silently steal another CRM identity's mapping.
  IF EXISTS(SELECT 1 FROM private.la_asana_members_v111 WHERE asana_gid=p_data->>'gid' AND profile_id<>pid) THEN RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Asana-Konto bereits einer anderen Person zugeordnet.';END IF;
  IF c.secret_id IS NULL THEN SELECT vault.create_secret(p_data->>'token') INTO c.secret_id;
  ELSE PERFORM vault.update_secret(c.secret_id,p_data->>'token');END IF;
  UPDATE private.la_asana_credentials_v111 SET secret_id=c.secret_id,revision=revision+1 WHERE singleton;
  INSERT INTO private.la_asana_members_v111(profile_id,asana_gid,asana_email,asana_name,updated_by)
  VALUES(pid,p_data->>'gid',lower(p_data->>'email'),left(coalesce(p_data->>'name',''),200),p_actor)
  ON CONFLICT(profile_id) DO UPDATE SET asana_gid=excluded.asana_gid,asana_email=excluded.asana_email,asana_name=excluded.asana_name,active=true,updated_by=p_actor,updated_at=now();
 ELSIF p_action='member_save' THEN
  pid:=(p_data->>'profile_id')::uuid;
  IF NOT EXISTS(SELECT 1 FROM public.profiles p JOIN public.staff_access s ON lower(s.email)=lower(p.email) AND s.role=p.role AND s.is_active WHERE p.id=pid AND p.is_active AND p.archived_at IS NULL AND p.role IN('admin','backoffice','advisor'))
   OR coalesce(p_data->>'gid','') !~ '^[0-9]{1,30}$' OR char_length(coalesce(p_data->>'email','')) NOT BETWEEN 3 AND 254 THEN RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Aktiven internen Mitarbeiter und gültiges Asana-Konto wählen.';END IF;
  INSERT INTO private.la_asana_members_v111(profile_id,asana_gid,asana_email,asana_name,updated_by)
  VALUES(pid,p_data->>'gid',lower(p_data->>'email'),left(coalesce(p_data->>'name',''),200),p_actor)
  ON CONFLICT(profile_id) DO UPDATE SET asana_gid=excluded.asana_gid,asana_email=excluded.asana_email,asana_name=excluded.asana_name,active=true,updated_by=p_actor,updated_at=now();
  UPDATE private.la_asana_credentials_v111 SET revision=revision+1 WHERE singleton;
 ELSIF p_action='member_remove' THEN
  UPDATE private.la_asana_members_v111 SET active=false,updated_by=p_actor,updated_at=now() WHERE profile_id=(p_data->>'profile_id')::uuid;
  UPDATE private.la_asana_credentials_v111 SET revision=revision+1 WHERE singleton;
 ELSIF p_action='project_save' THEN
  IF coalesce(p_data->>'project_gid','') !~ '^[0-9]{1,30}$' OR (nullif(p_data->>'section_gid','') IS NOT NULL AND p_data->>'section_gid' !~ '^[0-9]{1,30}$') THEN RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Projekt- und Abschnitts-ID prüfen.';END IF;
  UPDATE private.la_asana_projects_v111 SET project_gid=p_data->>'project_gid',section_gid=nullif(p_data->>'section_gid',''),active=coalesce((p_data->>'active')::boolean,true),updated_by=p_actor,updated_at=now() WHERE area=p_data->>'area';
  IF NOT FOUND THEN RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Unbekannter Arbeitsbereich.';END IF;
  UPDATE private.la_asana_credentials_v111 SET revision=revision+1 WHERE singleton;
 ELSIF p_action='disconnect' THEN
  DELETE FROM vault.secrets WHERE id=c.secret_id;
  UPDATE private.la_asana_credentials_v111 SET secret_id=NULL,revision=revision+1 WHERE singleton;
 END IF;
 SELECT * INTO c FROM private.la_asana_credentials_v111 WHERE singleton;
 SELECT jsonb_build_object('role',r,'actor',p_actor,'connected',c.secret_id IS NOT NULL,'workspace_gid',c.workspace_gid,'revision',c.revision,
 'projects',coalesce((SELECT jsonb_agg(to_jsonb(x) ORDER BY x.area) FROM private.la_asana_projects_v111 x),'[]'),
 'members',coalesce((SELECT jsonb_agg(jsonb_build_object('profile_id',m.profile_id,'gid',m.asana_gid,'email',m.asana_email,'name',m.asana_name) ORDER BY m.asana_name)
 FROM private.la_asana_members_v111 m JOIN public.profiles p ON p.id=m.profile_id AND p.is_active AND p.archived_at IS NULL
 JOIN public.staff_access s ON lower(s.email)=lower(p.email) AND s.role=p.role AND s.is_active
 WHERE m.active AND p.role IN('admin','backoffice','advisor') AND (r IN('admin','backoffice') OR m.profile_id=p_actor)),'[]'),
 'people',CASE WHEN r='admin' THEN coalesce((SELECT jsonb_agg(jsonb_build_object('id',p.id,'name',p.full_name,'email',p.email) ORDER BY p.full_name)
 FROM public.profiles p JOIN public.staff_access s ON lower(s.email)=lower(p.email) AND s.role=p.role AND s.is_active WHERE p.is_active AND p.archived_at IS NULL AND p.role IN('admin','backoffice','advisor')),'[]') ELSE '[]'::jsonb END) INTO result;
 IF p_action='context' THEN SELECT decrypted_secret INTO secret FROM vault.decrypted_secrets WHERE id=c.secret_id;RETURN result||jsonb_build_object('token',secret);END IF;
 RETURN result;
END;$$;
CREATE FUNCTION public.la_asana_backend_v111(p_action text,p_actor uuid,p_session uuid,p_data jsonb DEFAULT '{}') RETURNS jsonb LANGUAGE sql SECURITY INVOKER SET search_path='' AS $$SELECT private.la_asana_backend_v111(p_action,p_actor,p_session,p_data);$$;
REVOKE ALL ON FUNCTION public.la_asana_backend_v111(text,uuid,uuid,jsonb),private.la_asana_backend_v111(text,uuid,uuid,jsonb) FROM PUBLIC,anon,authenticated,service_role;
GRANT USAGE ON SCHEMA private TO service_role;
GRANT EXECUTE ON FUNCTION public.la_asana_backend_v111(text,uuid,uuid,jsonb),private.la_asana_backend_v111(text,uuid,uuid,jsonb) TO service_role;
NOTIFY pgrst,'reload schema';
