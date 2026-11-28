-- Uniform NRW holiday calendar; leave approval remains a separate, undecided workflow.
CREATE FUNCTION private.la_nrw_holidays_v136(p_year integer) RETURNS TABLE(holiday date,label text) LANGUAGE plpgsql IMMUTABLE SET search_path='' AS $$
DECLARE c integer;n integer;k integer;i integer;j integer;l integer;m integer;d integer;easter date;
BEGIN
 IF p_year IS NULL OR p_year<1583 OR p_year>9999 THEN RETURN;END IF;
 c:=p_year/100;n:=p_year%19;k:=(c-17)/25;
 i:=c-c/4-(c-k)/3+19*n+15;i:=i%30;i:=i-(i/28)*(1-(i/28)*(29/(i+1))*((21-n)/11));
 j:=(p_year+p_year/4+i+2-c+c/4)%7;l:=i-j;m:=3+(l+40)/44;d:=l+28-31*(m/4);easter:=make_date(p_year,m,d);
 RETURN QUERY VALUES(make_date(p_year,1,1),'Neujahr'),(easter-2,'Karfreitag'),(easter+1,'Ostermontag'),(make_date(p_year,5,1),'Tag der Arbeit'),(easter+39,'Christi Himmelfahrt'),(easter+50,'Pfingstmontag'),(easter+60,'Fronleichnam'),(make_date(p_year,10,3),'Tag der Deutschen Einheit'),(make_date(p_year,11,1),'Allerheiligen'),(make_date(p_year,12,25),'1. Weihnachtstag'),(make_date(p_year,12,26),'2. Weihnachtstag');
END;$$;
CREATE FUNCTION private.la_leave_nrw_days_v136(p_start date,p_end date) RETURNS integer LANGUAGE plpgsql IMMUTABLE SET search_path='' AS $$
DECLARE base integer;excluded integer;
BEGIN
 base:=private.la_leave_weekdays_v135(p_start,p_end);IF base IS NULL OR p_start<date '1583-01-01' THEN RETURN NULL;END IF;
 SELECT count(DISTINCT h.holiday)::integer INTO excluded FROM generate_series(extract(year FROM p_start)::integer,extract(year FROM p_end)::integer)y CROSS JOIN LATERAL private.la_nrw_holidays_v136(y) h WHERE h.holiday BETWEEN p_start AND p_end AND extract(isodow FROM h.holiday)<=5;
 RETURN base-excluded;
END;$$;
CREATE FUNCTION private.la_leave_nrw_years_v136(p_start date,p_end date) RETURNS jsonb LANGUAGE plpgsql IMMUTABLE SET search_path='' AS $$
DECLARE result jsonb;
BEGIN
 IF private.la_leave_nrw_days_v136(p_start,p_end) IS NULL THEN RETURN NULL;END IF;
 SELECT jsonb_object_agg(y::text,private.la_leave_nrw_days_v136(greatest(p_start,make_date(y,1,1)),least(p_end,make_date(y,12,31)))) INTO result FROM generate_series(extract(year FROM p_start)::integer,extract(year FROM p_end)::integer)y;RETURN result;
END;$$;
REVOKE ALL ON FUNCTION private.la_nrw_holidays_v136(integer),private.la_leave_nrw_days_v136(date,date),private.la_leave_nrw_years_v136(date,date) FROM PUBLIC,anon,authenticated,service_role;
DO $patch$
DECLARE src text;anchor text;
BEGIN
 SELECT pg_get_functiondef('private.la_absence_v134(text,jsonb)'::regprocedure) INTO src;
 anchor:='SELECT z.*,p.full_name deputy_name';IF strpos(src,anchor)=0 THEN RAISE EXCEPTION 'Unexpected absence list';END IF;
 src:=replace(src,anchor,anchor||',CASE WHEN z.kind=''vacation'' THEN private.la_leave_nrw_days_v136(z.starts_on,z.ends_on) END vacation_days,CASE WHEN z.kind=''vacation'' THEN private.la_leave_nrw_years_v136(z.starts_on,z.ends_on) END vacation_days_by_year');
 anchor:='''holidays_configured'',false';IF strpos(src,anchor)=0 THEN RAISE EXCEPTION 'Unexpected holiday policy state';END IF;
 src:=replace(src,anchor,'''holidays_configured'',true,''holiday_region'',''DE-NW'',''holiday_rule_checked_on'',''2026-11-16''');EXECUTE src;
 SELECT pg_get_functiondef('private.la_team_workdesk_v132(jsonb)'::regprocedure) INTO src;
 anchor:='Urlaubsplanung erfasst; Zählweise und Freigaberegel noch offen';IF strpos(src,anchor)=0 THEN RAISE EXCEPTION 'Unexpected workdesk vacation hint';END IF;
 src:=replace(src,anchor,'Urlaubsplanung mit NRW-Feiertagen erfasst; Freigaberegel noch offen');EXECUTE src;
END;$patch$;
NOTIFY pgrst,'reload schema';
