-- Automatic detection opens a review, never a confirmed nonconformity or human approval.
ALTER TABLE private.la_qm_actions_v100
 ADD COLUMN deadline_detected_at timestamptz,
 ADD COLUMN deadline_occurrences jsonb NOT NULL DEFAULT '[]' CHECK(jsonb_typeof(deadline_occurrences)='array'),
 ADD COLUMN deadline_review_result text NOT NULL DEFAULT '' CHECK(deadline_review_result IN('','missed','not_missed')),
 ADD COLUMN deadline_customer_effects text NOT NULL DEFAULT '' CHECK(length(deadline_customer_effects)<=2000);
-- Automated creation is honestly attributed to the system, without a fabricated human creator.
ALTER TABLE private.la_qm_actions_v100 ALTER COLUMN created_by DROP NOT NULL,ALTER COLUMN updated_by DROP NOT NULL,
 ADD CONSTRAINT la_qm_action_creator_v142 CHECK(deadline_detected_at IS NOT NULL OR (created_by IS NOT NULL AND updated_by IS NOT NULL));
CREATE UNIQUE INDEX la_deadline_one_open_review_v142 ON private.la_qm_actions_v100(case_id)
 WHERE deadline_detected_at IS NOT NULL AND status NOT IN('closed','na');

CREATE FUNCTION private.la_deadline_review_capture_v142(d private.la_case_deadlines_v141) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE c private.la_workflow_cases_v91%rowtype;a private.la_qm_actions_v100%rowtype;owner public.profiles%rowtype;occurrence jsonb;existing uuid;
BEGIN
 IF d.status<>'open' OR d.due_at>clock_timestamp() THEN RETURN NULL;END IF;
 SELECT * INTO c FROM private.la_workflow_cases_v91 WHERE id=d.case_id FOR UPDATE;
 IF c.id IS NULL OR c.kind<>'customer' OR c.lifecycle='closed' OR (c.customer_id IS NOT NULL AND NOT EXISTS(SELECT 1 FROM public.profiles p WHERE p.id=c.customer_id AND p.is_active AND p.archived_at IS NULL)) THEN RETURN NULL;END IF;
 SELECT q.id INTO existing FROM private.la_qm_actions_v100 q WHERE q.case_id=d.case_id AND q.deadline_detected_at IS NOT NULL AND EXISTS(SELECT 1 FROM jsonb_array_elements(q.deadline_occurrences)o WHERE (o->>'due_at')::timestamptz=d.due_at) ORDER BY q.created_at DESC LIMIT 1;
 IF existing IS NOT NULL THEN RETURN existing;END IF;
 occurrence:=jsonb_build_array(jsonb_build_object('due_at',d.due_at,'source',d.source,'deadline_revision',d.revision,'detected_at',clock_timestamp()));
 SELECT * INTO a FROM private.la_qm_actions_v100 WHERE case_id=d.case_id AND deadline_detected_at IS NOT NULL AND status NOT IN('closed','na') FOR UPDATE;
 IF a.id IS NOT NULL THEN
  UPDATE private.la_qm_actions_v100 SET deadline_occurrences=deadline_occurrences||occurrence,deadline_review_result='',status=CASE WHEN status='verification' THEN 'working' ELSE status END,checked_on=NULL,checked_by=NULL,revision=revision+1,updated_by=NULL,updated_at=clock_timestamp() WHERE id=a.id;RETURN a.id;
 END IF;
 SELECT p.* INTO owner FROM public.profiles p JOIN public.staff_access s ON lower(s.email)=lower(p.email) AND s.role=p.role AND s.is_active
 WHERE p.is_active AND p.archived_at IS NULL AND p.role IN('admin','backoffice') ORDER BY (p.role='admin') DESC,p.id LIMIT 1;
 IF owner.id IS NULL THEN RAISE EXCEPTION 'Automatischer Fristcheck benötigt eine aktive Geschäftsführung oder ein aktives Backoffice.';END IF;
 INSERT INTO private.la_qm_actions_v100(title,kind,description,reference,case_id,responsible_email,status,due_on,success_criterion,deadline_detected_at,deadline_occurrences,created_by,updated_by)
 VALUES('Fristüberschreitung klären','control','Automatisch erkannt: Die erfasste tatsächliche Frist war überschritten und noch offen. Anhand der Originalunterlagen prüfen, ob sie tatsächlich versäumt oder nur verspätet dokumentiert wurde. Kundenfolgen bewerten und erforderliche Maßnahmen festhalten. Dieser Eintrag bestätigt noch keine Abweichung.','Kundenvorgang WF-'||left(c.id::text,8),c.id,lower(owner.email),'open',(clock_timestamp() AT TIME ZONE 'Europe/Berlin')::date,'Fristeinhaltung anhand der Originalnachweise geklärt; Kundenfolgen bewertet und erforderliche Maßnahmen nachvollziehbar geprüft.',clock_timestamp(),occurrence,NULL,NULL) RETURNING id INTO existing;
 RETURN existing;
