-- Final vacation approval belongs exclusively to the current sole Admin (Geschäftsführung).
-- No business rows are approved or migrated automatically.
ALTER TABLE private.la_advisor_absences_v134
 ADD COLUMN approved_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
 ADD COLUMN approved_at timestamptz;
CREATE OR REPLACE FUNCTION private.la_absence_v134(p_action text,p_data jsonb DEFAULT '{}') RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE me public.profiles%rowtype;manager boolean;a private.la_advisor_absences_v134%rowtype;subject uuid;deputy uuid;start_day date;end_day date;rows jsonb;people jsonb;route jsonb;kind_value text;
BEGIN
 SELECT * INTO me FROM public.profiles WHERE id=auth.uid();manager:=private.la_management_role_v100() IN('admin','backoffice');
 IF private.la_management_role_v100() IS NULL OR NOT private.la_crm_session_open_v132() THEN RAISE EXCEPTION USING ERRCODE='42501',MESSAGE='Die CRM-Sitzung ist gesperrt oder abgelaufen.';END IF;
 IF jsonb_typeof(p_data) IS DISTINCT FROM 'object' OR octet_length(p_data::text)>10000 THEN RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Ungültige Abwesenheitsangaben.';END IF;
 subject:=coalesce(nullif(p_data->>'advisor_id','')::uuid,me.id);
 IF NOT manager AND subject<>me.id THEN RAISE EXCEPTION USING ERRCODE='42501',MESSAGE='Du kannst nur die eigene Abwesenheit melden.';END IF;
 IF p_action='options' THEN
  SELECT coalesce(jsonb_agg(to_jsonb(x) ORDER BY x.starts_on DESC),'[]') INTO rows FROM(SELECT z.*,p.full_name deputy_name,CASE WHEN z.kind='vacation' THEN private.la_leave_weekdays_v135(z.starts_on,z.ends_on) END weekday_days,CASE WHEN z.kind='vacation' THEN private.la_leave_years_v135(z.starts_on,z.ends_on) END weekdays_by_year,CASE WHEN z.kind='vacation' THEN private.la_leave_nrw_days_v136(z.starts_on,z.ends_on) END vacation_days,CASE WHEN z.kind='vacation' THEN private.la_leave_nrw_years_v136(z.starts_on,z.ends_on) END vacation_days_by_year FROM private.la_advisor_absences_v134 z LEFT JOIN public.profiles p ON p.id=z.deputy_id WHERE z.advisor_id=subject ORDER BY z.starts_on DESC LIMIT 30)x;
  SELECT coalesce(jsonb_agg(jsonb_build_object('id',p.id,'name',coalesce(nullif(p.full_name,''),p.email)) ORDER BY p.full_name),'[]') INTO people FROM public.profiles p WHERE private.la_routing_staff_v134(p.id) AND (manager OR p.id=me.id);
  RETURN jsonb_build_object('items',rows,'people',people,'can_manage',manager,'self_id',me.id,'annual_vacation_days',35,'vacation_policy_configured',true,'vacation_counting','mon_fri','holidays_configured',true,'holiday_region','DE-NW','holiday_rule_checked_on','2026-11-16','can_approve_vacation',private.la_management_role_v100()='admin');
 END IF;
 IF coalesce(p_action,'') NOT IN('save','cancel','approve') THEN RAISE EXCEPTION 'Unbekannte Abwesenheitsaktion.';END IF;
 PERFORM pg_advisory_xact_lock(hashtext('la_absences_v134'));
 SELECT * INTO a FROM private.la_advisor_absences_v134 WHERE id=nullif(p_data->>'id','')::uuid FOR UPDATE;
 IF a.id IS NOT NULL AND a.advisor_id<>subject THEN RAISE EXCEPTION USING ERRCODE='42501',MESSAGE='Falsche Person für diese Abwesenheit.';END IF;
 IF coalesce(a.revision,0)<>coalesce((p_data->>'revision')::integer,-1) THEN RAISE EXCEPTION USING ERRCODE='40001',MESSAGE='Die Abwesenheit wurde geändert. Bitte neu laden.';END IF;
 IF nullif(p_data->>'id','') IS NOT NULL AND a.id IS NULL THEN RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Abwesenheit nicht verfügbar.';END IF;
 IF a.state='cancelled' THEN RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Diese Abwesenheit ist bereits aufgehoben. Bitte neu planen.';END IF;
 IF p_action='approve' THEN
  IF private.la_management_role_v100()<>'admin' THEN RAISE EXCEPTION USING ERRCODE='42501',MESSAGE='Urlaub genehmigt ausschließlich die Geschäftsführung als Admin.';END IF;
  IF a.id IS NULL OR a.kind<>'vacation' OR a.state<>'pending' THEN RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Nur eine gespeicherte offene Urlaubsplanung kann genehmigt werden.';END IF;
  IF NOT private.la_routing_staff_v134(subject) OR a.ends_on<(now() AT TIME ZONE 'Europe/Berlin')::date OR private.la_leave_nrw_days_v136(a.starts_on,a.ends_on) IS NULL THEN RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Aktive Vertriebsperson und gültigen, noch nicht beendeten Urlaubszeitraum prüfen.';END IF;
  IF a.deputy_id IS NULL OR a.deputy_id=subject OR NOT private.la_routing_staff_v134(a.deputy_id) OR EXISTS(SELECT 1 FROM private.la_advisor_absences_v134 x WHERE x.advisor_id=a.deputy_id AND x.state<>'cancelled' AND x.starts_on<=a.ends_on AND x.ends_on>=a.starts_on) THEN RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Vor der Genehmigung eine verfügbare aktive Vertretung speichern.';END IF;
  UPDATE private.la_advisor_absences_v134 SET state='approved',approved_by=me.id,approved_at=clock_timestamp(),revision=revision+1,updated_by=me.id,updated_at=clock_timestamp() WHERE id=a.id RETURNING * INTO a;
  -- Do not take over already delegated or manually assigned work.
  UPDATE private.la_customer_requests_v134 r SET assigned_id=a.deputy_id,intake_role='advisor',absence_id=a.id,revision=r.revision+1,updated_by=me.id,updated_at=clock_timestamp()
   WHERE r.status='open' AND r.routing_kind='auto' AND r.original_advisor_id=subject AND (r.created_at AT TIME ZONE 'Europe/Berlin')::date BETWEEN a.starts_on AND a.ends_on AND (r.assigned_id=subject OR (r.absence_id=a.id AND r.assigned_id IS NULL));
  RETURN jsonb_build_object('saved',true,'id',a.id);
 END IF;
 IF a.kind='vacation' AND a.state='approved' AND (p_action<>'cancel' OR private.la_management_role_v100()<>'admin') THEN RAISE EXCEPTION USING ERRCODE='42501',MESSAGE='Genehmigten Urlaub kann nur die Geschäftsführung aufheben. Änderungen anschließend neu planen und genehmigen.';END IF;
 IF NOT manager AND (NOT private.la_routing_staff_v134(me.id) OR (a.id IS NOT NULL AND a.state<>'pending')) THEN RAISE EXCEPTION USING ERRCODE='42501',MESSAGE='Bestätigte Vertretungen ändern Admin oder Backoffice.';END IF;
 IF p_action='cancel' THEN
  IF a.id IS NULL THEN RAISE EXCEPTION 'Abwesenheit nicht verfügbar.';END IF;
  UPDATE private.la_advisor_absences_v134 SET state='cancelled',revision=revision+1,updated_by=me.id,updated_at=clock_timestamp() WHERE id=a.id;
  RETURN jsonb_build_object('saved',true);
 END IF;
 start_day:=nullif(p_data->>'starts_on','')::date;end_day:=nullif(p_data->>'ends_on','')::date;
 kind_value:=coalesce(p_data->>'kind','absence');IF kind_value NOT IN('absence','vacation') THEN RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Abwesenheit oder Urlaubsplanung wählen.';END IF;
 IF a.id IS NOT NULL AND a.kind<>kind_value THEN RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Die Art einer gespeicherten Abwesenheit nicht ändern; stattdessen aufheben und neu erfassen.';END IF;
 IF start_day IS NULL OR end_day IS NULL OR NOT isfinite(start_day) OR NOT isfinite(end_day) OR end_day<start_day OR NOT private.la_routing_staff_v134(subject) OR length(coalesce(p_data->>'note',''))>1000 OR private.la_leave_nrw_days_v136(start_day,end_day) IS NULL THEN RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Aktive Vertriebsperson und gültigen Zeitraum von/bis angeben.';END IF;
 IF EXISTS(SELECT 1 FROM private.la_advisor_absences_v134 x WHERE x.advisor_id=subject AND x.state<>'cancelled' AND x.id IS DISTINCT FROM a.id AND x.starts_on<=end_day AND x.ends_on>=start_day) THEN RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Für diese Person überschneidet sich bereits eine Abwesenheit.';END IF;
 deputy:=CASE WHEN manager THEN nullif(p_data->>'deputy_id','')::uuid END;
 IF manager AND ((deputy IS NULL AND kind_value='absence') OR (deputy IS NOT NULL AND (deputy=subject OR NOT private.la_routing_staff_v134(deputy) OR EXISTS(SELECT 1 FROM private.la_advisor_absences_v134 x WHERE x.advisor_id=deputy AND x.state<>'cancelled' AND x.starts_on<=end_day AND x.ends_on>=start_day)))) THEN RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Eine andere aktive Vertriebsperson wählen, die im Zeitraum nicht selbst abwesend ist.';END IF;
 IF a.id IS NULL THEN
  INSERT INTO private.la_advisor_absences_v134(advisor_id,deputy_id,starts_on,ends_on,kind,state,note,created_by,updated_by) VALUES(subject,deputy,start_day,end_day,kind_value,CASE WHEN manager AND kind_value='absence' THEN 'approved' ELSE 'pending' END,trim(coalesce(p_data->>'note','')),me.id,me.id) RETURNING * INTO a;
 ELSE
  UPDATE private.la_advisor_absences_v134 SET deputy_id=deputy,starts_on=start_day,ends_on=end_day,kind=kind_value,state=CASE WHEN manager AND kind_value='absence' THEN 'approved' ELSE 'pending' END,note=trim(coalesce(p_data->>'note','')),revision=revision+1,updated_by=me.id,updated_at=clock_timestamp() WHERE id=a.id RETURNING * INTO a;
 END IF;
 -- Approving a pending absence also routes still-open automatic intake received during it.
 IF manager AND a.state='approved' THEN UPDATE private.la_customer_requests_v134 r SET assigned_id=deputy,intake_role='advisor',absence_id=a.id,revision=r.revision+1,updated_by=me.id,updated_at=clock_timestamp()
  WHERE r.status='open' AND r.routing_kind='auto' AND r.original_advisor_id=subject AND (r.created_at AT TIME ZONE 'Europe/Berlin')::date BETWEEN start_day AND end_day AND (r.assigned_id=subject OR (r.absence_id=a.id AND r.assigned_id IS NULL));END IF;
 RETURN jsonb_build_object('saved',true,'id',a.id);
