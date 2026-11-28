-- Shared physical key inventory. Business data only; no release journal events.
ALTER TABLE private.la_hq_items_v97 ADD COLUMN key_id uuid REFERENCES private.la_team_keys_v96(id) ON DELETE RESTRICT;
CREATE UNIQUE INDEX la_hq_item_key_v98 ON private.la_hq_items_v97(key_id) WHERE key_id IS NOT NULL;

-- Keys are authoritative for identity/state, assignments for the current holder.
CREATE FUNCTION private.la_hq_key_snapshot_v98() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE k private.la_team_keys_v96%rowtype;holder text;
BEGIN
 IF NEW.key_id IS NULL THEN RETURN NEW;END IF;
 SELECT * INTO STRICT k FROM private.la_team_keys_v96 WHERE id=NEW.key_id;
 SELECT recipient_name INTO holder FROM private.la_team_key_assignments_v96 WHERE key_id=k.id AND returned_at IS NULL;
 NEW.inventory_no:=k.key_number;NEW.name:=left(coalesce(nullif(k.label,''),CASE WHEN k.kind='key' THEN 'Schlüssel ' ELSE 'Transponder ' END||k.key_number),160);
 NEW.quantity:=1;NEW.unit:='Stück';NEW.assigned_to:=left(coalesce(holder,''),200);
 NEW.status:=CASE WHEN k.state='lost' THEN 'Verloren' WHEN k.state='blocked' THEN 'Gesperrt' WHEN k.state='retired' THEN 'Ausgemustert' WHEN holder IS NOT NULL THEN 'Ausgegeben' ELSE 'Verfügbar' END;
 RETURN NEW;
END;$$;
REVOKE ALL ON FUNCTION private.la_hq_key_snapshot_v98() FROM PUBLIC,anon,authenticated,service_role;
CREATE TRIGGER la_hq_key_snapshot_v98 BEFORE INSERT OR UPDATE ON private.la_hq_items_v97 FOR EACH ROW EXECUTE FUNCTION private.la_hq_key_snapshot_v98();

CREATE FUNCTION private.la_hq_key_refresh_v98(kid uuid) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE k private.la_team_keys_v96%rowtype;cid uuid;
BEGIN
 SELECT * INTO k FROM private.la_team_keys_v96 WHERE id=kid;
 IF NOT FOUND THEN RETURN;END IF;
 IF EXISTS(SELECT 1 FROM private.la_hq_items_v97 WHERE key_id=kid) THEN
  UPDATE private.la_hq_items_v97 SET revision=revision+1,updated_by=coalesce(auth.uid(),k.updated_by),updated_at=now() WHERE key_id=kid;
 ELSE
  SELECT id INTO cid FROM private.la_hq_categories_v97 WHERE link_url='/crm?page=team-keys' ORDER BY created_at,id LIMIT 1;
  INSERT INTO private.la_hq_items_v97(id,key_id,category_id,name,inventory_no,created_by,updated_by) VALUES(kid,kid,cid,'Schlüssel',k.key_number,k.created_by,k.updated_by) ON CONFLICT(id) DO UPDATE SET key_id=excluded.key_id,revision=private.la_hq_items_v97.revision+1,updated_by=excluded.updated_by,updated_at=now();
 END IF;
END;$$;
CREATE FUNCTION private.la_hq_key_changed_v98() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
 PERFORM private.la_hq_key_refresh_v98((to_jsonb(NEW)->>CASE WHEN TG_TABLE_NAME='la_team_keys_v96' THEN 'id' ELSE 'key_id' END)::uuid);
 RETURN NEW;
END;$$;
REVOKE ALL ON FUNCTION private.la_hq_key_refresh_v98(uuid),private.la_hq_key_changed_v98() FROM PUBLIC,anon,authenticated,service_role;
CREATE TRIGGER la_hq_key_changed_v98 AFTER INSERT OR UPDATE ON private.la_team_keys_v96 FOR EACH ROW EXECUTE FUNCTION private.la_hq_key_changed_v98();
CREATE TRIGGER la_hq_assignment_changed_v98 AFTER INSERT OR UPDATE ON private.la_team_key_assignments_v96 FOR EACH ROW EXECUTE FUNCTION private.la_hq_key_changed_v98();

CREATE OR REPLACE FUNCTION private.la_team_keys_v96(p_action text,p_data jsonb DEFAULT '{}') RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE actor uuid:=auth.uid();role_name text;actor_email text;actor_label text;manager boolean;key_row private.la_team_keys_v96%rowtype;
 assignment private.la_team_key_assignments_v96%rowtype;c private.la_workflow_cases_v91%rowtype;
 kid uuid;cid uuid;aid uuid;person_id uuid;recipient_name_value text;recipient_email_value text;day_value date;
 today date:=(now() AT TIME ZONE 'Europe/Berlin')::date;search_text text:=left(trim(coalesce(p_data->>'search','')),160);
 matches integer;offset_value integer:=greatest(0,coalesce((p_data->>'offset')::integer,0));result jsonb;