END;$$;
REVOKE ALL ON FUNCTION private.la_deadline_review_capture_v142(private.la_case_deadlines_v141) FROM PUBLIC,anon,authenticated,service_role;

CREATE FUNCTION private.la_deadline_quality_trigger_v142() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
 IF TG_OP='UPDATE' THEN PERFORM private.la_deadline_review_capture_v142(OLD);END IF;
 PERFORM private.la_deadline_review_capture_v142(NEW);RETURN NEW;
END;$$;
REVOKE ALL ON FUNCTION private.la_deadline_quality_trigger_v142() FROM PUBLIC,anon,authenticated,service_role;
CREATE TRIGGER la_deadline_quality_v142 BEFORE INSERT OR UPDATE ON private.la_case_deadlines_v141 FOR EACH ROW EXECUTE FUNCTION private.la_deadline_quality_trigger_v142();

CREATE FUNCTION private.la_deadline_quality_scan_v142() RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE cid uuid;d private.la_case_deadlines_v141%rowtype;n integer:=0;
BEGIN
 FOR cid IN SELECT c.id FROM private.la_workflow_cases_v91 c JOIN private.la_case_deadlines_v141 d0 ON d0.case_id=c.id
 WHERE c.kind='customer' AND c.lifecycle<>'closed' AND d0.status='open' AND d0.due_at<=clock_timestamp()
 AND (c.customer_id IS NULL OR EXISTS(SELECT 1 FROM public.profiles p WHERE p.id=c.customer_id AND p.is_active AND p.archived_at IS NULL))
 AND NOT EXISTS(SELECT 1 FROM private.la_qm_actions_v100 a WHERE a.case_id=c.id AND a.deadline_detected_at IS NOT NULL AND EXISTS(SELECT 1 FROM jsonb_array_elements(a.deadline_occurrences)o WHERE (o->>'due_at')::timestamptz=d0.due_at))
 ORDER BY d0.due_at,c.id LIMIT 200 FOR UPDATE OF c SKIP LOCKED LOOP
  SELECT * INTO d FROM private.la_case_deadlines_v141 WHERE case_id=cid FOR UPDATE;
  IF private.la_deadline_review_capture_v142(d) IS NOT NULL THEN n:=n+1;END IF;
 END LOOP;RETURN n;
END;$$;
REVOKE ALL ON FUNCTION private.la_deadline_quality_scan_v142() FROM PUBLIC,anon,authenticated,service_role;

CREATE FUNCTION private.la_deadline_action_validate_v142(data jsonb) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE a private.la_qm_actions_v100%rowtype;role_name text:=private.la_management_role_v100();result text;
BEGIN
 SELECT * INTO a FROM private.la_qm_actions_v100 WHERE id=nullif(data->>'id','')::uuid;
 IF a.id IS NULL OR a.deadline_detected_at IS NULL THEN RETURN;END IF;
 IF role_name NOT IN('admin','backoffice') OR role_name IS NULL OR NOT private.la_crm_session_open_v132() OR NOT private.la_wf_access_v91(a.case_id) THEN RAISE EXCEPTION USING ERRCODE='42501',MESSAGE='Automatische Fristchecks bearbeiten Admin und Backoffice.';END IF;
 -- Use the same case-before-action lock order as automatic detection.
 PERFORM 1 FROM private.la_workflow_cases_v91 WHERE id=a.case_id FOR UPDATE;
 IF nullif(data->>'case_id','')::uuid IS DISTINCT FROM a.case_id THEN RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Der ursprüngliche Vorgangsbezug des Fristchecks bleibt erhalten.';END IF;
 IF NOT EXISTS(SELECT 1 FROM public.profiles p JOIN public.staff_access s ON lower(s.email)=lower(p.email) AND s.role=p.role AND s.is_active WHERE lower(p.email)=lower(data->>'responsible_email') AND p.is_active AND p.archived_at IS NULL AND p.role IN('admin','backoffice')) THEN RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Die Verantwortung für den Fristcheck bleibt bei Geschäftsführung oder Backoffice.';END IF;
 result:=coalesce(data->>'deadline_review_result',a.deadline_review_result);
 IF result NOT IN('','missed','not_missed') OR length(coalesce(data->>'deadline_customer_effects',a.deadline_customer_effects))>2000 THEN RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Gültiges Prüfergebnis und eine Bewertung der Kundenfolgen angeben.';END IF;
 IF data->>'status'='na' THEN RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Den Fristcheck mit Prüfergebnis und Nachweis über Prüfung abgeschlossen beenden.';END IF;
