-- App documents belong to a real customer contract or Allgemeine Dokumente.
ALTER TABLE public.contracts ADD CONSTRAINT la_contract_customer_pair_v125 UNIQUE(id,customer_id);
ALTER TABLE private.la_customer_app_documents_v124 ADD COLUMN contract_id uuid,
 ADD CONSTRAINT la_app_document_contract_v125 FOREIGN KEY(contract_id,customer_id) REFERENCES public.contracts(id,customer_id) ON DELETE CASCADE;
CREATE INDEX ON private.la_customer_app_documents_v124(contract_id);
-- Previously released unassigned files remain available under Allgemeine Dokumente.
-- No file is moved, guessed onto a contract or silently withdrawn.

-- Notification/read state and push credentials are technical records, not
-- business-journal content. The existing document mutation is journaled.
CREATE TABLE private.la_contract_document_notifications_v125(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),document_id uuid NOT NULL UNIQUE REFERENCES private.la_customer_app_documents_v124(id) ON DELETE CASCADE,
 customer_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,contract_id uuid REFERENCES public.contracts(id) ON DELETE CASCADE,
 generation integer NOT NULL DEFAULT 1,created_at timestamptz NOT NULL DEFAULT now(),seen_at timestamptz
);
CREATE INDEX ON private.la_contract_document_notifications_v125(customer_id,seen_at,created_at DESC);
CREATE TABLE private.la_document_push_token_v125(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),customer_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
 endpoint text NOT NULL UNIQUE CHECK(length(endpoint) BETWEEN 20 AND 4096),enabled boolean NOT NULL DEFAULT true,updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX ON private.la_document_push_token_v125(customer_id);
CREATE TABLE private.la_document_push_credentials_v125(id boolean PRIMARY KEY DEFAULT true CHECK(id),worker_hash text NOT NULL CHECK(worker_hash ~ '^[a-f0-9]{64}$'));
CREATE TABLE private.la_document_push_jobs_v125(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),notice_id uuid NOT NULL REFERENCES private.la_contract_document_notifications_v125(id) ON DELETE CASCADE,
 token_id uuid NOT NULL REFERENCES private.la_document_push_token_v125(id) ON DELETE CASCADE,generation integer NOT NULL,
 state text NOT NULL DEFAULT 'pending' CHECK(state IN('pending','sending','sent','error','cancelled')),attempts integer NOT NULL DEFAULT 0,
 lease uuid,lease_until timestamptz,claimed_by uuid,updated_at timestamptz NOT NULL DEFAULT now(),UNIQUE(notice_id,token_id,generation)
);
CREATE INDEX ON private.la_document_push_jobs_v125(notice_id,state);
ALTER TABLE private.la_contract_document_notifications_v125 ENABLE ROW LEVEL SECURITY;
ALTER TABLE private.la_document_push_token_v125 ENABLE ROW LEVEL SECURITY;
ALTER TABLE private.la_document_push_credentials_v125 ENABLE ROW LEVEL SECURITY;
ALTER TABLE private.la_document_push_jobs_v125 ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON private.la_contract_document_notifications_v125,private.la_document_push_token_v125,private.la_document_push_credentials_v125,private.la_document_push_jobs_v125 FROM PUBLIC,anon,authenticated;

CREATE FUNCTION private.la_document_notify_v125() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE notice_row private.la_contract_document_notifications_v125%rowtype;
BEGIN
 IF NEW.confirmed AND NEW.published AND (NOT OLD.published OR NOT OLD.confirmed) THEN
  INSERT INTO private.la_contract_document_notifications_v125(document_id,customer_id,contract_id) VALUES(NEW.id,NEW.customer_id,NEW.contract_id)
  ON CONFLICT(document_id) DO UPDATE SET contract_id=excluded.contract_id,generation=private.la_contract_document_notifications_v125.generation+1,created_at=now(),seen_at=NULL RETURNING * INTO notice_row;
  INSERT INTO private.la_document_push_jobs_v125(notice_id,token_id,generation) SELECT notice_row.id,t.id,notice_row.generation FROM private.la_document_push_token_v125 t WHERE t.customer_id=NEW.customer_id AND t.enabled;
 ELSIF NEW.published AND NEW.contract_id IS DISTINCT FROM OLD.contract_id THEN
  UPDATE private.la_contract_document_notifications_v125 SET contract_id=NEW.contract_id WHERE document_id=NEW.id;
 ELSIF NOT NEW.published THEN
  UPDATE private.la_document_push_jobs_v125 j SET state='cancelled',lease=NULL,lease_until=NULL,updated_at=now() FROM private.la_contract_document_notifications_v125 n WHERE n.document_id=NEW.id AND n.id=j.notice_id AND j.state IN('pending','error');
 END IF;RETURN NEW;
