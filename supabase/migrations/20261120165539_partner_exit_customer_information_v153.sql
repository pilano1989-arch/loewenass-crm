-- P06-D05: personal customer information is an actual BO task after the confirmed advisor transfer.
CREATE TABLE private.la_handover_customer_info_v153(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),handover_id uuid NOT NULL REFERENCES private.la_vp_handovers_v143(id) ON DELETE CASCADE,
 customer_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
 advisor_email text NOT NULL,status text NOT NULL DEFAULT 'open' CHECK(status IN('open','attempted','informed')),
 contacted_on date,channel text CHECK(channel IN('phone','meeting','video','email','letter')),note text NOT NULL DEFAULT '' CHECK(length(note)<=1000),
 revision integer NOT NULL DEFAULT 1,created_by uuid NOT NULL,updated_by uuid NOT NULL,created_at timestamptz NOT NULL DEFAULT clock_timestamp(),updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 UNIQUE(handover_id,customer_id),CHECK((status='open' AND contacted_on IS NULL AND channel IS NULL) OR(status<>'open' AND contacted_on IS NOT NULL AND channel IS NOT NULL))
);
ALTER TABLE private.la_handover_customer_info_v153 ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON private.la_handover_customer_info_v153 FROM PUBLIC,anon,authenticated,service_role;
SELECT private.la_business_audit_attach_v95('private.la_handover_customer_info_v153'::regclass);

CREATE FUNCTION private.la_handover_customer_info_json_v153(h private.la_vp_handovers_v143) RETURNS jsonb LANGUAGE sql STABLE SET search_path='' AS $$
 WITH rows AS(SELECT r.*,coalesce(nullif(p.full_name,''),p.email) customer_name,p.email customer_email,p.phone customer_phone,
  a.advisor_email current_advisor_email,(a.updated_at AT TIME ZONE 'Europe/Berlin')::date current_assigned_on,(SELECT coalesce(nullif(full_name,''),email) FROM public.profiles WHERE lower(email)=lower(r.advisor_email) LIMIT 1) recorded_advisor_name,(SELECT coalesce(nullif(full_name,''),email) FROM public.profiles WHERE lower(email)=lower(a.advisor_email) LIMIT 1) current_advisor_name,
  (SELECT coalesce(nullif(full_name,''),email) FROM public.profiles WHERE id=r.updated_by) recorded_by_name,
  r.status<>'informed' OR(h.exit_closed_at IS NULL AND lower(coalesce(a.advisor_email,''))<>lower(r.advisor_email)) pending
  FROM private.la_handover_customer_info_v153 r JOIN public.profiles p ON p.id=r.customer_id LEFT JOIN public.la_customer_advisors_v28 a ON a.customer_id=r.customer_id WHERE r.handover_id=h.id)
 SELECT jsonb_build_object('total',count(*),'pending_count',count(*) FILTER(WHERE pending),'rows',coalesce(jsonb_agg(to_jsonb(rows) ORDER BY pending DESC,customer_name,customer_id),'[]')) FROM rows;
$$;

-- Capture exactly the mappings changed by this transfer, rather than the original customer list.
DO $capture$
DECLARE src text;anchor text:='UPDATE public.la_customer_advisors_v28 SET advisor_email=lower(successor.email),updated_by=me,updated_at=clock_timestamp() WHERE customer_id::text IN(SELECT jsonb_array_elements_text(scope->''customers'')) AND lower(advisor_email)=h.vp_email;';
BEGIN
 SELECT pg_get_functiondef('private.la_vp_handover_base_v152(text,jsonb)'::regprocedure) INTO src;
 IF strpos(src,anchor)=0 THEN RAISE EXCEPTION 'Unexpected actual customer transfer';END IF;
 EXECUTE replace(src,anchor,'WITH moved AS('||left(anchor,length(anchor)-1)||' RETURNING customer_id) INSERT INTO private.la_handover_customer_info_v153(handover_id,customer_id,advisor_email,created_by,updated_by) SELECT h.id,customer_id,lower(successor.email),me,me FROM moved ON CONFLICT(handover_id,customer_id) DO NOTHING;');
END;$capture$;

ALTER FUNCTION private.la_handover_json_v143(private.la_vp_handovers_v143) RENAME TO la_handover_json_base_v153;
CREATE FUNCTION private.la_handover_json_v143(h private.la_vp_handovers_v143) RETURNS jsonb LANGUAGE sql STABLE SET search_path='' AS $$
 SELECT private.la_handover_json_base_v153(h)||jsonb_build_object('customer_info',private.la_handover_customer_info_json_v153(h));
