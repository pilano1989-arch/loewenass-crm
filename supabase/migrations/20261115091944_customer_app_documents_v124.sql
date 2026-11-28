-- Deliberate publication from CRM to the customer's app. Files are immutable;
-- revoking a release retains the independent CRM copy and its business history.
CREATE TABLE private.la_customer_app_documents_v124(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),customer_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
 folder text NOT NULL CHECK(folder=trim(folder) AND length(folder) BETWEEN 1 AND 80),
 title text NOT NULL CHECK(title=trim(title) AND length(title) BETWEEN 1 AND 160),
 filename text NOT NULL CHECK(length(filename) BETWEEN 1 AND 255),
 mime_type text NOT NULL CHECK(mime_type IN('application/pdf','image/jpeg','image/png','image/webp')),
 size bigint NOT NULL CHECK(size BETWEEN 1 AND 10485760),storage_path text NOT NULL UNIQUE,
 confirmed boolean NOT NULL DEFAULT false,published boolean NOT NULL DEFAULT false,
 revision integer NOT NULL DEFAULT 1,created_by uuid NOT NULL,updated_by uuid NOT NULL,
 created_at timestamptz NOT NULL DEFAULT now(),updated_at timestamptz NOT NULL DEFAULT now(),released_at timestamptz,
 CHECK(NOT published OR confirmed),
 CHECK(storage_path=customer_id::text||'/app/'||id::text||CASE mime_type WHEN 'application/pdf' THEN '.pdf' WHEN 'image/jpeg' THEN '.jpg' WHEN 'image/png' THEN '.png' ELSE '.webp' END)
);
CREATE INDEX ON private.la_customer_app_documents_v124(customer_id,folder,created_at DESC);
ALTER TABLE private.la_customer_app_documents_v124 ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON private.la_customer_app_documents_v124 FROM PUBLIC,anon,authenticated;
-- The existing contract bucket's customer-prefixed lifecycle already includes
-- these files in archive clearing and annual purge. No public object URLs.
UPDATE storage.buckets SET allowed_mime_types=ARRAY['application/pdf','image/jpeg','image/png','image/webp'] WHERE id='loewenass-contract-documents' AND NOT public;

CREATE FUNCTION private.la_app_document_scope_v124(cid uuid,w boolean DEFAULT false) RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE me public.profiles%rowtype;r jsonb;role_name text;
BEGIN
 SELECT * INTO me FROM public.profiles WHERE id=auth.uid() AND is_active AND archived_at IS NULL;
 IF me.id IS NULL OR NOT EXISTS(SELECT 1 FROM public.profiles WHERE id=cid AND role='customer' AND is_active AND archived_at IS NULL) THEN RETURN false;END IF;
 IF me.role='customer' THEN RETURN NOT w AND me.id=cid;END IF;
 role_name:=private.la_management_role_v100();
 IF role_name IS NULL OR NOT coalesce(private.la_wide_access_v93(cid,w),false) THEN RETURN false;END IF;
 r:=private.la_crm_rest_v80('status',NULL);
 RETURN r->>'ok'='true' AND r->>'locked'='false';
END;$$;

CREATE FUNCTION private.la_app_document_file_v124(n text,operation text) RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE d private.la_customer_app_documents_v124%rowtype;customer_role boolean;
BEGIN
 SELECT * INTO d FROM private.la_customer_app_documents_v124 WHERE storage_path=n;
 IF d.id IS NULL THEN RETURN false;END IF;
 IF operation='read' THEN
  IF NOT private.la_app_document_scope_v124(d.customer_id) THEN RETURN false;END IF;
  SELECT role='customer' INTO customer_role FROM public.profiles WHERE id=auth.uid();
  RETURN CASE WHEN customer_role THEN d.confirmed AND d.published ELSE d.confirmed OR d.created_by=auth.uid() END;
 END IF;
 RETURN operation IN('insert','delete') AND NOT d.confirmed AND NOT d.published AND d.created_by=auth.uid() AND private.la_app_document_scope_v124(d.customer_id,true);