BEGIN
 SELECT p.role,lower(p.email),coalesce(nullif(p.full_name,''),p.email) INTO role_name,actor_email,actor_label FROM public.profiles p
 WHERE p.id=actor AND p.is_active AND p.archived_at IS NULL AND p.role IN('admin','backoffice','advisor') AND EXISTS(SELECT 1 FROM public.staff_access s WHERE lower(s.email)=lower(p.email) AND s.is_active AND s.role=p.role);
 IF actor IS NULL OR role_name IS NULL THEN RAISE EXCEPTION USING ERRCODE='42501',MESSAGE='Kein Zugriff auf die Schlüsselverwaltung.';END IF;
 IF jsonb_typeof(p_data) IS DISTINCT FROM 'object' OR octet_length(p_data::text)>12000 THEN RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Ungültige Angaben zur Schlüsselverwaltung.';END IF;
 manager:=role_name IN('admin','backoffice');IF p_action IN('save','issue','return') THEN PERFORM pg_advisory_xact_lock(hashtext('loewenass_hq_keys_v98'));END IF;cid:=nullif(p_data->>'case_id','')::uuid;
 IF cid IS NOT NULL THEN
  IF manager AND p_action IN('issue','exemption','reopen') THEN SELECT * INTO c FROM private.la_workflow_cases_v91 WHERE id=cid FOR UPDATE;ELSE SELECT * INTO c FROM private.la_workflow_cases_v91 WHERE id=cid;END IF;
  IF NOT FOUND OR c.kind<>'onboarding' OR NOT private.la_wf_access_v91(cid) THEN RAISE EXCEPTION USING ERRCODE='42501',MESSAGE='Diese Onboardingakte ist nicht verfügbar.';END IF;
 END IF;
 IF p_action='case' THEN
  IF cid IS NULL THEN RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Bitte eine Onboardingakte wählen.';END IF;
  RETURN private.la_key_task_v96(cid)||jsonb_build_object('can_manage',manager);
 ELSIF p_action='list' THEN
  IF NOT manager THEN
   RETURN jsonb_build_object('can_manage',false,'keys','[]'::jsonb,'my_assignments',coalesce((SELECT jsonb_agg(x ORDER BY x.created_at DESC) FROM
    (SELECT a.*,k.key_number,k.kind,k.label,k.state,count(*) OVER() AS total_count FROM private.la_team_key_assignments_v96 a JOIN private.la_team_keys_v96 k ON k.id=a.key_id
     WHERE (a.recipient_user_id=actor OR (a.recipient_user_id IS NULL AND lower(a.recipient_email)=actor_email))
     AND (search_text='' OR concat_ws(' ',k.key_number,k.label) ILIKE '%'||search_text||'%')
     ORDER BY a.created_at DESC LIMIT 100 OFFSET offset_value)x),'[]'::jsonb));
  END IF;
  RETURN jsonb_build_object('can_manage',true,'keys',coalesce((SELECT jsonb_agg(to_jsonb(x) ORDER BY x.key_number) FROM
   (SELECT k.*,(SELECT h.id FROM private.la_hq_items_v97 h WHERE h.key_id=k.id) AS inventory_id,EXISTS(SELECT 1 FROM private.la_team_key_assignments_v96 h WHERE h.key_id=k.id) AS has_history,CASE WHEN EXISTS(SELECT 1 FROM private.la_hq_items_v97 h WHERE h.key_id=k.id AND h.archived_at IS NOT NULL) THEN 'archived' WHEN k.state<>'active' THEN k.state WHEN a.id IS NOT NULL THEN 'issued' ELSE 'available' END AS display_state,
    CASE WHEN a.id IS NULL THEN NULL ELSE to_jsonb(a) END AS assignment,count(*) OVER() AS total_count
    FROM private.la_team_keys_v96 k LEFT JOIN private.la_team_key_assignments_v96 a ON a.key_id=k.id AND a.returned_at IS NULL
    WHERE (search_text='' OR concat_ws(' ',k.key_number,k.label,k.area,a.recipient_name,a.recipient_email) ILIKE '%'||search_text||'%')
    AND (coalesce(p_data->>'state','')='' OR p_data->>'state'=CASE WHEN EXISTS(SELECT 1 FROM private.la_hq_items_v97 h WHERE h.key_id=k.id AND h.archived_at IS NOT NULL) THEN 'archived' WHEN k.state<>'active' THEN k.state WHEN a.id IS NOT NULL THEN 'issued' ELSE 'available' END)
    ORDER BY k.key_number LIMIT 100 OFFSET offset_value)x),'[]'::jsonb));
 END IF;
 IF NOT manager THEN RAISE EXCEPTION USING ERRCODE='42501',MESSAGE='Ausgabe, Rückgabe und Verwaltung sind Admin und Backoffice vorbehalten.';END IF;
 IF p_action='choices' THEN
  RETURN jsonb_build_object('keys',coalesce((SELECT jsonb_agg(x ORDER BY x.key_number) FROM
   (SELECT k.id,k.key_number,k.kind,k.label,k.revision FROM private.la_team_keys_v96 k
    WHERE k.state='active' AND NOT EXISTS(SELECT 1 FROM private.la_hq_items_v97 h WHERE h.key_id=k.id AND h.archived_at IS NOT NULL) AND NOT EXISTS(SELECT 1 FROM private.la_team_key_assignments_v96 a WHERE a.key_id=k.id AND a.returned_at IS NULL)
    AND (search_text='' OR concat_ws(' ',k.key_number,k.label,k.area) ILIKE '%'||search_text||'%') ORDER BY k.key_number LIMIT 100)x),'[]'::jsonb),
   'people',coalesce((SELECT jsonb_agg(jsonb_build_object('email',s.email,'name',coalesce(nullif(s.full_name,''),s.email),'role',s.role) ORDER BY s.full_name) FROM public.staff_access s WHERE s.is_active AND s.role IN('admin','backoffice','advisor')),'[]'::jsonb),
   'onboardings',coalesce((SELECT jsonb_agg(x ORDER BY x.person_name) FROM (SELECT id,person_name,person_email,title FROM private.la_workflow_cases_v91 WHERE kind='onboarding' AND lifecycle<>'closed' ORDER BY person_name LIMIT 500)x),'[]'::jsonb));
 ELSIF p_action='history' THEN
  RETURN coalesce((SELECT jsonb_agg(x ORDER BY x.created_at DESC) FROM (SELECT a.*,count(*) OVER() AS total_count FROM private.la_team_key_assignments_v96 a WHERE a.key_id=(p_data->>'key_id')::uuid ORDER BY a.created_at DESC LIMIT 50 OFFSET offset_value)x),'[]'::jsonb);
 ELSIF p_action='save' THEN
  kid:=(p_data->>'id')::uuid;SELECT * INTO key_row FROM private.la_team_keys_v96 WHERE id=kid FOR UPDATE;
  IF FOUND AND key_row.revision<>coalesce((p_data->>'revision')::integer,-1) THEN RAISE EXCEPTION USING ERRCODE='40001',MESSAGE='Der Schlüssel wurde geändert. Bitte aktualisieren.';END IF;
  IF char_length(trim(coalesce(p_data->>'key_number',''))) NOT BETWEEN 1 AND 80 OR coalesce(p_data->>'kind','') NOT IN('key','transponder')
   OR coalesce(p_data->>'state','active') NOT IN('active','lost','blocked','retired') OR char_length(coalesce(p_data->>'label',''))>200 OR char_length(coalesce(p_data->>'area',''))>200 OR char_length(coalesce(p_data->>'note',''))>1000
   THEN RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Bitte Nummer, Art und gültige Angaben eintragen.';END IF;
  IF key_row.id IS NOT NULL AND EXISTS(SELECT 1 FROM private.la_team_key_assignments_v96 WHERE key_id=kid)
   AND (key_row.key_number IS DISTINCT FROM trim(p_data->>'key_number') OR key_row.kind IS DISTINCT FROM p_data->>'kind') THEN RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Nach der ersten Ausgabe bleiben Nummer und Art zur Nachvollziehbarkeit unverändert.';END IF;
  INSERT INTO private.la_team_keys_v96(id,key_number,kind,label,area,state,note,created_by,updated_by)
  VALUES(kid,trim(p_data->>'key_number'),p_data->>'kind',trim(coalesce(p_data->>'label','')),trim(coalesce(p_data->>'area','')),coalesce(p_data->>'state','active'),trim(coalesce(p_data->>'note','')),actor,actor)
  ON CONFLICT(id) DO UPDATE SET key_number=excluded.key_number,kind=excluded.kind,label=excluded.label,area=excluded.area,state=excluded.state,note=excluded.note,revision=private.la_team_keys_v96.revision+1,updated_by=actor,updated_at=now();
 ELSIF p_action='issue' THEN
  kid:=(p_data->>'key_id')::uuid;aid:=(p_data->>'id')::uuid;day_value:=coalesce(nullif(p_data->>'issued_on','')::date,today);
  IF cid IS NOT NULL THEN
   IF c.lifecycle='closed' THEN RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Die Onboardingakte ist beendet. Bitte vor der Ausgabe wieder öffnen.';END IF;
   recipient_name_value:=c.person_name;recipient_email_value:=lower(c.person_email);
  ELSE
   SELECT coalesce(nullif(s.full_name,''),s.email),lower(s.email) INTO recipient_name_value,recipient_email_value FROM public.staff_access s WHERE lower(s.email)=lower(trim(p_data->>'recipient_email')) AND s.is_active AND s.role IN('admin','backoffice','advisor');
   IF NOT FOUND THEN RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Bitte ein aktives Teammitglied oder eine Onboardingakte wählen.';END IF;
   SELECT count(*) INTO matches FROM private.la_workflow_cases_v91 w WHERE w.kind='onboarding' AND w.lifecycle<>'closed' AND lower(w.person_email)=recipient_email_value;
   IF matches>1 THEN RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Mehrere aktive Onboardingakten gefunden. Bitte die passende Onboardingakte direkt wählen.';END IF;
   IF matches=1 THEN SELECT w.id INTO cid FROM private.la_workflow_cases_v91 w WHERE w.kind='onboarding' AND w.lifecycle<>'closed' AND lower(w.person_email)=recipient_email_value;SELECT * INTO c FROM private.la_workflow_cases_v91 WHERE id=cid FOR UPDATE;IF c.lifecycle='closed' THEN RAISE EXCEPTION USING ERRCODE='40001',MESSAGE='Die Onboardingakte wurde zwischenzeitlich beendet. Bitte aktualisieren.';END IF;END IF;
  END IF;
  SELECT * INTO key_row FROM private.la_team_keys_v96 WHERE id=kid FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Dieser Schlüssel ist nicht verfügbar.';END IF;
  SELECT * INTO assignment FROM private.la_team_key_assignments_v96 WHERE id=aid;
  IF FOUND THEN
   IF assignment.issued_by=actor AND assignment.key_id=kid AND (cid IS NULL OR assignment.case_id=cid) AND assignment.issued_on=day_value AND assignment.issue_note=trim(coalesce(p_data->>'note','')) AND (cid IS NOT NULL OR lower(assignment.recipient_email)=lower(trim(coalesce(p_data->>'recipient_email','')))) THEN RETURN jsonb_build_object('saved',true);END IF;
   RAISE EXCEPTION USING ERRCODE='40001',MESSAGE='Diese Ausgabekennung wird bereits verwendet.';
  END IF;
  IF EXISTS(SELECT 1 FROM private.la_hq_items_v97 h WHERE h.key_id=kid AND h.archived_at IS NOT NULL) OR key_row.state<>'active' OR key_row.revision<>coalesce((p_data->>'revision')::integer,-1) OR EXISTS(SELECT 1 FROM private.la_team_key_assignments_v96 WHERE key_id=kid AND returned_at IS NULL) THEN RAISE EXCEPTION USING ERRCODE='40001',MESSAGE='Der Schlüssel ist nicht mehr verfügbar. Bitte aktualisieren.';END IF;
  IF day_value>today OR day_value<coalesce((SELECT max(returned_on) FROM private.la_team_key_assignments_v96 WHERE key_id=kid),day_value) OR char_length(coalesce(p_data->>'note',''))>1000 THEN RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Bitte ein tatsächliches Ausgabedatum und eine kurze Notiz verwenden.';END IF;
  SELECT p.id INTO person_id FROM public.profiles p WHERE lower(p.email)=recipient_email_value AND p.role IN('admin','backoffice','advisor') AND p.is_active AND p.archived_at IS NULL LIMIT 1;
  INSERT INTO private.la_team_key_assignments_v96(id,key_id,case_id,recipient_user_id,recipient_name,recipient_email,issued_on,issued_by,issued_by_name,issue_note)
  VALUES(aid,kid,cid,person_id,recipient_name_value,coalesce(recipient_email_value,''),day_value,actor,actor_label,trim(coalesce(p_data->>'note','')));
  IF cid IS NOT NULL THEN DELETE FROM private.la_team_key_exemptions_v96 WHERE case_id=cid;PERFORM private.la_wf_event_v91(cid,'Schlüssel / Transponder ausgegeben',jsonb_build_object('assignment_id',aid));END IF;
 ELSIF p_action='return' THEN
  aid:=(p_data->>'id')::uuid;SELECT * INTO assignment FROM private.la_team_key_assignments_v96 WHERE id=aid FOR UPDATE;
  IF NOT FOUND OR assignment.revision<>coalesce((p_data->>'revision')::integer,-1) OR assignment.returned_at IS NOT NULL THEN RAISE EXCEPTION USING ERRCODE='40001',MESSAGE='Die Ausgabe wurde geändert oder bereits zurückgenommen. Bitte aktualisieren.';END IF;
  day_value:=coalesce(nullif(p_data->>'returned_on','')::date,today);
  IF day_value<assignment.issued_on OR day_value>today OR char_length(coalesce(p_data->>'note',''))>1000 THEN RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Das Rückgabedatum muss zwischen Ausgabe und heute liegen.';END IF;
  UPDATE private.la_team_key_assignments_v96 SET returned_on=day_value,returned_at=now(),returned_by=actor,returned_by_name=actor_label,return_note=trim(coalesce(p_data->>'note','')),revision=revision+1 WHERE id=aid;
  IF assignment.case_id IS NOT NULL THEN PERFORM private.la_wf_event_v91(assignment.case_id,'Schlüssel / Transponder zurückgegeben',jsonb_build_object('assignment_id',aid));END IF;
 ELSIF p_action='exemption' THEN
  IF cid IS NULL OR char_length(trim(coalesce(p_data->>'reason',''))) NOT BETWEEN 3 AND 1000 THEN RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Bitte begründen, warum kein Schlüssel erforderlich ist.';END IF;
  IF EXISTS(SELECT 1 FROM private.la_team_key_assignments_v96 WHERE case_id=cid AND returned_at IS NULL) THEN RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Es ist bereits ein Schlüssel ausgegeben. Bitte zuerst die Rückgabe klären.';END IF;
  INSERT INTO private.la_team_key_exemptions_v96(case_id,reason,updated_by) VALUES(cid,trim(p_data->>'reason'),actor)
  ON CONFLICT(case_id) DO UPDATE SET reason=excluded.reason,updated_by=actor,updated_at=now();
  PERFORM private.la_wf_event_v91(cid,'Schlüsselübergabe nicht erforderlich',jsonb_build_object('reason',trim(p_data->>'reason')));
 ELSIF p_action='reopen' THEN
  IF cid IS NULL THEN RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Bitte eine Onboardingakte wählen.';END IF;
  DELETE FROM private.la_team_key_exemptions_v96 WHERE case_id=cid;
 ELSE RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Unbekannte Aktion der Schlüsselverwaltung.';END IF;
 RETURN jsonb_build_object('saved',true);
