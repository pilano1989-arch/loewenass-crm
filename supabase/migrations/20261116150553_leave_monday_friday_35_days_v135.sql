-- Confirmed planning rule: 35 annual days, Monday through Friday. Holiday/approval rules remain open.
CREATE FUNCTION private.la_leave_weekdays_v135(p_start date,p_end date) RETURNS integer LANGUAGE plpgsql IMMUTABLE SET search_path='' AS $$
DECLARE n integer;counted integer;i integer;weekday integer;
BEGIN
 IF p_start IS NULL OR p_end IS NULL OR NOT isfinite(p_start) OR NOT isfinite(p_end) OR p_start<date '0001-01-01' OR p_end>date '9999-12-31' OR p_end<p_start THEN RETURN NULL;END IF;
 n:=p_end-p_start+1;counted:=(n/7)*5;weekday:=extract(isodow FROM p_start)::integer-1;
 FOR i IN 0..(n%7)-1 LOOP IF (weekday+i)%7<5 THEN counted:=counted+1;END IF;END LOOP;
 RETURN counted;
END;$$;
CREATE FUNCTION private.la_leave_years_v135(p_start date,p_end date) RETURNS jsonb LANGUAGE plpgsql IMMUTABLE SET search_path='' AS $$
DECLARE y integer;result jsonb:='{}';
BEGIN
 IF private.la_leave_weekdays_v135(p_start,p_end) IS NULL THEN RETURN NULL;END IF;
 FOR y IN extract(year FROM p_start)::integer..extract(year FROM p_end)::integer LOOP
  result:=result||jsonb_build_object(y::text,private.la_leave_weekdays_v135(greatest(p_start,make_date(y,1,1)),least(p_end,make_date(y,12,31))));
 END LOOP;RETURN result;
END;$$;
REVOKE ALL ON FUNCTION private.la_leave_weekdays_v135(date,date),private.la_leave_years_v135(date,date) FROM PUBLIC,anon,authenticated,service_role;
DO $patch$
DECLARE src text;anchor text;
BEGIN
 SELECT pg_get_functiondef('private.la_absence_v134(text,jsonb)'::regprocedure) INTO src;
 anchor:='SELECT z.*,p.full_name deputy_name';IF strpos(src,anchor)=0 THEN RAISE EXCEPTION 'Unexpected absence list';END IF;
 src:=replace(src,anchor,'SELECT z.*,p.full_name deputy_name,CASE WHEN z.kind=''vacation'' THEN private.la_leave_weekdays_v135(z.starts_on,z.ends_on) END weekday_days,CASE WHEN z.kind=''vacation'' THEN private.la_leave_years_v135(z.starts_on,z.ends_on) END weekdays_by_year');
 anchor:='''annual_vacation_days'',36';IF strpos(src,anchor)=0 THEN RAISE EXCEPTION 'Unexpected leave allowance';END IF;src:=replace(src,anchor,'''annual_vacation_days'',35');
 anchor:='''vacation_policy_configured'',false';IF strpos(src,anchor)=0 THEN RAISE EXCEPTION 'Unexpected leave policy state';END IF;src:=replace(src,anchor,anchor||',''vacation_counting'',''mon_fri'',''holidays_configured'',false');
 EXECUTE src;
END;$patch$;
NOTIFY pgrst,'reload schema';
