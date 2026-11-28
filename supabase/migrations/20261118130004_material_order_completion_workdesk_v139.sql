-- Keep procurement and confirmed receipt separate; no existing order is auto-completed.
ALTER TABLE private.la_material_orders_v108 DROP CONSTRAINT la_material_orders_v108_state_check;
ALTER TABLE private.la_material_orders_v108 ADD CONSTRAINT la_material_orders_v108_state_check CHECK(state IN('draft','backoffice','approval','approved','ordered','completed','returned'));
ALTER TABLE private.la_material_orders_v108 ADD COLUMN completed_at timestamptz,ADD COLUMN completed_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL;
ALTER TABLE private.la_material_orders_v108 ADD CONSTRAINT la_material_orders_completed_v139 CHECK(state<>'completed' OR completed_at IS NOT NULL);

CREATE FUNCTION private.la_order_task_role_v139(p_requester uuid,p_state text) RETURNS text LANGUAGE sql STABLE SET search_path='' AS $$
 SELECT CASE WHEN p_state IN('backoffice','approved','ordered') THEN 'backoffice' WHEN p_state='approval' THEN 'admin'
 WHEN p_state IN('draft','returned') THEN 'requester' ELSE '' END;
$$;
CREATE FUNCTION private.la_order_own_v139(p_requester uuid,p_state text) RETURNS boolean LANGUAGE sql STABLE SET search_path='' AS $$
 SELECT CASE private.la_order_task_role_v139(p_requester,p_state) WHEN 'requester' THEN p_requester=auth.uid() WHEN 'backoffice' THEN private.la_management_role_v100()='backoffice' WHEN 'admin' THEN private.la_management_role_v100()='admin' ELSE false END;
$$;
REVOKE ALL ON FUNCTION private.la_order_task_role_v139(uuid,text),private.la_order_own_v139(uuid,text) FROM PUBLIC,anon,authenticated,service_role;

CREATE OR REPLACE FUNCTION private.la_orders_v108(p_action text,p_data jsonb DEFAULT '{}') RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE actor uuid:=auth.uid();role_name text:=private.la_management_role_v100();prof public.profiles%rowtype;o private.la_material_orders_v108%rowtype;
 fv integer;ff jsonb;oid uuid;cid uuid;ans jsonb;result jsonb;note_value text;actual_value date;today date:=(now() AT TIME ZONE 'Europe/Berlin')::date;
 manager boolean;filter_value text;search_value text;page_value integer;next_state text;source_order private.la_onboarding_orders_v106%rowtype;
