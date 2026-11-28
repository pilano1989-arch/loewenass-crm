-- Team payout windows and personally scoped statements. Source: user's payment timeline, 22.11.2026.
CREATE TABLE private.la_payout_schedules_v159(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),scope text NOT NULL CHECK(scope IN('month','series')),from_month date NOT NULL CHECK(isfinite(from_month) AND extract(day from from_month)=1),periods jsonb NOT NULL,revision integer NOT NULL DEFAULT 1,created_by uuid NOT NULL,updated_by uuid NOT NULL,created_at timestamptz NOT NULL DEFAULT clock_timestamp(),updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),UNIQUE(scope,from_month));
CREATE TABLE private.la_payout_documents_v159(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),recipient_id uuid NOT NULL REFERENCES public.profiles(id),month date NOT NULL CHECK(isfinite(month) AND extract(day from month)=1),title text NOT NULL CHECK(length(trim(title)) BETWEEN 1 AND 160),file_name text NOT NULL CHECK(length(file_name) BETWEEN 1 AND 200),object_key text NOT NULL UNIQUE,mime text NOT NULL CHECK(mime IN('application/pdf','image/jpeg','image/png','application/vnd.openxmlformats-officedocument.spreadsheetml.sheet','application/vnd.openxmlformats-officedocument.wordprocessingml.document')),size_bytes bigint NOT NULL CHECK(size_bytes BETWEEN 1 AND 26214400),status text NOT NULL DEFAULT 'pending' CHECK(status IN('pending','ready','cancelled','archived')),revision integer NOT NULL DEFAULT 1,created_by uuid NOT NULL,updated_by uuid NOT NULL,created_at timestamptz NOT NULL DEFAULT clock_timestamp(),updated_at timestamptz NOT NULL DEFAULT clock_timestamp());
CREATE INDEX la_payout_document_recipient_v159 ON private.la_payout_documents_v159(recipient_id,month) WHERE status='ready';
ALTER TABLE private.la_payout_schedules_v159 ENABLE ROW LEVEL SECURITY;ALTER TABLE private.la_payout_documents_v159 ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON private.la_payout_schedules_v159,private.la_payout_documents_v159 FROM PUBLIC,anon,authenticated,service_role;
SELECT private.la_business_audit_attach_v95('private.la_payout_schedules_v159'::regclass);SELECT private.la_business_audit_attach_v95('private.la_payout_documents_v159'::regclass);
CREATE FUNCTION private.la_payout_defaults_v159() RETURNS jsonb LANGUAGE sql IMMUTABLE SET search_path='' AS $$SELECT '[
 {"id":"15900000-0000-4000-8000-000000000001","provider":"Barmenia & DASG","label":"Allgemeiner Zuschuss · Abschluss- und Bestandsprovision","start_day":7,"end_day":12,"tone":"blue"},
 {"id":"15900000-0000-4000-8000-000000000002","provider":"Barmenia & DASG","label":"Abschluss- und Bestandsprovision","start_day":23,"end_day":27,"tone":"blue"},
 {"id":"15900000-0000-4000-8000-000000000003","provider":"Adcuri GmbH","label":"Abschluss- und Bestandsprovision","start_day":13,"end_day":16,"tone":"slate"},
 {"id":"15900000-0000-4000-8000-000000000004","provider":"Forum Finanz","label":"Abschluss- und Bestandsprovision","start_day":20,"end_day":27,"tone":"cyan"},
 {"id":"15900000-0000-4000-8000-000000000005","provider":"Alpha Energie","label":"Abschlussprovision","start_day":23,"end_day":27,"tone":"gold"},
 {"id":"15900000-0000-4000-8000-000000000006","provider":"Ges. Krankenkasse","label":"Abschlussprovision","start_day":23,"end_day":30,"tone":"violet"}
]'::jsonb;$$;
CREATE FUNCTION private.la_payout_schedule_v159(m date) RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $$
DECLARE b private.la_payout_schedules_v159%rowtype;o private.la_payout_schedules_v159%rowtype;
BEGIN SELECT * INTO b FROM private.la_payout_schedules_v159 WHERE scope='series' AND from_month<=m ORDER BY from_month DESC LIMIT 1;SELECT * INTO o FROM private.la_payout_schedules_v159 WHERE scope='month' AND from_month=m;
 RETURN jsonb_build_object('month',m,'periods',coalesce(o.periods,b.periods,private.la_payout_defaults_v159()),'scope',CASE WHEN o.id IS NOT NULL THEN 'month' ELSE 'series' END,'revision',coalesce(b.id::text||':'||b.revision,'default-v1')||'/'||coalesce(o.id::text||':'||o.revision,'none'));
