-- One uploaded file per controlled document version; onboarding reads the same version.
CREATE TABLE private.la_document_files_v105(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),document_version_id uuid NOT NULL UNIQUE REFERENCES private.la_document_controls_v100(id),
 path text NOT NULL UNIQUE,filename text NOT NULL CHECK(filename ~ '^[A-Za-z0-9][A-Za-z0-9_.-]{0,179}$'),
 mime text NOT NULL CHECK(mime IN('application/pdf','application/vnd.openxmlformats-officedocument.presentationml.presentation')),
 size bigint NOT NULL CHECK(size BETWEEN 5 AND 26214400),sha256 text NOT NULL CHECK(sha256 ~ '^[0-9a-f]{64}$'),
 state text NOT NULL DEFAULT 'pending' CHECK(state IN('pending','ready','removing')),
 created_by uuid NOT NULL,updated_by uuid NOT NULL,created_at timestamptz NOT NULL DEFAULT now(),updated_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE private.la_document_files_v105 ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON private.la_document_files_v105 FROM PUBLIC,anon,authenticated,service_role;
INSERT INTO storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
VALUES('loewenass-controlled-documents','loewenass-controlled-documents',false,26214400,ARRAY['application/pdf','application/vnd.openxmlformats-officedocument.presentationml.presentation']);

CREATE FUNCTION private.la_document_file_access_v105(b text,n text,operation text) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 SELECT b='loewenass-controlled-documents' AND EXISTS(
  SELECT 1 FROM private.la_document_files_v105 f JOIN private.la_document_controls_v100 d ON d.id=f.document_version_id
  WHERE f.path=n AND CASE operation
   WHEN 'read' THEN private.la_management_role_v100() IN('admin','backoffice') OR (private.la_management_role_v100()='advisor' AND d.document_id ~ '^AK-[A-Z]{2}_' AND d.status='approved' AND d.valid_from<=(now() AT TIME ZONE 'Europe/Berlin')::date AND f.state='ready' AND d.fingerprint=f.sha256)
   WHEN 'write' THEN private.la_management_role_v100() IN('admin','backoffice') AND d.status='draft' AND f.state='pending'
   WHEN 'remove' THEN private.la_management_role_v100() IN('admin','backoffice') AND d.status='draft' AND f.state='removing'
   ELSE false END
 );
$$;
REVOKE ALL ON FUNCTION private.la_document_file_access_v105(text,text,text) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION private.la_document_file_access_v105(text,text,text) TO authenticated;
CREATE POLICY la_controlled_file_read_v105 ON storage.objects FOR SELECT TO authenticated USING(private.la_document_file_access_v105(bucket_id,name,'read'));
CREATE POLICY la_controlled_file_insert_v105 ON storage.objects FOR INSERT TO authenticated WITH CHECK(private.la_document_file_access_v105(bucket_id,name,'write'));
CREATE POLICY la_controlled_file_delete_v105 ON storage.objects FOR DELETE TO authenticated USING(private.la_document_file_access_v105(bucket_id,name,'remove'));
-- No UPDATE policy: an uploaded object cannot be overwritten.
-- Also constrain this bucket if another application has a broad permissive policy.
CREATE POLICY la_controlled_read_limit_v105 ON storage.objects AS RESTRICTIVE FOR SELECT TO authenticated USING(bucket_id<>'loewenass-controlled-documents' OR private.la_document_file_access_v105(bucket_id,name,'read'));
CREATE POLICY la_controlled_insert_limit_v105 ON storage.objects AS RESTRICTIVE FOR INSERT TO authenticated WITH CHECK(bucket_id<>'loewenass-controlled-documents' OR private.la_document_file_access_v105(bucket_id,name,'write'));
CREATE POLICY la_controlled_delete_limit_v105 ON storage.objects AS RESTRICTIVE FOR DELETE TO authenticated USING(bucket_id<>'loewenass-controlled-documents' OR private.la_document_file_access_v105(bucket_id,name,'remove'));
CREATE POLICY la_controlled_no_overwrite_v105 ON storage.objects AS RESTRICTIVE FOR UPDATE TO authenticated USING(bucket_id<>'loewenass-controlled-documents') WITH CHECK(bucket_id<>'loewenass-controlled-documents');