END;$$;

CREATE OR REPLACE FUNCTION private.la_team_workdesk_v132(p_data jsonb) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE base jsonb;items jsonb;pending jsonb;own_n integer;team_n integer;pending_own integer;pending_team integer;scope text;role_name text:=private.la_management_role_v100();
BEGIN
 base:=private.la_team_workdesk_base_v134(p_data);scope:=base->>'scope';
 WITH candidate AS(SELECT r.*,private.la_incoming_effective_v134(r) effective_id FROM private.la_customer_requests_v134 r WHERE r.status='open' AND private.la_incoming_visible_v134(r)),scoped AS(
 SELECT r.*,((r.effective_id=auth.uid()) OR (r.effective_id IS NULL AND role_name='backoffice')) IS TRUE is_own,
 ((r.effective_id IS DISTINCT FROM auth.uid() AND role_name IN('admin','backoffice') AND NOT(r.effective_id IS NULL AND role_name='backoffice')) OR (role_name='advisor' AND r.effective_id IS DISTINCT FROM auth.uid() AND (r.original_advisor_id=auth.uid() OR EXISTS(SELECT 1 FROM public.profiles p WHERE p.id IN(r.effective_id,r.original_advisor_id) AND private.la_team_advisor_access_v132(p.email))))) IS TRUE is_team
 FROM candidate r),mapped AS(SELECT r.is_own,r.is_team,jsonb_build_object('source','request','id',r.id,'kind','incoming','person_key',r.customer_id,'person_name',coalesce(p.full_name,nullif(r.contact_name,''),'Allgemeines Anliegen'),'title',r.title,'next_action',CASE WHEN r.effective_id IS NULL THEN 'Backoffice: Anliegen bearbeiten oder zuteilen' ELSE 'Anliegen bearbeiten und Ergebnis dokumentieren' END,'responsible_email',coalesce(e.email,'Backoffice'),'responsible_name',coalesce(nullif(e.full_name,''),e.email,'Backoffice'),'due_at',NULL,'received_at',r.created_at,'status',r.status,'phase',NULL,'iso_point',NULL,'can_represent',false,'can_manage_representation',false,'absence_cover',r.absence_id IS NOT NULL,'original_responsible_name',o.full_name) item FROM scoped r LEFT JOIN public.profiles p ON p.id=r.customer_id LEFT JOIN public.profiles e ON e.id=r.effective_id LEFT JOIN public.profiles o ON o.id=r.original_advisor_id)
 SELECT coalesce(jsonb_agg(item ORDER BY item->>'received_at') FILTER(WHERE (scope='own' AND is_own) OR (scope='team' AND is_team) OR (scope='legacy_all' AND (is_own OR is_team))),'[]'),count(*) FILTER(WHERE is_own),count(*) FILTER(WHERE is_team) INTO items,own_n,team_n FROM mapped;
 WITH pending_rows AS(
  SELECT a.*,p.full_name, (a.kind='vacation' AND a.deputy_id IS NOT NULL AND private.la_routing_staff_v134(a.deputy_id) AND NOT EXISTS(SELECT 1 FROM private.la_advisor_absences_v134 x WHERE x.advisor_id=a.deputy_id AND x.state<>'cancelled' AND x.starts_on<=a.ends_on AND x.ends_on>=a.starts_on)) ready
  FROM private.la_advisor_absences_v134 a JOIN public.profiles p ON p.id=a.advisor_id
  WHERE a.state='pending' AND a.ends_on>=(now() AT TIME ZONE 'Europe/Berlin')::date AND private.la_routing_staff_v134(a.advisor_id) AND role_name IN('admin','backoffice')
 ), mapped AS(
  SELECT ((ready AND role_name='admin') OR (NOT ready AND role_name='backoffice')) is_own,
   jsonb_build_object('source','absence','id',id,'kind','absence','person_key',advisor_id,'person_name',full_name,
   'title',CASE WHEN ready THEN 'Urlaub genehmigen' WHEN kind='vacation' THEN 'Urlaubsvertretung vorbereiten' ELSE 'Vertretung festlegen' END,
   'next_action',CASE WHEN ready THEN 'Finale Genehmigung ausschließlich durch die Geschäftsführung' ELSE 'Zeitraum prüfen und verfügbare Vertretung speichern' END,
   'responsible_email',CASE WHEN ready THEN 'Admin' ELSE 'Backoffice' END,'responsible_name',CASE WHEN ready THEN 'Geschäftsführung' ELSE 'Backoffice / Admin' END,
   'due_at',((starts_on::timestamp) AT TIME ZONE 'Europe/Berlin'),'status','pending','phase',NULL,'iso_point',NULL) item
  FROM pending_rows
 ) SELECT coalesce(jsonb_agg(item ORDER BY item->>'due_at') FILTER(WHERE scope='legacy_all' OR (scope='own' AND is_own) OR (scope='team' AND NOT is_own)),'[]'),count(*) FILTER(WHERE is_own),count(*) FILTER(WHERE NOT is_own) INTO pending,pending_own,pending_team FROM mapped;
 RETURN base||jsonb_build_object('items',pending||items||(base->'items'),'own_count',(base->>'own_count')::int+own_n+pending_own,'team_count',(base->>'team_count')::int+team_n+pending_team,'can_team',(base->>'can_team')::boolean OR team_n>0 OR pending_team>0);
END;$$;

NOTIFY pgrst,'reload schema';
