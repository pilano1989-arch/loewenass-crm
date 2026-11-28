-- One exit record, shared by Admin and BO. Customer reassignment remains the existing Admin decision.
ALTER TABLE private.la_vp_handovers_v143
 ADD COLUMN exit_closed_at timestamptz,ADD COLUMN exit_closed_by uuid,
 ADD COLUMN exit_revision integer NOT NULL DEFAULT 1,
 ADD COLUMN exit_notice_subject text NOT NULL DEFAULT '',ADD COLUMN exit_notice_text text NOT NULL DEFAULT '',
 ADD COLUMN exit_notice_manual_on date,ADD COLUMN exit_notice_manual_by uuid,
 ADD COLUMN exit_notice_manual_channel text,ADD COLUMN exit_notice_manual_note text NOT NULL DEFAULT '' CHECK(length(exit_notice_manual_note)<=2000);
CREATE INDEX la_vp_exit_open_v148 ON private.la_vp_handovers_v143(created_at) WHERE exit_closed_at IS NULL;
CREATE TABLE private.la_vp_exit_checks_v148(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),handover_id uuid NOT NULL REFERENCES private.la_vp_handovers_v143(id) ON DELETE CASCADE,
 kind text NOT NULL CHECK(kind IN('keys','material','access')),label text NOT NULL CHECK(length(label) BETWEEN 1 AND 100),
 status text NOT NULL DEFAULT 'open' CHECK(status IN('open','done','na')),completed_on date,
 note text NOT NULL DEFAULT '' CHECK(length(note)<=2000),revision integer NOT NULL DEFAULT 1,
 created_by uuid NOT NULL,updated_by uuid NOT NULL,created_at timestamptz NOT NULL DEFAULT clock_timestamp(),updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 CHECK((status='open' AND completed_on IS NULL) OR(status<>'open' AND completed_on IS NOT NULL))
);
CREATE UNIQUE INDEX la_vp_exit_label_v148 ON private.la_vp_exit_checks_v148(handover_id,lower(label));
ALTER TABLE private.la_vp_exit_checks_v148 ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON private.la_vp_exit_checks_v148 FROM PUBLIC,anon,authenticated,service_role;
SELECT private.la_business_audit_attach_v95('private.la_vp_exit_checks_v148'::regclass);

CREATE FUNCTION private.la_vp_exit_initialize_v148(hid uuid) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE h private.la_vp_handovers_v143%rowtype;key_list text;actor uuid:=auth.uid();
BEGIN
 SELECT * INTO h FROM private.la_vp_handovers_v143 WHERE id=hid FOR UPDATE;
 IF h.id IS NULL OR h.exit_notice_text<>'' THEN RETURN;END IF;
 SELECT string_agg(k.key_number||' ('||CASE WHEN k.kind='transponder' THEN 'Transponder' ELSE 'Schlüssel' END||')',', ' ORDER BY k.key_number) INTO key_list
 FROM private.la_team_key_assignments_v96 a JOIN private.la_team_keys_v96 k ON k.id=a.key_id
 WHERE a.returned_at IS NULL AND(a.recipient_user_id=h.profile_id OR lower(a.recipient_email)=h.vp_email OR a.case_id=h.onboarding_case_id);
 UPDATE private.la_vp_handovers_v143 SET exit_notice_subject='Dein Ausscheiden bei Löwen Assurance · Rückgabe und Zugänge',
 exit_notice_text='Hallo '||replace(replace(h.vp_name,E'\r',' '),E'\n',' ')||E',\n\nwir haben dein Ausscheiden zum '||to_char(h.left_on,'DD.MM.YYYY')||E' erfasst.\n\nBitte gib alle Schlüssel, Transponder, Unternehmensunterlagen und sonstigen Gegenstände von Löwen Assurance zurück. '||CASE WHEN key_list IS NULL THEN 'Prüfe bitte auch Gegenstände, die noch nicht im Bestand erfasst sind.' ELSE 'Im Schlüsselbestand sind dir aktuell zugeordnet: '||key_list||'.' END||E'\n\nDein Zugang zum Löwen-Assurance-CRM wird mit Erfassung des Ausscheidens gesperrt. Auch deine weiteren geschäftlichen Zugänge werden beendet. Die Sperrung ersetzt nicht die Rückgabe.\n\nStimme die Rückgabe und die Übergabe offener Punkte mit unserem Backoffice ab: '||h.interim_email||E'.\n\nVielen Dank!\nLöwen Assurance',
 updated_by=coalesce(actor,h.created_by),updated_at=clock_timestamp() WHERE id=h.id;
 INSERT INTO private.la_vp_exit_checks_v148(handover_id,kind,label,created_by,updated_by)
 SELECT h.id,k,l,coalesce(actor,h.created_by),coalesce(actor,h.created_by) FROM(VALUES
 ('keys','Schlüssel / Transponder vollständig geklärt'),('material','Unternehmensmaterial und Unterlagen zurückgegeben'),
 ('access','Asana'),('access','VO-Portal'),('access','Geschäftliche E-Mail'),('access','Cloud- und weitere Zugänge')) x(k,l);