END;$$;
REVOKE ALL ON FUNCTION private.la_document_notify_v125() FROM PUBLIC,anon,authenticated;
CREATE TRIGGER la_document_notify_v125 AFTER UPDATE ON private.la_customer_app_documents_v124 FOR EACH ROW EXECUTE FUNCTION private.la_document_notify_v125();
-- A released v124 document is already available; show its in-app notice without
-- retroactively sending a handset push.
INSERT INTO private.la_contract_document_notifications_v125(document_id,customer_id,contract_id,created_at) SELECT id,customer_id,contract_id,coalesce(released_at,created_at) FROM private.la_customer_app_documents_v124 WHERE confirmed AND published ON CONFLICT(document_id) DO NOTHING;

CREATE FUNCTION private.la_document_notices_v125(p_action text,p_data jsonb DEFAULT '{}') RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE actor uuid:=auth.uid();me public.profiles%rowtype;cid uuid;did uuid;nid uuid;endpoint_value text;j record;result jsonb:='[]';worker_ok boolean;
BEGIN
 IF jsonb_typeof(p_data) IS DISTINCT FROM 'object' OR octet_length(p_data::text)>7000 THEN RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Ungültige Benachrichtigungsangaben.';END IF;
 SELECT * INTO me FROM public.profiles WHERE id=actor AND is_active AND archived_at IS NULL;
 IF actor IS NULL OR me.id IS NULL THEN RAISE EXCEPTION USING ERRCODE='42501',MESSAGE='Bitte erneut anmelden.';END IF;
 IF p_action IN('list','seen','subscribe','unsubscribe') THEN
  IF me.role<>'customer' OR NOT private.la_app_document_scope_v124(actor) THEN RAISE EXCEPTION USING ERRCODE='42501',MESSAGE='Diese Hinweise gehören zu einem Kunden-App-Zugang.';END IF;
  IF p_action='list' THEN RETURN coalesce((SELECT jsonb_agg(jsonb_build_object('id',n.id,'document_id',d.id,'contract_id',c.id,'title',d.title,'provider',c.provider,'product_name',c.product_name,'created_at',n.created_at) ORDER BY n.created_at DESC) FROM private.la_contract_document_notifications_v125 n JOIN private.la_customer_app_documents_v124 d ON d.id=n.document_id AND d.customer_id=actor AND d.published AND d.confirmed LEFT JOIN public.contracts c ON c.id=d.contract_id AND c.customer_id=actor WHERE n.customer_id=actor AND n.seen_at IS NULL),'[]');END IF;
  IF p_action='seen' THEN
   UPDATE private.la_contract_document_notifications_v125 n SET seen_at=coalesce(seen_at,now()) FROM private.la_customer_app_documents_v124 d WHERE n.document_id=nullif(p_data->>'document_id','')::uuid AND n.customer_id=actor AND d.id=n.document_id AND d.published AND d.confirmed;
   RETURN jsonb_build_object('saved',true);
  END IF;
  endpoint_value:=p_data->>'endpoint';
  IF endpoint_value IS NULL OR length(endpoint_value)>4096 OR endpoint_value !~ '^https://(fcm\.googleapis\.com|([a-zA-Z0-9-]+\.)*push\.services\.mozilla\.com|([a-zA-Z0-9-]+\.)*push\.apple\.com|([a-zA-Z0-9-]+\.)+notify\.windows\.com)/[^[:space:]]+$' THEN RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Dieser Push-Dienst wird nicht unterstützt.';END IF;
  IF p_action='subscribe' THEN
   IF (SELECT count(*) FROM private.la_document_push_token_v125 WHERE customer_id=actor)>=10 AND NOT EXISTS(SELECT 1 FROM private.la_document_push_token_v125 WHERE endpoint=endpoint_value AND customer_id=actor) THEN RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Es sind bereits zehn Geräte registriert.';END IF;
   INSERT INTO private.la_document_push_token_v125(customer_id,endpoint) VALUES(actor,endpoint_value) ON CONFLICT(endpoint) DO UPDATE SET customer_id=excluded.customer_id,enabled=true,updated_at=now();
  ELSE DELETE FROM private.la_document_push_token_v125 WHERE customer_id=actor AND endpoint=endpoint_value;END IF;
  RETURN jsonb_build_object('saved',true);
 END IF;
 -- Dispatch is available only to a currently authorized staff session AND the
 -- server worker secret. Browser callers cannot retrieve push endpoints.
 worker_ok:=EXISTS(SELECT 1 FROM private.la_document_push_credentials_v125 WHERE worker_hash=encode(extensions.digest(coalesce(p_data->>'worker_key',''),'sha256'),'hex'));
 IF NOT worker_ok OR private.la_management_role_v100() IS NULL THEN RAISE EXCEPTION USING ERRCODE='42501',MESSAGE='Keine Versandberechtigung.';END IF;
 did:=nullif(p_data->>'document_id','')::uuid;
 SELECT d.customer_id INTO cid FROM private.la_customer_app_documents_v124 d WHERE d.id=did;
 IF cid IS NULL OR NOT coalesce(private.la_app_document_scope_v124(cid,true),false) THEN RAISE EXCEPTION USING ERRCODE='42501',MESSAGE='Keine Versandberechtigung für diese Kundenakte.';END IF;
 IF p_action='status' THEN RETURN jsonb_build_object('failed',(SELECT count(*) FROM private.la_document_push_jobs_v125 q JOIN private.la_contract_document_notifications_v125 n ON n.id=q.notice_id AND n.generation=q.generation WHERE n.document_id=did AND q.state='error'));END IF;
 IF p_action='claim' THEN
  FOR j IN SELECT q.id,t.endpoint FROM private.la_document_push_jobs_v125 q JOIN private.la_contract_document_notifications_v125 n ON n.id=q.notice_id AND n.generation=q.generation JOIN private.la_document_push_token_v125 t ON t.id=q.token_id AND t.customer_id=n.customer_id AND t.enabled JOIN private.la_customer_app_documents_v124 d ON d.id=n.document_id AND d.published AND d.confirmed AND d.contract_id IS NOT DISTINCT FROM n.contract_id WHERE d.id=did AND q.attempts<3 AND (q.state IN('pending','error') OR (q.state='sending' AND q.lease_until<now())) ORDER BY q.updated_at LIMIT 10 FOR UPDATE OF q SKIP LOCKED LOOP
   UPDATE private.la_document_push_jobs_v125 SET state='sending',attempts=attempts+1,lease=gen_random_uuid(),lease_until=now()+interval '60 seconds',claimed_by=actor,updated_at=now() WHERE id=j.id RETURNING lease INTO nid;
   result:=result||jsonb_build_array(jsonb_build_object('id',j.id,'lease',nid,'endpoint',j.endpoint));
  END LOOP;RETURN result;
 ELSIF p_action='finish' THEN
  SELECT q.* INTO j FROM private.la_document_push_jobs_v125 q JOIN private.la_contract_document_notifications_v125 n ON n.id=q.notice_id WHERE q.id=nullif(p_data->>'job_id','')::uuid AND n.document_id=did AND q.lease=nullif(p_data->>'lease','')::uuid AND q.claimed_by=actor AND q.state='sending' FOR UPDATE OF q;
  IF j.id IS NULL THEN RAISE EXCEPTION USING ERRCODE='40001',MESSAGE='Die Versandbestätigung ist nicht mehr gültig.';END IF;
  IF p_data->>'result'='gone' THEN DELETE FROM private.la_document_push_token_v125 WHERE id=j.token_id;
  ELSE UPDATE private.la_document_push_jobs_v125 SET state=CASE WHEN p_data->>'result'='sent' THEN 'sent' ELSE 'error' END,lease=NULL,lease_until=NULL,updated_at=now() WHERE id=j.id;END IF;
  RETURN jsonb_build_object('saved',true);
 END IF;RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Unbekannte Benachrichtigungsaktion.';
