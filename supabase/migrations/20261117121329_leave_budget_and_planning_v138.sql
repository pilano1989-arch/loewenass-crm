-- Annual planning budget. No employee balances or plans are invented during installation.
CREATE TABLE private.la_leave_opening_v138(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),advisor_id uuid NOT NULL UNIQUE REFERENCES public.profiles(id) ON DELETE CASCADE,
 starts_year integer NOT NULL CHECK(starts_year BETWEEN 2020 AND 9998),carry_days integer NOT NULL CHECK(carry_days BETWEEN 0 AND 5),
 used_elsewhere integer NOT NULL CHECK(used_elsewhere BETWEEN 0 AND 40),note text NOT NULL CHECK(length(trim(note)) BETWEEN 5 AND 500),
 revision integer NOT NULL DEFAULT 1,created_by uuid NOT NULL,updated_by uuid NOT NULL,created_at timestamptz NOT NULL DEFAULT clock_timestamp(),updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),CHECK(used_elsewhere<=35+carry_days)
);
CREATE TABLE private.la_leave_plans_v138(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),advisor_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,year integer NOT NULL CHECK(year BETWEEN 2020 AND 9999),
 submitted_at timestamptz,submitted_by uuid,revision integer NOT NULL DEFAULT 1,created_by uuid NOT NULL,updated_by uuid NOT NULL,updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),UNIQUE(advisor_id,year)
);
ALTER TABLE private.la_leave_opening_v138 ENABLE ROW LEVEL SECURITY;
ALTER TABLE private.la_leave_plans_v138 ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON private.la_leave_opening_v138,private.la_leave_plans_v138 FROM PUBLIC,anon,authenticated,service_role;
SELECT private.la_business_audit_attach_v95('private.la_leave_opening_v138'::regclass);
SELECT private.la_business_audit_attach_v95('private.la_leave_plans_v138'::regclass);

CREATE FUNCTION private.la_leave_balance_v138(p_advisor uuid,p_year integer,p_today date DEFAULT (now() AT TIME ZONE 'Europe/Berlin')::date) RETURNS jsonb LANGUAGE plpgsql STABLE SET search_path='' AS $$
DECLARE o private.la_leave_opening_v138%rowtype;plan private.la_leave_plans_v138%rowtype;y integer;carry integer;total integer;approved integer;pending integer;external_days integer;taken integer;remaining integer;finalized boolean;
BEGIN
 SELECT * INTO o FROM private.la_leave_opening_v138 WHERE advisor_id=p_advisor;
 IF o.id IS NULL OR p_year<o.starts_year OR p_year>o.starts_year+100 THEN RETURN jsonb_build_object('year',p_year,'needs_opening',true,'base_days',35,'max_days',40,'carry_limit',5,'submission_due',make_date(p_year-1,10,31),'approval_target',make_date(p_year-1,11,15),'approval_due',make_date(p_year-1,11,30));END IF;
 carry:=o.carry_days;
 FOR y IN o.starts_year..p_year LOOP
  SELECT coalesce(sum(private.la_leave_nrw_days_v136(greatest(a.starts_on,make_date(y,1,1)),least(a.ends_on,make_date(y,12,31)))) FILTER(WHERE a.state='approved'),0)::int,
   coalesce(sum(private.la_leave_nrw_days_v136(greatest(a.starts_on,make_date(y,1,1)),least(a.ends_on,make_date(y,12,31)))) FILTER(WHERE a.state='pending'),0)::int,
   coalesce(sum(private.la_leave_nrw_days_v136(greatest(a.starts_on,make_date(y,1,1)),least(a.ends_on,make_date(y,12,31),p_today))) FILTER(WHERE a.state='approved' AND a.starts_on<=p_today),0)::int
  INTO approved,pending,taken FROM private.la_advisor_absences_v134 a WHERE a.advisor_id=p_advisor AND a.kind='vacation' AND a.state<>'cancelled' AND a.starts_on<=make_date(y,12,31) AND a.ends_on>=make_date(y,1,1);
  external_days:=CASE WHEN y=o.starts_year THEN o.used_elsewhere ELSE 0 END;total:=35+carry;remaining:=total-external_days-approved;
  IF y<p_year THEN carry:=least(5,greatest(0,remaining));END IF;
 END LOOP;
 SELECT * INTO plan FROM private.la_leave_plans_v138 WHERE advisor_id=p_advisor AND year=p_year;
 finalized:=p_year<=extract(year FROM p_today)::int;
 RETURN jsonb_build_object('year',p_year,'needs_opening',false,'base_days',35,'max_days',40,'carry_limit',5,'carry_days',carry,'carry_provisional',NOT finalized,'budget',total,'external_used',external_days,'approved_days',approved,'pending_days',pending,'taken_days',external_days+taken,'available_days',remaining,'unplanned_days',remaining-pending,'must_plan_days',greatest(0,remaining-pending-5),'next_carry',least(5,greatest(0,remaining)),'next_carry_provisional',p_year>=extract(year FROM p_today)::int,'plan_revision',coalesce(plan.revision,0),'submitted_at',plan.submitted_at,'plan_state',CASE WHEN plan.submitted_at IS NULL OR remaining-pending>5 THEN 'not_submitted' WHEN pending>0 THEN 'awaiting_approval' ELSE 'approved' END,
 'submission_due',make_date(p_year-1,10,31),'approval_target',make_date(p_year-1,11,15),'approval_due',make_date(p_year-1,11,30));