END;$$;
REVOKE ALL ON FUNCTION private.la_deadline_action_validate_v142(jsonb) FROM PUBLIC,anon,authenticated,service_role;

CREATE FUNCTION private.la_deadline_action_guard_v142() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
 IF TG_OP='UPDATE' AND OLD.deadline_detected_at IS NOT NULL AND (NEW.deadline_detected_at IS DISTINCT FROM OLD.deadline_detected_at OR NEW.case_id IS DISTINCT FROM OLD.case_id OR NOT NEW.deadline_occurrences @> OLD.deadline_occurrences) THEN RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Ursprung und erkannte Fristen des Qualitätschecks bleiben als Nachweis erhalten.';END IF;
 IF NEW.deadline_detected_at IS NOT NULL THEN
  IF NEW.case_id IS NULL OR jsonb_array_length(NEW.deadline_occurrences)=0 OR NEW.status='na' THEN RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Ein automatischer Fristcheck benötigt Ursprung und einen dokumentierten Abschluss.';END IF;
  IF NEW.status='closed' AND (NEW.deadline_review_result='' OR length(trim(NEW.deadline_customer_effects))<5 OR length(trim(NEW.effect_evidence))<5 OR NEW.checked_on IS NULL OR NEW.checked_on>(now() AT TIME ZONE 'Europe/Berlin')::date OR (NEW.deadline_review_result='missed' AND (length(trim(NEW.cause))<5 OR length(trim(NEW.correction))<5))) THEN RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Den Fristcheck erst mit Prüfergebnis, Kundenfolgen, Prüfdatum und Nachweis abschließen; bei tatsächlichem Versäumnis zusätzlich Ursache und Maßnahmen dokumentieren.';END IF;
 END IF;RETURN NEW;
END;$$;
REVOKE ALL ON FUNCTION private.la_deadline_action_guard_v142() FROM PUBLIC,anon,authenticated,service_role;
CREATE TRIGGER la_deadline_action_guard_v142 BEFORE INSERT OR UPDATE ON private.la_qm_actions_v100 FOR EACH ROW EXECUTE FUNCTION private.la_deadline_action_guard_v142();

DO $patch$
DECLARE src text;anchor text;
BEGIN
 SELECT pg_get_functiondef('private.la_management_v100(text,jsonb)'::regprocedure) INTO src;
 anchor:=' IF p_action=''action_save'' THEN';IF strpos(src,anchor)=0 THEN RAISE EXCEPTION 'Unexpected action-save implementation';END IF;
 src:=replace(src,anchor,anchor||E'\n  PERFORM private.la_deadline_action_validate_v142(p_data);');
 anchor:='checked_by=excluded.checked_by,reason=excluded.reason,revision=';IF strpos(src,anchor)=0 THEN RAISE EXCEPTION 'Unexpected action-upsert implementation';END IF;
 src:=replace(src,anchor,'checked_by=excluded.checked_by,reason=excluded.reason,deadline_review_result=CASE WHEN private.la_qm_actions_v100.deadline_detected_at IS NOT NULL THEN coalesce(p_data->>''deadline_review_result'',private.la_qm_actions_v100.deadline_review_result) ELSE private.la_qm_actions_v100.deadline_review_result END,deadline_customer_effects=CASE WHEN private.la_qm_actions_v100.deadline_detected_at IS NOT NULL THEN coalesce(p_data->>''deadline_customer_effects'',private.la_qm_actions_v100.deadline_customer_effects) ELSE private.la_qm_actions_v100.deadline_customer_effects END,revision=');
 anchor:='ORDER BY a0.due_on NULLS FIRST,a0.created_at DESC LIMIT 100';IF strpos(src,anchor)=0 THEN RAISE EXCEPTION 'Unexpected action-list implementation';END IF;
 src:=replace(src,anchor,'AND (p_data->>''deadline_only'' IS DISTINCT FROM ''true'' OR a0.deadline_detected_at IS NOT NULL) AND (p_data->>''open_only'' IS DISTINCT FROM ''true'' OR a0.status NOT IN(''closed'',''na'')) '||anchor);EXECUTE src;
 SELECT pg_get_functiondef('private.la_case_deadline_v141(text,jsonb)'::regprocedure) INTO src;
 anchor:='''internal_due_at'',c.due_at)';IF strpos(src,anchor)=0 THEN RAISE EXCEPTION 'Unexpected actual-deadline implementation';END IF;
 src:=replace(src,anchor,'''internal_due_at'',c.due_at,''quality_check'',CASE WHEN private.la_management_role_v100() IN(''admin'',''backoffice'') THEN (SELECT jsonb_build_object(''id'',a.id,''status'',a.status,''title'',a.title) FROM private.la_qm_actions_v100 a WHERE a.case_id=cid AND a.deadline_detected_at IS NOT NULL ORDER BY (a.status NOT IN(''closed'',''na'')) DESC,a.created_at DESC LIMIT 1) END)');EXECUTE src;
