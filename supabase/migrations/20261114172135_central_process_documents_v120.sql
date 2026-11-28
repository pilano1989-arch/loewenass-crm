-- Central references replace duplicate template uploads. No business approvals are created.
CREATE FUNCTION private.la_builtin_documents_v120() RETURNS jsonb LANGUAGE sql IMMUTABLE SET search_path='' AS $builtin$ SELECT '[{"id":"vertragsbestandsaufnahme","title":"Vertragsbestandsaufnahme","description":"22 Versicherungssparten, Bestandsstatus, Betreuungswunsch und offene Punkte im Löwen-Assurance-Layout.","filename":"02-FO_Vertragsbestandsaufnahme_V1-1.pdf","version":"1.1 · 04.11.2026","pages":3,"editable":true,"document_id":"vertragsbestandsaufnahme","source_kind":"builtin","fingerprint":"5c9410942d4c97448d54486369c79609bae500596ea79a17b68bd75fad7998b7"},{"id":"antragserfassung","title":"Antragserfassungsbogen","description":"Profina-Vorlage für Vermittler-, Kunden- und Antragsangaben. Online ausfüllbar; Unterschrift separat.","filename":"03-FO_Antragserfassungsbogen.pdf","version":"Bereitgestellte Vorlage","pages":1,"editable":true,"document_id":"antragserfassung","source_kind":"builtin","fingerprint":"5a19ee27a8ee1b952175c9c984e203b369fcbf979fa13701d47c1fde80b31623"},{"id":"maklerunterlagen","title":"Maklerunterlagen komplett","description":"Vollständige DASG-Unterlagen mit unverändertem Wortlaut. Angaben online ergänzen; Unterzeichnung im vorgesehenen Abschlussprozess.","filename":"03-UP_Maklerunterlagen_komplett.pdf","version":"Bereitgestellte Vorlage","pages":16,"editable":true,"document_id":"maklerunterlagen","source_kind":"builtin","fingerprint":"34a95ff8799dfa5f77770747c9c99d421b6425104bdec8a62668f51422f9702f"},{"id":"beduerfnispyramide","title":"Bedürfnispyramide für finanzielle Sicherheit","description":"Löwen-Assurance-Vorlage mit Pyramide, Gesprächslogik und Vergleich von Ersparnissen und Mehrkosten. Alle 67 Felder der dritten Seite online ausfüllbar.","filename":"02-FO_Beduerfnispyramide_finanzielle_Sicherheit_V2-1.pdf","version":"2.1 · 04.11.2026","pages":3,"editable":true,"document_id":"beduerfnispyramide","source_kind":"builtin","fingerprint":"facb855c3131b5eea030ade9d9e69c3f2d89310d151dcab1ec16555b376b3bd8"},{"id":"core-satellite","title":"Anlagestrategie · Core-Satellite","description":"Core-Satellite-Grafik mit vollständigem Technologie-Kreis und Randabstand. Originalschrift Grandview Display beibehalten.","filename":"02-IB_Anlagestrategie_Core-Satellite_V1-2.pdf","version":"1.2 · 04.11.2026","pages":1,"editable":false,"document_id":"core-satellite","source_kind":"builtin","fingerprint":"d2994fa05972a3dcf4ee03896e6a39124fdf5682de4046d88cc5c4b624982aba"},{"id":"beitragserhoehung","title":"Erhöhung Beitragszahlung","description":"Ausfüllbarer Kundenauftrag im Löwen-Assurance-Layout. Geschäftliche E-Mailadresse und Vermittlernummer werden im Onboarding persönlich zugeordnet.","filename":"04-FO_Beitragserhoehung_v1.2.pdf","version":"1.2 · 13.11.2026","pages":1,"editable":true,"document_id":"beitragserhoehung","source_kind":"builtin","fingerprint":"83987839508515e489857e32924eab1782246453c9ae49ffe238e8ba2bc95039"},{"id":"beitragsreduzierung","title":"Reduzierung Beitragszahlung","description":"Ausfüllbarer Kundenauftrag im Löwen-Assurance-Layout. Geschäftliche E-Mailadresse und Vermittlernummer werden im Onboarding persönlich zugeordnet.","filename":"04-FO_Beitragsreduzierung_v1.2.pdf","version":"1.2 · 13.11.2026","pages":1,"editable":true,"document_id":"beitragsreduzierung","source_kind":"builtin","fingerprint":"253524de464ef4725c5a670914801d521c06f8344a833ed631983b275f64e34f"},{"id":"einmalzahlung","title":"Einmalzahlung","description":"Ausfüllbarer Kundenauftrag im Löwen-Assurance-Layout. Geschäftliche E-Mailadresse und Vermittlernummer werden im Onboarding persönlich zugeordnet.","filename":"04-FO_Einmalzahlung_v1.2.pdf","version":"1.2 · 13.11.2026","pages":1,"editable":true,"document_id":"einmalzahlung","source_kind":"builtin","fingerprint":"9ad98addce644d28c97c9234fee7aae7baffb85df9b7a81cc1dccb59fd6f5dab"},{"id":"kapitalentnahme","title":"Entnahme Kapital","description":"Ausfüllbarer Kundenauftrag im Löwen-Assurance-Layout. Geschäftliche E-Mailadresse und Vermittlernummer werden im Onboarding persönlich zugeordnet.","filename":"04-FO_Kapitalentnahme_v1.2.pdf","version":"1.2 · 13.11.2026","pages":1,"editable":true,"document_id":"kapitalentnahme","source_kind":"builtin","fingerprint":"d0f082a45848015f4923e7d2f860fd2dfaa9a6a466dc7b476d642321ff9f61d4"}]'::jsonb; $builtin$;
CREATE TABLE private.la_process_document_uses_v120(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),case_id uuid NOT NULL REFERENCES private.la_workflow_cases_v91(id) ON DELETE CASCADE,
 step_id text NOT NULL,context text NOT NULL CHECK(context IN('phase','check','todo')),item_id text NOT NULL DEFAULT '',slot_id text NOT NULL,
 document_id text NOT NULL,document_version_id uuid REFERENCES private.la_document_controls_v100(id),fingerprint text NOT NULL,
 source_revision text NOT NULL,mode text NOT NULL CHECK(mode IN('blank','personalized')),source_snapshot jsonb NOT NULL,sender_snapshot jsonb NOT NULL DEFAULT '{}',
 created_by uuid NOT NULL,created_at timestamptz NOT NULL DEFAULT now(),
 UNIQUE(case_id,step_id,context,item_id,slot_id,document_id,fingerprint,source_revision,mode,sender_snapshot)
);
ALTER TABLE private.la_process_document_uses_v120 ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON private.la_process_document_uses_v120 FROM PUBLIC,anon,authenticated,service_role;
CREATE INDEX la_process_document_version_v120 ON private.la_process_document_uses_v120(document_version_id,case_id);
ALTER TABLE private.la_workflow_files_v91 ADD COLUMN source_use_id uuid REFERENCES private.la_process_document_uses_v120(id) ON DELETE CASCADE;
CREATE INDEX la_workflow_file_source_v120 ON private.la_workflow_files_v91(source_use_id) WHERE source_use_id IS NOT NULL;

