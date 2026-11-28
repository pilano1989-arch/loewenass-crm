-- Builder is limited to applicant/onboarding records. Customer processes delegate unchanged.
CREATE TABLE private.la_onboarding_design_v116(id boolean PRIMARY KEY DEFAULT true CHECK(id),template jsonb NOT NULL,revision integer NOT NULL DEFAULT 1,updated_by uuid NOT NULL,updated_at timestamptz NOT NULL DEFAULT now());
ALTER TABLE private.la_onboarding_design_v116 ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON private.la_onboarding_design_v116 FROM PUBLIC,anon,authenticated,service_role;
ALTER TABLE private.la_workflow_cases_v91 ADD COLUMN onboarding_fields jsonb NOT NULL DEFAULT '{}';
ALTER TABLE private.la_workflow_cases_v91 ADD COLUMN onboarding_history jsonb NOT NULL DEFAULT '[]';
ALTER TABLE private.la_workflow_files_v91 ADD COLUMN mime text NOT NULL DEFAULT 'application/pdf',ADD COLUMN archived_at timestamptz;

CREATE FUNCTION private.la_onboarding_url_v116(u text) RETURNS boolean LANGUAGE sql IMMUTABLE SET search_path='' AS $$ SELECT coalesce(u,'') ~ '^https://[A-Za-z0-9-]+(\.[A-Za-z0-9-]+)+(:[0-9]{1,5})?([/?#][^[:space:]]*)?$' AND char_length(u)<=2000; $$;
CREATE FUNCTION private.la_onboarding_seed_v116(t jsonb) RETURNS jsonb LANGUAGE plpgsql IMMUTABLE SET search_path='' AS $$
DECLARE s jsonb;k jsonb;steps jsonb:='[]';
BEGIN
 IF t->>'builder_version'='116' THEN RETURN t;END IF;
 FOR s IN SELECT value FROM jsonb_array_elements(t->'steps') LOOP
  IF s->>'id'='kickoff' THEN
   FOR k IN SELECT value FROM jsonb_array_elements('[{"id":"values_test","label":"Werte-Test gemeinsam durchgeführt","url":"https://einguterplan.de/werte/"},{"id":"values_talk","label":"Werte, Umfeld und Umgang mit Ablehnung besprochen"},{"id":"shared_meal","label":"Gemeinsam zu Mittag oder zu Abend gegessen"},{"id":"start_date","label":"Onboarding-Beginn innerhalb einer Woche vereinbart"}]') LOOP
    IF NOT EXISTS(SELECT 1 FROM jsonb_array_elements(s->'checks') x WHERE x->>'id'=k->>'id') THEN s:=jsonb_set(s,'{checks}',s->'checks'||jsonb_build_array(k));END IF;
   END LOOP;
   s:=s||jsonb_build_object('description','Gemeinsam essen, Werte-Test durchführen und über Werte, Umfeld und den Umgang mit Ablehnung sprechen. Den ersten Onboarding-Termin innerhalb einer Woche vereinbaren.');
  END IF;steps:=steps||jsonb_build_array(s);
 END LOOP;
 RETURN t||jsonb_build_object('steps',steps,'builder_version',116);