END;$patch$;

ALTER FUNCTION private.la_team_workdesk_v132(jsonb) RENAME TO la_team_workdesk_base_v142;
REVOKE ALL ON FUNCTION private.la_team_workdesk_base_v142(jsonb) FROM PUBLIC,anon,authenticated,service_role;
CREATE FUNCTION private.la_team_workdesk_v132(p_data jsonb) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE base jsonb;items jsonb;r record;extra integer:=0;scope text;actor_email text;role_name text:=private.la_management_role_v100();item jsonb;
BEGIN
 base:=private.la_team_workdesk_base_v142(p_data);items:=base->'items';scope:=base->>'scope';SELECT lower(email) INTO actor_email FROM public.profiles WHERE id=auth.uid();
 IF role_name NOT IN('admin','backoffice') THEN RETURN base;END IF;
 FOR r IN SELECT a.*,c.person_name,c.person_key FROM private.la_qm_actions_v100 a JOIN private.la_workflow_cases_v91 c ON c.id=a.case_id WHERE a.deadline_detected_at IS NOT NULL AND a.status NOT IN('closed','na') AND private.la_wf_access_v91(a.case_id) LOOP
  SELECT coalesce(jsonb_agg(CASE WHEN x->>'source'='action' AND x->>'id'=r.id::text THEN x||jsonb_build_object('deadline_quality',true,'can_represent',false,'can_manage_representation',false) ELSE x END),'[]') INTO items FROM jsonb_array_elements(items)x;
  IF lower(r.responsible_email) IS DISTINCT FROM actor_email THEN
   extra:=extra+1;
   IF scope='own' AND NOT EXISTS(SELECT 1 FROM jsonb_array_elements(items)x WHERE x->>'source'='action' AND x->>'id'=r.id::text) THEN
    item:=jsonb_build_object('source','action','id',r.id,'kind','quality','case_id',r.case_id,'person_key',r.person_key,'person_name',r.person_name,'title',r.title,'next_action','Fristeinhaltung anhand der Nachweise klären, Kundenfolgen und notwendige Maßnahmen bewerten','responsible_email',r.responsible_email,'responsible_name',(SELECT coalesce(nullif(full_name,''),email) FROM public.profiles WHERE lower(email)=lower(r.responsible_email) LIMIT 1),'due_at',((r.due_on+1)::timestamp AT TIME ZONE 'Europe/Berlin')-interval '1 minute','status',r.status,'phase',NULL,'iso_point',r.iso_point,'deadline_quality',true,'can_represent',false,'can_manage_representation',false);
    items:=items||jsonb_build_array(item);
   END IF;
  END IF;
 END LOOP;RETURN base||jsonb_build_object('items',items,'own_count',(base->>'own_count')::integer+extra);
END;$$;
REVOKE ALL ON FUNCTION private.la_team_workdesk_v132(jsonb) FROM PUBLIC,anon,authenticated,service_role;
DO $refresh$ BEGIN EXECUTE pg_get_functiondef('private.la_management_v100(text,jsonb)'::regprocedure);END;$refresh$;

-- No scan is executed as part of DDL: actual business detection runs independently every minute.
SELECT cron.schedule('loewenass-deadline-quality-v142','* * * * *','select private.la_deadline_quality_scan_v142()');
NOTIFY pgrst,'reload schema';
