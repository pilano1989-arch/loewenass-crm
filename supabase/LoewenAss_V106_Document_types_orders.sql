-- Support two- and three-letter document types without changing existing file IDs.
CREATE OR REPLACE FUNCTION private.la_document_file_access_v105(b text,n text,operation text) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 SELECT b='loewenass-controlled-documents' AND EXISTS(
  SELECT 1 FROM private.la_document_files_v105 f JOIN private.la_document_controls_v100 d ON d.id=f.document_version_id
  WHERE f.path=n AND CASE operation
   WHEN 'read' THEN private.la_management_role_v100() IN('admin','backoffice') OR (private.la_management_role_v100()='advisor' AND d.document_id ~ '^AK-[A-Z]{2,3}_' AND d.status='approved' AND d.valid_from<=(now() AT TIME ZONE 'Europe/Berlin')::date AND f.state='ready' AND d.fingerprint=f.sha256)
   WHEN 'write' THEN private.la_management_role_v100() IN('admin','backoffice') AND d.status='draft' AND f.state='pending'
   WHEN 'remove' THEN private.la_management_role_v100() IN('admin','backoffice') AND d.status='draft' AND f.state='removing'
   ELSE false END
 );
$$;

CREATE OR REPLACE FUNCTION private.la_document_file_guard_v105() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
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
 IF NEW.status='approved' AND f.id IS NULL AND (NEW.source_reference LIKE 'CRM-Datei:%' OR (NEW.document_id ~ '^AK-[A-Z]{2,3}_' AND trim(NEW.source_reference)='')) THEN RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Akquiseunterlagen benötigen eine Datei oder einen eindeutigen Ablageort. Dateizuordnungen anderer Fassungen können nicht übernommen werden.';END IF;
 RETURN NEW;
END;$$;

CREATE OR REPLACE FUNCTION private.la_document_library_v105(p_action text,p_data jsonb DEFAULT '{}') RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE actor uuid:=auth.uid();role_name text:=private.la_management_role_v100();d private.la_document_controls_v100%rowtype;f private.la_document_files_v105%rowtype;
 did uuid;filename text;mime text;file_hash text;file_size bigint;extension text;fid uuid;