END;$$;
CREATE FUNCTION private.la_vp_exit_created_v148() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$BEGIN PERFORM private.la_vp_exit_initialize_v148(NEW.id);RETURN NEW;END;$$;
CREATE TRIGGER la_vp_exit_created_v148 AFTER INSERT ON private.la_vp_handovers_v143 FOR EACH ROW EXECUTE FUNCTION private.la_vp_exit_created_v148();

CREATE FUNCTION private.la_vp_exit_snapshot_v148(h private.la_vp_handovers_v143) RETURNS jsonb LANGUAGE sql STABLE SET search_path='' AS $$
 WITH facts AS(SELECT
  coalesce((SELECT jsonb_agg(to_jsonb(c)||jsonb_build_object('recorded_by_name',coalesce(p.full_name,p.email)) ORDER BY CASE c.kind WHEN 'keys' THEN 0 WHEN 'material' THEN 1 ELSE 2 END,c.created_at,c.label) FROM private.la_vp_exit_checks_v148 c LEFT JOIN public.profiles p ON p.id=c.updated_by WHERE c.handover_id=h.id),'[]') checks,
  coalesce((SELECT jsonb_agg(to_jsonb(a)||jsonb_build_object('key_number',k.key_number,'kind',k.kind,'label',k.label) ORDER BY a.issued_on,k.key_number) FROM private.la_team_key_assignments_v96 a JOIN private.la_team_keys_v96 k ON k.id=a.key_id WHERE a.recipient_user_id=h.profile_id OR lower(a.recipient_email)=h.vp_email OR a.case_id=h.onboarding_case_id),'[]') keys,
  NOT EXISTS(SELECT 1 FROM public.staff_access s WHERE lower(s.email)=h.vp_email AND s.is_active) AND NOT EXISTS(SELECT 1 FROM public.profiles p WHERE p.id=h.profile_id AND p.is_active) AND NOT EXISTS(SELECT 1 FROM auth.sessions s WHERE s.user_id=h.profile_id) crm_blocked,
  coalesce((SELECT m.state FROM public.la_mail_outbox_v48 m WHERE m.key_hash=encode(sha256(convert_to('vp-exit-v148/'||h.id::text,'UTF8')),'hex')),'pending') mail_state,
  coalesce((SELECT m.state='rejected' AND m.attempts<3 FROM public.la_mail_outbox_v48 m WHERE m.key_hash=encode(sha256(convert_to('vp-exit-v148/'||h.id::text,'UTF8')),'hex')),true) retryable
 ), readiness AS(SELECT *,
  h.state='assigned' AND crm_blocked AND(mail_state='accepted' OR h.exit_notice_manual_on IS NOT NULL)
  AND jsonb_array_length(checks)>=6 AND NOT EXISTS(SELECT 1 FROM jsonb_array_elements(checks) c WHERE c->>'status'='open')
  AND NOT EXISTS(SELECT 1 FROM jsonb_array_elements(keys) a WHERE a->>'returned_at' IS NULL) ready
 FROM facts)
 SELECT jsonb_build_object('id',h.id,'revision',h.exit_revision,'checks',checks,'keys',keys,'crm_blocked',crm_blocked,'assigned',h.state='assigned','mail_state',CASE WHEN mail_state='sending' THEN 'uncertain' ELSE mail_state END,'mail_retryable',retryable,
 'notice_text',h.exit_notice_text,'notice_email',h.vp_email,'manual_notice_on',h.exit_notice_manual_on,'manual_notice_channel',h.exit_notice_manual_channel,'manual_notice_note',h.exit_notice_manual_note,
 'manual_notice_by',(SELECT coalesce(nullif(full_name,''),email) FROM public.profiles WHERE id=h.exit_notice_manual_by),
 'ready',ready,'closed',h.exit_closed_at IS NOT NULL AND ready,'needs_review',h.exit_closed_at IS NOT NULL AND NOT ready,'closed_at',h.exit_closed_at,
 'closed_by',(SELECT coalesce(nullif(full_name,''),email) FROM public.profiles WHERE id=h.exit_closed_by)) FROM readiness;