CREATE FUNCTION private.la_document_file_guard_v105() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE f private.la_document_files_v105%rowtype;
BEGIN
 SELECT * INTO f FROM private.la_document_files_v105 WHERE document_version_id=CASE WHEN TG_OP='DELETE' THEN OLD.id ELSE NEW.id END;
 IF TG_OP='DELETE' THEN
  IF f.id IS NOT NULL THEN RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Dokumentenfassungen mit Datei bleiben als Nachweis erhalten.';END IF;RETURN OLD;
 END IF;
 IF f.id IS NOT NULL THEN
  IF TG_OP='UPDATE' AND NEW.document_id IS DISTINCT FROM OLD.document_id THEN RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Vor einer Änderung des Dokumentkürzels die Datei des Entwurfs entfernen.';END IF;
  IF NEW.status='approved' AND (f.state<>'ready' OR NEW.fingerprint IS DISTINCT FROM f.sha256 OR NOT EXISTS(SELECT 1 FROM storage.objects o WHERE o.bucket_id='loewenass-controlled-documents' AND o.name=f.path AND (o.metadata->>'size')::bigint=f.size AND o.metadata->>'mimetype'=f.mime)) THEN
   RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Vor der Freigabe den Datei-Upload vollständig bestätigen.';
  END IF;
 END IF;
 IF NEW.status='approved' AND f.id IS NULL AND (NEW.source_reference LIKE 'CRM-Datei:%' OR (NEW.document_id ~ '^AK-[A-Z]{2}_' AND trim(NEW.source_reference)='')) THEN RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Akquiseunterlagen benötigen eine Datei oder einen eindeutigen Ablageort. Dateizuordnungen anderer Fassungen können nicht übernommen werden.';END IF;
 RETURN NEW;
END;$$;
REVOKE ALL ON FUNCTION private.la_document_file_guard_v105() FROM PUBLIC,anon,authenticated,service_role;
CREATE TRIGGER la_document_file_guard_v105 BEFORE INSERT OR UPDATE OR DELETE ON private.la_document_controls_v100 FOR EACH ROW EXECUTE FUNCTION private.la_document_file_guard_v105();

CREATE FUNCTION private.la_document_library_v105(p_action text,p_data jsonb DEFAULT '{}') RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE actor uuid:=auth.uid();role_name text:=private.la_management_role_v100();d private.la_document_controls_v100%rowtype;f private.la_document_files_v105%rowtype;
 did uuid;filename text;mime text;file_hash text;file_size bigint;extension text;fid uuid;