END;$$;

CREATE FUNCTION private.la_leave_assert_v138(p_advisor uuid,p_require_opening boolean DEFAULT false) RETURNS void LANGUAGE plpgsql SET search_path='' AS $$
DECLARE y integer;first_year integer;last_year integer;b jsonb;planned integer;
BEGIN
 IF p_require_opening AND NOT EXISTS(SELECT 1 FROM private.la_leave_opening_v138 WHERE advisor_id=p_advisor) THEN RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Vor der Genehmigung den Urlaubsstartstand einmalig durch die Geschäftsführung bestätigen lassen.';END IF;
 SELECT min(extract(year FROM starts_on)::int),max(extract(year FROM ends_on)::int) INTO first_year,last_year FROM private.la_advisor_absences_v134 WHERE advisor_id=p_advisor AND kind='vacation' AND state<>'cancelled';
 IF first_year IS NULL THEN RETURN;END IF;
 IF last_year-first_year>100 THEN RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Bitte den Urlaubszeitraum auf die tatsächliche Planung begrenzen.';END IF;
 FOR y IN first_year..last_year LOOP
  b:=private.la_leave_balance_v138(p_advisor,y);
  IF (b->>'needs_opening')::boolean THEN
   SELECT coalesce(sum(private.la_leave_nrw_days_v136(greatest(starts_on,make_date(y,1,1)),least(ends_on,make_date(y,12,31)))),0)::int INTO planned FROM private.la_advisor_absences_v134 WHERE advisor_id=p_advisor AND kind='vacation' AND state<>'cancelled' AND starts_on<=make_date(y,12,31) AND ends_on>=make_date(y,1,1);
   IF planned>40 THEN RAISE EXCEPTION USING ERRCODE='22023',MESSAGE=format('Für %s dürfen insgesamt höchstens 40 Urlaubstage geplant werden.',y);END IF;
  ELSIF (b->>'unplanned_days')::int<0 THEN RAISE EXCEPTION USING ERRCODE='22023',MESSAGE=format('Die Urlaubsplanung für %s überschreitet das Budget von %s Tagen. Vorher die offenen Planungen oder den bestätigten Startstand korrigieren.',y,b->>'budget');END IF;
 END LOOP;
END;$$;

