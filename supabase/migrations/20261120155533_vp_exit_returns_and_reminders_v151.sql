-- P06-D03: explicit agreed return date; two VP letters and an internal day-14 review.
-- No historical records are enabled, no messages are sent by this migration.
ALTER TABLE private.la_vp_handovers_v143
 ADD COLUMN return_due_on date,ADD COLUMN return_place text NOT NULL DEFAULT '' CHECK(length(return_place)<=300),
 ADD COLUMN return_email text NOT NULL DEFAULT '' CHECK(length(return_email)<=254),
 ADD COLUMN return_material text NOT NULL DEFAULT '' CHECK(length(return_material)<=1500),
 ADD COLUMN return_basis text NOT NULL DEFAULT '' CHECK(length(return_basis)<=1000),
 ADD COLUMN return_enabled boolean NOT NULL DEFAULT false,
 ADD COLUMN return_mode text NOT NULL DEFAULT 'draft' CHECK(return_mode IN('draft','active','extension','objection')),
 ADD COLUMN return_cycle integer NOT NULL DEFAULT 1,
 ADD COLUMN return_pause_reason text NOT NULL DEFAULT '' CHECK(length(return_pause_reason)<=2000),
 ADD COLUMN return_reviewed_at timestamptz,ADD COLUMN return_reviewed_by uuid,
 ADD COLUMN return_review_note text NOT NULL DEFAULT '' CHECK(length(return_review_note)<=2000);

CREATE INDEX la_vp_return_active_v151 ON private.la_vp_handovers_v143(left_on,id) WHERE return_enabled AND return_mode='active' AND exit_closed_at IS NULL AND return_reviewed_at IS NULL;

-- Technical SMTP jobs are deliberately excluded from the business journal.
CREATE TABLE private.la_vp_return_delivery_v151(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),handover_id uuid NOT NULL REFERENCES private.la_vp_handovers_v143(id) ON DELETE CASCADE,
 cycle integer NOT NULL,phase text NOT NULL CHECK(phase IN('first','last','admin')),
 recipient text NOT NULL,subject text NOT NULL,body text NOT NULL,property_hash text NOT NULL,
 lease uuid,claimed_at timestamptz,created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 UNIQUE(handover_id,cycle,phase)
);
ALTER TABLE private.la_vp_return_delivery_v151 ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON private.la_vp_return_delivery_v151 FROM PUBLIC,anon,authenticated,service_role;

CREATE FUNCTION private.la_vp_return_clock_v151() RETURNS timestamp LANGUAGE sql STABLE SET search_path='' AS $$SELECT now() AT TIME ZONE 'Europe/Berlin';$$;
CREATE FUNCTION private.la_vp_return_next_workday_v151(d date) RETURNS date LANGUAGE plpgsql STABLE SET search_path='' AS $$
BEGIN
 WHILE extract(isodow FROM d)>5 OR EXISTS(SELECT 1 FROM private.la_nrw_holidays_v136(extract(year FROM d)::integer) x WHERE x.holiday=d) LOOP d:=d+1;END LOOP;RETURN d;
END;$$;
CREATE FUNCTION private.la_vp_return_open_v151(h private.la_vp_handovers_v143) RETURNS boolean LANGUAGE sql STABLE SET search_path='' AS $$
 SELECT EXISTS(SELECT 1 FROM private.la_vp_exit_checks_v148 c WHERE c.handover_id=h.id AND c.kind IN('keys','material') AND c.status='open')
 OR EXISTS(SELECT 1 FROM private.la_team_key_assignments_v96 a WHERE a.returned_at IS NULL AND(a.recipient_user_id=h.profile_id OR lower(a.recipient_email)=h.vp_email OR a.case_id=h.onboarding_case_id));
$$;
CREATE FUNCTION private.la_vp_return_property_hash_v151(h private.la_vp_handovers_v143) RETURNS text LANGUAGE sql STABLE SET search_path='' AS $$
 SELECT md5(coalesce((SELECT string_agg(a.id::text,',' ORDER BY a.id) FROM private.la_team_key_assignments_v96 a WHERE a.returned_at IS NULL AND(a.recipient_user_id=h.profile_id OR lower(a.recipient_email)=h.vp_email OR a.case_id=h.onboarding_case_id)),'')||'/'||coalesce((SELECT string_agg(c.id::text||':'||c.status,',' ORDER BY c.id) FROM private.la_vp_exit_checks_v148 c WHERE c.handover_id=h.id AND c.kind IN('keys','material')),''));
