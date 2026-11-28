CREATE OR REPLACE FUNCTION private.la_customer_app_documents_v124(p_action text,p_data jsonb DEFAULT '{}') RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE actor uuid:=auth.uid();me public.profiles%rowtype;cid uuid;rid uuid;rev integer;can_write boolean;d private.la_customer_app_documents_v124%rowtype;meta jsonb;ext text;selected_contract_id uuid;
BEGIN
 IF jsonb_typeof(p_data) IS DISTINCT FROM 'object' OR octet_length(p_data::text)>4000 OR p_data-ARRAY['customer_id','id','revision','title','folder','filename','mime_type','size','contract_id']<>'{}'::jsonb THEN RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Ungültige Dokumentangaben.';END IF;
 SELECT * INTO me FROM public.profiles WHERE id=actor AND is_active AND archived_at IS NULL;
 cid:=coalesce(nullif(p_data->>'customer_id','')::uuid,CASE WHEN me.role='customer' THEN actor END);
 IF actor IS NULL OR me.id IS NULL OR NOT coalesce(private.la_app_document_scope_v124(cid),false) THEN RAISE EXCEPTION USING ERRCODE='42501',MESSAGE='Diese Kundenakte ist nicht verfügbar oder die Sitzung ist gesperrt.';END IF;
 can_write:=private.la_app_document_scope_v124(cid,true);selected_contract_id:=nullif(p_data->>'contract_id','')::uuid;
 IF selected_contract_id IS NOT NULL AND NOT EXISTS(SELECT 1 FROM public.contracts WHERE id=selected_contract_id AND customer_id=cid) THEN RAISE EXCEPTION USING ERRCODE='42501',MESSAGE='Dieser Vertrag gehört nicht zur Kundenakte.';END IF;
 IF p_action='list' THEN
  RETURN jsonb_build_object('can_publish',can_write,'contracts',coalesce((SELECT jsonb_agg(jsonb_build_object('id',c.id,'provider',c.provider,'product_name',c.product_name,'contract_number',c.contract_number) ORDER BY c.provider,c.product_name) FROM public.contracts c WHERE c.customer_id=cid),'[]'),'documents',coalesce((SELECT jsonb_agg((to_jsonb(f)-'created_by'-'updated_by')||jsonb_build_object('push_pending',CASE WHEN me.role<>'customer' THEN EXISTS(SELECT 1 FROM private.la_document_push_jobs_v125 q JOIN private.la_contract_document_notifications_v125 n ON n.id=q.notice_id AND n.generation=q.generation WHERE n.document_id=f.id AND q.attempts<3 AND (q.state IN('pending','error') OR (q.state='sending' AND q.lease_until<now()))) ELSE false END) ORDER BY f.folder,f.created_at DESC) FROM private.la_customer_app_documents_v124 f WHERE f.customer_id=cid AND (selected_contract_id IS NULL OR f.contract_id=selected_contract_id) AND (me.role<>'customer' OR (f.contract_id IS NOT DISTINCT FROM selected_contract_id AND f.confirmed AND f.published))),'[]'));
 END IF;
 IF p_action='assign_customer' AND me.role='customer' THEN
  SELECT * INTO d FROM private.la_customer_app_documents_v124 WHERE id=nullif(p_data->>'id','')::uuid AND customer_id=actor FOR UPDATE;
  IF d.id IS NULL OR d.contract_id IS NOT NULL OR NOT d.confirmed OR NOT d.published OR selected_contract_id IS NULL THEN RAISE EXCEPTION USING ERRCODE='42501',MESSAGE='Nur ein freigegebenes allgemeines Dokument kann einem eigenen Vertrag zugeordnet werden.';END IF;
  IF d.revision<>coalesce((p_data->>'revision')::integer,-1) THEN RAISE EXCEPTION USING ERRCODE='40001',MESSAGE='Das Dokument wurde geändert. Bitte aktualisieren.';END IF;
  UPDATE private.la_customer_app_documents_v124 SET contract_id=selected_contract_id,folder='Vertrag',updated_by=actor,updated_at=now(),revision=revision+1 WHERE id=d.id RETURNING * INTO d;
  RETURN to_jsonb(d)-'created_by'-'updated_by';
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
   INSERT INTO private.la_customer_app_documents_v124(id,customer_id,contract_id,folder,title,filename,mime_type,size,storage_path,created_by,updated_by)
   VALUES(rid,cid,selected_contract_id,trim(p_data->>'folder'),trim(p_data->>'title'),p_data->>'filename',p_data->>'mime_type',(p_data->>'size')::bigint,cid::text||'/app/'||rid::text||ext,actor,actor) RETURNING * INTO d;
  ELSIF d.contract_id IS DISTINCT FROM selected_contract_id OR d.created_by<>actor OR d.title IS DISTINCT FROM trim(p_data->>'title') OR d.folder IS DISTINCT FROM trim(p_data->>'folder') OR d.size IS DISTINCT FROM (p_data->>'size')::bigint OR d.mime_type IS DISTINCT FROM p_data->>'mime_type' OR d.filename IS DISTINCT FROM p_data->>'filename' THEN RAISE EXCEPTION USING ERRCODE='40001',MESSAGE='Die Uploadangaben wurden geändert. Bitte die Datei erneut auswählen.';END IF;
  SELECT metadata INTO meta FROM storage.objects WHERE bucket_id='loewenass-contract-documents' AND name=d.storage_path;
  RETURN to_jsonb(d)||jsonb_build_object('uploaded',coalesce(meta->>'size'=d.size::text AND meta->>'mimetype'=d.mime_type,false));
 END IF;
 IF d.id IS NULL THEN RAISE EXCEPTION USING ERRCODE='42501',MESSAGE='Dieses Dokument ist nicht verfügbar.';END IF;
 IF d.revision<>rev THEN RAISE EXCEPTION USING ERRCODE='40001',MESSAGE='Das Dokument wurde inzwischen geändert. Bitte aktualisieren.';END IF;
 IF p_action='assign' THEN
  IF d.published THEN RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Die Bereitstellung vor einer Vertragsänderung zuerst zurücknehmen.';END IF;
  UPDATE private.la_customer_app_documents_v124 SET contract_id=selected_contract_id,folder=CASE WHEN selected_contract_id IS NULL THEN 'Allgemeine Dokumente' ELSE 'Vertrag' END,revision=revision+1,updated_at=now(),updated_by=actor WHERE id=rid RETURNING * INTO d;
 ELSIF p_action='publish' THEN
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


NOTIFY pgrst,'reload schema';