$$;

CREATE FUNCTION private.la_vp_exit_v148(p_action text,p_data jsonb DEFAULT '{}') RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE me uuid:=auth.uid();role_name text:=private.la_management_role_v100();h private.la_vp_handovers_v143%rowtype;c private.la_vp_exit_checks_v148%rowtype;d date;state text;txt text;result jsonb;
BEGIN
 IF role_name IS NULL OR role_name NOT IN('admin','backoffice') OR NOT private.la_crm_session_open_v132() THEN RAISE EXCEPTION USING ERRCODE='42501',MESSAGE='Austrittsdokumentation ist mit entsperrter CRM-Sitzung für Admin und Backoffice verfügbar.';END IF;
 IF p_action IS NULL OR p_action NOT IN('get','save','add_access','manual_notice','mail_payload','close','reopen') OR jsonb_typeof(p_data) IS DISTINCT FROM 'object' OR octet_length(p_data::text)>12000 THEN RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Ungültige Austrittsangaben.';END IF;
 -- Same lock as the shared key inventory prevents a return/issue racing the final check.
 IF p_action='close' THEN PERFORM pg_advisory_xact_lock(hashtext('loewenass_hq_keys_v98'));END IF;
 SELECT * INTO h FROM private.la_vp_handovers_v143 WHERE id=nullif(p_data->>'id','')::uuid FOR UPDATE;
 IF h.id IS NULL THEN RAISE EXCEPTION USING ERRCODE='42501',MESSAGE='Dieser Austritt ist nicht verfügbar.';END IF;
 IF h.exit_notice_text='' THEN PERFORM private.la_vp_exit_initialize_v148(h.id);SELECT * INTO h FROM private.la_vp_handovers_v143 WHERE id=h.id;END IF;
 IF p_action='get' THEN RETURN private.la_vp_exit_snapshot_v148(h);END IF;
 IF p_action='mail_payload' THEN RETURN jsonb_build_object('to',h.vp_email,'subject',h.exit_notice_subject,'text',h.exit_notice_text,'key','vp-exit-v148/'||h.id::text)||private.la_vp_exit_snapshot_v148(h);END IF;
 IF p_action='reopen' THEN
  IF role_name<>'admin' THEN RAISE EXCEPTION USING ERRCODE='42501',MESSAGE='Nur die Geschäftsführung öffnet einen Gesamtabschluss erneut.';END IF;
 ELSIF h.exit_closed_at IS NOT NULL THEN RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Der Austritt ist abgeschlossen. Die Geschäftsführung kann die Dokumentation erneut öffnen.';
 END IF;
 IF h.exit_revision<>coalesce((p_data->>'revision')::integer,-1) THEN RAISE EXCEPTION USING ERRCODE='40001',MESSAGE='Der Austrittsstand wurde geändert. Bitte neu laden.';END IF;
 IF p_action='save' THEN
  SELECT * INTO c FROM private.la_vp_exit_checks_v148 WHERE id=nullif(p_data->>'check_id','')::uuid AND handover_id=h.id FOR UPDATE;
  IF c.id IS NULL OR c.revision<>coalesce((p_data->>'check_revision')::integer,-1) THEN RAISE EXCEPTION USING ERRCODE='40001',MESSAGE='Der Prüfpunkt wurde geändert. Bitte neu laden.';END IF;
  state:=p_data->>'status';txt:=trim(coalesce(p_data->>'note',''));d:=nullif(p_data->>'completed_on','')::date;
  IF state IS NULL OR state NOT IN('open','done','na') OR length(txt)>2000 OR(state<>'open' AND(d IS NULL OR NOT isfinite(d) OR d>(now() AT TIME ZONE 'Europe/Berlin')::date OR d<date '2000-01-01')) OR(state='na' AND length(txt)<3) OR(c.kind='access' AND state='done' AND length(txt)<3) THEN RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Datum und kurzen Sperrnachweis beziehungsweise Begründung für nicht erforderlich eintragen.';END IF;
  IF c.kind='keys' AND state<>'open' AND EXISTS(SELECT 1 FROM private.la_team_key_assignments_v96 a WHERE a.returned_at IS NULL AND(a.recipient_user_id=h.profile_id OR lower(a.recipient_email)=h.vp_email OR a.case_id=h.onboarding_case_id)) THEN RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Zuerst die tatsächlich ausgegebenen Schlüssel und Transponder zurücknehmen und zentral dokumentieren.';END IF;
  UPDATE private.la_vp_exit_checks_v148 SET status=state,completed_on=CASE WHEN state='open' THEN NULL ELSE d END,note=txt,revision=revision+1,updated_by=me,updated_at=clock_timestamp() WHERE id=c.id;
 ELSIF p_action='add_access' THEN
  txt:=trim(coalesce(p_data->>'label',''));
  IF length(txt) NOT BETWEEN 1 AND 100 OR(SELECT count(*) FROM private.la_vp_exit_checks_v148 WHERE handover_id=h.id)>=25 THEN RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Einen kurzen Systemnamen angeben (höchstens 25 Prüfpunkte).';END IF;
  INSERT INTO private.la_vp_exit_checks_v148(handover_id,kind,label,created_by,updated_by) VALUES(h.id,'access',txt,me,me);
 ELSIF p_action='manual_notice' THEN
  d:=nullif(p_data->>'notified_on','')::date;txt:=trim(coalesce(p_data->>'note',''));
  IF d IS NULL OR NOT isfinite(d) OR d>(now() AT TIME ZONE 'Europe/Berlin')::date OR d<date '2000-01-01' OR p_data->>'channel' IS NULL OR p_data->>'channel' NOT IN('phone','meeting','email','letter') OR length(txt) NOT BETWEEN 3 AND 2000 THEN RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Tatsächliches Informationsdatum, Kommunikationsweg und kurzen Nachweis eintragen.';END IF;
  UPDATE private.la_vp_handovers_v143 SET exit_notice_manual_on=d,exit_notice_manual_by=me,exit_notice_manual_channel=p_data->>'channel',exit_notice_manual_note=txt WHERE id=h.id;
 ELSIF p_action='close' THEN
  IF role_name<>'admin' THEN RAISE EXCEPTION USING ERRCODE='42501',MESSAGE='Den Gesamtabschluss bestätigt ausschließlich die Geschäftsführung.';END IF;
  IF p_data->'confirmed' IS DISTINCT FROM 'true'::jsonb OR NOT(private.la_vp_exit_snapshot_v148(h)->>'ready')::boolean THEN RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Zuerst Betreuungszuordnung, CRM-Sperre, Rückgaben, externe Zugänge und Information des VP klären.';END IF;
  UPDATE private.la_vp_handovers_v143 SET exit_closed_at=clock_timestamp(),exit_closed_by=me WHERE id=h.id;
 ELSIF p_action='reopen' THEN
  UPDATE private.la_vp_handovers_v143 SET exit_closed_at=NULL,exit_closed_by=NULL WHERE id=h.id;
 END IF;
 UPDATE private.la_vp_handovers_v143 SET exit_revision=exit_revision+1,updated_by=me,updated_at=clock_timestamp() WHERE id=h.id RETURNING * INTO h;
 RETURN private.la_vp_exit_snapshot_v148(h);