$$;
CREATE FUNCTION private.la_vp_return_plan_v151(h private.la_vp_handovers_v143) RETURNS jsonb LANGUAGE sql STABLE SET search_path='' AS $$
 SELECT jsonb_build_object('due_on',coalesce(h.return_due_on,h.left_on),'effective_due_on',private.la_vp_return_next_workday_v151(coalesce(h.return_due_on,h.left_on)),
 'final_on',private.la_vp_return_next_workday_v151(private.la_vp_return_next_workday_v151(coalesce(h.return_due_on,h.left_on))+14),
 'escalation_on',private.la_vp_return_next_workday_v151(coalesce(h.return_due_on,h.left_on))+14,
 'place',h.return_place,'email',coalesce(nullif(h.return_email,''),h.vp_email),'material',h.return_material,'basis',h.return_basis,
 'enabled',h.return_enabled,'mode',h.return_mode,'cycle',h.return_cycle,'pause_reason',h.return_pause_reason,
 'outstanding',private.la_vp_return_open_v151(h),'reviewed_at',h.return_reviewed_at,'review_note',h.return_review_note,
 'reviewed_by',(SELECT coalesce(nullif(full_name,''),email) FROM public.profiles WHERE id=h.return_reviewed_by),
 'review_due',h.return_enabled AND h.return_mode='active' AND private.la_vp_return_open_v151(h) AND h.exit_closed_at IS NULL AND h.return_reviewed_at IS NULL AND private.la_vp_return_clock_v151()::date>=private.la_vp_return_next_workday_v151(coalesce(h.return_due_on,h.left_on))+14,
 'deliveries',coalesce((SELECT jsonb_agg(jsonb_build_object('phase',j.phase,'state',coalesce(CASE m.state WHEN 'sending' THEN 'uncertain' ELSE m.state END,'pending'),'attempts',coalesce(m.attempts,0),'accepted_at',m.accepted_at) ORDER BY j.created_at) FROM private.la_vp_return_delivery_v151 j LEFT JOIN public.la_mail_outbox_v48 m ON m.key_hash=encode(sha256(convert_to('vp-return-v151/'||j.id::text,'UTF8')),'hex') WHERE j.handover_id=h.id AND j.cycle=h.return_cycle),'[]'));
$$;
ALTER FUNCTION private.la_vp_exit_snapshot_v148(private.la_vp_handovers_v143) RENAME TO la_vp_exit_snapshot_base_v151;
CREATE FUNCTION private.la_vp_exit_snapshot_v148(h private.la_vp_handovers_v143) RETURNS jsonb LANGUAGE sql STABLE SET search_path='' AS $$
 SELECT private.la_vp_exit_snapshot_base_v151(h)||jsonb_build_object('return_plan',private.la_vp_return_plan_v151(h));
$$;