END;$$;
CREATE FUNCTION private.la_payout_storage_v159(k text,mode text) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 SELECT coalesce(private.la_crm_session_open_v132() AND private.la_management_role_v100() IN('admin','backoffice','advisor') AND EXISTS(SELECT 1 FROM private.la_payout_documents_v159 d WHERE d.object_key=k AND CASE WHEN mode='read' THEN (d.status='ready' AND (d.recipient_id=auth.uid() OR private.la_management_role_v100() IN('admin','backoffice'))) OR(d.status IN('pending','cancelled') AND private.la_management_role_v100() IN('admin','backoffice')) WHEN mode='upload' THEN d.status='pending' AND d.created_by=auth.uid() AND private.la_management_role_v100() IN('admin','backoffice') WHEN mode='delete' THEN d.status IN('pending','cancelled') AND private.la_management_role_v100() IN('admin','backoffice') ELSE false END),false);
$$;
INSERT INTO storage.buckets(id,name,public,file_size_limit,allowed_mime_types) VALUES('loewen-payout-statements-v159','loewen-payout-statements-v159',false,26214400,ARRAY['application/pdf','image/jpeg','image/png','application/vnd.openxmlformats-officedocument.spreadsheetml.sheet','application/vnd.openxmlformats-officedocument.wordprocessingml.document']);
CREATE POLICY la_payout_read_v159 ON storage.objects FOR SELECT TO authenticated USING(bucket_id='loewen-payout-statements-v159' AND private.la_payout_storage_v159(name,'read'));
CREATE POLICY la_payout_insert_v159 ON storage.objects FOR INSERT TO authenticated WITH CHECK(bucket_id='loewen-payout-statements-v159' AND private.la_payout_storage_v159(name,'upload'));
CREATE POLICY la_payout_delete_v159 ON storage.objects FOR DELETE TO authenticated USING(bucket_id='loewen-payout-statements-v159' AND private.la_payout_storage_v159(name,'delete'));
-- Defence against broader legacy permissive policies: new bucket is always personally scoped.
CREATE POLICY la_payout_read_guard_v159 ON storage.objects AS RESTRICTIVE FOR SELECT TO authenticated USING(bucket_id<>'loewen-payout-statements-v159' OR private.la_payout_storage_v159(name,'read'));
CREATE POLICY la_payout_insert_guard_v159 ON storage.objects AS RESTRICTIVE FOR INSERT TO authenticated WITH CHECK(bucket_id<>'loewen-payout-statements-v159' OR private.la_payout_storage_v159(name,'upload'));
CREATE POLICY la_payout_delete_guard_v159 ON storage.objects AS RESTRICTIVE FOR DELETE TO authenticated USING(bucket_id<>'loewen-payout-statements-v159' OR private.la_payout_storage_v159(name,'delete'));
CREATE POLICY la_payout_update_guard_v159 ON storage.objects AS RESTRICTIVE FOR UPDATE TO authenticated USING(bucket_id<>'loewen-payout-statements-v159') WITH CHECK(bucket_id<>'loewen-payout-statements-v159');
CREATE POLICY la_payout_anon_guard_v159 ON storage.objects AS RESTRICTIVE FOR ALL TO anon USING(bucket_id<>'loewen-payout-statements-v159') WITH CHECK(bucket_id<>'loewen-payout-statements-v159');
CREATE FUNCTION private.la_payouts_v159(p_action text,p_data jsonb) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE role_name text:=private.la_management_role_v100();manager boolean;me uuid:=auth.uid();m date;who uuid;plan jsonb;periods jsonb;item jsonb;normal jsonb:='[]';d private.la_payout_documents_v159%rowtype;rid uuid;ext text;ids uuid[]:='{}';size bigint;mime text;
BEGIN
 IF coalesce(role_name,'') NOT IN('admin','backoffice','advisor') OR NOT private.la_crm_session_open_v132() THEN RAISE EXCEPTION USING ERRCODE='42501',MESSAGE='Bitte die CRM-Sitzung entsperren.';END IF;manager:=role_name IN('admin','backoffice');
 IF jsonb_typeof(p_data) IS DISTINCT FROM 'object' OR octet_length(p_data::text)>40000 OR p_action IS NULL OR p_action NOT IN('get','schedule_save','document_prepare','document_finalize','document_cancel','document_save','document_archive') THEN RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Ungültige Auszahlungsangaben.';END IF;
 m:=nullif(p_data->>'month','')::date;IF m IS NULL OR NOT isfinite(m) OR extract(day from m)<>1 OR extract(year from m) NOT BETWEEN 2000 AND 2200 THEN RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Einen gültigen Monat auswählen.';END IF;
 who:=coalesce(nullif(p_data->>'recipient_id','')::uuid,me);
 IF NOT manager AND who<>me THEN RAISE EXCEPTION USING ERRCODE='42501',MESSAGE='Es sind nur deine eigenen Abrechnungen verfügbar.';END IF;
 IF NOT EXISTS(SELECT 1 FROM public.profiles WHERE id=who AND role IN('admin','backoffice','advisor')) THEN RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Ein internes Teammitglied auswählen.';END IF;
 IF p_action='get' THEN
  RETURN jsonb_build_object('can_manage',manager,'recipient_id',who,'schedule',private.la_payout_schedule_v159(m),'recipients',CASE WHEN manager THEN(SELECT coalesce(jsonb_agg(jsonb_build_object('id',id,'name',coalesce(nullif(full_name,''),email),'email',email,'active',is_active) ORDER BY full_name,email),'[]') FROM public.profiles WHERE role IN('admin','backoffice','advisor')) ELSE '[]' END,'documents',(SELECT coalesce(jsonb_agg(to_jsonb(x) ORDER BY x.month DESC,x.created_at DESC),'[]') FROM private.la_payout_documents_v159 x WHERE x.recipient_id=who AND (x.status='ready' OR(manager AND x.status='pending')) AND x.month>=date_trunc('year',m)::date AND x.month<(date_trunc('year',m)+interval '1 year')::date));
 END IF;
 IF NOT manager THEN RAISE EXCEPTION USING ERRCODE='42501',MESSAGE='Nur Geschäftsführung und Backoffice können Auszahlungen bearbeiten.';END IF;
 IF p_action='schedule_save' THEN
  PERFORM pg_advisory_xact_lock(hashtext('la-payout-schedule-v159'));plan:=private.la_payout_schedule_v159(m);
  IF p_data->>'revision' IS DISTINCT FROM plan->>'revision' THEN RAISE EXCEPTION USING ERRCODE='40001',MESSAGE='Der Zeitplan wurde geändert. Bitte neu laden.';END IF;
  periods:=p_data->'periods';IF coalesce(p_data->>'scope','') NOT IN('month','series') OR jsonb_typeof(periods) IS DISTINCT FROM 'array' OR jsonb_array_length(periods)>40 THEN RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Einen gültigen Zeitplan und Geltungsbereich auswählen.';END IF;
  FOR item IN SELECT * FROM jsonb_array_elements(periods) LOOP
   rid:=nullif(item->>'id','')::uuid;
   IF rid IS NULL OR rid=ANY(ids) OR length(trim(coalesce(item->>'provider',''))) NOT BETWEEN 1 AND 80 OR length(trim(coalesce(item->>'label',''))) NOT BETWEEN 1 AND 160 OR coalesce((item->>'start_day')::integer,0) NOT BETWEEN 1 AND 31 OR coalesce((item->>'end_day')::integer,0) NOT BETWEEN (item->>'start_day')::integer AND 31 OR coalesce(item->>'tone','') NOT IN('blue','slate','cyan','gold','violet') THEN RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Bezeichnung und einen gültigen Zeitraum von Tag 1 bis 31 angeben.';END IF;
   ids:=array_append(ids,rid);normal:=normal||jsonb_build_array(jsonb_build_object('id',rid,'provider',trim(item->>'provider'),'label',trim(item->>'label'),'start_day',(item->>'start_day')::integer,'end_day',(item->>'end_day')::integer,'tone',item->>'tone'));
  END LOOP;
  INSERT INTO private.la_payout_schedules_v159(scope,from_month,periods,created_by,updated_by) VALUES(p_data->>'scope',m,normal,me,me) ON CONFLICT(scope,from_month) DO UPDATE SET periods=excluded.periods,revision=la_payout_schedules_v159.revision+1,updated_by=me,updated_at=clock_timestamp();
  IF p_data->>'scope'='series' THEN DELETE FROM private.la_payout_schedules_v159 WHERE scope='month' AND from_month=m;END IF;
  RETURN private.la_payout_schedule_v159(m);
 ELSIF p_action='document_prepare' THEN
  mime:=p_data->>'mime';size:=(p_data->>'size_bytes')::bigint;ext:=CASE mime WHEN 'application/pdf' THEN 'pdf' WHEN 'image/jpeg' THEN 'jpg' WHEN 'image/png' THEN 'png' WHEN 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' THEN 'xlsx' WHEN 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' THEN 'docx' END;
  IF ext IS NULL OR size IS NULL OR size NOT BETWEEN 1 AND 26214400 OR length(trim(coalesce(p_data->>'title',''))) NOT BETWEEN 1 AND 160 OR length(coalesce(p_data->>'file_name','')) NOT BETWEEN 1 AND 200 THEN RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Eine unterstützte Datei bis 25 MB und einen Dokumenttitel auswählen.';END IF;
  rid:=gen_random_uuid();INSERT INTO private.la_payout_documents_v159(id,recipient_id,month,title,file_name,object_key,mime,size_bytes,created_by,updated_by) VALUES(rid,who,m,trim(p_data->>'title'),p_data->>'file_name',who::text||'/'||rid::text||'/statement.'||ext,mime,size,me,me) RETURNING * INTO d;
 ELSE
  SELECT * INTO d FROM private.la_payout_documents_v159 WHERE id=nullif(p_data->>'id','')::uuid FOR UPDATE;
  IF d.id IS NULL THEN RAISE EXCEPTION USING ERRCODE='42501',MESSAGE='Diese Abrechnung ist nicht verfügbar.';END IF;
  IF p_action='document_finalize' AND d.status='ready' THEN RETURN to_jsonb(d);END IF;
  IF d.revision<>coalesce((p_data->>'revision')::integer,-1) THEN RAISE EXCEPTION USING ERRCODE='40001',MESSAGE='Die Abrechnung wurde geändert. Bitte neu laden.';END IF;
  IF p_action IN('document_finalize','document_cancel') THEN
   IF d.status<>'pending' THEN RAISE EXCEPTION USING ERRCODE='42501',MESSAGE='Der Upload lässt sich nicht bestätigen.';END IF;
   IF p_action='document_finalize' AND NOT EXISTS(SELECT 1 FROM storage.objects o WHERE o.bucket_id='loewen-payout-statements-v159' AND o.name=d.object_key AND (o.metadata->>'size')::bigint=d.size_bytes AND o.metadata->>'mimetype'=d.mime) THEN RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Der Upload ist noch nicht vollständig bestätigt. Bitte erneut prüfen.';END IF;
   UPDATE private.la_payout_documents_v159 SET status=CASE WHEN p_action='document_finalize' THEN 'ready' ELSE 'cancelled' END,revision=revision+1,updated_by=me,updated_at=clock_timestamp() WHERE id=d.id RETURNING * INTO d;
  ELSIF p_action='document_save' THEN
   IF d.status<>'ready' OR length(trim(coalesce(p_data->>'title',''))) NOT BETWEEN 1 AND 160 THEN RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Einen Dokumenttitel angeben.';END IF;
   UPDATE private.la_payout_documents_v159 SET title=trim(p_data->>'title'),month=m,recipient_id=who,revision=revision+1,updated_by=me,updated_at=clock_timestamp() WHERE id=d.id RETURNING * INTO d;
  ELSIF p_action='document_archive' THEN
   IF d.status<>'ready' THEN RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Diese Abrechnung ist nicht aktiv.';END IF;
   UPDATE private.la_payout_documents_v159 SET status='archived',revision=revision+1,updated_by=me,updated_at=clock_timestamp() WHERE id=d.id RETURNING * INTO d;
  END IF;
 END IF;
 RETURN to_jsonb(d);
END;$$;
CREATE FUNCTION public.la_payouts_v159(p_action text,p_data jsonb DEFAULT '{}') RETURNS jsonb LANGUAGE sql SECURITY INVOKER SET search_path='' AS $$SELECT private.la_payouts_v159(p_action,p_data);$$;
REVOKE ALL ON FUNCTION private.la_payout_defaults_v159(),private.la_payout_schedule_v159(date),private.la_payouts_v159(text,jsonb),private.la_payout_storage_v159(text,text),public.la_payouts_v159(text,jsonb) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION private.la_payouts_v159(text,jsonb),private.la_payout_storage_v159(text,text),public.la_payouts_v159(text,jsonb) TO authenticated;
NOTIFY pgrst,'reload schema';