BEGIN
 IF actor IS NULL OR role_name IS NULL THEN RAISE EXCEPTION USING ERRCODE='42501',MESSAGE='Kein Zugriff auf interne Unterlagen.';END IF;
 IF jsonb_typeof(p_data) IS DISTINCT FROM 'object' OR octet_length(p_data::text)>12000 THEN RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Ungültige Dokumentenanfrage.';END IF;
 IF p_action='list' THEN
  RETURN coalesce((SELECT jsonb_agg(jsonb_build_object('id',c.id,'document_id',c.document_id,'title',c.title,'version',c.version,'valid_from',c.valid_from,'source_reference',c.source_reference,'file',
   (SELECT jsonb_build_object('id',a.id,'document_version_id',a.document_version_id,'path',a.path,'filename',a.filename,'mime',a.mime,'size',a.size,'sha256',a.sha256,'state',a.state) FROM private.la_document_files_v105 a WHERE a.document_version_id=c.id AND a.state='ready' AND a.sha256=c.fingerprint)) ORDER BY c.title)
   FROM private.la_document_controls_v100 c WHERE c.document_id ~ '^AK-[A-Z]{2,3}_' AND c.status='approved' AND c.valid_from<=(now() AT TIME ZONE 'Europe/Berlin')::date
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

-- A real contract request unlocks the onboarding material-order task.
CREATE TABLE private.la_onboarding_orders_v106(
 case_id uuid PRIMARY KEY REFERENCES private.la_workflow_cases_v91(id) ON DELETE CASCADE,
 contract_requested_on date,contract_reference text NOT NULL DEFAULT '',contract_confirmed_by uuid,
 order_status text NOT NULL DEFAULT 'open' CHECK(order_status IN('open','ordered','na')),ordered_on date,
 order_items text NOT NULL DEFAULT '',order_reference text NOT NULL DEFAULT '',exception_reason text NOT NULL DEFAULT '',order_recorded_by uuid,
 change_reason text NOT NULL DEFAULT '',revision integer NOT NULL DEFAULT 1,
 created_by uuid NOT NULL,updated_by uuid NOT NULL,created_at timestamptz NOT NULL DEFAULT now(),updated_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE private.la_onboarding_orders_v106 ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON private.la_onboarding_orders_v106 FROM PUBLIC,anon,authenticated,service_role;
CREATE FUNCTION private.la_onboarding_order_resolved_v106(cid uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 SELECT EXISTS(SELECT 1 FROM private.la_onboarding_orders_v106 o WHERE o.case_id=cid AND o.contract_requested_on IS NOT NULL AND o.order_status IN('ordered','na'));
$$;
REVOKE ALL ON FUNCTION private.la_onboarding_order_resolved_v106(uuid) FROM PUBLIC,anon,authenticated,service_role;
CREATE FUNCTION private.la_onboarding_order_guard_v106() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
 IF NEW.kind='onboarding' AND NEW.steps#>>'{kickoff,status}'='done' AND OLD.steps#>>'{kickoff,status}' IS DISTINCT FROM 'done' AND NOT private.la_onboarding_order_resolved_v106(NEW.id) THEN
  RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Vor dem Kick-off-Abschluss die tatsächliche Vertragsanforderung bestätigen und die Materialbestellung dokumentieren oder durch Admin / Backoffice begründet als nicht erforderlich kennzeichnen.';
 END IF;RETURN NEW;
END;$$;
REVOKE ALL ON FUNCTION private.la_onboarding_order_guard_v106() FROM PUBLIC,anon,authenticated,service_role;
CREATE TRIGGER la_onboarding_order_guard_v106 BEFORE UPDATE OF steps ON private.la_workflow_cases_v91 FOR EACH ROW EXECUTE FUNCTION private.la_onboarding_order_guard_v106();

CREATE FUNCTION private.la_onboarding_order_v106(p_action text,p_data jsonb DEFAULT '{}') RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE actor uuid:=auth.uid();role_name text:=private.la_management_role_v100();cid uuid;actor_email text;c private.la_workflow_cases_v91%rowtype;o private.la_onboarding_orders_v106%rowtype;
 manager boolean;can_write boolean;can_order boolean;requested_on date;order_on date;ref text;items text;why text;status_value text;today date:=(now() AT TIME ZONE 'Europe/Berlin')::date;
BEGIN
 IF actor IS NULL OR role_name IS NULL THEN RAISE EXCEPTION USING ERRCODE='42501',MESSAGE='Kein Zugriff auf die Onboarding-Organisation.';END IF;
 IF coalesce(p_action,'') NOT IN('get','request_save','order_save') OR jsonb_typeof(p_data) IS DISTINCT FROM 'object' OR octet_length(p_data::text)>12000 THEN RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Ungültige Onboarding-Aktion.';END IF;
 cid:=nullif(p_data->>'case_id','')::uuid;
 IF p_action='get' THEN SELECT * INTO c FROM private.la_workflow_cases_v91 WHERE id=cid;
 ELSE SELECT * INTO c FROM private.la_workflow_cases_v91 WHERE id=cid FOR UPDATE;END IF;
 IF c.id IS NULL OR c.kind<>'onboarding' OR NOT private.la_wf_access_v91(cid) THEN RAISE EXCEPTION USING ERRCODE='42501',MESSAGE='Diese Einarbeitungsakte ist nicht verfügbar.';END IF;
 SELECT lower(email) INTO actor_email FROM public.profiles WHERE id=actor;
 manager:=role_name IN('admin','backoffice');can_write:=coalesce(private.la_wf_access_v91(cid,true),false) AND c.lifecycle<>'closed';
 can_order:=coalesce(can_write OR lower(c.person_email)=actor_email,false) AND c.lifecycle<>'closed';
 IF p_action='get' THEN SELECT * INTO o FROM private.la_onboarding_orders_v106 WHERE case_id=cid;
 ELSE
  SELECT * INTO o FROM private.la_onboarding_orders_v106 WHERE case_id=cid FOR UPDATE;
  IF coalesce(o.revision,0)<>coalesce((p_data->>'revision')::int,-1) THEN RAISE EXCEPTION USING ERRCODE='40001',MESSAGE='Die Organisation wurde zwischenzeitlich geändert. Bitte erneut laden.';END IF;
  why:=trim(coalesce(p_data->>'change_reason',''));
  IF char_length(why)>1000 THEN RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Der Korrekturgrund ist zu lang.';END IF;
  IF p_action='request_save' THEN
   IF NOT manager OR NOT can_write THEN RAISE EXCEPTION USING ERRCODE='42501',MESSAGE='Die tatsächliche Vertragsanforderung bestätigen nur Admin und Backoffice.';END IF;
   requested_on:=nullif(p_data->>'contract_requested_on','')::date;ref:=trim(coalesce(p_data->>'contract_reference',''));
   IF requested_on IS NULL OR requested_on>today OR char_length(ref) NOT BETWEEN 5 AND 1000 OR (o.ordered_on IS NOT NULL AND requested_on>o.ordered_on) THEN RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Bitte tatsächliches Anforderungsdatum und einen nachvollziehbaren Versandverweis angeben. Die Anforderung muss vor der Bestellung liegen.';END IF;
   IF o.contract_requested_on IS NOT NULL AND (o.contract_requested_on,o.contract_reference) IS DISTINCT FROM (requested_on,ref) AND char_length(why)<5 THEN RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Änderungen einer bestätigten Anforderung benötigen einen Korrekturgrund.';END IF;
   INSERT INTO private.la_onboarding_orders_v106(case_id,contract_requested_on,contract_reference,contract_confirmed_by,change_reason,created_by,updated_by)
   VALUES(cid,requested_on,ref,actor,why,actor,actor) ON CONFLICT(case_id) DO UPDATE SET contract_requested_on=excluded.contract_requested_on,contract_reference=excluded.contract_reference,contract_confirmed_by=actor,change_reason=why,revision=private.la_onboarding_orders_v106.revision+1,updated_by=actor,updated_at=now();
  ELSE
   IF NOT can_order THEN RAISE EXCEPTION USING ERRCODE='42501',MESSAGE='Keine Berechtigung zum Dokumentieren dieser Bestellung.';END IF;
   IF o.contract_requested_on IS NULL THEN RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Zuerst die tatsächlich erfolgte Vertragsanforderung durch Admin oder Backoffice bestätigen lassen.';END IF;
   IF o.order_status IN('ordered','na') AND (NOT manager OR char_length(why)<5) THEN RAISE EXCEPTION USING ERRCODE='42501',MESSAGE='Dokumentierte Bestellungen korrigieren Admin oder Backoffice mit Korrekturgrund.';END IF;
   status_value:=p_data->>'order_status';
   IF status_value='ordered' THEN
    order_on:=nullif(p_data->>'ordered_on','')::date;ref:=trim(coalesce(p_data->>'order_reference',''));items:=trim(coalesce(p_data->>'order_items',''));
    IF order_on IS NULL OR order_on>today OR order_on<o.contract_requested_on OR char_length(ref) NOT BETWEEN 5 AND 1000 OR char_length(items) NOT BETWEEN 1 AND 1500 THEN RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Bitte Bestellbedarf, tatsächliches Übermittlungsdatum nach der Vertragsanforderung und Versandverweis ergänzen.';END IF;
    UPDATE private.la_onboarding_orders_v106 SET order_status='ordered',ordered_on=order_on,order_reference=ref,order_items=items,exception_reason='',order_recorded_by=actor,change_reason=why,revision=revision+1,updated_by=actor,updated_at=now() WHERE case_id=cid;
   ELSIF status_value='na' THEN
    ref:=trim(coalesce(p_data->>'exception_reason',''));
    IF NOT manager OR char_length(ref) NOT BETWEEN 5 AND 1000 THEN RAISE EXCEPTION USING ERRCODE='42501',MESSAGE='Nicht erforderliche Bestellungen begründen Admin oder Backoffice.';END IF;
    UPDATE private.la_onboarding_orders_v106 SET order_status='na',ordered_on=NULL,order_reference='',order_items='',exception_reason=ref,order_recorded_by=actor,change_reason=why,revision=revision+1,updated_by=actor,updated_at=now() WHERE case_id=cid;
   ELSE RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Bitte Bestellung übermittelt oder begründet nicht erforderlich wählen.';END IF;
  END IF;
  SELECT * INTO o FROM private.la_onboarding_orders_v106 WHERE case_id=cid;
 END IF;
 RETURN coalesce(to_jsonb(o),'{}')||jsonb_build_object('case_id',cid,'revision',coalesce(o.revision,0),'order_status',coalesce(o.order_status,'open'),'can_confirm',manager AND can_write,'can_order',can_order,'resolved',o.contract_requested_on IS NOT NULL AND coalesce(o.order_status IN('ordered','na'),false),'historical',o.case_id IS NULL AND coalesce(c.steps#>>'{kickoff,status}'='done',false));
END;$$;
CREATE FUNCTION public.la_onboarding_order_v106(p_action text,p_data jsonb DEFAULT '{}') RETURNS jsonb LANGUAGE sql SECURITY INVOKER SET search_path='' AS $$SELECT private.la_onboarding_order_v106(p_action,p_data);$$;
REVOKE ALL ON FUNCTION private.la_onboarding_order_v106(text,jsonb),public.la_onboarding_order_v106(text,jsonb) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION private.la_onboarding_order_v106(text,jsonb),public.la_onboarding_order_v106(text,jsonb) TO authenticated;
NOTIFY pgrst,'reload schema';