CREATE FUNCTION private.la_process_document_catalog_v120() RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $$
DECLARE x jsonb;d private.la_document_controls_v100%rowtype;arr jsonb:='[]';state text;
BEGIN
 FOR x IN SELECT value FROM jsonb_array_elements(private.la_builtin_documents_v120()) LOOP
  d:=NULL;SELECT * INTO d FROM private.la_document_controls_v100 WHERE document_id=x->>'document_id' AND status='approved';
  state:=CASE WHEN d.id IS NOT NULL AND d.fingerprint=x->>'fingerprint' AND d.valid_from<=(now() AT TIME ZONE 'Europe/Berlin')::date THEN 'approved'
    WHEN NOT EXISTS(SELECT 1 FROM private.la_document_controls_v100 WHERE document_id=x->>'document_id') THEN 'unreviewed'
    WHEN EXISTS(SELECT 1 FROM private.la_document_controls_v100 WHERE document_id=x->>'document_id' AND status='retired' AND fingerprint=x->>'fingerprint') THEN 'retired'
    WHEN d.id IS NOT NULL AND d.fingerprint IS DISTINCT FROM x->>'fingerprint' THEN 'changed' ELSE 'draft' END;
  arr:=arr||jsonb_build_array(x||jsonb_build_object('control_status',state,'available',state IN('approved','unreviewed'),'document_version_id',CASE WHEN state='approved' THEN d.id END,'version',CASE WHEN state='approved' THEN d.version ELSE x->>'version' END));
 END LOOP;
 RETURN arr||coalesce((SELECT jsonb_agg(jsonb_build_object('document_id',d0.document_id,'title',d0.title,'version',d0.version,'fingerprint',d0.fingerprint,'document_version_id',d0.id,'control_status','approved','available',true,'source_kind','upload','filename',f.filename,'editable',false,'file',to_jsonb(f)) ORDER BY d0.title)
 FROM private.la_document_controls_v100 d0 JOIN private.la_document_files_v105 f ON f.document_version_id=d0.id
 WHERE d0.status='approved' AND d0.valid_from<=(now() AT TIME ZONE 'Europe/Berlin')::date AND f.state='ready' AND f.sha256=d0.fingerprint
 AND NOT EXISTS(SELECT 1 FROM jsonb_array_elements(private.la_builtin_documents_v120()) b WHERE b->>'document_id'=d0.document_id)),'[]');