END;$$;
CREATE FUNCTION private.la_onboarding_effective_v116(t jsonb,steps jsonb) RETURNS jsonb LANGUAGE sql IMMUTABLE SET search_path='' AS $$ SELECT CASE WHEN steps#>>'{kickoff,status}' IN('done','na') AND t->>'builder_version' IS DISTINCT FROM '116' THEN t ELSE private.la_onboarding_seed_v116(t) END;$$;
CREATE FUNCTION private.la_onboarding_default_v116() RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $$
DECLARE t jsonb;s jsonb;arr jsonb:='[]';
BEGIN
 SELECT template INTO t FROM private.la_onboarding_design_v116 WHERE id;IF t IS NOT NULL THEN RETURN t;END IF;
 SELECT private.la_onboarding_seed_v116(templates->'onboarding') INTO t FROM private.la_workflow_settings_v91 WHERE id;
 FOR s IN SELECT value FROM jsonb_array_elements(t->'steps') LOOP
  IF s->>'id'='application' AND s->>'title' ILIKE '%Vorqualifizierung%Vorstellung%' THEN
   arr:=arr||'[{"id":"prequalification","title":"Telefonische Vorqualifizierung","description":"Kurzes Telefonat nach dem vorhandenen Leitfaden. Eignung und Interesse klären und zeitnah das Vorstellungsgespräch vereinbaren.","checks":[{"id":"c1","label":"Telefonische Vorqualifizierung geführt"},{"id":"c2","label":"Ergebnis und nächster Termin festgehalten"}]}]'::jsonb;
   s:=s||jsonb_build_object('title','Vorstellungsgespräch','description','Vorstellungsgespräch anhand des vorhandenen Leitfadens führen und Erwartungen klären.','checks','[{"id":"c1","label":"Vorstellungsgespräch geführt"},{"id":"c2","label":"Gegenseitige Erwartungen besprochen"},{"id":"c3","label":"Ergebnis und Rückmeldetermin festgehalten"}]'::jsonb);
  END IF;arr:=arr||jsonb_build_array(s);
 END LOOP;
 RETURN jsonb_set(t,'{steps}',arr);
END;$$;
CREATE FUNCTION private.la_onboarding_insert_v116() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$ BEGIN IF NEW.kind='onboarding' THEN NEW.template:=private.la_onboarding_default_v116();END IF;RETURN NEW;END;$$;
CREATE TRIGGER la_00_onboarding_design_v116 BEFORE INSERT ON private.la_workflow_cases_v91 FOR EACH ROW EXECUTE FUNCTION private.la_onboarding_insert_v116();

CREATE FUNCTION private.la_onboarding_validate_v116(t jsonb) RETURNS void LANGUAGE plpgsql SET search_path='' AS $$
DECLARE s jsonb;x jsonb;o jsonb;ids text[]:='{}';keys text[];opts text[];key text;
BEGIN
 IF jsonb_typeof(t) IS DISTINCT FROM 'object' OR jsonb_typeof(t->'steps') IS DISTINCT FROM 'array' OR jsonb_array_length(t->'steps') NOT BETWEEN 1 AND 30 OR octet_length(t::text)>120000 THEN RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Bitte 1 bis 30 Schritte mit gültigen Inhalten anlegen.';END IF;
 FOR s IN SELECT value FROM jsonb_array_elements(t->'steps') LOOP
  key:=s->>'id';IF coalesce(key,'') !~ '^[a-z][a-z0-9_]{0,59}$' OR key=ANY(ids) OR char_length(trim(coalesce(s->>'title',''))) NOT BETWEEN 1 AND 100 OR char_length(coalesce(s->>'description',''))>2000 THEN RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Jeder Reiter benötigt eine eindeutige Kennung und einen Namen.';END IF;ids:=array_append(ids,key);
  FOREACH key IN ARRAY ARRAY['checks','fields','buttons'] LOOP
   IF s?key AND (jsonb_typeof(s->key) IS DISTINCT FROM 'array' OR jsonb_array_length(s->key)>40) THEN RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Bitte höchstens 40 Einträge je Bereich verwenden.';END IF;
   keys:='{}';FOR x IN SELECT value FROM jsonb_array_elements(coalesce(s->key,'[]')) LOOP
    IF coalesce(x->>'id','') !~ '^[a-z][a-z0-9_]{0,59}$' OR x->>'id'=ANY(keys) OR char_length(trim(coalesce(x->>'label',''))) NOT BETWEEN 1 AND 200 THEN RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Bitte eindeutige Bezeichnungen und Kennungen verwenden.';END IF;keys:=array_append(keys,x->>'id');
    IF (key='buttons' OR coalesce(x->>'url','')<>'') AND NOT private.la_onboarding_url_v116(x->>'url') THEN RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Links benötigen eine vollständige HTTPS-Adresse ohne Zugangsdaten.';END IF;
    IF key='fields' THEN
     IF coalesce(x->>'type','') NOT IN('text','textarea','date','select','checkbox') OR (x?'required' AND jsonb_typeof(x->'required') IS DISTINCT FROM 'boolean') THEN RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Ungültige Feldart.';END IF;
     IF x->>'type'='select' THEN
      IF jsonb_typeof(x->'options') IS DISTINCT FROM 'array' OR jsonb_array_length(x->'options') NOT BETWEEN 1 AND 30 THEN RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Auswahlfelder benötigen 1 bis 30 Optionen.';END IF;
      opts:='{}';FOR o IN SELECT value FROM jsonb_array_elements(x->'options') LOOP
       IF coalesce(o->>'id','') !~ '^[a-z][a-z0-9_]{0,59}$' OR o->>'id'=ANY(opts) OR char_length(trim(coalesce(o->>'label',''))) NOT BETWEEN 1 AND 160 THEN RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Auswahloptionen benötigen eindeutige Kennungen und Bezeichnungen.';END IF;opts:=array_append(opts,o->>'id');
      END LOOP;
     END IF;
    END IF;
   END LOOP;
  END LOOP;
  IF s?'labels' AND (jsonb_typeof(s->'labels') IS DISTINCT FROM 'object' OR EXISTS(SELECT 1 FROM jsonb_each_text(s->'labels') e WHERE e.key NOT IN('save','notes','status','files','open','working','done','na') OR char_length(trim(e.value)) NOT BETWEEN 1 AND 100)) THEN RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Bitte kurze Bezeichnungen für die Bedienelemente verwenden.';END IF;
 END LOOP;
