-- Existing closed training evidence is left unchanged. Carry-over stays attached to its original task/files.
ALTER TABLE private.la_onboarding_todos_v117
 ADD COLUMN target_step_id text,
 ADD COLUMN strict_deferred boolean NOT NULL DEFAULT false,
 ADD COLUMN deferral_count integer NOT NULL DEFAULT 0 CHECK(deferral_count BETWEEN 0 AND 100),
 ADD COLUMN deferral_history jsonb NOT NULL DEFAULT '[]' CHECK(jsonb_typeof(deferral_history)='array');

CREATE FUNCTION private.la_onboarding_phases_v140(t jsonb) RETURNS TABLE(step_id text,title text,ord integer,day_no integer,next_id text,next_title text) LANGUAGE sql IMMUTABLE SET search_path='' AS $$
 WITH raw AS(SELECT s,s->>'id' id,s->>'title' name,n::int pos,(s->>'id' ~ '^day[1-9][0-9]*$' OR s->'is_onboarding_day'='true'::jsonb) IS TRUE is_day FROM jsonb_array_elements(coalesce(t->'steps','[]')) WITH ORDINALITY a(s,n)),
 numbered AS(SELECT *,CASE WHEN is_day THEN greatest(count(*) FILTER(WHERE is_day) OVER(ORDER BY pos)::int,CASE WHEN id~'^day[1-9][0-9]?$' THEN substring(id FROM 4)::int ELSE 0 END) ELSE 0 END day_number FROM raw)
 SELECT a.id,a.name,a.pos,a.day_number,b.id,b.name FROM numbered a LEFT JOIN LATERAL(SELECT * FROM numbered b WHERE b.pos>a.pos AND (NOT a.is_day OR b.is_day) ORDER BY b.pos LIMIT 1)b ON true ORDER BY a.pos;
$$;

CREATE FUNCTION private.la_onboarding_tasks_v140(cid uuid,p_template jsonb DEFAULT NULL,p_steps jsonb DEFAULT NULL) RETURNS jsonb LANGUAGE plpgsql STABLE SET search_path='' AS $$
DECLARE c private.la_workflow_cases_v91%rowtype;t jsonb;progress jsonb;first_open text;result jsonb;
BEGIN
 SELECT * INTO c FROM private.la_workflow_cases_v91 WHERE id=cid;
 IF c.id IS NULL OR c.kind<>'onboarding' THEN RETURN '[]';END IF;
 t:=private.la_onboarding_effective_v116(coalesce(p_template,c.template),coalesce(p_steps,c.steps));progress:=coalesce(p_steps,c.steps);
 SELECT s->>'id' INTO first_open FROM jsonb_array_elements(t->'steps') WITH ORDINALITY a(s,n) WHERE coalesce(progress->(s->>'id')->>'status','open') NOT IN('done','na') ORDER BY n LIMIT 1;
 WITH phases AS MATERIALIZED(SELECT * FROM private.la_onboarding_phases_v140(t)),defs AS(
  SELECT s->>'id' source_step,s->>'title' source_title,d definition FROM jsonb_array_elements(t->'steps')s CROSS JOIN LATERAL jsonb_array_elements(coalesce(s->'todos','[]'))d
 ),merged AS(
  SELECT d.source_step,d.source_title,d.definition,q.id,q.status,q.notes,q.due_on,q.revision,q.target_step_id,q.strict_deferred,q.deferral_count,q.deferral_history,false retired
  FROM defs d LEFT JOIN private.la_onboarding_todos_v117 q ON q.case_id=cid AND q.step_id=d.source_step AND q.todo_id=d.definition->>'id'
  WHERE c.lifecycle<>'closed' OR q.id IS NOT NULL
  UNION ALL
  SELECT q.step_id,coalesce((SELECT s->>'title' FROM jsonb_array_elements(coalesce(t->'archived_steps','[]'))s WHERE s->>'id'=q.step_id LIMIT 1),'Früherer Schritt'),jsonb_build_object('id',q.todo_id,'label',q.label_snapshot,'description','Frühere Aufgabe – Ergebnis und Dateien bleiben erhalten.'),q.id,q.status,q.notes,q.due_on,q.revision,q.target_step_id,q.strict_deferred,q.deferral_count,q.deferral_history,true
  FROM private.la_onboarding_todos_v117 q WHERE q.case_id=cid AND NOT EXISTS(SELECT 1 FROM defs d WHERE d.source_step=q.step_id AND d.definition->>'id'=q.todo_id)
 ),resolved AS(
  SELECT m.*,p.ord source_ord,p.day_no source_day,coalesce(m.target_step_id,p.next_id,p.step_id) effective_target,
   (m.id IS NOT NULL OR coalesce(progress->m.source_step->>'status','open') IN('working','done','na') OR m.source_step=first_open) activated,
   (m.id IS NULL AND progress->m.source_step->>'status'='na' AND length(coalesce(progress->m.source_step->>'reason',''))>0) exempt
  FROM merged m LEFT JOIN phases p ON p.step_id=m.source_step
 )
 SELECT coalesce(jsonb_agg(jsonb_build_object('id',r.id,'case_id',cid,'step_id',r.source_step,'todo_id',r.definition->>'id','label_snapshot',r.definition->>'label','definition',r.definition,'source_title',r.source_title,'status',coalesce(r.status,'open'),'notes',coalesce(r.notes,''),'due_on',r.due_on,'revision',coalesce(r.revision,0),'target_step_id',r.effective_target,'target_title',p.title,'target_ord',p.ord,'target_day',coalesce(p.day_no,0),'next_step_id',p.next_id,'next_title',p.next_title,'next_due_on',CASE WHEN nullif(progress->p.next_id->>'appointment_at','') IS NOT NULL THEN ((progress->p.next_id->>'appointment_at')::timestamptz AT TIME ZONE 'Europe/Berlin')::date END,'strict_deferred',coalesce(r.strict_deferred,false),'requires_important',greatest(coalesce(p.day_no,0),coalesce(r.source_day,0))>=3,'deferral_count',coalesce(r.deferral_count,0),'deferral_history',coalesce(r.deferral_history,'[]'),'retired',r.retired,'activated',r.activated,'exempt',r.exempt) ORDER BY coalesce(p.ord,9999),r.source_ord,r.definition->>'id'),'[]') INTO result FROM resolved r LEFT JOIN phases p ON p.step_id=r.effective_target;
 RETURN result;