EXCEPTION WHEN unique_violation THEN RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Dieser Systemname ist bereits im Austritt enthalten.';
END;$$;
CREATE FUNCTION public.la_vp_exit_v148(p_action text,p_data jsonb DEFAULT '{}') RETURNS jsonb LANGUAGE sql SECURITY INVOKER SET search_path='' AS $$SELECT private.la_vp_exit_v148(p_action,p_data);$$;
REVOKE ALL ON FUNCTION private.la_vp_exit_v148(text,jsonb),public.la_vp_exit_v148(text,jsonb) FROM PUBLIC,anon,service_role;
GRANT EXECUTE ON FUNCTION private.la_vp_exit_v148(text,jsonb),public.la_vp_exit_v148(text,jsonb) TO authenticated;
REVOKE ALL ON FUNCTION private.la_vp_exit_snapshot_v148(private.la_vp_handovers_v143),private.la_vp_exit_initialize_v148(uuid),private.la_vp_exit_created_v148() FROM PUBLIC,anon,authenticated,service_role;

CREATE FUNCTION private.la_vp_exit_no_new_key_v148() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$BEGIN
 IF EXISTS(SELECT 1 FROM private.la_vp_handovers_v143 h WHERE NEW.recipient_user_id=h.profile_id OR lower(NEW.recipient_email)=h.vp_email OR NEW.case_id=h.onboarding_case_id) THEN RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Für ausgeschiedene VP werden keine neuen Schlüssel ausgegeben.';END IF;RETURN NEW;
