-- Internal configurable material orders. No customer-process dependency.
CREATE TABLE private.la_order_forms_v108(version integer PRIMARY KEY,fields jsonb NOT NULL,created_by uuid NOT NULL,created_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE private.la_material_orders_v108(
 id uuid PRIMARY KEY,requester_id uuid NOT NULL,requester_name text NOT NULL,requester_email text NOT NULL,requester_role text NOT NULL,
 form_version integer NOT NULL,form_fields jsonb NOT NULL,answers jsonb NOT NULL DEFAULT '{}',
 state text NOT NULL DEFAULT 'draft' CHECK(state IN('draft','backoffice','approval','approved','ordered','returned')),
 onboarding_case_id uuid REFERENCES private.la_workflow_cases_v91(id) ON DELETE SET NULL,
 backoffice_on date,admin_on date,approved_at timestamptz,approved_by uuid,ordered_on date,order_reference text NOT NULL DEFAULT '',
 revision integer NOT NULL DEFAULT 1,created_by uuid NOT NULL,updated_by uuid NOT NULL,created_at timestamptz NOT NULL DEFAULT now(),updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX la_material_orders_requester_v108 ON private.la_material_orders_v108(requester_id,created_at DESC,id);
CREATE INDEX la_material_orders_state_v108 ON private.la_material_orders_v108(state,created_at DESC,id);
CREATE TABLE private.la_material_order_events_v108(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),sequence bigint GENERATED ALWAYS AS IDENTITY UNIQUE,order_id uuid NOT NULL REFERENCES private.la_material_orders_v108(id) ON DELETE CASCADE,
 action text NOT NULL,state text NOT NULL,actor_id uuid NOT NULL,actor_name text NOT NULL,actor_role text NOT NULL,
 actual_on date,note text NOT NULL DEFAULT '',answers jsonb,occurred_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX la_material_order_events_order_v108 ON private.la_material_order_events_v108(order_id,sequence);
ALTER TABLE private.la_order_forms_v108 ENABLE ROW LEVEL SECURITY;
ALTER TABLE private.la_material_orders_v108 ENABLE ROW LEVEL SECURITY;
ALTER TABLE private.la_material_order_events_v108 ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON private.la_order_forms_v108,private.la_material_orders_v108,private.la_material_order_events_v108 FROM PUBLIC,anon,authenticated,service_role;

CREATE FUNCTION private.la_order_default_fields_v108() RETURNS jsonb LANGUAGE sql IMMUTABLE SET search_path='' AS $$
 SELECT '[{"id":"f_bedarf","label":"Bestellbedarf – Artikel und Mengen","type":"longtext","required":true},{"id":"f_details","label":"Angaben zur Ausführung / Personalisierung","type":"longtext","required":false}]'::jsonb;
$$;
REVOKE ALL ON FUNCTION private.la_order_default_fields_v108() FROM PUBLIC,anon,authenticated,service_role;
CREATE FUNCTION private.la_order_validate_v108(fields jsonb,answers jsonb,complete boolean) RETURNS void LANGUAGE plpgsql SET search_path='' AS $$
DECLARE f jsonb;k text;v jsonb;s text;opt jsonb;seen text[]:='{}';
BEGIN
 IF jsonb_typeof(fields) IS DISTINCT FROM 'array' OR jsonb_array_length(fields) NOT BETWEEN 1 AND 12 OR jsonb_typeof(answers) IS DISTINCT FROM 'object' OR octet_length(answers::text)>40000 THEN RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Ungültiger Formularinhalt.';END IF;
 FOR f IN SELECT value FROM jsonb_array_elements(fields) LOOP
  k:=f->>'id';
  IF jsonb_typeof(f) IS DISTINCT FROM 'object' OR coalesce(k,'') !~ '^f_[a-z0-9_]{1,36}$' OR k=ANY(seen) OR char_length(trim(coalesce(f->>'label',''))) NOT BETWEEN 1 AND 120 OR coalesce(f->>'type','') NOT IN('text','longtext','number','date','select','checkbox') OR jsonb_typeof(f->'required') IS DISTINCT FROM 'boolean' THEN RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Bitte eindeutige Felder mit Bezeichnung, Feldart und Pflichtangabe anlegen.';END IF;
  seen:=array_append(seen,k);v:=answers->k;s:=trim(coalesce(answers->>k,''));
  IF f->>'type'='select' THEN
   opt:=f->'options';
   IF jsonb_typeof(opt) IS DISTINCT FROM 'array' OR jsonb_array_length(opt) NOT BETWEEN 1 AND 20 OR EXISTS(SELECT 1 FROM jsonb_array_elements(opt) x WHERE jsonb_typeof(x) IS DISTINCT FROM 'string' OR char_length(trim(x#>>'{}')) NOT BETWEEN 1 AND 120) OR (SELECT count(DISTINCT x) FROM jsonb_array_elements(opt) x)<>jsonb_array_length(opt) THEN RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Auswahlfelder benötigen 1 bis 20 eindeutige Optionen.';END IF;
   IF s<>'' AND NOT opt ? s THEN RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Bitte eine angebotene Auswahl verwenden.';END IF;
  END IF;
  IF f->>'type'='checkbox' THEN
   IF v IS NOT NULL AND jsonb_typeof(v)<>'boolean' THEN RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Ungültige Auswahl im Bestellformular.';END IF;
  ELSE
   IF v IS NOT NULL AND jsonb_typeof(v)<>'string' THEN RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Formularwerte bitte als Text angeben.';END IF;
   IF char_length(s)>4000 THEN RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Ein Formularfeld ist zu lang.';END IF;
   IF s<>'' AND f->>'type'='number' AND s !~ '^[0-9]{1,9}([.,][0-9]{1,3})?$' THEN RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Bitte eine gültige nicht negative Zahl angeben.';END IF;
   IF s<>'' AND f->>'type'='date' THEN
    IF s !~ '^\d{4}-\d{2}-\d{2}$' THEN RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Bitte ein gültiges Datum angeben.';END IF;PERFORM s::date;
   END IF;
  END IF;
  IF complete AND (f->>'required')::boolean AND (s='' OR (f->>'type'='checkbox' AND v IS DISTINCT FROM 'true'::jsonb)) THEN RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Bitte alle Pflichtfelder ausfüllen.';END IF;
 END LOOP;
 IF EXISTS(SELECT 1 FROM jsonb_object_keys(answers) x WHERE NOT x=ANY(seen)) THEN RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Das Formular enthält unbekannte Felder. Bitte erneut öffnen.';END IF;
END;$$;
REVOKE ALL ON FUNCTION private.la_order_validate_v108(jsonb,jsonb,boolean) FROM PUBLIC,anon,authenticated,service_role;

CREATE FUNCTION private.la_orders_v108(p_action text,p_data jsonb DEFAULT '{}') RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE actor uuid:=auth.uid();role_name text:=private.la_management_role_v100();prof public.profiles%rowtype;o private.la_material_orders_v108%rowtype;
 fv integer;ff jsonb;oid uuid;cid uuid;ans jsonb;result jsonb;note_value text;actual_value date;today date:=(now() AT TIME ZONE 'Europe/Berlin')::date;
 manager boolean;filter_value text;search_value text;page_value integer;next_state text;source_order private.la_onboarding_orders_v106%rowtype;
BEGIN
 IF actor IS NULL OR role_name IS NULL THEN RAISE EXCEPTION USING ERRCODE='42501',MESSAGE='Kein Zugriff auf interne Bestellungen.';END IF;
 IF coalesce(p_action,'') NOT IN('form_get','form_save','list','get','draft_save','submit','forward','approve','return','ordered') OR jsonb_typeof(p_data) IS DISTINCT FROM 'object' OR octet_length(p_data::text)>60000 THEN RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Ungültige Bestellanfrage.';END IF;
 SELECT * INTO prof FROM public.profiles WHERE id=actor;manager:=role_name IN('admin','backoffice');
 SELECT version,fields INTO fv,ff FROM private.la_order_forms_v108 ORDER BY version DESC LIMIT 1;
 fv:=coalesce(fv,0);ff:=coalesce(ff,private.la_order_default_fields_v108());
 IF p_action='form_get' THEN RETURN jsonb_build_object('version',fv,'fields',ff,'can_configure',role_name='admin','document_id','AK-FO_Materialbestellung');END IF;
 IF p_action='form_save' THEN
  IF role_name<>'admin' THEN RAISE EXCEPTION USING ERRCODE='42501',MESSAGE='Das Bestellformular konfiguriert nur der Admin.';END IF;
  PERFORM pg_advisory_xact_lock(hashtext('la_order_form_v108'));
  SELECT coalesce(max(version),0) INTO fv FROM private.la_order_forms_v108;
  IF fv<>coalesce((p_data->>'version')::integer,-1) THEN RAISE EXCEPTION USING ERRCODE='40001',MESSAGE='Das Formular wurde geändert. Bitte erneut laden.';END IF;
  ff:=p_data->'fields';PERFORM private.la_order_validate_v108(ff,'{}',false);
  INSERT INTO private.la_order_forms_v108(version,fields,created_by) VALUES(fv+1,ff,actor);
  RETURN jsonb_build_object('version',fv+1,'fields',ff,'can_configure',true,'document_id','AK-FO_Materialbestellung');
 END IF;
 IF p_action='list' THEN
  filter_value:=coalesce(p_data->>'filter','work');search_value:=trim(coalesce(p_data->>'search',''));page_value:=coalesce((p_data->>'page')::integer,0);
  IF filter_value NOT IN('work','open','ordered','all') OR char_length(search_value)>200 OR page_value NOT BETWEEN 0 AND 100000 THEN RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Bitte Suchbegriff und Filter prüfen.';END IF;
  WITH filtered AS MATERIALIZED(SELECT x.* FROM private.la_material_orders_v108 x WHERE
   (x.requester_id=actor OR (manager AND x.state<>'draft')) AND
   (filter_value='all' OR (filter_value='open' AND x.state<>'ordered') OR (filter_value='ordered' AND x.state='ordered') OR (filter_value='work' AND (
     (x.requester_id=actor AND x.state IN('draft','returned')) OR (role_name='backoffice' AND x.state IN('backoffice','approved')) OR (role_name='admin' AND (x.state='approval' OR (x.requester_id=actor AND x.state='approved'))) OR (role_name='advisor' AND x.requester_id=actor AND x.state<>'ordered'))))
   AND (search_value='' OR strpos(lower(concat_ws(' ',x.requester_name,x.requester_email,x.id::text,x.answers::text)),lower(search_value))>0)),
  paged AS(SELECT * FROM filtered ORDER BY created_at DESC,id LIMIT 50 OFFSET page_value*50)
  SELECT jsonb_build_object('items',coalesce((SELECT jsonb_agg(to_jsonb(x) ORDER BY x.created_at DESC,x.id) FROM paged x),'[]'),'total',(SELECT count(*) FROM filtered),'page',page_value,'page_size',50) INTO result;RETURN result;
 END IF;
 oid:=nullif(p_data->>'id','')::uuid;
 IF p_action='draft_save' THEN
  SELECT * INTO o FROM private.la_material_orders_v108 WHERE id=oid FOR UPDATE;
  ans:=p_data->'answers';
  IF o.id IS NULL THEN
   IF oid IS NULL OR coalesce((p_data->>'revision')::integer,-1)<>0 OR fv<>coalesce((p_data->>'form_version')::integer,-1) THEN RAISE EXCEPTION USING ERRCODE='40001',MESSAGE='Das Formular wurde geändert. Bitte erneut laden.';END IF;
   cid:=nullif(p_data->>'onboarding_case_id','')::uuid;
   IF cid IS NOT NULL AND NOT EXISTS(SELECT 1 FROM private.la_workflow_cases_v91 c WHERE c.id=cid AND c.kind='onboarding' AND c.lifecycle<>'closed' AND private.la_wf_access_v91(c.id) AND (manager OR lower(c.person_email)=lower(prof.email))) THEN RAISE EXCEPTION USING ERRCODE='42501',MESSAGE='Keine eigene zugängliche Einarbeitungsakte.';END IF;
   PERFORM private.la_order_validate_v108(ff,ans,false);
   INSERT INTO private.la_material_orders_v108(id,requester_id,requester_name,requester_email,requester_role,form_version,form_fields,answers,onboarding_case_id,created_by,updated_by)
   VALUES(oid,actor,coalesce(nullif(prof.full_name,''),prof.email),prof.email,role_name,fv,ff,ans,cid,actor,actor) RETURNING * INTO o;
  ELSE
   IF o.requester_id<>actor OR o.state NOT IN('draft','returned') THEN RAISE EXCEPTION USING ERRCODE='42501',MESSAGE='Nur eigene Entwürfe oder zurückgegebene Bestellungen können bearbeitet werden.';END IF;
   IF o.revision<>coalesce((p_data->>'revision')::integer,-1) THEN RAISE EXCEPTION USING ERRCODE='40001',MESSAGE='Die Bestellung wurde geändert. Bitte erneut öffnen.';END IF;
   PERFORM private.la_order_validate_v108(o.form_fields,ans,false);
   UPDATE private.la_material_orders_v108 SET answers=ans,state='draft',revision=revision+1,updated_by=actor,updated_at=now() WHERE id=oid RETURNING * INTO o;
  END IF;RETURN to_jsonb(o);
 END IF;
 IF p_action='get' THEN SELECT * INTO o FROM private.la_material_orders_v108 WHERE id=oid;
 ELSE SELECT * INTO o FROM private.la_material_orders_v108 WHERE id=oid FOR UPDATE;END IF;
 IF o.id IS NULL OR NOT (o.requester_id=actor OR (manager AND o.state<>'draft')) THEN RAISE EXCEPTION USING ERRCODE='42501',MESSAGE='Diese Bestellung ist nicht verfügbar.';END IF;
 IF p_action='get' THEN RETURN to_jsonb(o)||jsonb_build_object('events',coalesce((SELECT jsonb_agg(to_jsonb(e) ORDER BY e.sequence) FROM private.la_material_order_events_v108 e WHERE e.order_id=oid),'[]'));END IF;
 IF o.revision<>coalesce((p_data->>'revision')::integer,-1) THEN RAISE EXCEPTION USING ERRCODE='40001',MESSAGE='Die Bestellung wurde geändert. Bitte erneut öffnen.';END IF;
 note_value:=trim(coalesce(p_data->>'note',''));actual_value:=nullif(p_data->>'actual_on','')::date;
 IF char_length(note_value)>2000 THEN RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Die Notiz ist zu lang.';END IF;
 IF p_action='submit' THEN
  IF o.requester_id<>actor OR o.state<>'draft' THEN RAISE EXCEPTION USING ERRCODE='42501',MESSAGE='Nur eigene gespeicherte Entwürfe können weitergegeben werden.';END IF;
  PERFORM private.la_order_validate_v108(o.form_fields,o.answers,true);
  IF actual_value IS NULL OR actual_value>today THEN RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Bitte tatsächliches Weitergabedatum angeben.';END IF;
  IF o.onboarding_case_id IS NOT NULL THEN
   PERFORM 1 FROM private.la_workflow_cases_v91 c WHERE c.id=o.onboarding_case_id AND c.kind='onboarding' AND c.lifecycle<>'closed' AND private.la_wf_access_v91(c.id) AND (manager OR lower(c.person_email)=lower(prof.email)) FOR UPDATE;
   IF NOT FOUND THEN RAISE EXCEPTION USING ERRCODE='42501',MESSAGE='Die Einarbeitungsakte ist nicht mehr zur Bearbeitung verfügbar.';END IF;
   SELECT * INTO source_order FROM private.la_onboarding_orders_v106 WHERE case_id=o.onboarding_case_id FOR UPDATE;
   IF source_order.contract_requested_on IS NULL OR actual_value<source_order.contract_requested_on THEN RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Für den Onboarding-Punkt zuerst die tatsächliche Anforderung des Vertriebspartnervertrags bestätigen.';END IF;
  END IF;
  next_state:=CASE role_name WHEN 'admin' THEN 'approved' WHEN 'backoffice' THEN 'approval' ELSE 'backoffice' END;
  UPDATE private.la_material_orders_v108 SET state=next_state,requester_role=role_name,backoffice_on=CASE WHEN role_name<>'backoffice' THEN actual_value END,admin_on=CASE WHEN role_name IN('admin','backoffice') THEN actual_value END,
   approved_at=CASE WHEN role_name='admin' THEN now() END,approved_by=CASE WHEN role_name='admin' THEN actor END,ordered_on=NULL,order_reference='',revision=revision+1,updated_by=actor,updated_at=now() WHERE id=oid RETURNING * INTO o;
  IF o.onboarding_case_id IS NOT NULL THEN
   UPDATE private.la_onboarding_orders_v106 SET order_status='ordered',ordered_on=actual_value,order_items=(SELECT string_agg((f->>'label')||': '||coalesce(o.answers->>(f->>'id'),''),E'\n') FROM jsonb_array_elements(o.form_fields) f),order_reference='CRM-Bestellung:'||o.id,exception_reason='',order_recorded_by=actor,change_reason='Übermittlung im zentralen Bestellprozess',revision=revision+1,updated_by=actor,updated_at=now() WHERE case_id=o.onboarding_case_id;
  END IF;
 ELSIF p_action='forward' THEN
  IF role_name<>'backoffice' OR o.state<>'backoffice' THEN RAISE EXCEPTION USING ERRCODE='42501',MESSAGE='Die Weitergabe zur Freigabe erfolgt durch das Backoffice nach seiner Prüfung.';END IF;
  IF actual_value IS NULL OR actual_value<o.backoffice_on OR actual_value>today THEN RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Bitte tatsächliches Weitergabedatum nach Eingang im Backoffice angeben.';END IF;
  UPDATE private.la_material_orders_v108 SET state='approval',admin_on=actual_value,revision=revision+1,updated_by=actor,updated_at=now() WHERE id=oid RETURNING * INTO o;
 ELSIF p_action='approve' THEN
  IF role_name<>'admin' OR o.state<>'approval' THEN RAISE EXCEPTION USING ERRCODE='42501',MESSAGE='Die finale Freigabe erteilt ausschließlich der Geschäftsführer.';END IF;
  actual_value:=today;UPDATE private.la_material_orders_v108 SET state='approved',approved_at=now(),approved_by=actor,revision=revision+1,updated_by=actor,updated_at=now() WHERE id=oid RETURNING * INTO o;
 ELSIF p_action='return' THEN
  IF NOT ((role_name='backoffice' AND o.state='backoffice') OR (role_name='admin' AND o.state IN('approval','approved'))) THEN RAISE EXCEPTION USING ERRCODE='42501',MESSAGE='Keine Berechtigung zur Rückgabe dieser Bestellung.';END IF;
  IF char_length(note_value)<5 THEN RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Bitte die Rückgabe an die bestellende Person begründen.';END IF;
  actual_value:=today;UPDATE private.la_material_orders_v108 SET state='returned',approved_at=NULL,approved_by=NULL,revision=revision+1,updated_by=actor,updated_at=now() WHERE id=oid RETURNING * INTO o;
 ELSE
  IF NOT manager OR o.state<>'approved' OR o.approved_by IS NULL THEN RAISE EXCEPTION USING ERRCODE='42501',MESSAGE='Erst nach finaler Freigabe darf die Bestellung ausgelöst werden.';END IF;
  IF actual_value IS NULL OR actual_value<(o.approved_at AT TIME ZONE 'Europe/Berlin')::date OR actual_value>today OR char_length(trim(coalesce(p_data->>'order_reference',''))) NOT BETWEEN 5 AND 1000 THEN RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Bitte tatsächliches Bestelldatum nach Freigabe und einen Bestellnachweis angeben.';END IF;
  UPDATE private.la_material_orders_v108 SET state='ordered',ordered_on=actual_value,order_reference=trim(p_data->>'order_reference'),revision=revision+1,updated_by=actor,updated_at=now() WHERE id=oid RETURNING * INTO o;
 END IF;
 INSERT INTO private.la_material_order_events_v108(order_id,action,state,actor_id,actor_name,actor_role,actual_on,note,answers)
 VALUES(oid,p_action,o.state,actor,coalesce(nullif(prof.full_name,''),prof.email),role_name,actual_value,note_value,CASE WHEN p_action IN('submit','approve','ordered') THEN o.answers END);
 RETURN to_jsonb(o);
END;$$;
CREATE FUNCTION public.la_orders_v108(p_action text,p_data jsonb DEFAULT '{}') RETURNS jsonb LANGUAGE sql SECURITY INVOKER SET search_path='' AS $$SELECT private.la_orders_v108(p_action,p_data);$$;
REVOKE ALL ON FUNCTION private.la_orders_v108(text,jsonb),public.la_orders_v108(text,jsonb) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION private.la_orders_v108(text,jsonb),public.la_orders_v108(text,jsonb) TO authenticated;
NOTIFY pgrst,'reload schema';