END;$$;
CREATE FUNCTION private.la_document_refs_validate_v120(t jsonb) RETURNS void LANGUAGE plpgsql SET search_path='' AS $$
DECLARE s jsonb;container jsonb;ref jsonb;seen text[];
BEGIN
 FOR s IN SELECT value FROM jsonb_array_elements(coalesce(t->'steps','[]')) LOOP
  FOR container IN SELECT s UNION ALL SELECT value FROM jsonb_array_elements(coalesce(s->'todos','[]')) LOOP
   IF container?'documents' THEN
    IF jsonb_typeof(container->'documents') IS DISTINCT FROM 'array' OR jsonb_array_length(container->'documents')>20 THEN RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Bitte höchstens 20 zentrale Vorlagen je Bereich zuordnen.';END IF;
    seen:='{}';FOR ref IN SELECT value FROM jsonb_array_elements(container->'documents') LOOP
     IF jsonb_typeof(ref) IS DISTINCT FROM 'object' OR coalesce(ref->>'id','') !~ '^[a-z][a-z0-9_]{0,59}$' OR ref->>'id'=ANY(seen) OR coalesce(ref->>'document_id','') !~ '^[A-Za-z0-9][A-Za-z0-9_.:-]{0,99}$' OR coalesce(ref->>'mode','blank') NOT IN('blank','personalized') OR (ref->>'mode'='personalized' AND ref->>'document_id' NOT IN('beitragserhoehung','beitragsreduzierung','einmalzahlung','kapitalentnahme')) THEN RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Bitte gültige zentrale Dokumente und Ausgabearten zuordnen.';END IF;
     seen:=array_append(seen,ref->>'id');
    END LOOP;
   END IF;
  END LOOP;
  FOR ref IN SELECT value FROM jsonb_array_elements(coalesce(s->'checks','[]')) LOOP
   IF ref?'document_id' AND ref->>'document_id'<>'' AND (ref->>'document_id' !~ '^[A-Za-z0-9][A-Za-z0-9_.:-]{0,99}$' OR coalesce(ref->>'document_mode','blank') NOT IN('blank','personalized') OR (ref->>'document_mode'='personalized' AND ref->>'document_id' NOT IN('beitragserhoehung','beitragsreduzierung','einmalzahlung','kapitalentnahme'))) THEN RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Die Dokumentzuordnung einer Maßnahme ist ungültig.';END IF;
  END LOOP;
 END LOOP;
END;$$;
CREATE FUNCTION private.la_document_refs_guard_v120() RETURNS trigger LANGUAGE plpgsql SET search_path='' AS $$
BEGIN
 IF TG_TABLE_NAME='la_workflow_settings_v91' THEN PERFORM private.la_document_refs_validate_v120(NEW.templates->'customer');
 ELSE PERFORM private.la_document_refs_validate_v120(NEW.template);END IF;RETURN NEW;