-- The existing endpoint retains its invoker facade. Its old implementation is no longer callable by app roles.
ALTER FUNCTION private.la_absence_v134(text,jsonb) RENAME TO la_absence_base_v138;
REVOKE ALL ON FUNCTION private.la_absence_base_v138(text,jsonb) FROM PUBLIC,anon,authenticated,service_role;
CREATE FUNCTION private.la_absence_v134(p_action text,p_data jsonb DEFAULT '{}') RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE me uuid:=auth.uid();role_name text:=private.la_management_role_v100();subject uuid;target_year integer;result jsonb;b jsonb;o private.la_leave_opening_v138%rowtype;plan private.la_leave_plans_v138%rowtype;a private.la_advisor_absences_v134%rowtype;carry integer;used_days integer;start_year integer;
BEGIN
 IF role_name IS NULL OR NOT private.la_crm_session_open_v132() THEN RAISE EXCEPTION USING ERRCODE='42501',MESSAGE='Die CRM-Sitzung ist gesperrt oder abgelaufen.';END IF;
 IF jsonb_typeof(p_data) IS DISTINCT FROM 'object' OR octet_length(p_data::text)>10000 THEN RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Ungültige Urlaubsangaben.';END IF;
 subject:=coalesce(nullif(p_data->>'advisor_id','')::uuid,me);target_year:=coalesce(nullif(p_data->>'year','')::int,extract(year FROM now() AT TIME ZONE 'Europe/Berlin')::int);
 IF role_name NOT IN('admin','backoffice') AND subject<>me THEN RAISE EXCEPTION USING ERRCODE='42501',MESSAGE='Du kannst nur die eigene Urlaubsplanung öffnen.';END IF;
 IF target_year NOT BETWEEN 2020 AND extract(year FROM now() AT TIME ZONE 'Europe/Berlin')::int+5 THEN RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Bitte ein gültiges Planungsjahr wählen.';END IF;
 IF p_action='options' THEN
  result:=private.la_absence_base_v138(p_action,p_data);b:=private.la_leave_balance_v138(subject,target_year);
  SELECT * INTO o FROM private.la_leave_opening_v138 WHERE advisor_id=subject;
  RETURN result||jsonb_build_object('year_balance',b,'opening',CASE WHEN o.id IS NULL THEN NULL ELSE to_jsonb(o) END,'planning_rules',jsonb_build_object('carry_limit',5,'budget_limit',40,'submission_month',10,'submission_day',31,'approval_target_day',15,'approval_month',11,'approval_day',30));
 END IF;
 PERFORM pg_advisory_xact_lock(hashtext('la_absences_v134'));
 IF p_action='year_setup' THEN
  IF role_name<>'admin' THEN RAISE EXCEPTION USING ERRCODE='42501',MESSAGE='Den Urlaubsstartstand bestätigt ausschließlich die Geschäftsführung.';END IF;
  IF NOT private.la_routing_staff_v134(subject) THEN RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Aktive Vertriebsperson wählen.';END IF;
  SELECT * INTO o FROM private.la_leave_opening_v138 WHERE advisor_id=subject FOR UPDATE;
  IF coalesce(o.revision,0)<>coalesce((p_data->>'revision')::int,-1) THEN RAISE EXCEPTION USING ERRCODE='40001',MESSAGE='Der Startstand wurde geändert. Bitte neu laden.';END IF;
  carry:=(p_data->>'carry_days')::int;used_days:=(p_data->>'used_elsewhere')::int;start_year:=coalesce((p_data->>'starts_year')::int,target_year);
  IF carry IS NULL OR carry NOT BETWEEN 0 AND 5 OR used_days IS NULL OR used_days NOT BETWEEN 0 AND 35+carry OR (o.id IS NULL AND start_year NOT BETWEEN extract(year FROM now() AT TIME ZONE 'Europe/Berlin')::int AND extract(year FROM now() AT TIME ZONE 'Europe/Berlin')::int+1) OR length(trim(coalesce(p_data->>'note',''))) NOT BETWEEN 5 AND 500 THEN RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Übertrag 0–5 Tage, zusätzlich außerhalb des CRM genommene Tage und eine kurze Grundlage angeben.';END IF;
  IF start_year>extract(year FROM now() AT TIME ZONE 'Europe/Berlin')::int AND used_days>0 THEN RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Im zukünftigen Startjahr dürfen noch keine bereits genommenen Tage eingetragen werden.';END IF;
  IF o.id IS NOT NULL AND o.starts_year<>start_year THEN RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Das Startjahr bleibt bestehen. Nur den bestätigten Anfangsstand korrigieren.';END IF;
  INSERT INTO private.la_leave_opening_v138(advisor_id,starts_year,carry_days,used_elsewhere,note,created_by,updated_by) VALUES(subject,start_year,carry,used_days,trim(p_data->>'note'),me,me)
   ON CONFLICT(advisor_id) DO UPDATE SET carry_days=excluded.carry_days,used_elsewhere=excluded.used_elsewhere,note=excluded.note,revision=la_leave_opening_v138.revision+1,updated_by=me,updated_at=clock_timestamp();
  PERFORM private.la_leave_assert_v138(subject,true);
  UPDATE private.la_leave_plans_v138 SET submitted_at=NULL,submitted_by=NULL,revision=revision+1,updated_by=me,updated_at=clock_timestamp() WHERE advisor_id=subject;
  RETURN jsonb_build_object('saved',true);
 ELSIF p_action='year_submit' THEN
  IF NOT private.la_routing_staff_v134(subject) THEN RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Aktive Vertriebsperson wählen.';END IF;
  SELECT * INTO plan FROM private.la_leave_plans_v138 WHERE advisor_id=subject AND year=target_year FOR UPDATE;
  IF coalesce(plan.revision,0)<>coalesce((p_data->>'revision')::int,-1) THEN RAISE EXCEPTION USING ERRCODE='40001',MESSAGE='Die Jahresplanung wurde geändert. Bitte neu laden.';END IF;
  b:=private.la_leave_balance_v138(subject,target_year);
  IF (b->>'needs_opening')::boolean THEN RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Zuerst den Startstand durch die Geschäftsführung bestätigen lassen.';END IF;
  IF (b->>'must_plan_days')::int>0 THEN RAISE EXCEPTION USING ERRCODE='22023',MESSAGE=format('Noch %s Urlaubstage verplanen; höchstens fünf Tage dürfen unverplant bleiben.',b->>'must_plan_days');END IF;
  PERFORM private.la_leave_assert_v138(subject,true);
  INSERT INTO private.la_leave_plans_v138(advisor_id,year,submitted_at,submitted_by,created_by,updated_by) VALUES(subject,target_year,clock_timestamp(),me,me,me)
   ON CONFLICT(advisor_id,year) DO UPDATE SET submitted_at=clock_timestamp(),submitted_by=me,revision=la_leave_plans_v138.revision+1,updated_by=me,updated_at=clock_timestamp();
  RETURN jsonb_build_object('saved',true);
 END IF;
 SELECT * INTO a FROM private.la_advisor_absences_v134 WHERE id=nullif(p_data->>'id','')::uuid;
 IF p_action='approve' THEN
  IF role_name<>'admin' THEN RAISE EXCEPTION USING ERRCODE='42501',MESSAGE='Urlaub genehmigt ausschließlich die Geschäftsführung als Admin.';END IF;
  IF NOT EXISTS(SELECT 1 FROM private.la_leave_opening_v138 WHERE advisor_id=subject AND starts_year<=extract(year FROM a.starts_on)::int) THEN RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Vor der Genehmigung den Urlaubsstartstand einmalig durch die Geschäftsführung bestätigen lassen.';END IF;
 END IF;
 result:=private.la_absence_base_v138(p_action,p_data);
 IF a.kind='vacation' OR (p_action='save' AND p_data->>'kind'='vacation') THEN
  PERFORM private.la_leave_assert_v138(subject,p_action='approve');
  IF p_action IN('save','cancel') THEN
   UPDATE private.la_leave_plans_v138 SET submitted_at=NULL,submitted_by=NULL,revision=revision+1,updated_by=me,updated_at=clock_timestamp() WHERE advisor_id=subject AND (year BETWEEN extract(year FROM a.starts_on)::int AND extract(year FROM a.ends_on)::int OR (p_action='save' AND year BETWEEN extract(year FROM (p_data->>'starts_on')::date)::int AND extract(year FROM (p_data->>'ends_on')::date)::int));
  END IF;
 END IF;
 RETURN result;