END;$$;

CREATE FUNCTION private.la_onboarding_builder_v116(p_action text,p_data jsonb DEFAULT '{}') RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE actor uuid:=auth.uid();r text:=private.la_wf_role_v91();c private.la_workflow_cases_v91%rowtype;f private.la_workflow_files_v91%rowtype;cfg private.la_onboarding_design_v116%rowtype;
 cid uuid;t jsonb;old jsonb;s jsonb;x jsonb;v jsonb;vals jsonb;result jsonb;rest jsonb;kind text;extension text;mime_value text;file_id uuid;sid text;
BEGIN
 IF actor IS NULL OR r IS NULL THEN RAISE EXCEPTION USING ERRCODE='42501',MESSAGE='Kein Zugriff auf Bewerbungs- und Onboardingprozesse.';END IF;
 rest:=private.la_crm_rest_v80('status',NULL);IF rest->>'ok' IS DISTINCT FROM 'true' OR rest->>'locked' IS DISTINCT FROM 'false' THEN RAISE EXCEPTION USING ERRCODE='42501',MESSAGE='Die CRM-Sitzung ist gesperrt oder abgelaufen.';END IF;
 IF jsonb_typeof(p_data) IS DISTINCT FROM 'object' OR octet_length(p_data::text)>150000 THEN RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Ungültige Prozessangaben.';END IF;
 IF p_action IN('template_get','template_save') THEN
  IF r<>'admin' THEN RAISE EXCEPTION USING ERRCODE='42501',MESSAGE='Den Bewerbungs- und Onboardingprozess gestaltet der Admin.';END IF;
  IF p_action='template_save' THEN
   PERFORM pg_advisory_xact_lock(hashtext('la_onboarding_design_v116'));SELECT * INTO cfg FROM private.la_onboarding_design_v116 WHERE id FOR UPDATE;
   IF coalesce(cfg.revision,0)<>coalesce((p_data->>'revision')::int,-1) THEN RAISE EXCEPTION USING ERRCODE='40001',MESSAGE='Die Vorlage wurde geändert. Bitte erneut laden.';END IF;
   t:=p_data->'template';PERFORM private.la_onboarding_validate_v116(t);t:=t||jsonb_build_object('builder_version',116,'version',coalesce(cfg.revision,0)+1);
   INSERT INTO private.la_onboarding_design_v116(id,template,updated_by) VALUES(true,t,actor) ON CONFLICT(id) DO UPDATE SET template=excluded.template,revision=private.la_onboarding_design_v116.revision+1,updated_by=actor,updated_at=now();
  END IF;
  RETURN jsonb_build_object('template',private.la_onboarding_default_v116(),'revision',coalesce((SELECT revision FROM private.la_onboarding_design_v116 WHERE id),0));
 END IF;
 cid:=nullif(p_data->>'case_id','')::uuid;
 IF p_action IN('file_rename','file_archive','file_restore','file_confirm') THEN
  SELECT * INTO f FROM private.la_workflow_files_v91 WHERE id=(p_data->>'id')::uuid FOR UPDATE;cid:=f.case_id;
  IF f.id IS NULL OR f.kind<>'onboarding' THEN RAISE EXCEPTION USING ERRCODE='42501',MESSAGE='Diese Unterlage gehört nicht zum Onboarding.';END IF;
 END IF;
 IF cid IS NOT NULL THEN
  SELECT * INTO c FROM private.la_workflow_cases_v91 WHERE id=cid FOR UPDATE;
  IF c.id IS NULL OR c.kind<>'onboarding' OR NOT private.la_wf_access_v91(cid,p_action<>'case_get') THEN RAISE EXCEPTION USING ERRCODE='42501',MESSAGE='Diese Einarbeitungsakte ist nicht verfügbar.';END IF;
  IF p_action<>'case_get' AND c.lifecycle='closed' THEN RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Die Einarbeitungsakte ist beendet.';END IF;
 ELSIF p_action NOT IN('file_reserve','file_confirm','file_rename','file_archive','file_restore') OR r<>'admin' THEN RAISE EXCEPTION USING ERRCODE='42501',MESSAGE='Allgemeine Unterlagen verwaltet der Admin.';
 END IF;
 IF p_action='case_get' THEN RETURN jsonb_build_object('template',private.la_onboarding_effective_v116(c.template,c.steps),'revision',c.revision);END IF;
 IF p_action='case_template_save' THEN
  IF r<>'admin' THEN RAISE EXCEPTION USING ERRCODE='42501',MESSAGE='Die Struktur gestaltet der Admin.';END IF;
  IF c.revision<>coalesce((p_data->>'revision')::int,-1) THEN RAISE EXCEPTION USING ERRCODE='40001',MESSAGE='Der Vorgang wurde geändert. Bitte erneut laden.';END IF;
  t:=p_data->'template';PERFORM private.la_onboarding_validate_v116(t);
  -- Removed definitions are retained for recorded answers and attachments.
  t:=t||jsonb_build_object('archived_steps',coalesce(c.template->'archived_steps','[]')||coalesce((SELECT jsonb_agg(e) FROM jsonb_array_elements(c.template->'steps') e WHERE NOT EXISTS(SELECT 1 FROM jsonb_array_elements(t->'steps') n WHERE n->>'id'=e->>'id')),'[]'),'builder_version',116,'version',coalesce((c.template->>'version')::int,1)+1);
  UPDATE private.la_workflow_cases_v91 SET template=t,onboarding_history=onboarding_history||jsonb_build_array(jsonb_build_object('at',now(),'by',actor,'template',c.template,'steps',c.steps,'fields',c.onboarding_fields)),revision=revision+1,updated_at=now() WHERE id=cid;
  RETURN jsonb_build_object('saved',true);
 ELSIF p_action='step_save' THEN
  sid:=p_data->>'step_id';t:=private.la_onboarding_effective_v116(c.template,c.steps);SELECT value INTO s FROM jsonb_array_elements(t->'steps') WHERE value->>'id'=sid;
  IF s IS NULL THEN RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Dieser Prozessschritt ist nicht verfügbar.';END IF;
  vals:=coalesce(p_data->'values','{}');IF jsonb_typeof(vals) IS DISTINCT FROM 'object' OR octet_length(vals::text)>50000 THEN RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Ungültige Feldwerte.';END IF;
  IF EXISTS(SELECT 1 FROM jsonb_object_keys(vals) k WHERE NOT EXISTS(SELECT 1 FROM jsonb_array_elements(coalesce(s->'fields','[]')) d WHERE d->>'id'=k)) THEN RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Das Formular wurde geändert. Bitte erneut laden.';END IF;
  FOR x IN SELECT value FROM jsonb_array_elements(coalesce(s->'fields','[]')) LOOP
   v:=vals->(x->>'id');IF v IS NOT NULL AND ((x->>'type'='checkbox' AND jsonb_typeof(v)<>'boolean') OR (x->>'type'<>'checkbox' AND jsonb_typeof(v)<>'string') OR char_length(v#>>'{}')>4000) THEN RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Ein Feld enthält einen ungültigen Wert.';END IF;
   IF coalesce(v#>>'{}','')<>'' AND x->>'type'='select' AND NOT EXISTS(SELECT 1 FROM jsonb_array_elements(x->'options') o WHERE o->>'id'=v#>>'{}') THEN RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Bitte eine angebotene Auswahl verwenden.';END IF;
   IF coalesce(v#>>'{}','')<>'' AND x->>'type'='date' THEN IF v#>>'{}' !~ '^\d{4}-\d{2}-\d{2}$' THEN RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Bitte ein gültiges Datum verwenden.';END IF;PERFORM (v#>>'{}')::date;END IF;
   IF p_data#>>'{step,status}'='done' AND coalesce((x->>'required')::boolean,false) AND (coalesce(trim(v#>>'{}'),'')='' OR (x->>'type'='checkbox' AND v IS DISTINCT FROM 'true'::jsonb)) THEN RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Bitte die Pflichtfelder vor Abschluss ausfüllen.';END IF;
  END LOOP;
  IF c.template IS DISTINCT FROM t THEN UPDATE private.la_workflow_cases_v91 SET template=t WHERE id=cid;END IF;
  result:=private.la_workflow_v91('step_save',jsonb_build_object('id',cid,'revision',p_data->'revision','step_id',sid,'step',p_data->'step'));
  IF vals<>'{}' THEN UPDATE private.la_workflow_cases_v91 SET onboarding_fields=jsonb_set(onboarding_fields,ARRAY[sid],coalesce(onboarding_fields->sid,'{}')||vals) WHERE id=cid;END IF;
  RETURN result;
 ELSIF p_action='file_reserve' THEN
  sid:=p_data->>'step_id';t:=CASE WHEN cid IS NULL THEN private.la_onboarding_default_v116() ELSE c.template END;
  IF NOT EXISTS(SELECT 1 FROM jsonb_array_elements(t->'steps') ph WHERE ph->>'id'=sid) THEN RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Der Prozessschritt ist ungültig.';END IF;
  extension:=lower(regexp_replace(coalesce(p_data->>'filename',''),'^.*\.',''));mime_value:=CASE extension WHEN 'pdf' THEN 'application/pdf' WHEN 'png' THEN 'image/png' WHEN 'jpg' THEN 'image/jpeg' WHEN 'jpeg' THEN 'image/jpeg' WHEN 'docx' THEN 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' WHEN 'xlsx' THEN 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' WHEN 'pptx' THEN 'application/vnd.openxmlformats-officedocument.presentationml.presentation' END;
  IF mime_value IS NULL OR (p_data->>'size')::bigint NOT BETWEEN 1 AND 10485760 OR char_length(trim(coalesce(p_data->>'title',''))) NOT BETWEEN 1 AND 160 OR char_length(coalesce(p_data->>'filename','')) NOT BETWEEN 5 AND 200 THEN RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Bitte eine unterstützte Datei bis 10 MB mit Titel auswählen.';END IF;
  file_id:=gen_random_uuid();INSERT INTO private.la_workflow_files_v91(id,case_id,kind,step_id,title,filename,path,size,mime,created_by) VALUES(file_id,cid,'onboarding',sid,trim(p_data->>'title'),p_data->>'filename',CASE WHEN cid IS NULL THEN 'templates/' ELSE 'cases/'||cid::text||'/' END||file_id::text||'.'||extension,(p_data->>'size')::bigint,mime_value,actor) RETURNING * INTO f;RETURN to_jsonb(f);
 ELSIF p_action='file_confirm' THEN
  IF f.archived_at IS NOT NULL OR (f.created_by<>actor AND r NOT IN('admin','backoffice')) OR NOT EXISTS(SELECT 1 FROM storage.objects o WHERE o.bucket_id='loewenass-workflow-files' AND o.name=f.path AND (o.metadata->>'size')::bigint=f.size AND o.metadata->>'mimetype'=f.mime) THEN RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Die Datei wurde noch nicht vollständig hochgeladen.';END IF;
  IF NOT f.confirmed THEN UPDATE private.la_workflow_files_v91 SET confirmed=true WHERE id=f.id;END IF;RETURN jsonb_build_object('saved',true);
 ELSIF p_action IN('file_rename','file_archive','file_restore') THEN
  IF f.created_by<>actor AND r NOT IN('admin','backoffice') THEN RAISE EXCEPTION USING ERRCODE='42501',MESSAGE='Keine Berechtigung für diese Unterlage.';END IF;
  IF p_action='file_rename' THEN IF char_length(trim(coalesce(p_data->>'title',''))) NOT BETWEEN 1 AND 160 THEN RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Bitte einen Dokumenttitel angeben.';END IF;UPDATE private.la_workflow_files_v91 SET title=trim(p_data->>'title') WHERE id=f.id;
  ELSE UPDATE private.la_workflow_files_v91 SET archived_at=CASE WHEN p_action='file_archive' THEN now() END WHERE id=f.id;END IF;RETURN jsonb_build_object('saved',true);
 END IF;RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Unbekannte Onboarding-Aktion.';
END;$$;
CREATE FUNCTION public.la_onboarding_builder_v116(p_action text,p_data jsonb DEFAULT '{}') RETURNS jsonb LANGUAGE sql SECURITY INVOKER SET search_path='' AS $$ SELECT private.la_onboarding_builder_v116(p_action,p_data);$$;

CREATE FUNCTION private.la_workflow_dispatch_v116(p_action text,p_data jsonb DEFAULT '{}') RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE result jsonb;c private.la_workflow_cases_v91%rowtype;payload jsonb:=p_data;
BEGIN
 IF p_action='step_save' THEN
  SELECT * INTO c FROM private.la_workflow_cases_v91 WHERE id=(p_data->>'id')::uuid;
  IF c.kind='onboarding' THEN RETURN private.la_onboarding_builder_v116('step_save',p_data||jsonb_build_object('case_id',c.id,'values',coalesce(p_data->'values','{}')));END IF;
 ELSIF p_action='settings_save' THEN
  -- Customer template editor cannot overwrite the independent onboarding design.
  payload:=jsonb_set(payload,'{templates,onboarding}',(SELECT templates->'onboarding' FROM private.la_workflow_settings_v91 WHERE id));
 END IF;
 result:=private.la_workflow_v91(p_action,payload);
 IF p_action='bootstrap' THEN result:=jsonb_set(result,'{settings,templates,onboarding}',private.la_onboarding_default_v116());
 ELSIF p_action='get' AND result#>>'{case,kind}'='onboarding' THEN result:=jsonb_set(result,'{case,template}',private.la_onboarding_effective_v116(result#>'{case,template}',result#>'{case,steps}'));END IF;
 RETURN result;
END;$$;
CREATE OR REPLACE FUNCTION public.la_workflow_v91(p_action text,p_data jsonb DEFAULT '{}') RETURNS jsonb LANGUAGE sql SECURITY INVOKER SET search_path='' AS $$ SELECT private.la_workflow_dispatch_v116(p_action,p_data);$$;

REVOKE ALL ON FUNCTION private.la_onboarding_url_v116(text),private.la_onboarding_seed_v116(jsonb),private.la_onboarding_effective_v116(jsonb,jsonb),private.la_onboarding_default_v116(),private.la_onboarding_insert_v116(),private.la_onboarding_validate_v116(jsonb),private.la_onboarding_builder_v116(text,jsonb),private.la_workflow_dispatch_v116(text,jsonb),public.la_onboarding_builder_v116(text,jsonb) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION private.la_onboarding_builder_v116(text,jsonb),public.la_onboarding_builder_v116(text,jsonb),private.la_workflow_dispatch_v116(text,jsonb) TO authenticated;
UPDATE storage.buckets SET allowed_mime_types=ARRAY['application/pdf','image/png','image/jpeg','application/vnd.openxmlformats-officedocument.wordprocessingml.document','application/vnd.openxmlformats-officedocument.spreadsheetml.sheet','application/vnd.openxmlformats-officedocument.presentationml.presentation'] WHERE id='loewenass-workflow-files';
NOTIFY pgrst,'reload schema';
