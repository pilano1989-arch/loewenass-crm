-- Server-enforced customer duplicate review. No existing customers are changed or merged.
CREATE FUNCTION private.la_duplicate_actor_v164() RETURNS text LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $$
DECLARE r text;BEGIN
 SELECT p.role INTO r FROM public.profiles p JOIN public.staff_access s ON lower(s.email)=lower(p.email) AND s.role=p.role AND s.is_active WHERE p.id=auth.uid() AND p.is_active AND p.archived_at IS NULL AND p.role IN('admin','backoffice','advisor');
 IF r IS NULL OR NOT private.la_crm_session_open_v132() THEN RAISE EXCEPTION USING ERRCODE='42501',MESSAGE='Bitte die aktive CRM-Sitzung entsperren.';END IF;RETURN r;
END;$$;
CREATE FUNCTION private.la_duplicate_name_v164(v text) RETURNS text LANGUAGE sql IMMUTABLE SET search_path='' AS $$SELECT regexp_replace(lower(trim(coalesce(v,''))),'[[:space:][:punct:]]','','g')$$;
CREATE FUNCTION private.la_duplicate_phone_v164(v text) RETURNS text LANGUAGE sql IMMUTABLE SET search_path='' AS $$SELECT CASE WHEN n LIKE '0049%' THEN substr(n,3) WHEN n LIKE '0%' THEN '49'||substr(n,2) ELSE n END FROM (SELECT regexp_replace(coalesce(v,''),'[^0-9]','','g') n) q$$;
CREATE TABLE private.la_customer_intake_requests_v164(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),proposed_case_id uuid NOT NULL UNIQUE,requested_by uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
 proposal jsonb NOT NULL,match_fingerprint text NOT NULL,status text NOT NULL DEFAULT 'pending' CHECK(status IN('pending','approved','existing','rejected')),
 decision_note text NOT NULL DEFAULT '',decided_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,decided_at timestamptz,
 result_case_id uuid REFERENCES private.la_workflow_cases_v91(id) ON DELETE CASCADE,target_person_key uuid,related_customer_id uuid REFERENCES public.profiles(id) ON DELETE CASCADE,
 revision integer NOT NULL DEFAULT 1,created_at timestamptz NOT NULL DEFAULT now(),updated_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE private.la_customer_intake_requests_v164 ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON private.la_customer_intake_requests_v164 FROM PUBLIC,anon,authenticated,service_role;
CREATE INDEX la_intake_request_pending_v164 ON private.la_customer_intake_requests_v164(status,created_at,id);
CREATE INDEX la_intake_request_owner_v164 ON private.la_customer_intake_requests_v164(requested_by,created_at DESC,id);
CREATE INDEX la_duplicate_profile_name_v164 ON public.profiles(regexp_replace(lower(trim(coalesce(full_name,''))),'[[:space:][:punct:]]','','g')) WHERE role='customer' AND archived_at IS NULL;
CREATE INDEX la_duplicate_case_name_v164 ON private.la_workflow_cases_v91(private.la_duplicate_name_v164(person_name)) WHERE kind='customer' AND customer_id IS NULL;
CREATE INDEX la_duplicate_case_email_v164 ON private.la_workflow_cases_v91(lower(trim(person_email))) WHERE kind='customer' AND customer_id IS NULL;
CREATE INDEX la_duplicate_case_phone_v164 ON private.la_workflow_cases_v91(private.la_duplicate_phone_v164(phone)) WHERE kind='customer' AND customer_id IS NULL;
CREATE FUNCTION private.la_duplicate_matches_v164(v jsonb) RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 WITH input AS(SELECT private.la_duplicate_name_v164(v->>'person_name') nm,lower(trim(coalesce(v->>'person_email',''))) em,private.la_duplicate_phone_v164(v->>'phone') ph),
 candidates AS(
  SELECT p.id person_key,p.full_name name,p.email,coalesce(nullif(m.phone,''),p.phone) phone,coalesce(nullif(m.mobile,''),p.phone) mobile,'customer'::text kind FROM public.profiles p LEFT JOIN public.la_customer_master_data_v25 m ON m.customer_id=p.id WHERE p.role='customer' AND p.archived_at IS NULL
  UNION ALL SELECT coalesce(c.person_key,c.id),c.person_name,c.person_email,c.phone,NULL::text,'lead' FROM private.la_workflow_cases_v91 c WHERE c.kind='customer' AND c.customer_id IS NULL
 ),matched AS(SELECT c.*,array_remove(ARRAY[CASE WHEN length(i.nm)>=3 AND private.la_duplicate_name_v164(c.name)=i.nm THEN 'Name' END,CASE WHEN i.em<>'' AND lower(trim(c.email))=i.em THEN 'E-Mail' END,CASE WHEN length(i.ph)>=7 AND (private.la_duplicate_phone_v164(c.phone)=i.ph OR private.la_duplicate_phone_v164(c.mobile)=i.ph) THEN 'Rufnummer' END],NULL) reasons FROM candidates c CROSS JOIN input i),unique_matches AS(SELECT DISTINCT ON(person_key) * FROM matched WHERE cardinality(reasons)>0 ORDER BY person_key,name,email,phone,mobile)
 SELECT coalesce(jsonb_agg(jsonb_build_object('person_key',person_key,'name',name,'email',email,'phone',phone,'mobile',mobile,'kind',kind,'reasons',reasons) ORDER BY person_key),'[]'::jsonb) FROM unique_matches;