END;$$;
CREATE OR REPLACE FUNCTION public.la_absence_v134(p_action text,p_data jsonb DEFAULT '{}') RETURNS jsonb LANGUAGE sql SECURITY INVOKER SET search_path='' AS $$SELECT private.la_absence_v134(p_action,p_data);$$;
REVOKE ALL ON FUNCTION private.la_absence_v134(text,jsonb) FROM PUBLIC,anon,service_role;
GRANT EXECUTE ON FUNCTION private.la_absence_v134(text,jsonb) TO authenticated;
REVOKE ALL ON FUNCTION private.la_leave_balance_v138(uuid,integer,date),private.la_leave_assert_v138(uuid,boolean) FROM PUBLIC,anon,authenticated,service_role;

-- Dates are evaluated in the CRM on every read; reminders do not depend on an open browser timer or a manual yearly job.
CREATE FUNCTION private.la_leave_deadlines_v138(p_year integer,p_today date) RETURNS jsonb LANGUAGE sql IMMUTABLE SET search_path='' AS $$
 SELECT jsonb_build_object('remind_from',make_date(p_year-1,9,1),'submission_due',make_date(p_year-1,10,31),'approval_target',make_date(p_year-1,11,15),'approval_due',make_date(p_year-1,11,30),'submission_overdue',p_today>make_date(p_year-1,10,31),'approval_target_missed',p_today>make_date(p_year-1,11,15),'approval_overdue',p_today>make_date(p_year-1,11,30));