END;$$;

CREATE FUNCTION private.la_onboarding_board_v140(cid uuid,sid text) RETURNS jsonb LANGUAGE plpgsql STABLE SET search_path='' AS $$
DECLARE c private.la_workflow_cases_v91%rowtype;t jsonb;tasks jsonb;phase record;pending jsonb;incoming jsonb;outgoing jsonb;all_pending jsonb;
BEGIN
 SELECT * INTO c FROM private.la_workflow_cases_v91 WHERE id=cid;t:=private.la_onboarding_effective_v116(c.template,c.steps);tasks:=private.la_onboarding_tasks_v140(cid);
 SELECT * INTO phase FROM private.la_onboarding_phases_v140(t) WHERE step_id=sid;
 SELECT coalesce(jsonb_agg(x),'[]') INTO all_pending FROM jsonb_array_elements(tasks)x WHERE x->>'status'<>'done' AND x->>'exempt'='false' AND c.lifecycle<>'closed';
 SELECT coalesce(jsonb_agg(x||jsonb_build_object('can_defer',x->>'strict_deferred'='false' AND x->>'target_step_id'=sid AND nullif(x->>'next_step_id','') IS NOT NULL AND coalesce(c.steps->(x->>'next_step_id')->>'status','open') NOT IN('done','na'))),'[]') INTO pending FROM jsonb_array_elements(all_pending)x WHERE x->>'activated'='true' AND ((x->>'target_ord')::int<=phase.ord OR x->>'target_ord' IS NULL);
 SELECT coalesce(jsonb_agg(x),'[]') INTO incoming FROM jsonb_array_elements(tasks)x WHERE x->>'exempt'='false' AND (CASE WHEN phase.step_id IS NULL THEN x->>'step_id'=sid ELSE ((x->>'target_ord')::int=phase.ord OR (((x->>'target_ord')::int<phase.ord OR x->>'target_ord' IS NULL) AND x->>'status'<>'done')) AND (x->>'activated'='true' OR x->>'status'='done') END);
 SELECT coalesce(jsonb_agg(x),'[]') INTO outgoing FROM jsonb_array_elements(tasks)x WHERE phase.step_id IS NOT NULL AND x->>'step_id'=sid AND x->>'exempt'='false' AND (x->>'target_ord')::int>phase.ord;
 RETURN jsonb_build_object('phase',to_jsonb(phase),'case_revision',c.revision,'incoming',incoming,'outgoing',outgoing,'pending',pending,'all_pending',all_pending,'historical',c.lifecycle='closed','can_edit',c.lifecycle<>'closed' AND private.la_wf_access_v91(cid,true));
