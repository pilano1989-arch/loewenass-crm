-- Match reminder visibility to the existing absence API: VP self; Admin/Backoffice company-wide.
DO $scope$
DECLARE src text;anchor text:=' OR private.la_team_advisor_access_v132(p.email)';
BEGIN
 SELECT pg_get_functiondef('private.la_leave_reminders_v138(date)'::regprocedure) INTO src;
 IF strpos(src,anchor)=0 THEN RAISE EXCEPTION 'Unexpected leave reminder scope';END IF;
 EXECUTE replace(src,anchor,'');
END;$scope$;
NOTIFY pgrst,'reload schema';