$$;
CREATE FUNCTION private.la_duplicate_proposal_v164(v jsonb) RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $$
DECLARE role_name text:=private.la_duplicate_actor_v164();owner_email text;BEGIN
 IF jsonb_typeof(v) IS DISTINCT FROM 'object' OR octet_length(v::text)>12000 OR nullif(v->>'id','') IS NULL OR char_length(trim(coalesce(v->>'person_name',''))) NOT BETWEEN 1 AND 160 OR char_length(trim(coalesce(v->>'title',''))) NOT BETWEEN 1 AND 160 OR char_length(coalesce(v->>'person_email',''))>254 OR char_length(coalesce(v->>'phone',''))>80 OR (coalesce(v->>'person_email','')<>'' AND trim(v->>'person_email') !~ '^[^[:space:]@]+@[^[:space:]@]+$') OR coalesce(v->>'contact_kind','person') NOT IN('person','company') THEN RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Bitte gültige Angaben zur Neuanlage eingeben.';END IF;
 owner_email:=CASE WHEN role_name='advisor' THEN (SELECT lower(email) FROM public.profiles WHERE id=auth.uid()) ELSE coalesce(nullif(lower(v->>'owner_email'),''),(SELECT lower(email) FROM public.profiles WHERE id=auth.uid())) END;
 IF NOT EXISTS(SELECT 1 FROM public.staff_access s JOIN public.profiles p ON lower(p.email)=lower(s.email) AND s.role=p.role WHERE s.is_active AND p.is_active AND p.archived_at IS NULL AND lower(s.email)=owner_email AND p.role IN('admin','backoffice','advisor')) THEN RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Die zuständige Person benötigt einen aktiven CRM-Zugang.';END IF;
 RETURN jsonb_build_object('id',(v->>'id')::uuid,'kind','customer','case_type','consultation','person_name',trim(v->>'person_name'),'person_email',lower(trim(coalesce(v->>'person_email',''))),'phone',trim(coalesce(v->>'phone','')),'title',trim(v->>'title'),'owner_email',owner_email,'contact_kind',coalesce(v->>'contact_kind','person'));