$$;
ALTER FUNCTION private.la_vp_exit_snapshot_v148(private.la_vp_handovers_v143) RENAME TO la_vp_exit_snapshot_base_v153;
CREATE FUNCTION private.la_vp_exit_snapshot_v148(h private.la_vp_handovers_v143) RETURNS jsonb LANGUAGE sql STABLE SET search_path='' AS $$
 WITH b AS(SELECT private.la_vp_exit_snapshot_base_v153(h) data,(private.la_handover_customer_info_json_v153(h)->>'pending_count')::integer=0 informed)
 SELECT data||jsonb_build_object('ready',(data->>'ready')::boolean AND informed,'closed',(data->>'closed')::boolean AND informed,'needs_review',h.exit_closed_at IS NOT NULL AND(NOT(data->>'ready')::boolean OR NOT informed)) FROM b;
$$;

CREATE FUNCTION private.la_handover_customer_info_save_v153(data jsonb) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE me uuid:=auth.uid();h private.la_vp_handovers_v143%rowtype;r private.la_handover_customer_info_v153%rowtype;d date;state text;channel_name text;txt text;current_email text;current_assigned_on date;
BEGIN
 IF private.la_management_role_v100() IS NULL OR private.la_management_role_v100() NOT IN('admin','backoffice') OR NOT private.la_crm_session_open_v132() THEN RAISE EXCEPTION USING ERRCODE='42501',MESSAGE='Kundeninformation dokumentieren Admin und Backoffice mit entsperrter CRM-Sitzung.';END IF;
 IF jsonb_typeof(data) IS DISTINCT FROM 'object' OR octet_length(data::text)>6000 THEN RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Ungültige Kundeninformation.';END IF;
 SELECT * INTO h FROM private.la_vp_handovers_v143 WHERE id=nullif(data->>'id','')::uuid FOR UPDATE;
 IF h.id IS NULL OR h.state<>'assigned' THEN RAISE EXCEPTION USING ERRCODE='42501',MESSAGE='Zuerst den tatsächlichen neuen VP zuordnen.';END IF;
 IF h.exit_closed_at IS NOT NULL THEN RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Den Gesamtabschluss zuerst durch die Geschäftsführung erneut öffnen.';END IF;
 SELECT * INTO r FROM private.la_handover_customer_info_v153 WHERE id=nullif(data->>'info_id','')::uuid AND handover_id=h.id FOR UPDATE;
 IF r.id IS NULL THEN RAISE EXCEPTION USING ERRCODE='42501',MESSAGE='Diese Kundeninformation gehört nicht zu diesem Partner-Exit.';END IF;
 IF r.revision<>coalesce((data->>'revision')::integer,-1) THEN RAISE EXCEPTION USING ERRCODE='40001',MESSAGE='Die Kundeninformation wurde geändert. Bitte neu laden.';END IF;
 SELECT advisor_email,(updated_at AT TIME ZONE 'Europe/Berlin')::date INTO current_email,current_assigned_on FROM public.la_customer_advisors_v28 WHERE customer_id=r.customer_id FOR UPDATE;
 IF current_email IS NULL OR lower(coalesce(data->>'advisor_email',''))<>lower(current_email) THEN RAISE EXCEPTION USING ERRCODE='40001',MESSAGE='Die Beraterzuordnung wurde geändert. Bitte neu laden und den aktuellen Ansprechpartner prüfen.';END IF;
 d:=nullif(data->>'contacted_on','')::date;state:=data->>'status';channel_name:=data->>'channel';txt:=trim(coalesce(data->>'note',''));
 IF state IS NULL OR state NOT IN('open','attempted','informed') OR length(txt) NOT BETWEEN 3 AND 1000 OR(state<>'open' AND(d IS NULL OR NOT isfinite(d) OR d<greatest((h.assigned_at AT TIME ZONE 'Europe/Berlin')::date,current_assigned_on) OR d>(now() AT TIME ZONE 'Europe/Berlin')::date OR channel_name IS NULL OR channel_name NOT IN('phone','meeting','video','email','letter') OR length(txt)<3)) OR(state='informed' AND data->'confirmed' IS DISTINCT FROM 'true'::jsonb) THEN RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Tatsächliches Kontaktdatum ab Beraterwechsel, Kontaktweg und kurze Notiz eintragen; erfolgte persönliche Information ausdrücklich bestätigen.';END IF;
 UPDATE private.la_handover_customer_info_v153 SET status=state,contacted_on=CASE WHEN state='open' THEN NULL ELSE d END,channel=CASE WHEN state='open' THEN NULL ELSE channel_name END,note=txt,advisor_email=lower(current_email),revision=revision+1,updated_by=me,updated_at=clock_timestamp() WHERE id=r.id;
 UPDATE private.la_vp_handovers_v143 SET revision=revision+1,exit_revision=exit_revision+1,updated_by=me,updated_at=clock_timestamp() WHERE id=h.id RETURNING * INTO h;
 RETURN private.la_handover_json_v143(h);