EXCEPTION WHEN unique_violation THEN RAISE EXCEPTION USING ERRCODE='23505',MESSAGE='Diese Nummer ist bereits vergeben oder der Schlüssel wurde inzwischen ausgegeben.';
END;$$;

CREATE OR REPLACE FUNCTION private.la_headquarter_v97(p_action text,p_data jsonb DEFAULT '{}') RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE actor uuid:=auth.uid();cid uuid;pid uuid;iid uuid;branch uuid[];c private.la_hq_categories_v97%rowtype;other private.la_hq_categories_v97%rowtype;item private.la_hq_items_v97%rowtype;
 linked private.la_team_keys_v96%rowtype;key_kind_value text;key_state_value text;key_label_value text;ids uuid[];pos integer;rank_value integer;row_data jsonb;mapping jsonb:='{}';v_name text;v_link text;v_extra jsonb;result jsonb;
 search_value text:=left(trim(coalesce(p_data->>'search','')),160);scope_value text:=coalesce(p_data->>'scope','all');archive_value text:=coalesce(p_data->>'archive','active');
 offset_value integer:=greatest(0,coalesce((p_data->>'offset')::integer,0));limit_value integer:=CASE WHEN p_action='export' THEN 10001 ELSE 100 END;
BEGIN
 IF actor IS NULL OR NOT EXISTS(SELECT 1 FROM public.profiles p JOIN public.staff_access s ON lower(s.email)=lower(p.email) AND s.role=p.role AND s.is_active
  WHERE p.id=actor AND p.is_active AND p.archived_at IS NULL AND p.role IN('admin','backoffice')) THEN RAISE EXCEPTION USING ERRCODE='42501',MESSAGE='Head Quarter ist nur für Admin und Backoffice freigegeben.';END IF;
 IF jsonb_typeof(p_data) IS DISTINCT FROM 'object' OR octet_length(p_data::text)>180000 THEN RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Ungültige Angaben für Head Quarter.';END IF;
 IF p_action='bootstrap' THEN
  RETURN jsonb_build_object('categories',coalesce((SELECT jsonb_agg(to_jsonb(x) ORDER BY x.sort_order,lower(x.name),x.id) FROM
   (SELECT c0.*,(SELECT count(*) FROM private.la_hq_items_v97 i WHERE i.category_id=c0.id AND i.archived_at IS NULL) AS direct_count FROM private.la_hq_categories_v97 c0)x),'[]'::jsonb),
   'people',coalesce((SELECT jsonb_agg(jsonb_build_object('name',coalesce(nullif(s.full_name,''),s.email),'email',s.email) ORDER BY s.full_name) FROM public.staff_access s WHERE s.is_active),'[]'::jsonb));
 ELSIF p_action IN('list','export') THEN
  IF scope_value NOT IN('all','category','unassigned') OR archive_value NOT IN('active','archived','all') THEN RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Ungültiger Bestandsfilter.';END IF;
  IF scope_value='category' THEN
   cid:=nullif(p_data->>'category_id','')::uuid;
   IF NOT EXISTS(SELECT 1 FROM private.la_hq_categories_v97 WHERE id=cid) THEN RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Dieser Bereich ist nicht mehr vorhanden. Bitte aktualisieren.';END IF;
   branch:=CASE WHEN coalesce((p_data->>'include_children')::boolean,true) THEN private.la_hq_descendants_v97(cid) ELSE ARRAY[cid] END;
  END IF;
  SELECT coalesce(jsonb_agg(x ORDER BY lower(x.name),x.id),'[]'::jsonb) INTO result FROM
   (SELECT i.*,(SELECT k.kind FROM private.la_team_keys_v96 k WHERE k.id=i.key_id) AS key_kind,(SELECT k.state FROM private.la_team_keys_v96 k WHERE k.id=i.key_id) AS key_state,(SELECT k.area FROM private.la_team_keys_v96 k WHERE k.id=i.key_id) AS key_area,EXISTS(SELECT 1 FROM private.la_team_key_assignments_v96 a WHERE a.key_id=i.key_id) AS key_has_history,count(*) OVER() AS total_count,
    count(*) FILTER(WHERE i.min_quantity IS NOT NULL AND i.quantity<i.min_quantity) OVER() AS low_count,
    count(*) FILTER(WHERE i.next_check IS NOT NULL AND i.next_check<=(now() AT TIME ZONE 'Europe/Berlin')::date) OVER() AS due_count
    FROM private.la_hq_items_v97 i WHERE (scope_value='all' OR (scope_value='category' AND i.category_id=ANY(branch)) OR (scope_value='unassigned' AND i.category_id IS NULL))
    AND (archive_value='all' OR (archive_value='active' AND i.archived_at IS NULL) OR (archive_value='archived' AND i.archived_at IS NOT NULL))
    AND (search_value='' OR concat_ws(' ',i.name,i.inventory_no,i.serial_no,i.location,i.assigned_to,i.manufacturer,i.model,i.notes,i.extra_fields::text) ILIKE '%'||search_value||'%')
    AND (coalesce(p_data->>'status','')='' OR i.status=p_data->>'status')
    ORDER BY lower(i.name),i.id LIMIT limit_value OFFSET CASE WHEN p_action='export' THEN 0 ELSE offset_value END)x;
  IF p_action='export' AND coalesce((result->0->>'total_count')::integer,0)>10000 THEN RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Bitte den Export auf höchstens 10.000 Einträge eingrenzen.';END IF;
  RETURN jsonb_build_object('rows',result);
 END IF;
 -- Serialize structural and inventory writes; stale editors must still supply their revision.
 PERFORM pg_advisory_xact_lock(hashtext('loewenass_hq_keys_v98'));
 PERFORM pg_advisory_xact_lock(hashtext('loewenass_headquarter_v97'));
 IF p_action='starter' THEN
  IF EXISTS(SELECT 1 FROM private.la_hq_categories_v97) THEN RETURN jsonb_build_object('saved',true,'already_initialized',true);END IF;
  FOR row_data IN SELECT value FROM jsonb_array_elements('[
   {"key":"material","name":"Materialraum / Lager"},{"key":"consumables","parent":"material","name":"Verbrauchsmaterial"},{"key":"advertising","parent":"material","name":"Werbematerial & Drucksachen"},{"key":"events","parent":"material","name":"Schulungs- & Veranstaltungsmaterial"},{"key":"spares","parent":"material","name":"Ersatzteile & Zubehör"},
   {"key":"it","name":"IT & Technik"},{"key":"computers","parent":"it","name":"Rechner & mobile Geräte"},{"key":"screens","parent":"it","name":"Monitore & Zubehör"},{"key":"network","parent":"it","name":"Netzwerk & Infrastruktur"},{"key":"software","parent":"it","name":"Software & Lizenzen"},{"key":"backup","parent":"it","name":"Datensicherung & Wartung"},
   {"key":"office","name":"Büro & Einrichtung"},{"key":"furniture","parent":"office","name":"Möbel & Arbeitsplätze"},{"key":"meeting","parent":"office","name":"Besprechungsräume"},{"key":"kitchen","parent":"office","name":"Küche & Versorgung"},
   {"key":"organisation","name":"Organisation & Standorte"},{"key":"rooms","parent":"organisation","name":"Räume & Standorte"},{"key":"services","parent":"organisation","name":"Verträge & Dienstleister"},{"key":"maintenance","parent":"organisation","name":"Prüfungen & Wartung"},{"key":"templates","parent":"organisation","name":"Vorlagen & Handbücher"},
   {"key":"keys","name":"Zutritt & Schlüssel","link_url":"/crm?page=team-keys"}
  ]'::jsonb) LOOP
   cid:=gen_random_uuid();pid:=nullif(mapping->>(row_data->>'parent'),'')::uuid;
   SELECT coalesce(max(sort_order),0)+10 INTO rank_value FROM private.la_hq_categories_v97 WHERE parent_id IS NOT DISTINCT FROM pid;
   INSERT INTO private.la_hq_categories_v97(id,parent_id,name,link_url,sort_order,created_by,updated_by) VALUES(cid,pid,row_data->>'name',coalesce(row_data->>'link_url',''),rank_value,actor,actor);
   mapping:=mapping||jsonb_build_object(row_data->>'key',cid);
  END LOOP;
  RETURN jsonb_build_object('saved',true);
 ELSIF p_action IN('category_save','category_move','category_order','category_dissolve') THEN
  cid:=(p_data->>'id')::uuid;SELECT * INTO c FROM private.la_hq_categories_v97 WHERE id=cid FOR UPDATE;
  IF c.id IS NOT NULL AND c.revision<>coalesce((p_data->>'revision')::integer,-1) THEN RAISE EXCEPTION USING ERRCODE='40001',MESSAGE='Der Bereich wurde zwischenzeitlich geändert. Bitte aktualisieren.';END IF;
  IF c.id IS NULL AND p_action<>'category_save' THEN RAISE EXCEPTION USING ERRCODE='40001',MESSAGE='Dieser Bereich ist nicht mehr vorhanden.';END IF;
  pid:=nullif(p_data->>'parent_id','')::uuid;
  IF p_action='category_order' THEN
   SELECT array_agg(id ORDER BY sort_order,lower(name),id) INTO ids FROM private.la_hq_categories_v97 WHERE parent_id IS NOT DISTINCT FROM c.parent_id;
   pos:=array_position(ids,cid)+CASE WHEN p_data->>'direction'='up' THEN -1 WHEN p_data->>'direction'='down' THEN 1 ELSE 0 END;
   IF ids[pos] IS NOT NULL AND ids[pos]<>cid THEN
    SELECT * INTO other FROM private.la_hq_categories_v97 WHERE id=ids[pos];
    UPDATE private.la_hq_categories_v97 SET sort_order=other.sort_order,revision=revision+1,updated_by=actor,updated_at=now() WHERE id=cid;
    UPDATE private.la_hq_categories_v97 SET sort_order=c.sort_order,revision=revision+1,updated_by=actor,updated_at=now() WHERE id=other.id;
   END IF;
   RETURN jsonb_build_object('saved',true,'id',cid);
  END IF;
  IF pid IS NOT NULL AND NOT EXISTS(SELECT 1 FROM private.la_hq_categories_v97 WHERE id=pid) THEN RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Bitte einen vorhandenen übergeordneten Bereich wählen.';END IF;
  IF pid=cid OR pid=ANY(private.la_hq_descendants_v97(cid)) THEN RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Ein Bereich kann nicht in sich selbst oder einen eigenen Unterpunkt verschoben werden.';END IF;
  SELECT coalesce(max(sort_order),0)+10 INTO rank_value FROM private.la_hq_categories_v97 WHERE parent_id IS NOT DISTINCT FROM pid;
  IF p_action='category_dissolve' THEN
   FOR other IN SELECT * FROM private.la_hq_categories_v97 WHERE parent_id=cid ORDER BY sort_order,id LOOP
    UPDATE private.la_hq_categories_v97 SET parent_id=pid,sort_order=rank_value,revision=revision+1,updated_by=actor,updated_at=now() WHERE id=other.id;rank_value:=rank_value+10;
   END LOOP;
   UPDATE private.la_hq_items_v97 SET category_id=pid,revision=revision+1,updated_by=actor,updated_at=now() WHERE category_id=cid;
   DELETE FROM private.la_hq_categories_v97 WHERE id=cid;
   RETURN jsonb_build_object('saved',true,'id',pid,'dissolved',true);
  ELSIF p_action='category_move' THEN
   UPDATE private.la_hq_categories_v97 SET parent_id=pid,sort_order=rank_value,revision=revision+1,updated_by=actor,updated_at=now() WHERE id=cid;
  ELSE
   v_name:=trim(coalesce(p_data->>'name',''));v_link:=trim(coalesce(p_data->>'link_url',''));
   IF char_length(v_name) NOT BETWEEN 1 AND 160 OR char_length(coalesce(p_data->>'description',''))>2000 OR char_length(v_link)>2000 OR (v_link<>'' AND v_link !~ '^https://[^[:space:]]+$' AND v_link !~ '^/[A-Za-z0-9]') THEN RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Bitte Bereichsname und einen gültigen HTTPS- oder internen Link angeben.';END IF;
   INSERT INTO private.la_hq_categories_v97(id,parent_id,name,description,link_url,sort_order,created_by,updated_by) VALUES(cid,pid,v_name,coalesce(p_data->>'description',''),v_link,rank_value,actor,actor)
   ON CONFLICT(id) DO UPDATE SET parent_id=excluded.parent_id,name=excluded.name,description=excluded.description,link_url=excluded.link_url,sort_order=CASE WHEN private.la_hq_categories_v97.parent_id IS DISTINCT FROM excluded.parent_id THEN excluded.sort_order ELSE private.la_hq_categories_v97.sort_order END,revision=private.la_hq_categories_v97.revision+1,updated_by=actor,updated_at=now();
  END IF;
  RETURN jsonb_build_object('saved',true,'id',cid);
 ELSIF p_action IN('item_save','item_archive','item_restore','item_move') THEN
  iid:=(p_data->>'id')::uuid;SELECT * INTO item FROM private.la_hq_items_v97 WHERE id=iid FOR UPDATE;
  IF item.id IS NOT NULL AND item.revision<>coalesce((p_data->>'revision')::integer,-1) THEN RAISE EXCEPTION USING ERRCODE='40001',MESSAGE='Der Inventareintrag wurde zwischenzeitlich geändert. Bitte aktualisieren.';END IF;
  IF item.id IS NULL AND p_action<>'item_save' THEN RAISE EXCEPTION USING ERRCODE='40001',MESSAGE='Dieser Inventareintrag ist nicht mehr vorhanden.';END IF;
  IF p_action='item_archive' AND item.key_id IS NOT NULL AND EXISTS(SELECT 1 FROM private.la_team_key_assignments_v96 WHERE key_id=item.key_id AND returned_at IS NULL) THEN RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Ein ausgegebener Schlüssel kann erst nach der Rückgabe archiviert werden.';END IF;
  IF p_action IN('item_archive','item_restore') THEN
   UPDATE private.la_hq_items_v97 SET archived_at=CASE WHEN p_action='item_archive' THEN now() END,revision=revision+1,updated_by=actor,updated_at=now() WHERE id=iid;
  ELSE
   cid:=nullif(p_data->>'category_id','')::uuid;
   IF cid IS NOT NULL AND NOT EXISTS(SELECT 1 FROM private.la_hq_categories_v97 WHERE id=cid) THEN RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Bitte einen vorhandenen Bereich wählen.';END IF;
   IF p_action='item_move' THEN
    UPDATE private.la_hq_items_v97 SET category_id=cid,revision=revision+1,updated_by=actor,updated_at=now() WHERE id=iid;
   ELSE
    v_name:=trim(coalesce(p_data->>'name',''));v_link:=trim(coalesce(p_data->>'link_url',''));v_extra:=coalesce(p_data->'extra_fields','{}');
    IF char_length(v_name) NOT BETWEEN 1 AND 160 OR char_length(coalesce(p_data->>'inventory_no',''))>80 OR char_length(coalesce(p_data->>'unit',''))>30 OR trim(coalesce(p_data->>'unit',''))='' OR char_length(coalesce(p_data->>'status',''))>80 OR trim(coalesce(p_data->>'status',''))='' OR char_length(coalesce(p_data->>'notes',''))>4000
     OR char_length(coalesce(p_data->>'location',''))>200 OR char_length(coalesce(p_data->>'assigned_to',''))>200 OR char_length(coalesce(p_data->>'manufacturer',''))>160 OR char_length(coalesce(p_data->>'model',''))>160 OR char_length(coalesce(p_data->>'serial_no',''))>160
     OR char_length(v_link)>2000 OR (v_link<>'' AND v_link !~ '^https://[^[:space:]]+$' AND v_link !~ '^/[A-Za-z0-9]') OR jsonb_typeof(v_extra) IS DISTINCT FROM 'object'
     THEN RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Bitte gültige Inventarangaben und einen HTTPS- oder internen Link verwenden.';END IF;
    IF (SELECT count(*) FROM jsonb_each(v_extra))>50 OR EXISTS(SELECT 1 FROM jsonb_each(v_extra) e WHERE char_length(trim(e.key)) NOT BETWEEN 1 AND 80 OR jsonb_typeof(e.value)<>'string' OR char_length(e.value#>>'{}')>2000) THEN RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Eigene Felder benötigen eine Bezeichnung und einen kurzen Textwert.';END IF;
    key_kind_value:=coalesce(nullif(p_data->>'key_kind',''),CASE WHEN item.key_id IS NOT NULL THEN (SELECT kind FROM private.la_team_keys_v96 WHERE id=item.key_id) ELSE 'inventory' END);
    IF key_kind_value NOT IN('inventory','key','transponder') OR (item.key_id IS NOT NULL AND key_kind_value='inventory') THEN RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Ein verknüpfter Schlüssel bleibt Teil der Schlüsselverwaltung.';END IF;
    IF key_kind_value IN('key','transponder') THEN
     IF coalesce((p_data->>'quantity')::numeric,1)<>1 THEN RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Jeden Schlüssel oder Transponder mit eigener Nummer und Menge 1 erfassen.';END IF;
     IF item.archived_at IS NOT NULL AND item.key_id IS NULL THEN RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Den Inventareintrag vor der Verknüpfung wiederherstellen.';END IF;
     SELECT * INTO linked FROM private.la_team_keys_v96 WHERE id=coalesce(item.key_id,iid);
     key_state_value:=coalesce(nullif(p_data->>'key_state',''),linked.state,'active');
     key_label_value:=CASE WHEN item.key_id IS NOT NULL AND v_name=item.name THEN linked.label ELSE v_name END;
     IF linked.id IS NOT NULL OR NOT EXISTS(SELECT 1 FROM private.la_team_keys_v96 WHERE lower(trim(key_number))=lower(trim(p_data->>'inventory_no'))) THEN
      IF linked.id IS NULL OR (linked.key_number,linked.kind,linked.label,linked.area,linked.state) IS DISTINCT FROM (trim(p_data->>'inventory_no'),key_kind_value,key_label_value,coalesce(p_data->>'key_area',linked.area,''),key_state_value) THEN
       PERFORM private.la_team_keys_v96('save',jsonb_build_object('id',coalesce(item.key_id,iid),'revision',linked.revision,'key_number',p_data->>'inventory_no','kind',key_kind_value,'label',key_label_value,'area',coalesce(p_data->>'key_area',linked.area,''),'state',key_state_value,'note',coalesce(linked.note,'')));
      END IF;
     ELSE RAISE EXCEPTION USING ERRCODE='23505',MESSAGE='Diese Schlüsselnummer besteht bereits. Bitte den verknüpften Eintrag in Head Quarter bearbeiten.';END IF;
    END IF;
    INSERT INTO private.la_hq_items_v97(id,category_id,name,inventory_no,quantity,unit,status,location,assigned_to,manufacturer,model,serial_no,purchased_on,purchase_value_cents,min_quantity,next_check,notes,link_url,extra_fields,created_by,updated_by)
    VALUES(iid,cid,v_name,trim(coalesce(p_data->>'inventory_no','')),coalesce((p_data->>'quantity')::numeric,1),trim(p_data->>'unit'),trim(p_data->>'status'),coalesce(p_data->>'location',''),coalesce(p_data->>'assigned_to',''),coalesce(p_data->>'manufacturer',''),coalesce(p_data->>'model',''),coalesce(p_data->>'serial_no',''),nullif(p_data->>'purchased_on','')::date,nullif(p_data->>'purchase_value_cents','')::bigint,nullif(p_data->>'min_quantity','')::numeric,nullif(p_data->>'next_check','')::date,coalesce(p_data->>'notes',''),v_link,v_extra,actor,actor)
    ON CONFLICT(id) DO UPDATE SET category_id=excluded.category_id,name=excluded.name,inventory_no=excluded.inventory_no,quantity=excluded.quantity,unit=excluded.unit,status=excluded.status,location=excluded.location,assigned_to=excluded.assigned_to,manufacturer=excluded.manufacturer,model=excluded.model,serial_no=excluded.serial_no,purchased_on=excluded.purchased_on,purchase_value_cents=excluded.purchase_value_cents,min_quantity=excluded.min_quantity,next_check=excluded.next_check,notes=excluded.notes,link_url=excluded.link_url,extra_fields=excluded.extra_fields,revision=private.la_hq_items_v97.revision+1,updated_by=actor,updated_at=now();
   END IF;
  END IF;
  RETURN jsonb_build_object('saved',true,'id',iid);
 END IF;
 RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Unbekannte Aktion für Head Quarter.';
EXCEPTION WHEN unique_violation THEN RAISE EXCEPTION USING ERRCODE='23505',MESSAGE='Der Bereichsname auf dieser Ebene oder die Inventarnummer ist bereits vergeben. Bitte prüfen.';
 WHEN check_violation OR numeric_value_out_of_range THEN RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Bitte gültige positive Mengen, Werte und vollständige Angaben eintragen.';
END;$$;


-- Existing physical stock is projected without creating new physical keys.
ALTER TABLE private.la_hq_items_v97 DISABLE TRIGGER la_business_audit_v95;
DO $$DECLARE k record;BEGIN FOR k IN SELECT id FROM private.la_team_keys_v96 LOOP PERFORM private.la_hq_key_refresh_v98(k.id);END LOOP;END;$$;
ALTER TABLE private.la_hq_items_v97 ENABLE TRIGGER la_business_audit_v95;
NOTIFY pgrst,'reload schema';