$$;
CREATE FUNCTION private.la_leave_reminders_v138(p_today date DEFAULT (now() AT TIME ZONE 'Europe/Berlin')::date) RETURNS jsonb LANGUAGE plpgsql STABLE SET search_path='' AS $$
DECLARE staff record;b jsonb;next_b jsonb;result jsonb:='[]';yr integer:=extract(year FROM p_today)::int;role_name text:=private.la_management_role_v100();own_flag boolean;team_flag boolean;item jsonb;opening_missing boolean;
BEGIN
 IF role_name IS NULL OR NOT private.la_crm_session_open_v132() THEN RETURN result;END IF;
 FOR staff IN SELECT p.* FROM public.profiles p WHERE private.la_routing_staff_v134(p.id) AND (p.id=auth.uid() OR role_name IN('admin','backoffice') OR private.la_team_advisor_access_v132(p.email)) LOOP
  b:=private.la_leave_balance_v138(staff.id,yr,p_today);next_b:=private.la_leave_balance_v138(staff.id,yr+1,p_today);
  opening_missing:=NOT EXISTS(SELECT 1 FROM private.la_leave_opening_v138 WHERE advisor_id=staff.id);
  IF opening_missing AND role_name IN('admin','backoffice') THEN
   item:=jsonb_build_object('source','leave_plan','id',staff.id::text||'-opening','kind','leave_plan','person_key',staff.id,'person_name',staff.full_name,'year',yr,'title','Urlaubsstartstand bestätigen','next_action','Übertrag und zusätzlich außerhalb des CRM genommene Tage einmalig durch die Geschäftsführung bestätigen','responsible_name','Geschäftsführung','responsible_email','Admin','due_at',(make_date(yr,10,31)+time '23:59:59') AT TIME ZONE 'Europe/Berlin','status','open','is_own',role_name='admin','is_team',role_name<>'admin');result:=result||jsonb_build_array(item);
  END IF;
  IF p_today>=make_date(yr,9,1) AND NOT (b->>'needs_opening')::boolean AND (b->>'must_plan_days')::int>0 THEN
   own_flag:=staff.id=auth.uid();team_flag:=NOT own_flag;
   item:=jsonb_build_object('source','leave_plan','id',staff.id::text||'-remaining-'||yr,'kind','leave_plan','person_key',staff.id,'person_name',staff.full_name,'year',yr,'title',format('%s Urlaubstage für %s noch verplanen',b->>'must_plan_days',yr),'next_action','Höchstens fünf Tage ins Folgejahr übernehmen; offene Zeiträume planen und genehmigen lassen','responsible_name',staff.full_name,'responsible_email',staff.email,'due_at',(make_date(yr,11,30)+time '23:59:59') AT TIME ZONE 'Europe/Berlin','status','open','is_own',own_flag,'is_team',team_flag);result:=result||jsonb_build_array(item);
  END IF;
  IF p_today>=make_date(yr,9,1) AND (next_b->>'needs_opening')::boolean IS NOT TRUE AND ((next_b->>'submitted_at') IS NULL OR (next_b->>'must_plan_days')::int>0) THEN
   own_flag:=staff.id=auth.uid();team_flag:=NOT own_flag;
   item:=jsonb_build_object('source','leave_plan','id',staff.id::text||'-submit-'||(yr+1),'kind','leave_plan','person_key',staff.id,'person_name',staff.full_name,'year',yr+1,'title',format('Urlaubsplanung %s einreichen',yr+1),'next_action',CASE WHEN (next_b->>'must_plan_days')::int>0 THEN format('Noch %s Tage verplanen, danach Jahresplanung einreichen',next_b->>'must_plan_days') ELSE 'Vorhandene Planung mit Jahresplanung einreichen bestätigen' END,'responsible_name',staff.full_name,'responsible_email',staff.email,'due_at',(make_date(yr,10,31)+time '23:59:59') AT TIME ZONE 'Europe/Berlin','status','open','is_own',own_flag,'is_team',team_flag);result:=result||jsonb_build_array(item);
   IF role_name='admin' AND p_today>make_date(yr,11,15) AND NOT EXISTS(SELECT 1 FROM private.la_advisor_absences_v134 a WHERE a.advisor_id=staff.id AND a.kind='vacation' AND a.state='pending' AND a.starts_on<=make_date(yr+1,12,31) AND a.ends_on>=make_date(yr+1,1,1)) THEN
    item:=jsonb_build_object('source','leave_plan','id',staff.id::text||'-followup-'||(yr+1),'kind','leave_plan','person_key',staff.id,'person_name',staff.full_name,'year',yr+1,'title',format('Jahresplanung %s nachfordern',yr+1),'next_action','Planung fehlt oder ist unvollständig. Anpassung und Freigabe spätestens bis 30. November abschließen.','responsible_name','Geschäftsführung','responsible_email','Admin','due_at',(make_date(yr,11,30)+time '23:59:59') AT TIME ZONE 'Europe/Berlin','status','open','is_own',true,'is_team',false);result:=result||jsonb_build_array(item);
   END IF;
  ELSIF opening_missing AND staff.id=auth.uid() AND p_today>=make_date(yr,9,1) THEN
   item:=jsonb_build_object('source','leave_plan','id',staff.id::text||'-submit-'||(yr+1),'kind','leave_plan','person_key',staff.id,'person_name',staff.full_name,'year',yr+1,'title',format('Urlaubsplanung %s vorbereiten',yr+1),'next_action','Startstand durch die Geschäftsführung bestätigen lassen, Zeiträume planen und Jahresplanung einreichen','responsible_name',staff.full_name,'responsible_email',staff.email,'due_at',(make_date(yr,10,31)+time '23:59:59') AT TIME ZONE 'Europe/Berlin','status','open','is_own',true,'is_team',false);result:=result||jsonb_build_array(item);
  END IF;
 END LOOP;
 RETURN result;