CREATE FUNCTION private.la_vp_exit_v151(p_action text,p_data jsonb DEFAULT '{}') RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE me uuid:=auth.uid();role_name text:=private.la_management_role_v100();h private.la_vp_handovers_v143%rowtype;d date;reason text;email text;mode text;
BEGIN
 IF p_action NOT IN('return_save','return_pause','return_review') OR p_action IS NULL THEN RETURN private.la_vp_exit_v148(p_action,p_data);END IF;
 IF role_name IS NULL OR role_name NOT IN('admin','backoffice') OR NOT private.la_crm_session_open_v132() THEN RAISE EXCEPTION USING ERRCODE='42501',MESSAGE='Admin oder Backoffice mit entsperrter CRM-Sitzung erforderlich.';END IF;
 IF jsonb_typeof(p_data) IS DISTINCT FROM 'object' OR octet_length(p_data::text)>12000 THEN RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Ungültige Rückgabeangaben.';END IF;
 SELECT * INTO h FROM private.la_vp_handovers_v143 WHERE id=nullif(p_data->>'id','')::uuid FOR UPDATE;
 IF h.id IS NULL THEN RAISE EXCEPTION USING ERRCODE='42501',MESSAGE='Dieser Austritt ist nicht verfügbar.';END IF;
 IF h.exit_closed_at IS NOT NULL THEN RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Gesamtabschluss zuerst durch die Geschäftsführung erneut öffnen.';END IF;
 IF h.exit_revision<>coalesce((p_data->>'revision')::integer,-1) THEN RAISE EXCEPTION USING ERRCODE='40001',MESSAGE='Der Austrittsstand wurde geändert. Bitte neu laden.';END IF;
 IF p_action='return_save' THEN
  d:=nullif(p_data->>'due_on','')::date;email:=lower(trim(coalesce(p_data->>'email','')));
  IF d IS NULL OR NOT isfinite(d) OR d<date '2000-01-01' OR d>date '2100-12-31' OR length(email)>254 OR email !~ '^[^[:space:]<>@,;]+@[^[:space:]<>@,;]+[.][^[:space:]<>@,;]+$'
   OR length(trim(coalesce(p_data->>'place',''))) NOT BETWEEN 3 AND 300 OR length(trim(coalesce(p_data->>'material',''))) NOT BETWEEN 3 AND 1500 OR length(trim(coalesce(p_data->>'basis',''))) NOT BETWEEN 3 AND 1000
   OR p_data->'confirmed' IS DISTINCT FROM 'true'::jsonb THEN RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Vereinbarte Rückgabefrist, Ort, erreichbare E-Mailadresse, Materialliste und Vereinbarungsnachweis bestätigen.';END IF;
  IF h.return_enabled AND h.return_mode='active' AND h.return_due_on=d AND h.return_email=email AND h.return_place=trim(p_data->>'place') AND h.return_material=trim(p_data->>'material') AND h.return_basis=trim(p_data->>'basis') THEN RETURN private.la_vp_exit_snapshot_v148(h);END IF;
  UPDATE private.la_vp_handovers_v143 SET return_due_on=d,return_email=email,return_place=trim(p_data->>'place'),return_material=trim(p_data->>'material'),return_basis=trim(p_data->>'basis'),return_enabled=true,return_mode='active',return_pause_reason='',return_cycle=return_cycle+1,return_reviewed_at=NULL,return_reviewed_by=NULL,return_review_note='' WHERE id=h.id;
 ELSIF p_action='return_pause' THEN
  reason:=trim(coalesce(p_data->>'reason',''));mode:=p_data->>'mode';d:=nullif(p_data->>'due_on','')::date;
  IF mode IS NULL OR mode NOT IN('extension','objection') OR length(reason) NOT BETWEEN 3 AND 2000 OR(mode='extension' AND(d IS NULL OR NOT isfinite(d) OR d<=coalesce(h.return_due_on,h.left_on) OR d>date '2100-12-31')) THEN RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Begründung und bei Verlängerung einen späteren Rückgabetermin angeben.';END IF;
  UPDATE private.la_vp_handovers_v143 SET return_mode=mode,return_enabled=false,return_pause_reason=reason,return_due_on=CASE WHEN mode='extension' THEN d ELSE return_due_on END WHERE id=h.id;
 ELSIF p_action='return_review' THEN
  IF role_name<>'admin' THEN RAISE EXCEPTION USING ERRCODE='42501',MESSAGE='Die Geschäftsführung dokumentiert die rechtliche Prüfung.';END IF;
  reason:=trim(coalesce(p_data->>'note',''));
  IF length(reason) NOT BETWEEN 3 AND 2000 OR NOT(private.la_vp_return_plan_v151(h)->>'review_due')::boolean THEN RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Fällige Prüfung mit Ergebnis und nächster Maßnahme dokumentieren.';END IF;
  UPDATE private.la_vp_handovers_v143 SET return_reviewed_at=clock_timestamp(),return_reviewed_by=me,return_review_note=reason WHERE id=h.id;
 END IF;
 UPDATE private.la_vp_handovers_v143 SET exit_revision=exit_revision+1,updated_by=me,updated_at=clock_timestamp() WHERE id=h.id RETURNING * INTO h;
 RETURN private.la_vp_exit_snapshot_v148(h);
END;$$;
CREATE FUNCTION public.la_vp_exit_v151(p_action text,p_data jsonb DEFAULT '{}') RETURNS jsonb LANGUAGE sql SECURITY INVOKER SET search_path='' AS $$SELECT private.la_vp_exit_v151(p_action,p_data);$$;
REVOKE ALL ON FUNCTION private.la_vp_exit_v151(text,jsonb),public.la_vp_exit_v151(text,jsonb) FROM PUBLIC,anon,service_role;
GRANT EXECUTE ON FUNCTION private.la_vp_exit_v151(text,jsonb),public.la_vp_exit_v151(text,jsonb) TO authenticated;