END;$$;
ALTER FUNCTION private.la_vp_handover_v143(text,jsonb) RENAME TO la_vp_handover_base_v153;
CREATE FUNCTION private.la_vp_handover_v143(p_action text,p_data jsonb DEFAULT '{}') RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN IF p_action='customer_info_save' THEN RETURN private.la_handover_customer_info_save_v153(p_data);END IF;RETURN private.la_vp_handover_base_v153(p_action,p_data);END;$$;
REVOKE ALL ON FUNCTION private.la_vp_handover_v143(text,jsonb) FROM PUBLIC,anon,service_role;
GRANT EXECUTE ON FUNCTION private.la_vp_handover_v143(text,jsonb) TO authenticated;
REVOKE ALL ON FUNCTION private.la_handover_customer_info_json_v153(private.la_vp_handovers_v143),private.la_handover_json_base_v153(private.la_vp_handovers_v143),private.la_handover_json_v143(private.la_vp_handovers_v143),private.la_vp_exit_snapshot_base_v153(private.la_vp_handovers_v143),private.la_vp_exit_snapshot_v148(private.la_vp_handovers_v143),private.la_handover_customer_info_save_v153(jsonb),private.la_vp_handover_base_v153(text,jsonb) FROM PUBLIC,anon,authenticated,service_role;
DO $refresh$ BEGIN EXECUTE pg_get_functiondef('public.la_vp_handover_v143(text,jsonb)'::regprocedure);END;$refresh$;

ALTER FUNCTION private.la_team_workdesk_v132(jsonb) RENAME TO la_team_workdesk_base_v153;
REVOKE ALL ON FUNCTION private.la_team_workdesk_base_v153(jsonb) FROM PUBLIC,anon,authenticated,service_role;
CREATE FUNCTION private.la_team_workdesk_v132(p_data jsonb) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE b jsonb;h private.la_vp_handovers_v143%rowtype;items jsonb;own boolean;own_n integer:=0;team_n integer:=0;role_name text:=private.la_management_role_v100();
BEGIN
 b:=private.la_team_workdesk_base_v153(p_data);IF role_name IS NULL OR role_name NOT IN('admin','backoffice') THEN RETURN b;END IF;items:=b->'items';
 FOR h IN SELECT * FROM private.la_vp_handovers_v143 WHERE state='assigned' AND exit_closed_at IS NULL AND(private.la_handover_customer_info_json_v153(la_vp_handovers_v143)->>'pending_count')::integer>0 LOOP
  own:=h.interim_id=auth.uid();IF own THEN own_n:=own_n+1;ELSE team_n:=team_n+1;END IF;
  IF b->>'scope'='legacy_all' OR(b->>'scope'='own' AND own) OR(b->>'scope'='team' AND NOT own) THEN
   items:=items||jsonb_build_array(jsonb_build_object('source','handover_customer_info','id',h.id,'kind','vp_exit','person_key',NULL,'person_name',h.vp_name,'title','Kunden über neuen VP informieren','next_action','Persönlichen Kontakt durchführen und je Kunde Datum, Kontaktweg und kurze Notiz dokumentieren.','responsible_email',h.interim_email,'responsible_name',(SELECT coalesce(nullif(full_name,''),email) FROM public.profiles WHERE id=h.interim_id),'due_at',NULL,'status','open','can_represent',false,'can_manage_representation',false));
  END IF;
 END LOOP;RETURN b||jsonb_build_object('items',items,'own_count',(b->>'own_count')::integer+own_n,'team_count',(b->>'team_count')::integer+team_n);
END;$$;
REVOKE ALL ON FUNCTION private.la_team_workdesk_v132(jsonb) FROM PUBLIC,anon,authenticated,service_role;
DO $refresh$ BEGIN EXECUTE pg_get_functiondef('private.la_management_v100(text,jsonb)'::regprocedure);END;$refresh$;
NOTIFY pgrst,'reload schema';