BEGIN
 IF actor IS NULL OR role_name IS NULL THEN RAISE EXCEPTION USING ERRCODE='42501',MESSAGE='Kein Zugriff auf interne Unterlagen.';END IF;
 IF jsonb_typeof(p_data) IS DISTINCT FROM 'object' OR octet_length(p_data::text)>12000 THEN RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Ungültige Dokumentenanfrage.';END IF;
 IF p_action='list' THEN
  RETURN coalesce((SELECT jsonb_agg(jsonb_build_object('id',c.id,'document_id',c.document_id,'title',c.title,'version',c.version,'valid_from',c.valid_from,'source_reference',c.source_reference,'file',
   (SELECT jsonb_build_object('id',a.id,'document_version_id',a.document_version_id,'path',a.path,'filename',a.filename,'mime',a.mime,'size',a.size,'sha256',a.sha256,'state',a.state) FROM private.la_document_files_v105 a WHERE a.document_version_id=c.id AND a.state='ready' AND a.sha256=c.fingerprint)) ORDER BY c.title)
   FROM private.la_document_controls_v100 c WHERE c.document_id ~ '^AK-[A-Z]{2}_' AND c.status='approved' AND c.valid_from<=(now() AT TIME ZONE 'Europe/Berlin')::date
   AND (NOT EXISTS(SELECT 1 FROM private.la_document_files_v105 a WHERE a.document_version_id=c.id) OR EXISTS(SELECT 1 FROM private.la_document_files_v105 a WHERE a.document_version_id=c.id AND a.state='ready' AND a.sha256=c.fingerprint))),'[]');
 END IF;
 IF role_name NOT IN('admin','backoffice') THEN RAISE EXCEPTION USING ERRCODE='42501',MESSAGE='Dateien und Entwürfe verwalten nur Admin und Backoffice.';END IF;
 IF coalesce(p_action,'') NOT IN('file_get','file_reserve','file_confirm','file_cancel','file_forget') THEN RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Unbekannte Dokumentenaktion.';END IF;
 did:=nullif(p_data->>'document_version_id','')::uuid;
 IF p_action<>'file_get' THEN PERFORM pg_advisory_xact_lock(hashtext('la_document_control_v100'));END IF;
 SELECT * INTO d FROM private.la_document_controls_v100 WHERE id=did FOR UPDATE;
 IF d.id IS NULL THEN RAISE EXCEPTION USING ERRCODE='42501',MESSAGE='Diese Dokumentenfassung ist nicht verfügbar.';END IF;
 SELECT * INTO f FROM private.la_document_files_v105 WHERE document_version_id=did FOR UPDATE;
 IF p_action='file_get' THEN RETURN jsonb_build_object('document',to_jsonb(d),'file',CASE WHEN f.id IS NOT NULL THEN to_jsonb(f) END);END IF;
 IF d.status<>'draft' THEN RAISE EXCEPTION USING ERRCODE='42501',MESSAGE='Freigegebene und zurückgenommene Dateien bleiben unverändert. Bitte eine neue Fassung anlegen.';END IF;
 IF d.document_id IN('vertragsbestandsaufnahme','beduerfnispyramide','core-satellite','maklerunterlagen','antragserfassung') THEN RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Integrierte Beratungsvorlagen werden über ihren bestehenden Vorlagenimport aktualisiert.';END IF;
 IF p_action='file_reserve' THEN
  IF d.revision<>coalesce((p_data->>'revision')::int,-1) THEN RAISE EXCEPTION USING ERRCODE='40001',MESSAGE='Die Fassung wurde geändert. Bitte erneut öffnen.';END IF;
  filename:=p_data->>'filename';mime:=p_data->>'mime';file_hash:=p_data->>'sha256';file_size:=(p_data->>'size')::bigint;extension:=lower(substring(filename from '\.([^.]+)$'));
  IF coalesce(filename,'') !~ '^[A-Za-z0-9][A-Za-z0-9_.-]{0,179}$' OR left(filename,length(d.document_id))<>d.document_id OR substring(filename from length(d.document_id)+1 for 1) NOT IN('_','.')
   OR coalesce(file_hash,'') !~ '^[0-9a-f]{64}$' OR file_size IS NULL OR file_size NOT BETWEEN 5 AND 26214400
   OR NOT ((coalesce(extension,'')='pdf' AND coalesce(mime,'')='application/pdf') OR (coalesce(extension,'')='pptx' AND coalesce(mime,'')='application/vnd.openxmlformats-officedocument.presentationml.presentation')) THEN
   RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Bitte PDF oder PPTX bis 25 MB wählen. Der Dateiname muss mit dem Dokumentkürzel beginnen.';
  END IF;
  IF f.id IS NOT NULL THEN
   IF f.state='pending' AND (f.filename,f.mime,f.size,f.sha256) IS NOT DISTINCT FROM (filename,mime,file_size,file_hash) THEN RETURN to_jsonb(f);END IF;
   RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Zuerst die vorhandene Datei des Entwurfs entfernen oder eine neue Fassung anlegen.';
  END IF;
  fid:=gen_random_uuid();INSERT INTO private.la_document_files_v105(id,document_version_id,path,filename,mime,size,sha256,created_by,updated_by)
  VALUES(fid,did,'versions/'||did||'/'||fid||'.'||extension,filename,mime,file_size,file_hash,actor,actor) RETURNING * INTO f;RETURN to_jsonb(f);
 END IF;
 IF f.id IS NULL OR f.id IS DISTINCT FROM nullif(p_data->>'file_id','')::uuid THEN RAISE EXCEPTION USING ERRCODE='40001',MESSAGE='Die Dateizuordnung wurde geändert. Bitte erneut laden.';END IF;
 IF p_action='file_confirm' THEN
  IF f.state NOT IN('pending','ready') OR f.sha256 IS DISTINCT FROM p_data->>'sha256' OR NOT EXISTS(SELECT 1 FROM storage.objects o WHERE o.bucket_id='loewenass-controlled-documents' AND o.name=f.path AND (o.metadata->>'size')::bigint=f.size AND o.metadata->>'mimetype'=f.mime) THEN
   RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Die Datei wurde noch nicht vollständig hochgeladen und geprüft.';END IF;
  IF f.state='pending' THEN
   UPDATE private.la_document_files_v105 SET state='ready',updated_by=actor,updated_at=now() WHERE id=f.id;
   UPDATE private.la_document_controls_v100 SET fingerprint=f.sha256,source_reference='CRM-Datei:'||f.id,revision=revision+1,updated_by=actor,updated_at=now() WHERE id=did RETURNING * INTO d;
  END IF;
 ELSIF p_action='file_cancel' THEN
  UPDATE private.la_document_files_v105 SET state='removing',updated_by=actor,updated_at=now() WHERE id=f.id;
  RETURN to_jsonb(f)||jsonb_build_object('state','removing');
 ELSIF p_action='file_forget' THEN
  IF f.state<>'removing' OR EXISTS(SELECT 1 FROM storage.objects o WHERE o.bucket_id='loewenass-controlled-documents' AND o.name=f.path) THEN RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Zuerst die Datei im Speicher entfernen.';END IF;
  DELETE FROM private.la_document_files_v105 WHERE id=f.id;
  UPDATE private.la_document_controls_v100 SET fingerprint='',source_reference=CASE WHEN source_reference='CRM-Datei:'||f.id THEN '' ELSE source_reference END,revision=revision+1,updated_by=actor,updated_at=now() WHERE id=did RETURNING * INTO d;
 END IF;
 RETURN to_jsonb(d);
END;$$;
CREATE FUNCTION public.la_document_library_v105(p_action text,p_data jsonb DEFAULT '{}') RETURNS jsonb LANGUAGE sql SECURITY INVOKER SET search_path='' AS $$SELECT private.la_document_library_v105(p_action,p_data);$$;
REVOKE ALL ON FUNCTION private.la_document_library_v105(text,jsonb),public.la_document_library_v105(text,jsonb) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION private.la_document_library_v105(text,jsonb),public.la_document_library_v105(text,jsonb) TO authenticated;
NOTIFY pgrst,'reload schema';