DO $notice$
DECLARE src text;anchor text:='von Löwen Assurance zurück. ';
BEGIN
 SELECT pg_get_functiondef('private.la_vp_exit_initialize_v148(uuid)'::regprocedure) INTO src;
 IF strpos(src,anchor)=0 THEN RAISE EXCEPTION 'Unexpected initial exit notice';END IF;
 EXECUTE replace(src,anchor,'von Löwen Assurance bis spätestens ''||to_char(private.la_vp_return_next_workday_v151(h.left_on),''DD.MM.YYYY'')||'' zurück. ');
END;$notice$;

-- Worker is doubly scoped: service-only RPC plus a scheduler-only, purpose-derived credential.
CREATE FUNCTION private.la_vp_return_worker_v151(p_action text,p_data jsonb DEFAULT '{}') RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE h private.la_vp_handovers_v143%rowtype;j private.la_vp_return_delivery_v151%rowtype;day date:=private.la_vp_return_clock_v151()::date;due date;phase_name text;target_email text;items text;subj text;txt text;outbox public.la_mail_outbox_v48%rowtype;result jsonb:='[]';n integer:=0;secret text;
BEGIN
 SELECT encode(sha256(convert_to('vp-return-v151/'||s.secret,'UTF8')),'hex') INTO secret FROM public.la_offboarding_job_v47 s WHERE id=1;
 IF secret IS NULL OR p_data->>'job_secret' IS DISTINCT FROM secret THEN RAISE EXCEPTION USING ERRCODE='42501',MESSAGE='Scheduler authentication required';END IF;
 IF p_action='authorize' THEN
  SELECT * INTO j FROM private.la_vp_return_delivery_v151 WHERE id=nullif(p_data->>'id','')::uuid AND lease=nullif(p_data->>'lease','')::uuid;
  IF j.id IS NULL OR j.claimed_at<clock_timestamp()-interval '10 minutes' THEN RETURN NULL;END IF;
  SELECT * INTO h FROM private.la_vp_handovers_v143 WHERE id=j.handover_id FOR UPDATE;
  due:=private.la_vp_return_next_workday_v151(coalesce(h.return_due_on,h.left_on));
  IF NOT h.return_enabled OR h.return_mode<>'active' OR h.return_cycle<>j.cycle OR h.exit_closed_at IS NOT NULL OR NOT private.la_vp_return_open_v151(h)
    OR(j.phase='admin' AND(day<due+14 OR h.return_reviewed_at IS NOT NULL)) OR(j.phase='first' AND(day<=due OR day>=due+7)) OR(j.phase='last' AND(day<due+7 OR day>=due+14)) THEN RETURN NULL;END IF;
  -- Never silently retarget an already frozen message.
  IF j.property_hash<>private.la_vp_return_property_hash_v151(h) THEN RETURN NULL;END IF;
  IF j.phase<>'admin' AND j.recipient<>h.return_email THEN RETURN NULL;END IF;
  IF j.phase='admin' AND NOT EXISTS(SELECT 1 FROM public.profiles p JOIN public.staff_access s ON lower(s.email)=lower(p.email) AND s.role='admin' AND s.is_active WHERE p.id=h.created_by AND p.role='admin' AND p.is_active AND p.archived_at IS NULL AND lower(p.email)=j.recipient) THEN RETURN NULL;END IF;
  RETURN jsonb_build_object('to',j.recipient,'subject',j.subject,'text',j.body,'key','vp-return-v151/'||j.id::text);
 ELSIF p_action<>'claim' OR p_action IS NULL THEN RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Invalid scheduler action';END IF;
 -- One hourly pass; no dependency on an open browser. Human-facing mail during local daytime.
 IF extract(hour FROM private.la_vp_return_clock_v151())<9 OR extract(hour FROM private.la_vp_return_clock_v151())>=19 THEN RETURN result;END IF;
 FOR h IN SELECT * FROM private.la_vp_handovers_v143 WHERE return_enabled AND return_mode='active' AND exit_closed_at IS NULL AND return_reviewed_at IS NULL AND private.la_vp_return_open_v151(la_vp_handovers_v143) AND day>private.la_vp_return_next_workday_v151(coalesce(return_due_on,left_on)) ORDER BY left_on,id LIMIT 100 FOR UPDATE SKIP LOCKED LOOP
  due:=private.la_vp_return_next_workday_v151(coalesce(h.return_due_on,h.left_on));
  phase_name:=CASE WHEN day>=due+14 THEN 'admin' WHEN day>=due+7 THEN 'last' ELSE 'first' END;
  target_email:=h.return_email;
  IF phase_name='admin' THEN
   SELECT lower(p.email) INTO target_email FROM public.profiles p JOIN public.staff_access s ON lower(s.email)=lower(p.email) AND s.role='admin' AND s.is_active WHERE p.id=h.created_by AND p.role='admin' AND p.is_active AND p.archived_at IS NULL;
   IF target_email IS NULL THEN CONTINUE;END IF;
   subj:='Löwen Assurance · Rückgabe prüfen: '||replace(replace(h.vp_name,E'\n',' '),E'\r',' ');
   txt:='Die Rückgabe von '||h.vp_name||' ist seit '||to_char(due,'DD.MM.YYYY')||' offen. Bitte jetzt einen Anwalt zur Prüfung der Herausgabe einschalten beziehungsweise das weitere Vorgehen dokumentieren.'||E'\nDie mitgeteilte letzte Rückgabefrist endet am '||to_char(private.la_vp_return_next_workday_v151(due+14),'DD.MM.YYYY')||'. Im CRM unter Team → Ausscheiden & Übergaben prüfen; dieser Hinweis beauftragt keinen Anwalt und bestätigt keine unberechtigte Weigerung.';
  ELSE
   SELECT string_agg(k.key_number||' ('||CASE k.kind WHEN 'transponder' THEN 'Transponder' ELSE 'Schlüssel' END||')',', ' ORDER BY k.key_number) INTO items FROM private.la_team_key_assignments_v96 a JOIN private.la_team_keys_v96 k ON k.id=a.key_id WHERE a.returned_at IS NULL AND(a.recipient_user_id=h.profile_id OR lower(a.recipient_email)=h.vp_email OR a.case_id=h.onboarding_case_id);
   IF EXISTS(SELECT 1 FROM private.la_vp_exit_checks_v148 c WHERE c.handover_id=h.id AND c.kind='material' AND c.status='open') THEN items:=concat_ws('; ',items,h.return_material);END IF;
   IF nullif(items,'') IS NULL THEN CONTINUE;END IF;
   subj:=CASE phase_name WHEN 'last' THEN 'Letzte Erinnerung' ELSE 'Rückgabe offen' END||' · Löwen Assurance';
   txt:=CASE phase_name WHEN 'last' THEN 'Letzte Erinnerung: Bitte' ELSE 'Bitte' END||' gib die noch offenen Gegenstände von Löwen Assurance bis spätestens '||to_char(private.la_vp_return_next_workday_v151(due+14),'DD.MM.YYYY')||' bei '||h.return_place||' zurück: '||items||'.'||E'\nBei ausbleibender Rückgabe lassen wir die Herausgabe anwaltlich prüfen. Einwände oder eine bereits erfolgte Rückgabe bitte an '||h.interim_email||' melden.';
  END IF;
  INSERT INTO private.la_vp_return_delivery_v151(handover_id,cycle,phase,recipient,subject,body,property_hash) VALUES(h.id,h.return_cycle,phase_name,target_email,subj,txt,private.la_vp_return_property_hash_v151(h)) ON CONFLICT(handover_id,cycle,phase) DO NOTHING;
  SELECT * INTO j FROM private.la_vp_return_delivery_v151 WHERE handover_id=h.id AND cycle=h.return_cycle AND la_vp_return_delivery_v151.phase=phase_name FOR UPDATE;
  SELECT * INTO outbox FROM public.la_mail_outbox_v48 WHERE key_hash=encode(sha256(convert_to('vp-return-v151/'||j.id::text,'UTF8')),'hex');
  IF outbox.key_hash IS NULL AND j.property_hash<>private.la_vp_return_property_hash_v151(h) THEN
   UPDATE private.la_vp_return_delivery_v151 SET recipient=target_email,subject=subj,body=txt,property_hash=private.la_vp_return_property_hash_v151(h),lease=NULL,claimed_at=NULL WHERE id=j.id RETURNING * INTO j;
  END IF;
  IF outbox.state IN('sending','accepted','uncertain') OR(outbox.state='rejected' AND outbox.attempts>=3) OR j.claimed_at>clock_timestamp()-interval '10 minutes' THEN CONTINUE;END IF;
  UPDATE private.la_vp_return_delivery_v151 SET lease=gen_random_uuid(),claimed_at=clock_timestamp() WHERE id=j.id RETURNING * INTO j;
  result:=result||jsonb_build_array(jsonb_build_object('id',j.id,'lease',j.lease));n:=n+1;IF n>=20 THEN EXIT;END IF;
 END LOOP;RETURN result;
