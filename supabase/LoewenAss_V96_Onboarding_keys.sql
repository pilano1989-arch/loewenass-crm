-- Effective template overlay: no existing checklists or completion states are rewritten.
-- Unsuccessful contact is a documented outcome; do not attest unperformed qualification checks.
CREATE OR REPLACE FUNCTION private.la_workflow_v91(p_action text,p_data jsonb DEFAULT '{}') RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE
 actor uuid:=(SELECT auth.uid());actor_role text:=private.la_wf_role_v91();actor_email text;
 c private.la_workflow_cases_v91%rowtype; settings private.la_workflow_settings_v91%rowtype;
 rating private.la_workflow_ratings_v91%rowtype;task private.la_workflow_quality_v91%rowtype;f private.la_workflow_files_v91%rowtype;
 cid uuid;newid uuid;stepid text;payload jsonb;definition jsonb;previous jsonb;checks jsonb;item jsonb;arr jsonb;result jsonb;
 i integer;j integer;v_status text;outcome text;reason text;v_email text;newscore numeric;oldscore numeric;proof uuid;
BEGIN
 IF actor IS NULL OR actor_role IS NULL THEN RAISE EXCEPTION USING ERRCODE='42501',MESSAGE='Kein Zugriff auf interne Prozesse.';END IF;
 IF p_data IS NULL OR jsonb_typeof(p_data)<>'object' OR octet_length(p_data::text)>80000 THEN RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Ungültige Prozessdaten.';END IF;
 SELECT lower(p.email) INTO actor_email FROM public.profiles p WHERE p.id=actor;
 SELECT * INTO settings FROM private.la_workflow_settings_v91 WHERE id=true;
 settings.templates:=jsonb_set(settings.templates,'{onboarding}',private.la_key_template_v96(settings.templates->'onboarding'));
 IF p_action='bootstrap' THEN
  RETURN jsonb_build_object('settings',to_jsonb(settings),'owners',coalesce((SELECT jsonb_agg(jsonb_build_object('email',s.email,'name',coalesce(nullif(s.full_name,''),s.email),'role',s.role) ORDER BY s.full_name) FROM public.staff_access s WHERE s.is_active AND (actor_role IN('admin','backoffice') OR lower(s.email)=actor_email)),'[]'::jsonb),'role',actor_role,'materials',coalesce((SELECT jsonb_agg(f0) FROM private.la_workflow_files_v91 f0 WHERE f0.case_id IS NULL AND (f0.confirmed OR f0.created_by=actor OR actor_role='admin')),'[]'::jsonb));
 ELSIF p_action='summaries' THEN
  IF actor_role NOT IN('admin','backoffice') OR jsonb_typeof(p_data->'customer_ids') IS DISTINCT FROM 'array' OR jsonb_array_length(p_data->'customer_ids')>1000 THEN RAISE EXCEPTION USING ERRCODE='42501',MESSAGE='Kein Zugriff auf diese Kundenübersicht.';END IF;
  RETURN coalesce((SELECT jsonb_object_agg(x.customer_id,x.data) FROM (SELECT DISTINCT ON(c0.customer_id) c0.customer_id,jsonb_build_object('count',count(*) OVER(PARTITION BY c0.customer_id),'phase',private.la_wf_phase_v91(c0.kind,c0.steps,c0.template),'next_action',c0.next_action,'due_at',c0.due_at) AS data FROM private.la_workflow_cases_v91 c0 WHERE c0.kind='customer' AND private.la_wf_access_v91(c0.id) AND c0.customer_id::text IN(SELECT jsonb_array_elements_text(p_data->'customer_ids')) ORDER BY c0.customer_id,(c0.lifecycle='active') DESC,c0.updated_at DESC)x),'{}'::jsonb);
 ELSIF p_action='customers' THEN
  IF actor_role NOT IN('admin','backoffice') THEN RAISE EXCEPTION USING ERRCODE='42501',MESSAGE='Kundenzuordnung ist nur für Admin und Backoffice möglich.';END IF;
  RETURN coalesce((SELECT jsonb_agg(x) FROM (SELECT p.id,p.full_name,p.email,p.phone FROM public.profiles p WHERE p.role='customer' AND p.is_active AND p.archived_at IS NULL AND (coalesce(p_data->>'search','')='' OR concat_ws(' ',p.full_name,p.email) ILIKE '%'||left(p_data->>'search',160)||'%') ORDER BY p.full_name LIMIT 50)x),'[]'::jsonb);
 ELSIF p_action='settings_save' THEN
  IF actor_role<>'admin' THEN RAISE EXCEPTION USING ERRCODE='42501',MESSAGE='Nur Admins dürfen Prozessvorlagen und Links ändern.';END IF;
  IF settings.revision<>coalesce((p_data->>'revision')::integer,-1) THEN RAISE EXCEPTION USING ERRCODE='40001',MESSAGE='Die Einstellungen wurden zwischenzeitlich geändert. Bitte aktualisieren.';END IF;
  IF coalesce(p_data->>'calendly_url','') !~ '^https://([a-zA-Z0-9-]+\.)?calendly\.com/[A-Za-z0-9/_?=&%#.+-]*$' OR (coalesce(p_data->>'provenexpert_url','')<>'' AND p_data->>'provenexpert_url' !~ '^https://([a-zA-Z0-9-]+\.)?provenexpert\.com/[A-Za-z0-9/_?=&%#.+-]*$') THEN RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Bitte gültige HTTPS-Links von Calendly und ProvenExpert verwenden.';END IF;
  payload:=p_data->'templates';
  payload:=jsonb_set(payload,'{onboarding}',private.la_key_template_v96(payload->'onboarding'));
  FOREACH v_status IN ARRAY ARRAY['customer','onboarding'] LOOP
   IF jsonb_typeof(payload->v_status->'steps') IS DISTINCT FROM 'array' OR jsonb_array_length(payload->v_status->'steps')<>8 THEN RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Jede Prozessvorlage benötigt ihre acht festgelegten Module.';END IF;
   FOR i IN 0..7 LOOP
    item:=payload->v_status->'steps'->i;
    IF item->>'id' IS DISTINCT FROM settings.templates->v_status->'steps'->i->>'id' OR char_length(trim(coalesce(item->>'title',''))) NOT BETWEEN 1 AND 100 OR char_length(coalesce(item->>'description',''))>1000 OR jsonb_typeof(item->'checks') IS DISTINCT FROM 'array' OR jsonb_array_length(item->'checks') NOT BETWEEN 1 AND (CASE WHEN v_status='onboarding' AND item->>'id'='day1' THEN 26 ELSE 25 END) THEN RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Bitte gültige Modultitel und 1 bis 25 Checkpunkte verwenden.';END IF;
    FOR definition IN SELECT value FROM jsonb_array_elements(item->'checks') LOOP
     IF (coalesce(definition->>'id','') !~ '^c[0-9]{1,3}$' AND NOT(v_status='onboarding' AND item->>'id'='day1' AND definition->>'id'='key_handover')) OR char_length(trim(coalesce(definition->>'label',''))) NOT BETWEEN 1 AND 200 THEN RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Ein Checkpunkt ist ungültig.';END IF;
    END LOOP;
    IF (SELECT count(DISTINCT value->>'id') FROM jsonb_array_elements(item->'checks'))<>jsonb_array_length(item->'checks') THEN RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Doppelte Checkpunkte sind nicht zulässig.';END IF;
   END LOOP;
   payload:=jsonb_set(payload,ARRAY[v_status,'version'],to_jsonb(settings.revision+1));
  END LOOP;
  UPDATE private.la_workflow_settings_v91 SET revision=revision+1,calendly_url=p_data->>'calendly_url',provenexpert_url=p_data->>'provenexpert_url',templates=payload,updated_at=now() WHERE id;
  PERFORM private.la_v35_write_event('betrieb','workflow_event','CRM-Prozessvorlagen und Links geändert',actor,null,'workflow_settings',null,'{}',jsonb_build_object('revision',settings.revision+1)::text);
  RETURN jsonb_build_object('saved',true);
 ELSIF p_action='list' THEN
  RETURN jsonb_build_object('rows',coalesce((SELECT jsonb_agg(x ORDER BY x.updated_at DESC,x.id) FROM (SELECT c0.*,count(*) OVER() AS total_count FROM private.la_workflow_cases_v91 c0 WHERE private.la_wf_access_v91(c0.id)
   AND c0.kind=coalesce(p_data->>'kind','customer') AND (coalesce(p_data->>'customer_id','')='' OR c0.customer_id=(p_data->>'customer_id')::uuid)
   AND (coalesce(p_data->>'search','')='' OR concat_ws(' ',c0.person_name,c0.person_email,c0.title,c0.phone,c0.owner_email) ILIKE '%'||left(p_data->>'search',160)||'%')
   AND (coalesce(p_data->>'phase','')='' OR private.la_wf_phase_v91(c0.kind,c0.steps,c0.template)=p_data->>'phase')
   AND (coalesce(p_data->>'owner','')='' OR c0.owner_email=p_data->>'owner')
   AND (coalesce(p_data->>'lifecycle','')='' OR c0.lifecycle=p_data->>'lifecycle')
   AND (coalesce(p_data->>'outcome','')='' OR c0.steps->'qualify'->>'outcome'=p_data->>'outcome')
   AND (coalesce(p_data->>'unreviewed','false')<>'true' OR (c0.steps->'qualify'->>'outcome' IN('no_appointment','reschedule') AND c0.qualification_reviewed_at IS NULL))
   AND (coalesce(p_data->>'overdue','false')<>'true' OR (c0.due_at<now() AND c0.lifecycle<>'closed'))
   ORDER BY c0.updated_at DESC,c0.id LIMIT 50 OFFSET greatest(0,coalesce((p_data->>'offset')::integer,0)))x),'[]'::jsonb));
 ELSIF p_action='create' THEN
  cid:=(p_data->>'id')::uuid;
  SELECT * INTO c FROM private.la_workflow_cases_v91 WHERE id=cid;
  IF FOUND THEN IF c.created_by=actor THEN RETURN jsonb_build_object('id',cid);ELSE RAISE EXCEPTION USING ERRCODE='23505',MESSAGE='Diese Vorgangskennung ist bereits vergeben.';END IF;END IF;
  IF coalesce(p_data->>'kind','') NOT IN('customer','onboarding') OR char_length(trim(coalesce(p_data->>'person_name',''))) NOT BETWEEN 1 AND 160 OR char_length(trim(coalesce(p_data->>'title',''))) NOT BETWEEN 1 AND 160 OR char_length(coalesce(p_data->>'person_email',''))>254 OR char_length(coalesce(p_data->>'phone',''))>80 THEN RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Bitte Name, Vorgangstitel und gültige Kontaktdaten angeben.';END IF;
  v_email:=CASE WHEN actor_role IN('admin','backoffice') THEN lower(coalesce(nullif(p_data->>'owner_email',''),actor_email)) ELSE actor_email END;
  IF NOT EXISTS(SELECT 1 FROM public.staff_access s WHERE lower(s.email)=v_email AND s.is_active) THEN RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Die verantwortliche Person benötigt einen aktiven internen Zugang.';END IF;
  IF nullif(p_data->>'customer_id','') IS NOT NULL AND (actor_role NOT IN('admin','backoffice') OR p_data->>'kind'<>'customer' OR NOT EXISTS(SELECT 1 FROM public.profiles p WHERE p.id=(p_data->>'customer_id')::uuid AND p.role='customer' AND p.is_active AND p.archived_at IS NULL)) THEN RAISE EXCEPTION USING ERRCODE='42501',MESSAGE='Diese Kundenzuordnung ist nicht zulässig.';END IF;
  INSERT INTO private.la_workflow_cases_v91(id,kind,title,person_name,person_email,phone,customer_id,owner_email,template,created_by)
  VALUES(cid,p_data->>'kind',trim(p_data->>'title'),trim(p_data->>'person_name'),lower(trim(coalesce(p_data->>'person_email',''))),trim(coalesce(p_data->>'phone','')),nullif(p_data->>'customer_id','')::uuid,v_email,settings.templates->(p_data->>'kind'),actor);
  PERFORM private.la_wf_event_v91(cid,'Vorgang angelegt',jsonb_build_object('kind',p_data->>'kind'));
  RETURN jsonb_build_object('id',cid);
 ELSIF p_action IN('quality_list','quality_assign','quality_check_save') THEN
  IF actor_role NOT IN('admin','backoffice') THEN RAISE EXCEPTION USING ERRCODE='42501',MESSAGE='QM-Prüfaufträge sind nur für Admin und Backoffice zugänglich.';END IF;
  IF p_action='quality_list' THEN
   RETURN coalesce((SELECT jsonb_agg(x ORDER BY CASE WHEN x.status='closed' THEN 1 ELSE 0 END,x.due_at) FROM (SELECT q.*,c0.person_name,c0.title,r.score,r.feedback,'WF-'||left(q.case_id::text,8)||' · Bewertung' AS reference FROM private.la_workflow_quality_v91 q JOIN private.la_workflow_cases_v91 c0 ON c0.id=q.case_id JOIN private.la_workflow_ratings_v91 r ON r.id=q.rating_id WHERE private.la_wf_access_v91(c0.id) AND (coalesce(p_data->>'status','')='' OR q.status=p_data->>'status') ORDER BY CASE WHEN q.status='closed' THEN 1 ELSE 0 END,q.due_at LIMIT 100 OFFSET greatest(0,coalesce((p_data->>'offset')::integer,0)))x),'[]'::jsonb);
  END IF;
  SELECT * INTO task FROM private.la_workflow_quality_v91 WHERE id=(p_data->>'id')::uuid FOR UPDATE;
  IF NOT FOUND OR NOT private.la_wf_access_v91(task.case_id) THEN RAISE EXCEPTION USING ERRCODE='42501',MESSAGE='Der Prüfauftrag ist nicht verfügbar.';END IF;
  IF task.revision<>coalesce((p_data->>'revision')::integer,-1) THEN RAISE EXCEPTION USING ERRCODE='40001',MESSAGE='Der Prüfauftrag wurde zwischenzeitlich geändert. Bitte aktualisieren.';END IF;
  IF p_action='quality_assign' THEN
   v_email:=lower(p_data->>'responsible_email');IF NOT EXISTS(SELECT 1 FROM public.staff_access s WHERE lower(s.email)=v_email AND s.is_active AND s.role IN('admin','backoffice')) OR nullif(p_data->>'due_at','') IS NULL THEN RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Bitte QM-Verantwortung und Fälligkeit angeben.';END IF;
   UPDATE private.la_workflow_quality_v91 SET responsible_email=v_email,due_at=(p_data->>'due_at')::timestamptz,revision=revision+1,updated_at=now() WHERE id=task.id;
   PERFORM private.la_wf_event_v91(task.case_id,'QM-Prüfauftrag zugewiesen',jsonb_build_object('task_id',task.id,'responsible',v_email,'due_at',p_data->>'due_at'));
  ELSE
   payload:=p_data->'record';
   IF payload->>'reference' IS DISTINCT FROM 'WF-'||left(task.case_id::text,8)||' · Bewertung' OR nullif(payload->>'followUpOf','')::uuid IS DISTINCT FROM task.proof_id THEN RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Bitte den Prüfauftrag mit seinem aktuellen Ausgangsnachweis verwenden.';END IF;
   proof:=private.la_add_quality_check_v90(payload);
   v_status:=CASE WHEN EXISTS(SELECT 1 FROM jsonb_each_text(payload->'criteria') WHERE value='Abweichung') THEN 'followup' ELSE 'closed' END;
   UPDATE private.la_workflow_quality_v91 SET proof_id=proof,status=v_status,revision=revision+1,updated_at=now() WHERE id=task.id;
   PERFORM private.la_wf_event_v91(task.case_id,CASE WHEN v_status='closed' THEN 'QM-Prüfauftrag abgeschlossen' ELSE 'QM-Nachprüfung erforderlich' END,jsonb_build_object('task_id',task.id,'proof_id',proof));
  END IF;
  RETURN jsonb_build_object('saved',true);
 ELSIF p_action='notifications' THEN
  IF actor_role NOT IN('admin','backoffice') THEN RETURN '[]'::jsonb;END IF;
  RETURN coalesce((SELECT jsonb_agg(x) FROM (SELECT n.id,n.task_id,n.created_at,n.seen_at,'Bewertung unter vier Sternen · Qualitätscheck erforderlich' AS title FROM private.la_workflow_notifications_v91 n WHERE n.recipient_id=actor AND private.la_wf_access_v91((SELECT q.case_id FROM private.la_workflow_quality_v91 q WHERE q.id=n.task_id)) ORDER BY n.created_at DESC LIMIT 50)x),'[]'::jsonb);
 ELSIF p_action='notification_seen' THEN
  UPDATE private.la_workflow_notifications_v91 SET seen_at=now() WHERE id=(p_data->>'id')::uuid AND recipient_id=actor;RETURN jsonb_build_object('saved',true);
 ELSIF p_action='file_reserve' AND nullif(p_data->>'case_id','') IS NULL THEN
  IF actor_role<>'admin' THEN RAISE EXCEPTION USING ERRCODE='42501',MESSAGE='Nur Admins hinterlegen allgemeine Modulunterlagen.';END IF;
  IF NOT EXISTS(SELECT 1 FROM jsonb_array_elements(settings.templates->(p_data->>'kind')->'steps') s WHERE s->>'id'=p_data->>'step_id') THEN RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Das Modul ist ungültig.';END IF;
  cid:=NULL;
 ELSIF p_action IN('file_confirm') THEN
  SELECT * INTO f FROM private.la_workflow_files_v91 WHERE id=(p_data->>'id')::uuid;
  IF NOT FOUND OR (f.created_by<>actor AND actor_role NOT IN('admin','backoffice')) OR (f.case_id IS NOT NULL AND NOT private.la_wf_access_v91(f.case_id,true)) OR (f.case_id IS NULL AND actor_role<>'admin') THEN RAISE EXCEPTION USING ERRCODE='42501',MESSAGE='Kein Zugriff auf diesen Upload.';END IF;
  IF NOT EXISTS(SELECT 1 FROM storage.objects o WHERE o.bucket_id='loewenass-workflow-files' AND o.name=f.path AND (o.metadata->>'size')::bigint=f.size AND o.metadata->>'mimetype'='application/pdf') THEN RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Die PDF wurde noch nicht vollständig hochgeladen.';END IF;
  UPDATE private.la_workflow_files_v91 SET confirmed=true WHERE id=f.id;
  IF NOT f.confirmed AND f.case_id IS NOT NULL THEN PERFORM private.la_wf_event_v91(f.case_id,'PDF-Unterlage hinterlegt',jsonb_build_object('file_id',f.id,'step',f.step_id,'title',f.title));END IF;
  RETURN jsonb_build_object('saved',true);
 ELSE
  cid:=coalesce(nullif(p_data->>'case_id',''),nullif(p_data->>'id',''))::uuid;
  SELECT * INTO c FROM private.la_workflow_cases_v91 WHERE id=cid FOR UPDATE;
  IF NOT FOUND OR NOT private.la_wf_access_v91(cid,p_action NOT IN('get','customer_export')) THEN RAISE EXCEPTION USING ERRCODE='42501',MESSAGE='Dieser Vorgang ist für dein Konto nicht verfügbar.';END IF;
  IF c.kind='onboarding' THEN c.template:=private.la_key_template_v96(c.template);END IF;
  IF p_action='get' THEN
   IF c.kind='onboarding' THEN
    c.steps:=jsonb_set(c.steps,'{day1}',coalesce(c.steps->'day1','{}')||jsonb_build_object('checks',coalesce(c.steps->'day1'->'checks','{}')||jsonb_build_object('key_handover',private.la_key_resolved_v96(cid))));
   END IF;
   RETURN jsonb_build_object('key_task',CASE WHEN c.kind='onboarding' THEN private.la_key_task_v96(cid)||jsonb_build_object('can_manage',actor_role IN('admin','backoffice')) END,'case',to_jsonb(c)||jsonb_build_object('can_edit',private.la_wf_access_v91(cid,true),'can_approve',actor_role IN('admin','backoffice') OR (c.owner_email=actor_email AND c.person_email<>actor_email),'can_rate',actor_role='admin'),
    'rating',(SELECT to_jsonb(r) FROM private.la_workflow_ratings_v91 r WHERE r.case_id=cid),
    'files',coalesce((SELECT jsonb_agg(f0 ORDER BY f0.created_at DESC) FROM private.la_workflow_files_v91 f0 WHERE (f0.confirmed OR f0.created_by=actor OR actor_role IN('admin','backoffice')) AND (f0.case_id=cid OR (f0.case_id IS NULL AND f0.kind=c.kind))),'[]'::jsonb),
    'events',coalesce((SELECT jsonb_agg(e ORDER BY e.id DESC) FROM (SELECT e0.id,e0.event_label,e0.actor_name,e0.occurred_at,e0.details FROM private.la_workflow_events_v91 e0 WHERE e0.case_id=cid ORDER BY e0.id DESC LIMIT 100)e),'[]'::jsonb));
  END IF;
  IF p_action='rating_save' AND (actor_role<>'admin' OR c.kind<>'customer' OR c.case_type<>'consultation') THEN RAISE EXCEPTION USING ERRCODE='42501',MESSAGE='Nur Admins erfassen eingegangene Kundenbewertungen.';END IF;
  IF p_action='file_reserve' THEN NULL;
  ELSE
   IF c.revision<>coalesce((p_data->>'revision')::integer,-1) THEN RAISE EXCEPTION USING ERRCODE='40001',MESSAGE='Der Vorgang wurde zwischenzeitlich geändert. Bitte aktualisieren, damit keine Änderungen überschrieben werden.';END IF;
   IF p_action='case_save' THEN
    payload:=p_data->'case';v_email:=CASE WHEN actor_role IN('admin','backoffice') THEN lower(payload->>'owner_email') ELSE c.owner_email END;
    IF char_length(trim(coalesce(payload->>'title',''))) NOT BETWEEN 1 AND 160 OR char_length(trim(coalesce(payload->>'person_name',''))) NOT BETWEEN 1 AND 160 OR char_length(coalesce(payload->>'person_email',''))>254 OR char_length(coalesce(payload->>'phone',''))>80 OR char_length(coalesce(payload->>'next_action',''))>500 OR coalesce(payload->>'lifecycle','') NOT IN('active','paused','closed') OR NOT EXISTS(SELECT 1 FROM public.staff_access s WHERE lower(s.email)=v_email AND s.is_active) THEN RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Bitte gültige Kontakt-, Zuständigkeits- und Vorgangsdaten angeben.';END IF;
    IF c.lifecycle<>payload->>'lifecycle' AND trim(coalesce(p_data->>'reason',''))='' THEN RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Bitte den Grund für die Änderung des Vorgangsstatus dokumentieren.';END IF;
    IF c.customer_id IS DISTINCT FROM nullif(payload->>'customer_id','')::uuid THEN
     IF actor_role NOT IN('admin','backoffice') OR c.kind<>'customer' OR (nullif(payload->>'customer_id','') IS NOT NULL AND NOT EXISTS(SELECT 1 FROM public.profiles p WHERE p.id=nullif(payload->>'customer_id','')::uuid AND p.role='customer' AND p.is_active AND p.archived_at IS NULL)) THEN RAISE EXCEPTION USING ERRCODE='42501',MESSAGE='Diese Kundenzuordnung ist nicht zulässig.';END IF;
    END IF;
    IF c.kind='onboarding' AND lower(c.person_email) IS DISTINCT FROM lower(trim(coalesce(payload->>'person_email',''))) AND EXISTS(SELECT 1 FROM private.la_team_key_assignments_v96 WHERE case_id=cid AND returned_at IS NULL) THEN RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Für diese Onboardingakte ist ein Schlüssel ausgegeben. Bitte vor einer Änderung der Empfänger-E-Mail die Rückgabe klären.';END IF;
    UPDATE private.la_workflow_cases_v91 SET title=trim(payload->>'title'),person_name=trim(payload->>'person_name'),person_email=lower(trim(coalesce(payload->>'person_email',''))),phone=trim(coalesce(payload->>'phone','')),owner_email=v_email,customer_id=nullif(payload->>'customer_id','')::uuid,next_action=coalesce(payload->>'next_action',''),due_at=nullif(payload->>'due_at','')::timestamptz,lifecycle=payload->>'lifecycle',revision=revision+1,updated_at=now() WHERE id=cid;
    PERFORM private.la_wf_event_v91(cid,'Vorgang aktualisiert',jsonb_build_object('reason',left(coalesce(p_data->>'reason',''),500),'owner',v_email,'lifecycle',payload->>'lifecycle','next_action',payload->>'next_action','due_at',payload->>'due_at'));
   ELSIF p_action='qualification_review' THEN
    IF actor_role NOT IN('admin','backoffice') OR c.kind<>'customer' OR c.steps->'qualify'->>'outcome' NOT IN('no_appointment','reschedule') OR char_length(trim(coalesce(p_data->>'note',''))) NOT BETWEEN 1 AND 1000 THEN RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Bitte ein prüfbares Kontaktergebnis und eine Kontrollnotiz angeben.';END IF;
    UPDATE private.la_workflow_cases_v91 SET qualification_reviewed_at=now(),qualification_reviewed_by=actor,qualification_review_note=p_data->>'note',revision=revision+1,updated_at=now() WHERE id=cid;
    PERFORM private.la_wf_event_v91(cid,'Kontaktergebnis kontrolliert',jsonb_build_object('note',p_data->>'note'));
   ELSIF p_action='step_save' THEN
    stepid:=p_data->>'step_id';payload:=p_data->'step';previous:=coalesce(c.steps->stepid,'{}');
    SELECT value INTO definition FROM jsonb_array_elements(c.template->'steps') WHERE value->>'id'=stepid;
    IF definition IS NULL OR jsonb_typeof(payload) IS DISTINCT FROM 'object' OR char_length(coalesce(payload->>'notes',''))>4000 OR char_length(coalesce(payload->>'reason',''))>1000 OR coalesce(payload->>'status','') NOT IN('open','working','done','na') OR jsonb_typeof(payload->'checks') IS DISTINCT FROM 'object' THEN RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Die Angaben zu diesem Schritt sind ungültig.';END IF;
    v_status:=payload->>'status';checks:='{}';
    IF c.kind='onboarding' AND stepid IN('day1','day5') AND v_status IN('done','na') AND NOT private.la_key_resolved_v96(cid) THEN RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Bitte zuerst die Schlüssel- oder Transponderausgabe dokumentieren oder durch Admin / Backoffice als nicht erforderlich begründen.';END IF;
    FOR item IN SELECT value FROM jsonb_array_elements(definition->'checks') LOOP
     IF item->>'id'='key_handover' AND c.kind='onboarding' THEN
      checks:=checks||jsonb_build_object('key_handover',private.la_key_resolved_v96(cid));
     ELSE
     IF coalesce(payload->'checks'->>(item->>'id'),'false') NOT IN('true','false') THEN RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Ein Checkpunkt hat einen ungültigen Wert.';END IF;
     IF payload ? 'measures' THEN
 IF coalesce(payload->'measures'->(item->>'id')->>'status','open') NOT IN('open','working','waiting','done','na') OR char_length(coalesce(payload->'measures'->(item->>'id')->>'reason',''))>1000 THEN RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Ungültiger Maßnahmenstatus.';END IF;
 IF payload->'measures'->(item->>'id')->>'status'='na' AND trim(coalesce(payload->'measures'->(item->>'id')->>'reason',''))='' THEN RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Bitte nicht erforderliche Maßnahmen kurz begründen.';END IF;
 checks:=checks||jsonb_build_object(item->>'id',coalesce(payload->'measures'->(item->>'id')->>'status','open') IN('done','na'));ELSE checks:=checks||jsonb_build_object(item->>'id',coalesce((payload->'checks'->>(item->>'id'))::boolean,false));END IF;
     END IF;
    END LOOP;
    IF v_status='done' AND NOT(c.kind='customer' AND c.case_type='consultation' AND stepid='qualify' AND coalesce(payload->>'outcome','') IN('no_appointment','reschedule')) AND EXISTS(SELECT 1 FROM jsonb_each_text(checks) WHERE value<>'true') THEN RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Bitte alle Checkpunkte erfüllen oder den Schritt mit Begründung als nicht erforderlich kennzeichnen.';END IF;
    IF v_status='na' AND trim(coalesce(payload->>'reason',''))='' THEN RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Bitte begründen, warum dieser Schritt nicht erforderlich ist.';END IF;
    IF previous->>'status' IN('done','na') AND v_status NOT IN('done','na') AND trim(coalesce(payload->>'reason',''))='' THEN RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Bitte den Grund für das Wiederöffnen dokumentieren.';END IF;
    IF v_status IN('done','na') THEN
     FOR item IN SELECT value FROM jsonb_array_elements(c.template->'steps') LOOP
      EXIT WHEN item->>'id'=stepid;
      IF coalesce(c.steps->(item->>'id')->>'status','open') NOT IN('done','na') THEN RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Bitte zuerst die vorherigen Schritte abschließen.';END IF;
     END LOOP;
    END IF;
    IF c.kind='customer' AND c.case_type='consultation' AND stepid='qualify' THEN
     outcome:=coalesce(payload->>'outcome','');
     IF v_status='na' OR (v_status='done' AND outcome NOT IN('appointment','reschedule','no_appointment')) THEN RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Bitte ein Kontaktergebnis auswählen.';END IF;
     IF v_status='done' AND outcome='appointment' AND nullif(payload->>'appointment_at','') IS NULL THEN RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Bitte den vereinbarten Termin festhalten.';END IF;
     IF v_status='done' AND outcome IN('reschedule','no_appointment') AND (trim(coalesce(payload->>'reason_code',''))='' OR trim(coalesce(payload->>'notes',''))='') THEN RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Ohne Termin sind Grund und Gesprächsnotiz erforderlich.';END IF;
     IF v_status='done' AND outcome='reschedule' AND c.due_at IS NULL THEN RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Bitte zuerst im Vorgang eine Wiedervorlage festlegen.';END IF;
    ELSIF c.kind='customer' AND c.case_type='consultation' AND v_status IN('done','na') AND c.steps->'qualify'->>'outcome' IS DISTINCT FROM 'appointment' THEN RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Ohne vereinbarten Termin bleibt der Vorgang in der Vorqualifizierung.';
    END IF;
    IF c.kind='customer' AND c.case_type='consultation' AND stepid='feedback' AND v_status='done' AND NOT EXISTS(SELECT 1 FROM private.la_workflow_ratings_v91 r WHERE r.case_id=cid) THEN RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Eine eingegangene Bewertung muss zuerst vom Admin erfasst werden. Ohne Rückmeldung kann der Schritt begründet entfallen.';END IF;
    IF c.kind='customer' AND c.case_type='consultation' AND stepid='care' AND v_status='done' AND (c.due_at IS NULL OR trim(c.next_action)='') THEN RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Bitte den nächsten Betreuungsschritt und die Wiedervorlage festlegen.';END IF;
    IF c.kind='onboarding' AND stepid IN('day3','day5') AND v_status IN('done','na') THEN
     IF NOT(actor_role IN('admin','backoffice') OR (c.owner_email=actor_email AND c.person_email<>actor_email)) OR (v_status='done' AND coalesce(payload->>'result','')<>'passed') THEN RAISE EXCEPTION USING ERRCODE='42501',MESSAGE='Die zuständige Führungskraft muss die Praxisprüfung als bestanden bestätigen.';END IF;
    END IF;
    IF char_length(coalesce(payload->>'reason_code',''))>160 OR char_length(coalesce(payload->>'result',''))>40 THEN RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Grund oder Ergebnis ist zu lang.';END IF;
    payload:=jsonb_build_object('status',v_status,'checks',checks,'measures',coalesce(payload->'measures','{}'::jsonb),'notes',coalesce(payload->>'notes',''),'reason',coalesce(payload->>'reason',''),'outcome',left(coalesce(payload->>'outcome',''),40),'reason_code',coalesce(payload->>'reason_code',''),'appointment_at',nullif(payload->>'appointment_at','')::timestamptz,'invited_on',nullif(payload->>'invited_on','')::date,'result',coalesce(payload->>'result',''),'completed_at',CASE WHEN v_status IN('done','na') THEN now() END,'completed_by',CASE WHEN v_status IN('done','na') THEN actor END);
    IF (previous->>'status' IN('done','na') AND v_status NOT IN('done','na')) OR (stepid='qualify' AND previous->>'outcome' IS DISTINCT FROM payload->>'outcome') THEN
     i:=0;
     FOR item IN SELECT value FROM jsonb_array_elements(c.template->'steps') LOOP
      IF item->>'id'=stepid THEN i:=1;CONTINUE;END IF;
      IF i=1 AND c.steps->(item->>'id')->>'status' IN('done','na') THEN c.steps:=jsonb_set(c.steps,ARRAY[item->>'id','status'],'"working"');END IF;
     END LOOP;
    END IF;
    UPDATE private.la_workflow_cases_v91 SET steps=jsonb_set(c.steps,ARRAY[stepid],payload),lifecycle=CASE WHEN kind='customer' AND case_type='consultation' AND stepid='qualify' AND v_status='done' AND outcome='no_appointment' THEN 'closed' WHEN kind='customer' AND case_type='consultation' AND stepid='qualify' AND v_status='done' AND outcome='reschedule' THEN 'paused' WHEN kind='customer' AND case_type='consultation' AND stepid='qualify' AND outcome='appointment' THEN 'active' WHEN case_type='claim' AND stepid='closure' AND v_status='done' THEN 'closed' WHEN case_type='claim' AND lifecycle='closed' AND v_status NOT IN('done','na') THEN 'active' ELSE lifecycle END,qualification_reviewed_at=CASE WHEN stepid='qualify' THEN NULL ELSE qualification_reviewed_at END,revision=revision+1,updated_at=now() WHERE id=cid;
    PERFORM private.la_wf_event_v91(cid,'Prozessschritt gespeichert',jsonb_build_object('step',definition->>'title','status',v_status,'reason',payload->>'reason','outcome',payload->>'outcome','result',payload->>'result'));
   ELSIF p_action='rating_save' THEN
    IF actor_role<>'admin' OR c.kind<>'customer' THEN RAISE EXCEPTION USING ERRCODE='42501',MESSAGE='Nur Admins erfassen eingegangene Kundenbewertungen.';END IF;
    newscore:=(p_data->>'score')::numeric;
    IF newscore IS NULL OR newscore<1 OR newscore>5 OR newscore<>round(newscore,2) OR nullif(p_data->>'rated_on','') IS NULL OR (p_data->>'rated_on')::date>(now() AT TIME ZONE 'Europe/Berlin')::date OR char_length(coalesce(p_data->>'feedback',''))>4000 OR char_length(trim(coalesce(p_data->>'source',''))) NOT BETWEEN 1 AND 500 THEN RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Bitte Sternezahl von 1 bis 5, tatsächliches Datum und Quellenverweis angeben.';END IF;
    SELECT * INTO rating FROM private.la_workflow_ratings_v91 WHERE case_id=cid;oldscore:=rating.score;
    IF rating.id IS NOT NULL AND rating.revision<>coalesce((p_data->>'rating_revision')::integer,-1) THEN RAISE EXCEPTION USING ERRCODE='40001',MESSAGE='Die Bewertung wurde zwischenzeitlich geändert. Bitte aktualisieren.';END IF;
    INSERT INTO private.la_workflow_ratings_v91(case_id,score,rated_on,feedback,source,created_by,updated_by) VALUES(cid,newscore,(p_data->>'rated_on')::date,coalesce(p_data->>'feedback',''),trim(p_data->>'source'),actor,actor)
    ON CONFLICT(case_id) DO UPDATE SET score=excluded.score,rated_on=excluded.rated_on,feedback=excluded.feedback,source=excluded.source,updated_by=actor,revision=private.la_workflow_ratings_v91.revision+1,updated_at=now() RETURNING * INTO rating;
    IF newscore<4 THEN
     INSERT INTO private.la_workflow_quality_v91(case_id,rating_id,responsible_email) VALUES(cid,rating.id,actor_email) ON CONFLICT(rating_id) DO NOTHING RETURNING * INTO task;
     IF task.id IS NULL THEN SELECT * INTO task FROM private.la_workflow_quality_v91 WHERE rating_id=rating.id;END IF;
     IF oldscore>=4 AND task.status='closed' THEN UPDATE private.la_workflow_quality_v91 SET status='open',due_at=now()+interval '1 day',revision=revision+1,updated_at=now() WHERE id=task.id;END IF;
     INSERT INTO private.la_workflow_notifications_v91(recipient_id,task_id) SELECT p.id,task.id FROM public.profiles p WHERE p.is_active AND p.archived_at IS NULL AND p.role IN('admin','backoffice') ON CONFLICT(recipient_id,task_id) DO UPDATE SET seen_at=CASE WHEN oldscore>=4 THEN NULL ELSE private.la_workflow_notifications_v91.seen_at END;
    END IF;
    UPDATE private.la_workflow_cases_v91 SET revision=revision+1,updated_at=now() WHERE id=cid;
    PERFORM private.la_wf_event_v91(cid,'Kundenbewertung erfasst',jsonb_build_object('rating_id',rating.id,'score',newscore,'previous_score',oldscore,'source',rating.source,'quality_check_required',newscore<4));
   ELSE RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Unbekannte Prozessaktion.';
   END IF;
   RETURN jsonb_build_object('saved',true);
  END IF;
 END IF;
 -- Reserved immutable PDF upload; no overwrite is permitted.
 IF p_action='file_reserve' THEN
  IF (p_data->>'size')::bigint NOT BETWEEN 1 AND 10485760 OR char_length(trim(coalesce(p_data->>'title',''))) NOT BETWEEN 1 AND 160 OR char_length(coalesce(p_data->>'filename','')) NOT BETWEEN 5 AND 200 OR lower(right(p_data->>'filename',4))<>'.pdf' THEN RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Bitte eine PDF-Datei bis 10 MB mit Titel auswählen.';END IF;
  IF cid IS NOT NULL AND NOT EXISTS(SELECT 1 FROM jsonb_array_elements(c.template->'steps') s WHERE s->>'id'=p_data->>'step_id') THEN RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Das Modul ist ungültig.';END IF;
  newid:=gen_random_uuid();
  INSERT INTO private.la_workflow_files_v91(id,case_id,kind,step_id,title,filename,path,size,created_by)
  VALUES(newid,cid,CASE WHEN cid IS NULL THEN p_data->>'kind' ELSE c.kind END,p_data->>'step_id',trim(p_data->>'title'),p_data->>'filename',CASE WHEN cid IS NULL THEN 'templates/' ELSE 'cases/'||cid::text||'/' END||newid::text||'.pdf',(p_data->>'size')::bigint,actor) RETURNING * INTO f;
  RETURN to_jsonb(f);
 END IF;
 RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Unbekannte Prozessaktion.';
END;
$$;