END;$$;
ALTER FUNCTION private.la_workflow_v91(text,jsonb) RENAME TO la_workflow_core_v164;
ALTER FUNCTION private.la_workspace_v93(text,jsonb) RENAME TO la_workspace_core_v164;
REVOKE ALL ON FUNCTION private.la_workflow_core_v164(text,jsonb),private.la_workspace_core_v164(text,jsonb) FROM PUBLIC,anon,authenticated,service_role;
CREATE FUNCTION private.la_workflow_v91(p_action text,p_data jsonb DEFAULT '{}') RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE role_name text;k uuid;cid uuid;result jsonb;payload jsonb;BEGIN
 IF p_action<>'create' OR p_data->>'kind' IS DISTINCT FROM 'customer' THEN RETURN private.la_workflow_core_v164(p_action,p_data);END IF;
 role_name:=private.la_duplicate_actor_v164();PERFORM pg_advisory_xact_lock(164,1);cid:=nullif(p_data->>'id','')::uuid;
 IF EXISTS(SELECT 1 FROM private.la_workflow_cases_v91 WHERE id=cid) THEN RETURN private.la_workflow_core_v164(p_action,p_data);END IF;
 IF EXISTS(SELECT 1 FROM private.la_customer_intake_requests_v164 WHERE proposed_case_id=cid) THEN RAISE EXCEPTION USING ERRCODE='42501',MESSAGE='Diese Kennung gehört zu einem Prüfantrag beim Backoffice.';END IF;
 k:=coalesce(nullif(p_data->>'existing_person_key_v164','')::uuid,nullif(p_data->>'customer_id','')::uuid);
 IF k IS NOT NULL THEN
  IF NOT private.la_person_access_v93(k,true) OR NOT(EXISTS(SELECT 1 FROM public.profiles WHERE id=k AND role='customer' AND archived_at IS NULL) OR EXISTS(SELECT 1 FROM private.la_workflow_cases_v91 WHERE kind='customer' AND person_key=k)) THEN RAISE EXCEPTION USING ERRCODE='42501',MESSAGE='Keine Bearbeitung für diese bestehende Kundenakte.';END IF;
 ELSE
  payload:=private.la_duplicate_proposal_v164(p_data);
  IF jsonb_array_length(private.la_duplicate_matches_v164(payload))>0 THEN RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Mögliche doppelte Kundenakte. Neuanlage zuerst in der Kundenverwaltung beim Backoffice zur Prüfung einreichen.';END IF;
 END IF;
 result:=private.la_workflow_core_v164(p_action,p_data);
 UPDATE private.la_workflow_cases_v91 SET person_key=coalesce(k,id),customer_id=coalesce(customer_id,(SELECT id FROM public.profiles WHERE id=k AND role='customer')) WHERE id=(result->>'id')::uuid;
 RETURN result;
END;$$;
CREATE FUNCTION private.la_workspace_v93(p_action text,p_data jsonb DEFAULT '{}') RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE role_name text;payload jsonb;matches jsonb;r private.la_customer_intake_requests_v164%rowtype;cid uuid;BEGIN
 IF p_action<>'create' THEN RETURN private.la_workspace_core_v164(p_action,p_data);END IF;
 role_name:=private.la_duplicate_actor_v164();PERFORM pg_advisory_xact_lock(164,1);cid:=nullif(p_data->>'id','')::uuid;
 IF EXISTS(SELECT 1 FROM private.la_workflow_cases_v91 WHERE id=cid) THEN RETURN private.la_workspace_core_v164(p_action,p_data);END IF;
 IF nullif(p_data->>'person_key','') IS NOT NULL THEN RETURN private.la_workspace_core_v164(p_action,p_data||jsonb_build_object('existing_person_key_v164',p_data->>'person_key'));END IF;
 IF coalesce(p_data->>'case_type','consultation')<>'consultation' THEN RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Bitte zuerst einen bestehenden Kunden auswählen.';END IF;
 payload:=private.la_duplicate_proposal_v164(p_data);SELECT * INTO r FROM private.la_customer_intake_requests_v164 WHERE proposed_case_id=cid FOR UPDATE;
 IF FOUND THEN
  IF r.requested_by<>auth.uid() THEN RAISE EXCEPTION USING ERRCODE='42501',MESSAGE='Antragskennung bereits vergeben.';END IF;
  IF r.proposal IS DISTINCT FROM payload THEN RAISE EXCEPTION USING ERRCODE='40001',MESSAGE='Dieser Prüfantrag wurde bereits eingereicht. Für geänderte Angaben einen neuen Antrag beginnen.';END IF;
  RETURN jsonb_build_object('duplicate_review_required',true,'request_id',r.id,'status',r.status);
 END IF;
 matches:=private.la_duplicate_matches_v164(payload);
 IF jsonb_array_length(matches)=0 THEN RETURN private.la_workspace_core_v164(p_action,p_data);END IF;
 INSERT INTO private.la_customer_intake_requests_v164(proposed_case_id,requested_by,proposal,match_fingerprint) VALUES(cid,auth.uid(),payload,md5(matches::text)) RETURNING * INTO r;
 RETURN jsonb_build_object('duplicate_review_required',true,'request_id',r.id,'status',r.status);