END;$$;
CREATE FUNCTION public.la_vp_return_worker_v151(p_action text,p_data jsonb DEFAULT '{}') RETURNS jsonb LANGUAGE sql SECURITY INVOKER SET search_path='' AS $$SELECT private.la_vp_return_worker_v151(p_action,p_data);$$;
REVOKE ALL ON FUNCTION private.la_vp_return_worker_v151(text,jsonb),public.la_vp_return_worker_v151(text,jsonb) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION private.la_vp_return_worker_v151(text,jsonb),public.la_vp_return_worker_v151(text,jsonb) TO service_role;

CREATE FUNCTION private.la_vp_return_dispatch_v151() RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
 PERFORM net.http_post(url:='https://bmsxecqzhfiazbcvcpgz.supabase.co/functions/v1/vp-exit-reminders',headers:=jsonb_build_object('Content-Type','application/json'),body:=jsonb_build_object('jobSecret',(SELECT encode(sha256(convert_to('vp-return-v151/'||secret,'UTF8')),'hex') FROM public.la_offboarding_job_v47 WHERE id=1)),timeout_milliseconds:=60000);
END;$$;
REVOKE ALL ON FUNCTION private.la_vp_return_clock_v151(),private.la_vp_return_next_workday_v151(date),private.la_vp_return_open_v151(private.la_vp_handovers_v143),private.la_vp_return_property_hash_v151(private.la_vp_handovers_v143),private.la_vp_return_plan_v151(private.la_vp_handovers_v143),private.la_vp_exit_snapshot_base_v151(private.la_vp_handovers_v143),private.la_vp_exit_snapshot_v148(private.la_vp_handovers_v143),private.la_vp_return_dispatch_v151() FROM PUBLIC,anon,authenticated,service_role;