END;$$;
CREATE FUNCTION public.la_document_notices_v125(p_action text,p_data jsonb DEFAULT '{}') RETURNS jsonb LANGUAGE sql SECURITY INVOKER SET search_path='' AS $$ SELECT private.la_document_notices_v125(p_action,p_data);$$;
REVOKE ALL ON FUNCTION private.la_document_notices_v125(text,jsonb),public.la_document_notices_v125(text,jsonb) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION private.la_document_notices_v125(text,jsonb),public.la_document_notices_v125(text,jsonb) TO authenticated;

-- The updated document RPC and storage guard are appended below.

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
  RETURN jsonb_build_object('can_publish',can_write,'contracts',coalesce((SELECT jsonb_agg(jsonb_build_object('id',c.id,'provider',c.provider,'product_name',c.product_name,'contract_number',c.contract_number) ORDER BY c.provider,c.product_name) FROM public.contracts c WHERE c.customer_id=cid),'[]'),'documents',coalesce((SELECT jsonb_agg((to_jsonb(f)-'created_by'-'updated_by')||jsonb_build_object('push_pending',CASE WHEN me.role<>'customer' THEN EXISTS(SELECT 1 FROM private.la_document_push_jobs_v125 q JOIN private.la_contract_document_notifications_v125 n ON n.id=q.notice_id AND n.generation=q.generation WHERE n.document_id=f.id AND q.attempts<3 AND q.state IN('pending','error')) ELSE false END) ORDER BY f.folder,f.created_at DESC) FROM private.la_customer_app_documents_v124 f WHERE f.customer_id=cid AND (selected_contract_id IS NULL OR f.contract_id=selected_contract_id) AND (me.role<>'customer' OR (f.contract_id IS NOT DISTINCT FROM selected_contract_id AND f.confirmed AND f.published))),'[]'));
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

CREATE OR REPLACE FUNCTION private.la_app_document_file_v124(n text,operation text) RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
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

NOTIFY pgrst,'reload schema';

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