END;$$;
CREATE FUNCTION private.la_customer_duplicates_v164(p_action text,p_data jsonb DEFAULT '{}') RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE role_name text:=private.la_duplicate_actor_v164();r private.la_customer_intake_requests_v164%rowtype;matches jsonb;result jsonb;target uuid;item jsonb;rows jsonb:='[]';requester_name text;requester_email text;note text;BEGIN
 IF jsonb_typeof(p_data) IS DISTINCT FROM 'object' OR octet_length(p_data::text)>12000 THEN RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Ungültige Prüfanfrage.';END IF;
 IF p_action='list' THEN
  FOR r IN SELECT * FROM private.la_customer_intake_requests_v164 q WHERE (role_name IN('admin','backoffice') OR q.requested_by=auth.uid()) AND (coalesce((p_data->>'include_closed')::boolean,false) OR q.status='pending') ORDER BY q.created_at,q.id LIMIT 100 OFFSET greatest(0,coalesce((p_data->>'offset')::int,0)) LOOP
   SELECT p.full_name,p.email INTO requester_name,requester_email FROM public.profiles p WHERE p.id=r.requested_by;
   item:=jsonb_build_object('id',r.id,'proposal',r.proposal,'status',r.status,'revision',r.revision,'requested_by_name',requester_name,'requested_by_email',requester_email,'created_at',r.created_at,'decision_note',r.decision_note,'decided_at',r.decided_at,'decided_by_name',(SELECT p.full_name FROM public.profiles p WHERE p.id=r.decided_by),'result_person_key',CASE WHEN r.result_case_id IS NOT NULL AND private.la_person_access_v93(r.proposed_case_id) THEN r.proposed_case_id WHEN r.target_person_key IS NOT NULL AND private.la_person_access_v93(r.target_person_key) THEN r.target_person_key END);
   IF role_name IN('admin','backoffice') THEN matches:=private.la_duplicate_matches_v164(r.proposal);item:=item||jsonb_build_object('matches',matches,'match_fingerprint',md5(matches::text));END IF;
   rows:=rows||jsonb_build_array(item);
  END LOOP;
  RETURN jsonb_build_object('rows',rows,'can_decide',role_name='backoffice','has_requests',EXISTS(SELECT 1 FROM private.la_customer_intake_requests_v164 q WHERE role_name IN('admin','backoffice') OR q.requested_by=auth.uid()),'pending_count',(SELECT count(*) FROM private.la_customer_intake_requests_v164 q WHERE q.status='pending' AND (role_name IN('admin','backoffice') OR q.requested_by=auth.uid())));
 ELSIF p_action='decide' THEN
  IF role_name<>'backoffice' THEN RAISE EXCEPTION USING ERRCODE='42501',MESSAGE='Nur das Backoffice darf die Neuanlage freigeben.';END IF;
  PERFORM pg_advisory_xact_lock(164,1);SELECT * INTO r FROM private.la_customer_intake_requests_v164 WHERE id=nullif(p_data->>'id','')::uuid FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION USING ERRCODE='42501',MESSAGE='Prüfantrag nicht verfügbar.';END IF;
  IF r.status<>'pending' THEN
   IF r.decided_by=auth.uid() AND r.status=p_data->>'decision' AND r.decision_note=trim(coalesce(p_data->>'note','')) AND (r.status<>'existing' OR r.target_person_key IS NOT DISTINCT FROM nullif(p_data->>'target_person_key','')::uuid) THEN RETURN jsonb_build_object('saved',true);END IF;
   RAISE EXCEPTION USING ERRCODE='40001',MESSAGE='Dieser Antrag wurde bereits entschieden. Bitte aktualisieren.';
  END IF;
  IF r.revision IS DISTINCT FROM (p_data->>'revision')::int OR coalesce(p_data->>'decision','') NOT IN('approved','existing','rejected') THEN RAISE EXCEPTION USING ERRCODE='40001',MESSAGE='Bitte den aktuellen Prüfantrag neu laden.';END IF;
  matches:=private.la_duplicate_matches_v164(r.proposal);
  IF md5(matches::text) IS DISTINCT FROM p_data->>'match_fingerprint' THEN RAISE EXCEPTION USING ERRCODE='40001',MESSAGE='Die möglichen Treffer haben sich geändert. Bitte neu laden und erneut prüfen.';END IF;
  note:=trim(coalesce(p_data->>'note',''));IF char_length(note) NOT BETWEEN 3 AND 1000 THEN RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Bitte die Entscheidung kurz begründen.';END IF;
  IF p_data->>'decision'='approved' THEN
   IF EXISTS(SELECT 1 FROM private.la_workflow_cases_v91 WHERE id=r.proposed_case_id) THEN RAISE EXCEPTION USING ERRCODE='40001',MESSAGE='Die vorgesehene Kennung ist bereits belegt. Bitte einen neuen Antrag stellen.';END IF;
   IF NOT EXISTS(SELECT 1 FROM public.profiles p JOIN public.staff_access s ON lower(s.email)=lower(p.email) AND s.is_active AND s.role=p.role WHERE p.id=r.requested_by AND p.is_active AND p.archived_at IS NULL) THEN RAISE EXCEPTION USING ERRCODE='42501',MESSAGE='Die anfragende Person ist nicht mehr aktiv. Antrag durch einen aktiven Mitarbeiter neu stellen.';END IF;
   PERFORM private.la_duplicate_proposal_v164(r.proposal);
   result:=private.la_workflow_core_v164('create',r.proposal);target:=(result->>'id')::uuid;
   UPDATE private.la_workflow_cases_v91 SET person_key=id WHERE id=target;
   IF r.proposal->>'contact_kind'='company' THEN INSERT INTO private.la_customer_kind_v95(person_key,kind,updated_by) VALUES(target,'company',auth.uid());END IF;
   UPDATE private.la_customer_intake_requests_v164 SET status='approved',result_case_id=target,decision_note=note,decided_by=auth.uid(),decided_at=now(),revision=revision+1,updated_at=now() WHERE id=r.id;
  ELSE
   IF p_data->>'decision'='existing' THEN
    target:=nullif(p_data->>'target_person_key','')::uuid;
    IF NOT EXISTS(SELECT 1 FROM jsonb_array_elements(matches) m WHERE m->>'person_key'=target::text) OR NOT private.la_person_access_v93(target) THEN RAISE EXCEPTION USING ERRCODE='42501',MESSAGE='Bitte eine verfügbare bestehende Akte aus den Treffern wählen.';END IF;
   END IF;
   UPDATE private.la_customer_intake_requests_v164 SET status=p_data->>'decision',target_person_key=target,related_customer_id=(SELECT p.id FROM public.profiles p WHERE p.id=target AND p.role='customer'),decision_note=note,decided_by=auth.uid(),decided_at=now(),revision=revision+1,updated_at=now() WHERE id=r.id;
  END IF;
  RETURN jsonb_build_object('saved',true);
 END IF;
 RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Unbekannte Prüfanfrage.';