ALTER FUNCTION private.la_team_workdesk_v132(jsonb) RENAME TO la_team_workdesk_base_v151;
REVOKE ALL ON FUNCTION private.la_team_workdesk_base_v151(jsonb) FROM PUBLIC,anon,authenticated,service_role;
CREATE FUNCTION private.la_team_workdesk_v132(p_data jsonb) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE b jsonb;h private.la_vp_handovers_v143%rowtype;own boolean;own_n integer:=0;team_n integer:=0;items jsonb;due date;
BEGIN
 b:=private.la_team_workdesk_base_v151(p_data);IF private.la_management_role_v100() IS DISTINCT FROM 'admin' THEN RETURN b;END IF;items:=b->'items';
 FOR h IN SELECT * FROM private.la_vp_handovers_v143 WHERE(private.la_vp_return_plan_v151(la_vp_handovers_v143)->>'review_due')::boolean LOOP
  own:=h.created_by=auth.uid();IF own THEN own_n:=own_n+1;ELSE team_n:=team_n+1;END IF;
  IF b->>'scope'='legacy_all' OR(b->>'scope'='own' AND own) OR(b->>'scope'='team' AND NOT own) THEN
   due:=private.la_vp_return_next_workday_v151(coalesce(h.return_due_on,h.left_on))+14;
   items:=items||jsonb_build_array(jsonb_build_object('source','vp_return_legal','id',h.id,'kind','vp_exit','person_key',NULL,'person_name',h.vp_name,'title','Rückgabe offen · Anwalt einschalten / Prüfung dokumentieren','next_action','Anspruch, letzte Frist und mögliche Einwände prüfen. Weiteres Vorgehen durch die Geschäftsführung dokumentieren.','responsible_email',(SELECT email FROM public.profiles WHERE id=h.created_by),'responsible_name','Geschäftsführung','due_at',((due+1)::timestamp AT TIME ZONE 'Europe/Berlin')-interval '1 minute','status','open','can_represent',false,'can_manage_representation',false));
  END IF;
 END LOOP;RETURN b||jsonb_build_object('items',items,'own_count',(b->>'own_count')::integer+own_n,'team_count',(b->>'team_count')::integer+team_n);
END;$$;
REVOKE ALL ON FUNCTION private.la_team_workdesk_v132(jsonb) FROM PUBLIC,anon,authenticated,service_role;
DO $refresh$ BEGIN EXECUTE pg_get_functiondef('private.la_management_v100(text,jsonb)'::regprocedure);END;$refresh$;
SELECT cron.schedule('loewenass-vp-return-v151','23 * * * *','select private.la_vp_return_dispatch_v151()');
NOTIFY pgrst,'reload schema';