END;$$;
REVOKE ALL ON FUNCTION private.la_vp_exit_no_new_key_v148() FROM PUBLIC,anon,authenticated,service_role;
CREATE TRIGGER la_vp_exit_no_new_key_v148 BEFORE INSERT ON private.la_team_key_assignments_v96 FOR EACH ROW EXECUTE FUNCTION private.la_vp_exit_no_new_key_v148();

CREATE OR REPLACE FUNCTION private.la_handover_json_v143(h private.la_vp_handovers_v143) RETURNS jsonb LANGUAGE sql STABLE SET search_path='' AS $$
 WITH scope AS(SELECT private.la_handover_scope_v143(h) s)
 SELECT to_jsonb(h)||jsonb_build_object('exit_complete',(private.la_vp_exit_snapshot_v148(h)->>'closed')::boolean,'exit_needs_review',(private.la_vp_exit_snapshot_v148(h)->>'needs_review')::boolean)||jsonb_build_object('interim_name',(SELECT coalesce(nullif(full_name,''),email) FROM public.profiles WHERE id=h.interim_id),'successor_name',(SELECT coalesce(nullif(full_name,''),email) FROM public.profiles WHERE id=h.successor_id),'scope_hash',md5(s::text),'counts',jsonb_build_object('customers',jsonb_array_length(s->'customers'),'cases',jsonb_array_length(s->'cases'),'actions',jsonb_array_length(s->'actions'),'requests',jsonb_array_length(s->'requests'),'onboarding',(SELECT count(*) FROM private.la_workflow_cases_v91 c WHERE c.id=ANY(h.case_ids) AND c.kind='onboarding' AND c.lifecycle<>'closed')),'protected_cases',(SELECT coalesce(jsonb_agg(jsonb_build_object('id',c.id,'name',c.person_name,'title',c.title)),'[]') FROM private.la_workflow_cases_v91 c WHERE c.id=ANY(h.case_ids) AND c.restricted AND c.lifecycle<>'closed'),'overdue',h.state='backoffice' AND h.target_on<(now() AT TIME ZONE 'Europe/Berlin')::date) FROM scope;
$$;

ALTER FUNCTION private.la_team_workdesk_v132(jsonb) RENAME TO la_team_workdesk_base_v148;
REVOKE ALL ON FUNCTION private.la_team_workdesk_base_v148(jsonb) FROM PUBLIC,anon,authenticated,service_role;
CREATE FUNCTION private.la_team_workdesk_v132(p_data jsonb) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE base jsonb;h private.la_vp_handovers_v143%rowtype;role_name text:=private.la_management_role_v100();own boolean;own_n integer:=0;team_n integer:=0;items jsonb;
BEGIN
 base:=private.la_team_workdesk_base_v148(p_data);IF role_name NOT IN('admin','backoffice') THEN RETURN base;END IF;items:=base->'items';
 FOR h IN SELECT * FROM private.la_vp_handovers_v143 WHERE exit_closed_at IS NULL OR NOT(private.la_vp_exit_snapshot_v148(la_vp_handovers_v143)->>'ready')::boolean LOOP
  own:=h.interim_id=auth.uid();IF own THEN own_n:=own_n+1;ELSE team_n:=team_n+1;END IF;
  IF base->>'scope'='legacy_all' OR(base->>'scope'='own' AND own) OR(base->>'scope'='team' AND NOT own) THEN
   items:=items||jsonb_build_array(jsonb_build_object('source','vp_exit','id',h.id,'kind','vp_exit','person_key',NULL,'person_name',h.vp_name,'title','Austritt vollständig klären','next_action','Schlüssel und Material zurücknehmen, externe Zugänge dokumentieren und VP informieren. Gesamtabschluss durch die Geschäftsführung.','responsible_email',h.interim_email,'responsible_name',(SELECT coalesce(nullif(full_name,''),email) FROM public.profiles WHERE id=h.interim_id),'due_at',NULL,'status','open','phase',NULL,'iso_point',NULL,'can_represent',false,'can_manage_representation',false));
  END IF;
 END LOOP;
 RETURN base||jsonb_build_object('items',items,'own_count',(base->>'own_count')::integer+own_n,'team_count',(base->>'team_count')::integer+team_n);
END;$$;
REVOKE ALL ON FUNCTION private.la_team_workdesk_v132(jsonb) FROM PUBLIC,anon,authenticated,service_role;
DO $refresh$ BEGIN EXECUTE pg_get_functiondef('private.la_management_v100(text,jsonb)'::regprocedure);END;$refresh$;
NOTIFY pgrst,'reload schema';