END;$$;
REVOKE ALL ON FUNCTION private.la_app_document_scope_v124(uuid,boolean),private.la_app_document_file_v124(text,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION private.la_app_document_scope_v124(uuid,boolean),private.la_app_document_file_v124(text,text) TO authenticated;

-- Additive permissions are narrowed by restrictive guards so old staff policies
-- cannot overwrite, expose or delete this new immutable app document namespace.
CREATE POLICY app_document_read_v124 ON storage.objects FOR SELECT TO authenticated USING(bucket_id='loewenass-contract-documents' AND private.la_app_document_file_v124(name,'read'));
CREATE POLICY app_document_insert_v124 ON storage.objects FOR INSERT TO authenticated WITH CHECK(bucket_id='loewenass-contract-documents' AND private.la_app_document_file_v124(name,'insert'));
CREATE POLICY app_document_delete_v124 ON storage.objects FOR DELETE TO authenticated USING(bucket_id='loewenass-contract-documents' AND private.la_app_document_file_v124(name,'delete'));
CREATE POLICY app_document_read_guard_v124 ON storage.objects AS RESTRICTIVE FOR SELECT TO authenticated USING(bucket_id<>'loewenass-contract-documents' OR split_part(name,'/',2)<>'app' OR private.la_app_document_file_v124(name,'read'));
CREATE POLICY app_document_insert_guard_v124 ON storage.objects AS RESTRICTIVE FOR INSERT TO authenticated WITH CHECK(bucket_id<>'loewenass-contract-documents' OR split_part(name,'/',2)<>'app' OR private.la_app_document_file_v124(name,'insert'));
CREATE POLICY app_document_update_guard_v124 ON storage.objects AS RESTRICTIVE FOR UPDATE TO authenticated USING(bucket_id<>'loewenass-contract-documents' OR split_part(name,'/',2)<>'app') WITH CHECK(bucket_id<>'loewenass-contract-documents' OR split_part(name,'/',2)<>'app');
CREATE POLICY app_document_delete_guard_v124 ON storage.objects AS RESTRICTIVE FOR DELETE TO authenticated USING(bucket_id<>'loewenass-contract-documents' OR split_part(name,'/',2)<>'app' OR private.la_app_document_file_v124(name,'delete'));

CREATE FUNCTION private.la_customer_app_documents_v124(p_action text,p_data jsonb DEFAULT '{}') RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE actor uuid:=auth.uid();me public.profiles%rowtype;cid uuid;rid uuid;rev integer;can_write boolean;d private.la_customer_app_documents_v124%rowtype;meta jsonb;ext text;
BEGIN
 IF jsonb_typeof(p_data) IS DISTINCT FROM 'object' OR octet_length(p_data::text)>4000 OR p_data-ARRAY['customer_id','id','revision','title','folder','filename','mime_type','size']<>'{}'::jsonb THEN RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Ungültige Dokumentangaben.';END IF;
 SELECT * INTO me FROM public.profiles WHERE id=actor AND is_active AND archived_at IS NULL;
 cid:=coalesce(nullif(p_data->>'customer_id','')::uuid,CASE WHEN me.role='customer' THEN actor END);
 IF actor IS NULL OR me.id IS NULL OR NOT coalesce(private.la_app_document_scope_v124(cid),false) THEN RAISE EXCEPTION USING ERRCODE='42501',MESSAGE='Diese Kundenakte ist nicht verfügbar oder die Sitzung ist gesperrt.';END IF;
 can_write:=private.la_app_document_scope_v124(cid,true);
 IF p_action='list' THEN
  RETURN jsonb_build_object('can_publish',can_write,'documents',coalesce((SELECT jsonb_agg(to_jsonb(f)-'created_by'-'updated_by' ORDER BY f.folder,f.created_at DESC) FROM private.la_customer_app_documents_v124 f WHERE f.customer_id=cid AND (me.role<>'customer' OR (f.confirmed AND f.published))),'[]'));
 END IF;
 IF NOT can_write THEN RAISE EXCEPTION USING ERRCODE='42501',MESSAGE='Keine Berechtigung zur Bereitstellung für diesen Kunden.';END IF;
 rid:=nullif(p_data->>'id','')::uuid;rev:=coalesce((p_data->>'revision')::integer,-1);
 IF rid IS NULL THEN RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Die Dokumentkennung fehlt.';END IF;
 PERFORM pg_advisory_xact_lock(hashtext('la_app_document_v124'),hashtext(cid::text));
 SELECT * INTO d FROM private.la_customer_app_documents_v124 WHERE id=rid FOR UPDATE;
 IF d.id IS NOT NULL AND d.customer_id IS DISTINCT FROM cid THEN RAISE EXCEPTION USING ERRCODE='42501',MESSAGE='Die Dokumentkennung ist nicht verfügbar.';END IF;
 IF p_action='reserve' THEN
  ext:=CASE p_data->>'mime_type' WHEN 'application/pdf' THEN '.pdf' WHEN 'image/jpeg' THEN '.jpg' WHEN 'image/png' THEN '.png' WHEN 'image/webp' THEN '.webp' END;
  IF ext IS NULL OR jsonb_typeof(p_data->'size') IS DISTINCT FROM 'number' OR (p_data->>'size')::numeric<>trunc((p_data->>'size')::numeric) OR (p_data->>'size')::numeric NOT BETWEEN 1 AND 10485760 OR nullif(trim(p_data->>'title'),'') IS NULL OR length(trim(p_data->>'title'))>160 OR nullif(trim(p_data->>'folder'),'') IS NULL OR length(trim(p_data->>'folder'))>80 OR nullif(trim(p_data->>'filename'),'') IS NULL OR length(p_data->>'filename')>255 OR p_data->>'filename' ~ '[/\\[:cntrl:]]' THEN RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Bitte Dokumentname, Bereich und eine PDF oder Bilddatei bis 10 MB prüfen.';END IF;
  IF d.id IS NULL THEN
   IF (SELECT count(*) FROM private.la_customer_app_documents_v124 WHERE customer_id=cid)>=500 THEN RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Für diese Akte sind bereits 500 App-Dokumente erfasst.';END IF;
   INSERT INTO private.la_customer_app_documents_v124(id,customer_id,folder,title,filename,mime_type,size,storage_path,created_by,updated_by)
   VALUES(rid,cid,trim(p_data->>'folder'),trim(p_data->>'title'),p_data->>'filename',p_data->>'mime_type',(p_data->>'size')::bigint,cid::text||'/app/'||rid::text||ext,actor,actor) RETURNING * INTO d;
  ELSIF d.created_by<>actor OR d.title IS DISTINCT FROM trim(p_data->>'title') OR d.folder IS DISTINCT FROM trim(p_data->>'folder') OR d.size IS DISTINCT FROM (p_data->>'size')::bigint OR d.mime_type IS DISTINCT FROM p_data->>'mime_type' OR d.filename IS DISTINCT FROM p_data->>'filename' THEN RAISE EXCEPTION USING ERRCODE='40001',MESSAGE='Die Uploadangaben wurden geändert. Bitte die Datei erneut auswählen.';END IF;
  SELECT metadata INTO meta FROM storage.objects WHERE bucket_id='loewenass-contract-documents' AND name=d.storage_path;
  RETURN to_jsonb(d)||jsonb_build_object('uploaded',coalesce(meta->>'size'=d.size::text AND meta->>'mimetype'=d.mime_type,false));
 END IF;
 IF d.id IS NULL THEN RAISE EXCEPTION USING ERRCODE='42501',MESSAGE='Dieses Dokument ist nicht verfügbar.';END IF;
 IF d.revision<>rev THEN RAISE EXCEPTION USING ERRCODE='40001',MESSAGE='Das Dokument wurde inzwischen geändert. Bitte aktualisieren.';END IF;
 IF p_action='publish' THEN
  SELECT metadata INTO meta FROM storage.objects WHERE bucket_id='loewenass-contract-documents' AND name=d.storage_path;
  IF meta IS NULL OR meta->>'size' IS DISTINCT FROM d.size::text OR meta->>'mimetype' IS DISTINCT FROM d.mime_type THEN RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Der Upload ist noch nicht vollständig bestätigt. Bitte die Datei erneut hochladen.';END IF;
  IF NOT d.confirmed OR NOT d.published THEN UPDATE private.la_customer_app_documents_v124 SET confirmed=true,published=true,released_at=now(),updated_at=now(),updated_by=actor,revision=revision+1 WHERE id=rid RETURNING * INTO d;END IF;
 ELSIF p_action='revoke' THEN
  IF d.published THEN UPDATE private.la_customer_app_documents_v124 SET published=false,updated_at=now(),updated_by=actor,revision=revision+1 WHERE id=rid RETURNING * INTO d;END IF;
 ELSIF p_action='rename' THEN
  IF nullif(trim(p_data->>'title'),'') IS NULL OR length(trim(p_data->>'title'))>160 OR nullif(trim(p_data->>'folder'),'') IS NULL OR length(trim(p_data->>'folder'))>80 THEN RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Bitte einen Dokumentnamen und Bereich eintragen.';END IF;
  UPDATE private.la_customer_app_documents_v124 SET title=trim(p_data->>'title'),folder=trim(p_data->>'folder'),updated_at=now(),updated_by=actor,revision=revision+1 WHERE id=rid RETURNING * INTO d;
 ELSE RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Unbekannte Dokumentaktion.';END IF;
 RETURN to_jsonb(d)-'created_by'-'updated_by';
END;$$;
CREATE FUNCTION public.la_customer_app_documents_v124(p_action text,p_data jsonb DEFAULT '{}') RETURNS jsonb LANGUAGE sql SECURITY INVOKER SET search_path='' AS $$ SELECT private.la_customer_app_documents_v124(p_action,p_data);$$;
REVOKE ALL ON FUNCTION private.la_customer_app_documents_v124(text,jsonb),public.la_customer_app_documents_v124(text,jsonb) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION private.la_customer_app_documents_v124(text,jsonb),public.la_customer_app_documents_v124(text,jsonb) TO authenticated;

-- Keep the existing service-only export contract and include app documents in
-- handover/export. Purge already scans this customer's contract bucket prefix.
ALTER FUNCTION private.la_workflow_export_v91(uuid) RENAME TO la_workflow_export_base_v124;
CREATE FUNCTION private.la_workflow_export_v91(p_customer_id uuid) RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 SELECT private.la_workflow_export_base_v124(p_customer_id)||jsonb_build_object('customer_app_documents',coalesce((SELECT jsonb_agg(to_jsonb(d)-'created_by'-'updated_by') FROM private.la_customer_app_documents_v124 d WHERE d.customer_id=p_customer_id AND (d.confirmed OR EXISTS(SELECT 1 FROM storage.objects o WHERE o.bucket_id='loewenass-contract-documents' AND o.name=d.storage_path))),'[]'));
$$;
REVOKE ALL ON FUNCTION private.la_workflow_export_base_v124(uuid),private.la_workflow_export_v91(uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION private.la_workflow_export_base_v124(uuid),private.la_workflow_export_v91(uuid) TO service_role;
-- Recreate the SQL wrapper so its resolved dependency points to the new wrapper.
CREATE OR REPLACE FUNCTION public.la_workflow_export_v91(p_customer_id uuid) RETURNS jsonb LANGUAGE sql STABLE SECURITY INVOKER SET search_path='' AS $$SELECT private.la_workflow_export_v91(p_customer_id);$$;
CREATE FUNCTION private.la_app_documents_archive_clear_v124() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$BEGIN
 IF OLD.state='clearing' AND NEW.state='minimal' THEN
  IF EXISTS(SELECT 1 FROM storage.objects WHERE bucket_id='loewenass-contract-documents' AND name LIKE NEW.customer_id::text||'/app/%') THEN RAISE EXCEPTION 'archive_files_remaining';END IF;
  DELETE FROM private.la_customer_app_documents_v124 WHERE customer_id=NEW.customer_id;
 END IF;RETURN NEW;
END;$$;
REVOKE ALL ON FUNCTION private.la_app_documents_archive_clear_v124() FROM PUBLIC,anon,authenticated;
CREATE TRIGGER la_app_documents_archive_clear_v124 AFTER UPDATE ON public.la_deleted_customers_v61 FOR EACH ROW EXECUTE FUNCTION private.la_app_documents_archive_clear_v124();
CREATE TRIGGER archive_write_guard_v67 BEFORE INSERT OR UPDATE OR DELETE ON private.la_customer_app_documents_v124 FOR EACH ROW EXECUTE FUNCTION private.la_archive_write_guard_v67();
SELECT private.la_business_audit_attach_v95('private.la_customer_app_documents_v124'::regclass);
NOTIFY pgrst,'reload schema';