END;$$;
REVOKE ALL ON FUNCTION private.la_leave_deadlines_v138(integer,date),private.la_leave_reminders_v138(date) FROM PUBLIC,anon,authenticated,service_role;

ALTER FUNCTION private.la_team_workdesk_v132(jsonb) RENAME TO la_team_workdesk_base_v138;
REVOKE ALL ON FUNCTION private.la_team_workdesk_base_v138(jsonb) FROM PUBLIC,anon,authenticated,service_role;
CREATE FUNCTION private.la_team_workdesk_v132(p_data jsonb) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE base jsonb;reminders jsonb;items jsonb;mapped jsonb;own_n integer;team_n integer;scope text;
BEGIN
 base:=private.la_team_workdesk_base_v138(p_data);scope:=base->>'scope';reminders:=private.la_leave_reminders_v138();
 SELECT coalesce(jsonb_agg(x-'is_own'-'is_team') FILTER(WHERE scope='legacy_all' OR (scope='own' AND (x->>'is_own')::boolean) OR (scope='team' AND (x->>'is_team')::boolean)),'[]'),count(*) FILTER(WHERE (x->>'is_own')::boolean),count(*) FILTER(WHERE (x->>'is_team')::boolean) INTO items,own_n,team_n FROM jsonb_array_elements(reminders)x;
 SELECT coalesce(jsonb_agg(CASE WHEN a.kind='vacation' AND extract(year FROM a.starts_on)::int>extract(year FROM now() AT TIME ZONE 'Europe/Berlin')::int THEN x||jsonb_build_object('year',extract(year FROM a.starts_on)::int,'due_at',(make_date(extract(year FROM a.starts_on)::int-1,11,15)+time '23:59:59') AT TIME ZONE 'Europe/Berlin','next_action',(x->>'next_action')||' · Ziel: 15. November, spätestens 30. November des Vorjahres') ELSE CASE WHEN a.kind='vacation' THEN x||jsonb_build_object('year',extract(year FROM a.starts_on)::int) ELSE x END END),'[]') INTO mapped FROM jsonb_array_elements(base->'items')x LEFT JOIN private.la_advisor_absences_v134 a ON x->>'source'='absence' AND a.id::text=x->>'id';
 RETURN base||jsonb_build_object('items',items||mapped,'own_count',(base->>'own_count')::int+own_n,'team_count',(base->>'team_count')::int+team_n,'can_team',(base->>'can_team')::boolean OR team_n>0);
END;$$;
REVOKE ALL ON FUNCTION private.la_team_workdesk_v132(jsonb) FROM PUBLIC,anon,authenticated,service_role;
DO $refresh$ BEGIN EXECUTE pg_get_functiondef('private.la_management_v100(text,jsonb)'::regprocedure);END;$refresh$;
NOTIFY pgrst,'reload schema';