END;$$;
CREATE TRIGGER la_document_refs_v120 BEFORE INSERT OR UPDATE OF template ON private.la_onboarding_design_v116 FOR EACH ROW EXECUTE FUNCTION private.la_document_refs_guard_v120();
CREATE TRIGGER la_document_refs_v120 BEFORE INSERT OR UPDATE OF template ON private.la_workflow_cases_v91 FOR EACH ROW EXECUTE FUNCTION private.la_document_refs_guard_v120();
CREATE TRIGGER la_document_refs_v120 BEFORE UPDATE OF templates ON private.la_workflow_settings_v91 FOR EACH ROW EXECUTE FUNCTION private.la_document_refs_guard_v120();
CREATE FUNCTION private.la_process_document_file_guard_v120() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE u private.la_process_document_uses_v120%rowtype;
BEGIN
 IF TG_OP='UPDATE' AND OLD.confirmed AND OLD.source_use_id IS NOT NULL AND (NEW.source_use_id,NEW.measure_id,NEW.todo_id,NEW.case_id,NEW.step_id) IS DISTINCT FROM (OLD.source_use_id,OLD.measure_id,OLD.todo_id,OLD.case_id,OLD.step_id) THEN RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Die Herkunft bestätigter Unterlagen bleibt unverändert.';END IF;
 IF NEW.source_use_id IS NOT NULL THEN
  SELECT * INTO u FROM private.la_process_document_uses_v120 WHERE id=NEW.source_use_id;
  IF u.id IS NULL OR u.case_id IS DISTINCT FROM NEW.case_id OR u.step_id IS DISTINCT FROM NEW.step_id OR (u.context='check' AND u.item_id IS DISTINCT FROM NEW.measure_id) OR (u.context='todo' AND u.item_id IS DISTINCT FROM NEW.todo_id) THEN RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Die Vorlage gehört nicht zu dieser Akte und Maßnahme.';END IF;
 END IF;RETURN NEW;
END;$$;
CREATE TRIGGER la_process_document_origin_v120 BEFORE INSERT OR UPDATE ON private.la_workflow_files_v91 FOR EACH ROW EXECUTE FUNCTION private.la_process_document_file_guard_v120();

CREATE FUNCTION private.la_process_documents_v120(p_action text,p_data jsonb DEFAULT '{}') RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE actor uuid:=auth.uid();role_name text;c private.la_workflow_cases_v91%rowtype;u private.la_process_document_uses_v120%rowtype;f private.la_workflow_files_v91%rowtype;
 phase jsonb;container jsonb;ref jsonb;source jsonb;sender jsonb:='{}';profile private.la_partner_forms_v114%rowtype;cid uuid;sid text;ctx text;item text;slot text;docid text;mode_value text;pid uuid;