BEGIN
 IF actor IS NULL OR role_name IS NULL OR NOT private.la_crm_session_open_v132() THEN RAISE EXCEPTION USING ERRCODE='42501',MESSAGE='Kein Zugriff auf interne Bestellungen.';END IF;
 IF coalesce(p_action,'') NOT IN('form_get','form_save','list','get','draft_save','submit','forward','approve','return','ordered','complete','reopen') OR jsonb_typeof(p_data) IS DISTINCT FROM 'object' OR octet_length(p_data::text)>60000 THEN RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Ungültige Bestellanfrage.';END IF;
 SELECT * INTO prof FROM public.profiles WHERE id=actor;manager:=role_name IN('admin','backoffice');
 SELECT version,fields INTO fv,ff FROM private.la_order_forms_v108 ORDER BY version DESC LIMIT 1;
 fv:=coalesce(fv,0);ff:=coalesce(ff,private.la_order_default_fields_v108());
 IF p_action='form_get' THEN RETURN jsonb_build_object('version',fv,'fields',ff,'can_configure',role_name='admin','document_id','SO-FO_Materialbestellung');END IF;
 IF p_action='form_save' THEN
  IF role_name<>'admin' THEN RAISE EXCEPTION USING ERRCODE='42501',MESSAGE='Das Bestellformular konfiguriert nur der Admin.';END IF;
  PERFORM pg_advisory_xact_lock(hashtext('la_order_form_v108'));
  SELECT coalesce(max(version),0) INTO fv FROM private.la_order_forms_v108;
  IF fv<>coalesce((p_data->>'version')::integer,-1) THEN RAISE EXCEPTION USING ERRCODE='40001',MESSAGE='Das Formular wurde geändert. Bitte erneut laden.';END IF;
  ff:=p_data->'fields';PERFORM private.la_order_validate_v108(ff,'{}',false);
  INSERT INTO private.la_order_forms_v108(version,fields,created_by) VALUES(fv+1,ff,actor);
  RETURN jsonb_build_object('version',fv+1,'fields',ff,'can_configure',true,'document_id','SO-FO_Materialbestellung');
 END IF;
 IF p_action='list' THEN
  filter_value:=coalesce(p_data->>'filter','work');search_value:=trim(coalesce(p_data->>'search',''));page_value:=coalesce((p_data->>'page')::integer,0);
  IF filter_value NOT IN('work','open','ordered','completed','all') OR char_length(search_value)>200 OR page_value NOT BETWEEN 0 AND 100000 THEN RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Bitte Suchbegriff und Filter prüfen.';END IF;
  WITH filtered AS MATERIALIZED(SELECT x.* FROM private.la_material_orders_v108 x WHERE
   (x.requester_id=actor OR (manager AND x.state<>'draft')) AND
   (filter_value='all' OR (filter_value='open' AND x.state<>'completed') OR (filter_value='ordered' AND x.state='ordered') OR (filter_value='completed' AND x.state='completed') OR (filter_value='work' AND private.la_order_own_v139(x.requester_id,x.state)))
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
 IF p_action='get' THEN RETURN to_jsonb(o)||jsonb_build_object('can_complete',o.state='ordered' AND (manager OR o.requester_id=actor),'events',coalesce((SELECT jsonb_agg(to_jsonb(e) ORDER BY e.sequence) FROM private.la_material_order_events_v108 e WHERE e.order_id=oid),'[]'));END IF;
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
 ELSIF p_action='complete' THEN
  IF o.state<>'ordered' OR o.approved_by IS NULL OR o.ordered_on IS NULL OR NOT(manager OR o.requester_id=actor) THEN RAISE EXCEPTION USING ERRCODE='42501',MESSAGE='Nur eine getätigte Bestellung darf nach bestätigtem Empfang erledigt werden.';END IF;
  IF p_data->'received_and_correct' IS DISTINCT FROM 'true'::jsonb THEN RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Vollständigen und korrekten Empfang beziehungsweise Übergabe ausdrücklich bestätigen.';END IF;
  actual_value:=today;
  UPDATE private.la_material_orders_v108 SET state='completed',completed_at=clock_timestamp(),completed_by=actor,revision=revision+1,updated_by=actor,updated_at=clock_timestamp() WHERE id=oid RETURNING * INTO o;
 ELSIF p_action='reopen' THEN
  IF NOT manager OR o.state<>'completed' THEN RAISE EXCEPTION USING ERRCODE='42501',MESSAGE='Eine Erledigung korrigieren Admin oder Backoffice.';END IF;
  IF char_length(note_value)<5 THEN RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Bitte die Korrektur der Erledigung kurz begründen.';END IF;
  actual_value:=today;
  UPDATE private.la_material_orders_v108 SET state='ordered',completed_at=NULL,completed_by=NULL,revision=revision+1,updated_by=actor,updated_at=clock_timestamp() WHERE id=oid RETURNING * INTO o;
 ELSE
  IF NOT manager OR o.state<>'approved' OR o.approved_by IS NULL THEN RAISE EXCEPTION USING ERRCODE='42501',MESSAGE='Erst nach finaler Freigabe darf die Bestellung ausgelöst werden.';END IF;
  IF actual_value IS NULL OR actual_value<(o.approved_at AT TIME ZONE 'Europe/Berlin')::date OR actual_value>today OR char_length(trim(coalesce(p_data->>'order_reference',''))) NOT BETWEEN 5 AND 1000 THEN RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Bitte tatsächliches Bestelldatum nach Freigabe und einen Bestellnachweis angeben.';END IF;
  UPDATE private.la_material_orders_v108 SET state='ordered',ordered_on=actual_value,order_reference=trim(p_data->>'order_reference'),revision=revision+1,updated_by=actor,updated_at=now() WHERE id=oid RETURNING * INTO o;
 END IF;
 INSERT INTO private.la_material_order_events_v108(order_id,action,state,actor_id,actor_name,actor_role,actual_on,note,answers)
 VALUES(oid,p_action,o.state,actor,coalesce(nullif(prof.full_name,''),prof.email),role_name,actual_value,note_value,CASE WHEN p_action IN('submit','approve','ordered') THEN o.answers END);
 RETURN to_jsonb(o);
END;$$;


ALTER FUNCTION private.la_team_workdesk_v132(jsonb) RENAME TO la_team_workdesk_base_v139;
REVOKE ALL ON FUNCTION private.la_team_workdesk_base_v139(jsonb) FROM PUBLIC,anon,authenticated,service_role;
CREATE FUNCTION private.la_team_workdesk_v132(p_data jsonb) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE base jsonb;items jsonb;own_n integer;team_n integer;scope text;role_name text:=private.la_management_role_v100();
BEGIN
 base:=private.la_team_workdesk_base_v139(p_data);scope:=base->>'scope';
 WITH visible AS(
  SELECT o.*,private.la_order_own_v139(o.requester_id,o.state) is_own,private.la_order_task_role_v139(o.requester_id,o.state) task_role
  FROM private.la_material_orders_v108 o WHERE o.state<>'completed' AND (o.requester_id=auth.uid() OR (role_name IN('admin','backoffice') AND o.state<>'draft'))
 ),mapped AS(
  SELECT o.is_own,NOT o.is_own is_team,jsonb_build_object('source','order','id',o.id,'kind','material_order','person_key',o.requester_id,'person_name',o.requester_name,
   'title','Materialbestellung · '||left(coalesce(nullif(trim(o.answers->>'f_bedarf'),''),(SELECT nullif(trim(o.answers->>(f->>'id')),'') FROM jsonb_array_elements(o.form_fields)f WHERE jsonb_typeof(o.answers->(f->>'id'))='string' AND nullif(trim(o.answers->>(f->>'id')),'') IS NOT NULL LIMIT 1),'Materialbedarf'),100),
   'next_action',CASE o.state WHEN 'draft' THEN 'Entwurf ergänzen und weitergeben' WHEN 'returned' THEN 'Rückgabegrund prüfen, Angaben korrigieren und erneut weitergeben' WHEN 'backoffice' THEN 'Bedarf prüfen und zur Freigabe weitergeben' WHEN 'approval' THEN 'Bestellung freigeben oder begründet zurückgeben' WHEN 'approved' THEN 'Bestellung auslösen und Bestellung getätigt auswählen' WHEN 'ordered' THEN 'Vollständigen und korrekten Empfang / Übergabe bestätigen und Erledigt abhaken' END,
   'responsible_email',CASE o.task_role WHEN 'backoffice' THEN 'Backoffice' WHEN 'admin' THEN 'Admin' ELSE o.requester_email END,
   'responsible_name',CASE o.task_role WHEN 'backoffice' THEN 'Backoffice' WHEN 'admin' THEN 'Geschäftsführung' ELSE o.requester_name END,
   'due_at',NULL,'received_at',o.updated_at,'status',o.state,'phase',NULL,'iso_point',NULL,'can_represent',false,'can_manage_representation',false) item
  FROM visible o
 ) SELECT coalesce(jsonb_agg(item ORDER BY item->>'received_at') FILTER(WHERE scope='legacy_all' OR (scope='own' AND is_own) OR (scope='team' AND is_team)),'[]'),count(*) FILTER(WHERE is_own),count(*) FILTER(WHERE is_team) INTO items,own_n,team_n FROM mapped;
 RETURN base||jsonb_build_object('items',items||(base->'items'),'own_count',(base->>'own_count')::int+own_n,'team_count',(base->>'team_count')::int+team_n,'can_team',(base->>'can_team')::boolean OR team_n>0);
END;$$;
REVOKE ALL ON FUNCTION private.la_team_workdesk_v132(jsonb) FROM PUBLIC,anon,authenticated,service_role;
DO $refresh$ BEGIN EXECUTE pg_get_functiondef('private.la_management_v100(text,jsonb)'::regprocedure);END;$refresh$;
NOTIFY pgrst,'reload schema';