END;$$;
REVOKE ALL ON FUNCTION private.la_onboarding_phases_v140(jsonb),private.la_onboarding_tasks_v140(uuid,jsonb,jsonb),private.la_onboarding_board_v140(uuid,text) FROM PUBLIC,anon,authenticated,service_role;

ALTER FUNCTION private.la_onboarding_builder_v116(text,jsonb) RENAME TO la_onboarding_builder_base_v140;
REVOKE ALL ON FUNCTION private.la_onboarding_builder_base_v140(text,jsonb) FROM PUBLIC,anon,authenticated,service_role;
CREATE FUNCTION private.la_onboarding_builder_v116(p_action text,p_data jsonb DEFAULT '{}') RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE actor uuid:=auth.uid();role_name text:=private.la_wf_role_v91();c private.la_workflow_cases_v91%rowtype;q private.la_onboarding_todos_v117%rowtype;cid uuid;sid text;tid text;item jsonb;chosen jsonb;tasks jsonb;board jsonb;result jsonb;why text;important boolean;next_date date;known_date date;history jsonb;
BEGIN
 IF role_name IS NULL OR NOT private.la_crm_session_open_v132() THEN RAISE EXCEPTION USING ERRCODE='42501',MESSAGE='Die CRM-Sitzung ist gesperrt oder abgelaufen.';END IF;
 IF jsonb_typeof(p_data) IS DISTINCT FROM 'object' OR octet_length(p_data::text)>150000 THEN RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Ungültige Onboarding-Angaben.';END IF;
 IF p_action IN('template_save','case_template_save') AND EXISTS(SELECT 1 FROM jsonb_array_elements(p_data#>'{template,steps}') x WHERE x?'is_onboarding_day' AND jsonb_typeof(x->'is_onboarding_day')<>'boolean') THEN RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Onboarding-Tag muss eine gültige Ja/Nein-Angabe sein.';END IF;
 IF p_action NOT IN('todo_board','todo_save','todo_get','todo_defer') THEN RETURN private.la_onboarding_builder_base_v140(p_action,p_data);END IF;
 cid:=nullif(p_data->>'case_id','')::uuid;sid:=p_data->>'step_id';
 SELECT * INTO c FROM private.la_workflow_cases_v91 WHERE id=cid FOR UPDATE;
 IF c.id IS NULL OR c.kind<>'onboarding' OR NOT coalesce(private.la_wf_access_v91(cid,p_action NOT IN('todo_board','todo_get')),false) THEN RAISE EXCEPTION USING ERRCODE='42501',MESSAGE='Diese Einarbeitungsakte ist nicht verfügbar.';END IF;
 tasks:=private.la_onboarding_tasks_v140(cid);
 IF p_action='todo_board' THEN RETURN private.la_onboarding_board_v140(cid,sid);END IF;
 IF p_action='todo_get' THEN RETURN jsonb_build_object('items',coalesce((SELECT jsonb_agg(x) FROM jsonb_array_elements(tasks)x WHERE x->>'step_id'=sid AND x->>'id' IS NOT NULL),'[]'));END IF;
 IF c.lifecycle='closed' OR c.onboarding_abort IS NOT NULL OR c.onboarding_partner_at IS NOT NULL THEN RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Die abgeschlossene oder abgebrochene Einarbeitung bleibt als Nachweis erhalten.';END IF;
 IF p_action='todo_save' THEN
  tid:=p_data->>'todo_id';SELECT x INTO item FROM jsonb_array_elements(tasks)x WHERE x->>'step_id'=sid AND x->>'todo_id'=tid;
  IF item IS NULL THEN RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Diese Zwischenaufgabe ist nicht vorhanden.';END IF;
  SELECT * INTO q FROM private.la_onboarding_todos_v117 WHERE case_id=cid AND step_id=sid AND todo_id=tid FOR UPDATE;
  IF coalesce(q.revision,0)<>coalesce((p_data->>'revision')::int,-1) THEN RAISE EXCEPTION USING ERRCODE='40001',MESSAGE='Die Zwischenaufgabe wurde geändert. Bitte neu laden.';END IF;
  IF coalesce(p_data->>'status','') NOT IN('open','working','done') OR length(coalesce(p_data->>'notes',''))>4000 THEN RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Gültigen Aufgabenstatus und Notizen bis 4.000 Zeichen angeben.';END IF;
  next_date:=nullif(p_data->>'due_on','')::date;IF next_date IS NOT NULL AND NOT isfinite(next_date) THEN RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Ein gültiges Fälligkeitsdatum angeben.';END IF;
  IF q.strict_deferred AND next_date IS DISTINCT FROM q.due_on THEN RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Nach der begründeten Ausnahme darf die Aufgabe nicht weiter aufgeschoben werden.';END IF;
  IF q.due_on IS NOT NULL AND (next_date IS NULL OR next_date>q.due_on) AND item->>'requires_important'='true' THEN RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Ab Tag 3 eine spätere Fälligkeit nur über die begründete Ausnahme zum nächsten Onboarding-Tag festlegen.';END IF;
  INSERT INTO private.la_onboarding_todos_v117(case_id,step_id,todo_id,label_snapshot,status,notes,due_on,target_step_id,created_by,updated_by)
   VALUES(cid,sid,tid,item->>'label_snapshot',p_data->>'status',coalesce(p_data->>'notes',''),next_date,item->>'target_step_id',actor,actor)
   ON CONFLICT(case_id,step_id,todo_id) DO UPDATE SET status=excluded.status,notes=excluded.notes,due_on=excluded.due_on,revision=la_onboarding_todos_v117.revision+1,updated_by=actor,updated_at=clock_timestamp();
  SELECT x INTO result FROM jsonb_array_elements(private.la_onboarding_tasks_v140(cid))x WHERE x->>'step_id'=sid AND x->>'todo_id'=tid;
  RETURN result;
 END IF;
 IF coalesce((p_data->>'case_revision')::int,-1)<>c.revision THEN RAISE EXCEPTION USING ERRCODE='40001',MESSAGE='Der Onboarding-Ablauf wurde geändert. Bitte neu laden.';END IF;
 IF jsonb_typeof(p_data->'tasks') IS DISTINCT FROM 'array' OR jsonb_array_length(p_data->'tasks') NOT BETWEEN 1 AND 100 OR (SELECT count(DISTINCT (x->>'step_id',x->>'todo_id')) FROM jsonb_array_elements(p_data->'tasks')x)<>jsonb_array_length(p_data->'tasks') THEN RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Eindeutige offene Zwischenaufgaben auswählen.';END IF;
 board:=private.la_onboarding_board_v140(cid,sid);why:=trim(coalesce(p_data->>'reason',''));important:=p_data->'important_reason'='true'::jsonb;
 IF length(why)>2000 THEN RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Die Begründung ist zu lang.';END IF;
 FOR chosen IN SELECT value FROM jsonb_array_elements(p_data->'tasks') LOOP
  SELECT x INTO item FROM jsonb_array_elements(board->'pending')x WHERE x->>'step_id'=chosen->>'step_id' AND x->>'todo_id'=chosen->>'todo_id';
  IF item IS NULL OR item->>'can_defer' IS DISTINCT FROM 'true' THEN RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Diese Aufgabe muss jetzt erledigt werden; ein weiteres Aufschieben oder ein Überspringen des nächsten Tages ist nicht möglich.';END IF;
  IF (item->>'revision')::int<>coalesce((chosen->>'revision')::int,-1) THEN RAISE EXCEPTION USING ERRCODE='40001',MESSAGE='Eine Zwischenaufgabe wurde geändert. Bitte neu laden.';END IF;
  IF item->>'requires_important'='true' AND (important IS DISTINCT FROM true OR length(why)<10) THEN RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Ab Tag 3 einen besonders wichtigen Grund ausdrücklich bestätigen und nachvollziehbar beschreiben.';END IF;
  known_date:=nullif(item->>'next_due_on','')::date;next_date:=coalesce(known_date,nullif(p_data->>'next_on','')::date);
  IF next_date IS NOT NULL AND (NOT isfinite(next_date) OR next_date<(now() AT TIME ZONE 'Europe/Berlin')::date) THEN RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Den tatsächlichen nächsten Onboarding-Termin prüfen; eine Verschiebung in die Vergangenheit ist nicht möglich.';END IF;
  history:=jsonb_build_array(jsonb_build_object('from',item->>'target_step_id','from_title',item->>'target_title','to',item->>'next_step_id','to_title',item->>'next_title','on',next_date,'at',clock_timestamp(),'by',actor,'by_name',(SELECT coalesce(nullif(full_name,''),email) FROM public.profiles WHERE id=actor),'reason',why,'important',item->>'requires_important'='true'));
  INSERT INTO private.la_onboarding_todos_v117(case_id,step_id,todo_id,label_snapshot,status,notes,due_on,target_step_id,strict_deferred,deferral_count,deferral_history,created_by,updated_by)
   VALUES(cid,item->>'step_id',item->>'todo_id',item->>'label_snapshot',item->>'status',item->>'notes',next_date,item->>'next_step_id',item->>'requires_important'='true',1,history,actor,actor)
   ON CONFLICT(case_id,step_id,todo_id) DO UPDATE SET target_step_id=excluded.target_step_id,due_on=excluded.due_on,strict_deferred=la_onboarding_todos_v117.strict_deferred OR excluded.strict_deferred,deferral_count=la_onboarding_todos_v117.deferral_count+1,deferral_history=la_onboarding_todos_v117.deferral_history||excluded.deferral_history,revision=la_onboarding_todos_v117.revision+1,updated_by=actor,updated_at=clock_timestamp();
 END LOOP;
 PERFORM private.la_wf_event_v91(cid,'Offene Zwischenaufgaben zum nächsten Onboarding-Tag verschoben',jsonb_build_object('step_id',sid,'count',jsonb_array_length(p_data->'tasks')));
 RETURN private.la_onboarding_board_v140(cid,sid);
END;$$;
CREATE OR REPLACE FUNCTION public.la_onboarding_builder_v116(p_action text,p_data jsonb DEFAULT '{}') RETURNS jsonb LANGUAGE sql SECURITY INVOKER SET search_path='' AS $$SELECT private.la_onboarding_builder_v116(p_action,p_data);$$;
REVOKE ALL ON FUNCTION private.la_onboarding_builder_v116(text,jsonb) FROM PUBLIC,anon,service_role;
GRANT EXECUTE ON FUNCTION private.la_onboarding_builder_v116(text,jsonb) TO authenticated;

CREATE FUNCTION private.la_onboarding_task_guard_v140() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE c private.la_workflow_cases_v91%rowtype;item jsonb;
BEGIN
 SELECT * INTO c FROM private.la_workflow_cases_v91 WHERE id=NEW.case_id;
 IF c.lifecycle='closed' OR c.onboarding_partner_at IS NOT NULL OR c.onboarding_abort IS NOT NULL THEN RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Die beendete Einarbeitung bleibt als Nachweis erhalten.';END IF;
 IF TG_OP='UPDATE' THEN
  IF OLD.strict_deferred AND (NOT NEW.strict_deferred OR NEW.target_step_id IS DISTINCT FROM OLD.target_step_id OR NEW.due_on IS DISTINCT FROM OLD.due_on) THEN RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Nach der Ausnahme ist kein weiteres Aufschieben erlaubt.';END IF;
  IF NEW.deferral_count<OLD.deferral_count OR jsonb_array_length(NEW.deferral_history)<jsonb_array_length(OLD.deferral_history) THEN RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Verschiebungen bleiben als Nachweis erhalten.';END IF;
  IF OLD.due_on IS NOT NULL AND (NEW.due_on IS NULL OR NEW.due_on>OLD.due_on) AND NEW.deferral_count=OLD.deferral_count THEN
   SELECT x INTO item FROM jsonb_array_elements(private.la_onboarding_tasks_v140(NEW.case_id))x WHERE x->>'step_id'=NEW.step_id AND x->>'todo_id'=NEW.todo_id;
   IF item->>'requires_important'='true' THEN RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Ab Tag 3 ist für eine Verschiebung die begründete Ausnahme erforderlich.';END IF;
  END IF;
 END IF;
 RETURN NEW;
END;$$;
CREATE TRIGGER la_onboarding_task_guard_v140 BEFORE INSERT OR UPDATE ON private.la_onboarding_todos_v117 FOR EACH ROW EXECUTE FUNCTION private.la_onboarding_task_guard_v140();
CREATE FUNCTION private.la_onboarding_materialize_v140(cid uuid,t jsonb,progress jsonb) RETURNS void LANGUAGE plpgsql SET search_path='' AS $$
DECLARE creator uuid;
BEGIN
 SELECT coalesce(auth.uid(),created_by) INTO creator FROM private.la_workflow_cases_v91 WHERE id=cid;
 INSERT INTO private.la_onboarding_todos_v117(case_id,step_id,todo_id,label_snapshot,status,notes,due_on,target_step_id,created_by,updated_by)
 SELECT cid,x->>'step_id',x->>'todo_id',x->>'label_snapshot','open','',nullif(x->>'due_on','')::date,x->>'target_step_id',creator,creator FROM jsonb_array_elements(private.la_onboarding_tasks_v140(cid,t,progress))x WHERE x->>'id' IS NULL AND x->>'activated'='true' AND x->>'exempt'='false' AND coalesce(progress->(x->>'step_id')->>'status','open') IN('working','done')
 ON CONFLICT(case_id,step_id,todo_id) DO NOTHING;
END;$$;
REVOKE ALL ON FUNCTION private.la_onboarding_materialize_v140(uuid,jsonb,jsonb) FROM PUBLIC,anon,authenticated,service_role;
CREATE FUNCTION private.la_onboarding_completion_guard_v140() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE tasks jsonb;phase record;
BEGIN
 IF NEW.kind<>'onboarding' OR NEW.onboarding_abort IS NOT NULL OR (OLD.lifecycle='closed' AND NEW.lifecycle='closed') THEN RETURN NEW;END IF;
 PERFORM private.la_onboarding_materialize_v140(NEW.id,OLD.template,OLD.steps);
 PERFORM private.la_onboarding_materialize_v140(NEW.id,NEW.template,NEW.steps);
 tasks:=private.la_onboarding_tasks_v140(NEW.id,NEW.template,NEW.steps);
 IF NEW.lifecycle='closed' OR (NEW.onboarding_partner_at IS NOT NULL AND OLD.onboarding_partner_at IS NULL) THEN
  IF EXISTS(SELECT 1 FROM jsonb_array_elements(tasks)x WHERE x->>'status'<>'done' AND x->>'exempt'='false') THEN RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Onboarding nicht abschließbar: Zuerst alle offenen Zwischenaufgaben erledigen.';END IF;
 END IF;
 FOR phase IN SELECT * FROM private.la_onboarding_phases_v140(private.la_onboarding_effective_v116(NEW.template,NEW.steps)) LOOP
  IF coalesce(NEW.steps->phase.step_id->>'status','open') IN('done','na') AND coalesce(OLD.steps->phase.step_id->>'status','open') NOT IN('done','na') THEN
   IF EXISTS(SELECT 1 FROM jsonb_array_elements(tasks)x WHERE x->>'status'<>'done' AND x->>'exempt'='false' AND x->>'activated'='true' AND ((x->>'target_ord')::int<=phase.ord OR x->>'target_ord' IS NULL)) THEN RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Offene Zwischenaufgaben dieses Tages zuerst erledigen oder mit der zulässigen Regel zum nächsten Tag verschieben.';END IF;
  END IF;
 END LOOP;
 RETURN NEW;
END;$$;
CREATE TRIGGER la_onboarding_completion_guard_v140 BEFORE UPDATE ON private.la_workflow_cases_v91 FOR EACH ROW EXECUTE FUNCTION private.la_onboarding_completion_guard_v140();
DO $protect$
DECLARE src text;anchor text;
BEGIN
 SELECT pg_get_functiondef('private.la_team_complete_v119(uuid)'::regprocedure) INTO src;
 anchor:=' SELECT partner_profile_id INTO pid';IF strpos(src,anchor)=0 THEN RAISE EXCEPTION 'Unexpected team completion implementation';END IF;
 EXECUTE replace(src,anchor,' IF EXISTS(SELECT 1 FROM jsonb_array_elements(private.la_onboarding_tasks_v140(cid))x WHERE x->>''status''<>''done'' AND x->>''exempt''=''false'') THEN RETURN false;END IF;'||E'\n'||anchor);
END;$protect$;
REVOKE ALL ON FUNCTION private.la_onboarding_task_guard_v140(),private.la_onboarding_completion_guard_v140() FROM PUBLIC,anon,authenticated,service_role;

ALTER FUNCTION private.la_team_workdesk_v132(jsonb) RENAME TO la_team_workdesk_base_v140;
REVOKE ALL ON FUNCTION private.la_team_workdesk_base_v140(jsonb) FROM PUBLIC,anon,authenticated,service_role;
CREATE FUNCTION private.la_team_workdesk_v132(p_data jsonb) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE base jsonb;items jsonb;own_n integer;team_n integer;scope text;role_name text:=private.la_management_role_v100();
BEGIN
 base:=private.la_team_workdesk_base_v140(p_data);scope:=base->>'scope';
 WITH cases AS MATERIALIZED(
  SELECT c.*,p.id owner_id FROM private.la_workflow_cases_v91 c LEFT JOIN public.profiles p ON lower(p.email)=lower(c.owner_email) AND p.is_active AND p.archived_at IS NULL
  WHERE c.kind='onboarding' AND c.lifecycle<>'closed' AND c.onboarding_partner_at IS NULL AND c.onboarding_abort IS NULL AND private.la_wf_access_v91(c.id)
   AND (role_name IN('admin','backoffice') OR lower(c.owner_email)=(SELECT lower(email) FROM public.profiles WHERE id=auth.uid()) OR private.la_team_advisor_access_v132(c.owner_email))
 ),pending AS(
  SELECT c.*,q task,coalesce(c.owner_id=auth.uid() OR (c.owner_id IS NULL AND role_name='backoffice'),false) is_own
  FROM cases c CROSS JOIN LATERAL jsonb_array_elements(private.la_onboarding_tasks_v140(c.id))q
  WHERE q->>'status'<>'done' AND q->>'exempt'='false' AND q->>'activated'='true'
 ),mapped AS(
  SELECT p.is_own,jsonb_build_object('source','onboarding_todo','id',p.id::text||':'||(p.task->>'step_id')||':'||(p.task->>'todo_id'),'kind','onboarding_todo','case_id',p.id,'step_id',coalesce(p.task->>'target_step_id',p.task->>'step_id'),'person_key',NULL,'person_name',p.person_name,'title',p.task->>'label_snapshot',
   'next_action',CASE WHEN p.task->>'strict_deferred'='true' THEN 'Am nächsten Onboarding-Tag verbindlich erledigen; kein weiteres Aufschieben' ELSE 'Zwischenaufgabe bearbeiten und tatsächliches Ergebnis abhaken' END||coalesce(' · '||(p.task->>'target_title'),''),
   'responsible_email',CASE WHEN p.owner_id IS NULL THEN 'Backoffice' ELSE p.owner_email END,'responsible_name',CASE WHEN p.owner_id IS NULL THEN 'Backoffice' ELSE (SELECT coalesce(nullif(full_name,''),email) FROM public.profiles WHERE id=p.owner_id) END,
   'due_at',CASE WHEN nullif(p.task->>'due_on','') IS NOT NULL THEN ((p.task->>'due_on')::date+time '23:59:59') AT TIME ZONE 'Europe/Berlin' END,'status',p.task->>'status','phase',p.task->>'target_step_id','iso_point',NULL,'can_represent',false,'can_manage_representation',false) item FROM pending p
 ) SELECT coalesce(jsonb_agg(item) FILTER(WHERE scope='legacy_all' OR (scope='own' AND is_own) OR (scope='team' AND NOT is_own)),'[]'),count(*) FILTER(WHERE is_own),count(*) FILTER(WHERE NOT is_own) INTO items,own_n,team_n FROM mapped;
 RETURN base||jsonb_build_object('items',items||(base->'items'),'own_count',(base->>'own_count')::int+own_n,'team_count',(base->>'team_count')::int+team_n,'can_team',(base->>'can_team')::boolean OR team_n>0);
END;$$;
REVOKE ALL ON FUNCTION private.la_team_workdesk_v132(jsonb) FROM PUBLIC,anon,authenticated,service_role;
DO $refresh$ BEGIN EXECUTE pg_get_functiondef('private.la_management_v100(text,jsonb)'::regprocedure);END;$refresh$;
NOTIFY pgrst,'reload schema';