BEGIN
 role_name:=private.la_team_assert_v119();
 IF jsonb_typeof(p_data) IS DISTINCT FROM 'object' OR octet_length(p_data::text)>6000 THEN RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Ungültige Dokumentenanfrage.';END IF;
 IF p_action='catalog' THEN
  IF role_name<>'admin' THEN RAISE EXCEPTION USING ERRCODE='42501',MESSAGE='Zentrale Prozessvorlagen gestaltet der Admin.';END IF;
  RETURN private.la_process_document_catalog_v120();
 END IF;
 IF p_action IN('get','attach') THEN
  SELECT * INTO u FROM private.la_process_document_uses_v120 WHERE id=nullif(p_data->>'use_id','')::uuid;cid:=u.case_id;
 ELSE cid:=nullif(p_data->>'case_id','')::uuid;END IF;
 SELECT * INTO c FROM private.la_workflow_cases_v91 WHERE id=cid;
 IF c.id IS NULL OR NOT private.la_wf_access_v91(cid,p_action IN('resolve','attach')) THEN RAISE EXCEPTION USING ERRCODE='42501',MESSAGE='Diese Akte ist nicht verfügbar.';END IF;
 IF p_action='get' THEN RETURN to_jsonb(u);END IF;
 IF c.lifecycle='closed' THEN RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Die Akte ist abgeschlossen. Bereits abgelegte Unterlagen bleiben lesbar.';END IF;
 IF p_action='attach' THEN
  SELECT * INTO f FROM private.la_workflow_files_v91 WHERE id=nullif(p_data->>'file_id','')::uuid FOR UPDATE;
  IF f.id IS NULL OR f.case_id IS DISTINCT FROM cid OR f.step_id IS DISTINCT FROM u.step_id OR f.created_by IS DISTINCT FROM actor OR f.confirmed OR f.source_use_id IS NOT NULL THEN RAISE EXCEPTION USING ERRCODE='42501',MESSAGE='Diese neue Datei kann nicht mit der Vorlage verbunden werden.';END IF;
  UPDATE private.la_workflow_files_v91 SET source_use_id=u.id,measure_id=CASE WHEN u.context='check' THEN u.item_id ELSE measure_id END,todo_id=CASE WHEN u.context='todo' THEN u.item_id ELSE todo_id END WHERE id=f.id RETURNING * INTO f;RETURN to_jsonb(f);
 END IF;
 IF p_action<>'resolve' THEN RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Unbekannte Dokumentenaktion.';END IF;
 sid:=p_data->>'step_id';ctx:=p_data->>'context';item:=coalesce(p_data->>'item_id','');slot:=coalesce(p_data->>'slot_id','document');
 SELECT value INTO phase FROM jsonb_array_elements(c.template->'steps') WHERE value->>'id'=sid;
 IF ctx='phase' THEN container:=phase;
 ELSIF ctx='todo' THEN SELECT value INTO container FROM jsonb_array_elements(coalesce(phase->'todos','[]')) WHERE value->>'id'=item;
 ELSIF ctx='check' THEN
  SELECT value INTO ref FROM jsonb_array_elements(coalesce(phase->'checks','[]')) WHERE value->>'id'=item;
  IF ref IS NOT NULL AND NOT ref?'document_id' AND c.kind='customer' THEN
   ref:=ref||jsonb_build_object('document_id',CASE sid||':'||item WHEN 'qualify:c1' THEN 'vertragsbestandsaufnahme' WHEN 'strategy:c2' THEN 'beduerfnispyramide' WHEN 'strategy:c3' THEN 'maklerunterlagen' WHEN 'preparation:c2' THEN 'core-satellite' WHEN 'concept:c1' THEN 'core-satellite' WHEN 'completion:c3' THEN 'antragserfassung' ELSE '' END);
  END IF;
 ELSE RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Ungültiger Dokumentbereich.';END IF;
 IF ctx<>'check' THEN SELECT value INTO ref FROM jsonb_array_elements(coalesce(container->'documents','[]')) WHERE value->>'id'=slot;END IF;
 docid:=ref->>'document_id';mode_value:=coalesce(ref->>CASE WHEN ctx='check' THEN 'document_mode' ELSE 'mode' END,'blank');
 IF phase IS NULL OR ref IS NULL OR coalesce(docid,'')='' THEN RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Für diesen Schritt ist keine zentrale Vorlage zugeordnet.';END IF;
 SELECT value INTO source FROM jsonb_array_elements(private.la_process_document_catalog_v120()) WHERE value->>'document_id'=docid;
 IF source IS NULL OR source->>'available' IS DISTINCT FROM 'true' THEN RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Die zentrale Vorlage ist nicht zur Verwendung verfügbar. Bitte Freigabe und Datei im Dokumentenregister prüfen.';END IF;
 IF mode_value='personalized' THEN
  IF docid NOT IN('beitragserhoehung','beitragsreduzierung','einmalzahlung','kapitalentnahme') THEN RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Diese Vorlage besitzt keine vorbereiteten Beraterfelder.';END IF;
  IF c.kind='onboarding' THEN SELECT x.* INTO profile FROM private.la_partner_forms_v114 x WHERE x.case_id=cid AND x.checked_at IS NOT NULL AND lower(x.source_person_email)=lower(c.person_email);
  ELSE
   SELECT id INTO pid FROM public.profiles WHERE lower(email)=lower(c.owner_email) AND role IN('admin','advisor') AND is_active AND archived_at IS NULL;
   SELECT x.* INTO profile FROM private.la_partner_forms_v114 x JOIN private.la_workflow_cases_v91 w ON w.id=x.case_id WHERE pid IS NOT NULL AND x.partner_profile_id=pid AND x.checked_at IS NOT NULL AND x.prepared_revision=x.revision AND x.prepared_at IS NOT NULL AND lower(x.source_person_email)=lower(w.person_email);
  END IF;
  IF profile.case_id IS NULL THEN RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Für die zuständige Person fehlen geprüfte Beraterangaben. Bitte beim Teammitglied E-Mailadresse und Vermittlernummer hinterlegen und den Dokumentensatz erstellen.';END IF;
  sender:=jsonb_build_object('broker_email',profile.broker_email,'broker_number',profile.broker_number,'revision',profile.revision);
 END IF;
 PERFORM pg_advisory_xact_lock(hashtext('la_process_documents_v120'),hashtext(cid::text));
 SELECT * INTO u FROM private.la_process_document_uses_v120 WHERE case_id=cid AND step_id=sid AND context=ctx AND item_id=item AND slot_id=slot AND document_id=docid AND fingerprint=source->>'fingerprint' AND source_revision=coalesce(source->>'document_version_id',source->>'version') AND mode=mode_value AND sender_snapshot=sender;
 IF u.id IS NULL THEN
  INSERT INTO private.la_process_document_uses_v120(case_id,step_id,context,item_id,slot_id,document_id,document_version_id,fingerprint,source_revision,mode,source_snapshot,sender_snapshot,created_by)
  VALUES(cid,sid,ctx,item,slot,docid,nullif(source->>'document_version_id','')::uuid,source->>'fingerprint',coalesce(source->>'document_version_id',source->>'version'),mode_value,source,sender,actor) RETURNING * INTO u;
 END IF;RETURN to_jsonb(u);