END;$$;
CREATE FUNCTION public.la_customer_duplicates_v164(p_action text,p_data jsonb DEFAULT '{}') RETURNS jsonb LANGUAGE sql SECURITY INVOKER SET search_path='' AS $$SELECT private.la_customer_duplicates_v164(p_action,p_data)$$;
REVOKE ALL ON FUNCTION private.la_duplicate_actor_v164(),private.la_duplicate_name_v164(text),private.la_duplicate_phone_v164(text),private.la_duplicate_matches_v164(jsonb),private.la_duplicate_proposal_v164(jsonb),private.la_workspace_v93(text,jsonb),private.la_workflow_v91(text,jsonb),private.la_customer_duplicates_v164(text,jsonb),public.la_customer_duplicates_v164(text,jsonb) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION private.la_workspace_v93(text,jsonb),private.la_workflow_v91(text,jsonb),private.la_customer_duplicates_v164(text,jsonb),public.la_customer_duplicates_v164(text,jsonb) TO authenticated;
CREATE OR REPLACE FUNCTION public.la_workspace_v93(p_action text,p_data jsonb DEFAULT '{}') RETURNS jsonb LANGUAGE sql SECURITY INVOKER SET search_path='' AS $$SELECT private.la_workspace_v93(p_action,p_data)$$;
SELECT private.la_business_audit_attach_v95('private.la_customer_intake_requests_v164'::regclass);
NOTIFY pgrst,'reload schema';