END;$$;
CREATE FUNCTION public.la_process_documents_v120(p_action text,p_data jsonb DEFAULT '{}') RETURNS jsonb LANGUAGE sql SECURITY INVOKER SET search_path='' AS $$ SELECT private.la_process_documents_v120(p_action,p_data);$$;
-- Storage scope follows a real case and a server-resolved source version, never a client email list.
ALTER FUNCTION private.la_document_file_access_v105(text,text,text) RENAME TO la_document_file_access_base_v120;
CREATE FUNCTION private.la_document_file_access_v105(b text,n text,operation text) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 SELECT private.la_document_file_access_base_v120(b,n,operation) OR coalesce(b='loewenass-controlled-documents' AND operation='read' AND private.la_management_role_v100() IN('admin','backoffice','advisor') AND EXISTS(
  SELECT 1 FROM private.la_process_document_uses_v120 u JOIN private.la_document_files_v105 f ON f.document_version_id=u.document_version_id
  WHERE f.path=n AND f.state='ready' AND f.sha256=u.fingerprint AND private.la_wf_access_v91(u.case_id)),false);
$$;
-- Existing policies bind the old function OID. Replace its body with delegation and place the new body at its OID as well.
CREATE OR REPLACE FUNCTION private.la_document_file_access_base_v120(b text,n text,operation text) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 SELECT b='loewenass-controlled-documents' AND EXISTS(SELECT 1 FROM private.la_document_files_v105 f JOIN private.la_document_controls_v100 d ON d.id=f.document_version_id WHERE f.path=n AND CASE operation
 WHEN 'read' THEN private.la_management_role_v100() IN('admin','backoffice') OR (private.la_management_role_v100()='advisor' AND ((d.document_id ~ '^AK-[A-Z]{2,3}_' AND d.status='approved' AND d.valid_from<=(now() AT TIME ZONE 'Europe/Berlin')::date AND f.state='ready' AND d.fingerprint=f.sha256) OR EXISTS(SELECT 1 FROM private.la_process_document_uses_v120 u WHERE u.document_version_id=d.id AND u.fingerprint=f.sha256 AND f.state='ready' AND private.la_wf_access_v91(u.case_id))))
 WHEN 'write' THEN private.la_management_role_v100() IN('admin','backoffice') AND d.status='draft' AND f.state='pending'
 WHEN 'remove' THEN private.la_management_role_v100() IN('admin','backoffice') AND d.status='draft' AND f.state='removing' ELSE false END);
$$;
-- Include immutable provenance in file listings. Legacy files keep their original metadata.
ALTER FUNCTION private.la_workflow_dispatch_v116(text,jsonb) RENAME TO la_workflow_dispatch_base_v120;
CREATE FUNCTION private.la_workflow_dispatch_v116(p_action text,p_data jsonb DEFAULT '{}') RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE result jsonb;
BEGIN
 IF p_action='file_reserve' AND nullif(p_data->>'case_id','') IS NULL THEN RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Allgemeine Vorlagen bitte einmal zentral unter Dokumente & Vorlagen hochladen und im Prozess auswählen.';END IF;
 result:=private.la_workflow_dispatch_base_v120(p_action,p_data);
 IF p_action='get' AND jsonb_typeof(result->'files')='array' THEN
  result:=jsonb_set(result,'{files}',coalesce((SELECT jsonb_agg(v||CASE WHEN u.id IS NOT NULL THEN jsonb_build_object('source',jsonb_build_object('use_id',u.id,'document_id',u.document_id,'version',u.source_snapshot->>'version','fingerprint',u.fingerprint,'control_status',u.source_snapshot->>'control_status','mode',u.mode,'slot_id',u.slot_id)) ELSE '{}'::jsonb END ORDER BY n)
   FROM jsonb_array_elements(result->'files') WITH ORDINALITY q(v,n) LEFT JOIN private.la_process_document_uses_v120 u ON u.id=nullif(v->>'source_use_id','')::uuid),'[]'));
 END IF;RETURN result;
END;$$;
REVOKE ALL ON FUNCTION private.la_builtin_documents_v120(),private.la_process_document_catalog_v120(),private.la_document_refs_validate_v120(jsonb),private.la_document_refs_guard_v120(),private.la_process_document_file_guard_v120(),private.la_document_file_access_base_v120(text,text,text),private.la_workflow_dispatch_base_v120(text,jsonb) FROM PUBLIC,anon,authenticated,service_role;
REVOKE ALL ON FUNCTION private.la_process_documents_v120(text,jsonb),public.la_process_documents_v120(text,jsonb),private.la_document_file_access_v105(text,text,text),private.la_workflow_dispatch_v116(text,jsonb) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION private.la_process_documents_v120(text,jsonb),public.la_process_documents_v120(text,jsonb),private.la_document_file_access_v105(text,text,text),private.la_document_file_access_base_v120(text,text,text),private.la_workflow_dispatch_v116(text,jsonb) TO authenticated;
NOTIFY pgrst,'reload schema';

-- Direct builder calls follow the same single-upload rule. Existing shared files remain readable.
ALTER FUNCTION private.la_onboarding_builder_v116(text,jsonb) RENAME TO la_onboarding_builder_base_v120;
CREATE FUNCTION private.la_onboarding_builder_v116(p_action text,p_data jsonb DEFAULT '{}') RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
 IF p_action='file_reserve' AND nullif(p_data->>'case_id','') IS NULL THEN RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Allgemeine Vorlagen bitte einmal unter Dokumente & Vorlagen hochladen und im Prozess auswählen.';END IF;
 RETURN private.la_onboarding_builder_base_v120(p_action,p_data);
END;$$;
REVOKE ALL ON FUNCTION private.la_onboarding_builder_v116(text,jsonb),private.la_onboarding_builder_base_v120(text,jsonb) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION private.la_onboarding_builder_v116(text,jsonb) TO authenticated;
-- Customer picture preferences reuse the existing protected master-data row.
ALTER TABLE public.la_customer_master_data_v25 ADD COLUMN home_goal_images text[] NOT NULL DEFAULT '{}' CHECK(home_goal_images <@ ARRAY['retirement','car','home','travel']::text[] AND cardinality(home_goal_images)<=4);
NOTIFY pgrst,'reload schema';

-- Every integrated source keeps its existing import/field mapping path.
ALTER FUNCTION private.la_document_library_v105(text,jsonb) RENAME TO la_document_library_base_v120;
CREATE FUNCTION private.la_document_library_v105(p_action text,p_data jsonb DEFAULT '{}') RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
 IF p_action='file_reserve' AND EXISTS(SELECT 1 FROM private.la_document_controls_v100 d JOIN LATERAL jsonb_array_elements(private.la_builtin_documents_v120()) b ON b->>'document_id'=d.document_id WHERE d.id=nullif(p_data->>'document_version_id','')::uuid) THEN RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Integrierte Beratungsvorlagen werden über ihren bestehenden Vorlagenimport aktualisiert.';END IF;
 RETURN private.la_document_library_base_v120(p_action,p_data);
END;$$;
REVOKE ALL ON FUNCTION private.la_document_library_v105(text,jsonb),private.la_document_library_base_v120(text,jsonb) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION private.la_document_library_v105(text,jsonb) TO authenticated;
NOTIFY pgrst,'reload schema';
