-- Compact contact editing. Existing access, private fields and audit triggers stay in force.
-- No data backfill and no new business tables or journal entries on installation.
CREATE FUNCTION private.la_contact_v101(p_action text,p_data jsonb DEFAULT '{}') RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE
 actor uuid:=auth.uid(); k uuid; p public.profiles%rowtype; m public.la_customer_master_data_v25%rowtype;
 role_name text; contact_type text; contact_kind text; fields jsonb; fingerprint jsonb; etag text;
 c private.la_workflow_cases_v91%rowtype; versions jsonb; ids uuid[]; payload jsonb; item record; v_full_name text;
BEGIN
 SELECT me.role INTO role_name FROM public.profiles me JOIN public.staff_access s ON lower(s.email)=lower(me.email) AND s.is_active AND s.role=me.role
 WHERE me.id=actor AND me.is_active AND me.archived_at IS NULL AND me.role IN('admin','backoffice');
 IF role_name IS NULL THEN RAISE EXCEPTION USING ERRCODE='42501',MESSAGE='Stammdaten bearbeiten nur Admin und Backoffice.'; END IF;
 IF coalesce(p_action,'') NOT IN('get','save') OR jsonb_typeof(p_data) IS DISTINCT FROM 'object' OR octet_length(p_data::text)>12000 THEN
  RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Ungültige Stammdatenanfrage.';
 END IF;
 k:=nullif(p_data->>'person_key','')::uuid;
 IF k IS NULL THEN RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Bitte einen Kontakt auswählen.';END IF;
 -- Lock an existing customer first. A missing master row is created only during an authorized save.
 IF p_action='save' THEN SELECT * INTO p FROM public.profiles WHERE id=k FOR UPDATE;
 ELSE SELECT * INTO p FROM public.profiles WHERE id=k;END IF;
 IF p.id IS NOT NULL AND (p.role<>'customer' OR p.archived_at IS NOT NULL) THEN
  RAISE EXCEPTION USING ERRCODE='42501',MESSAGE='Dieser Kontakt steht nicht zur Bearbeitung bereit.';
 END IF;
 SELECT coalesce((SELECT kind FROM private.la_customer_kind_v95 WHERE person_key=k),'person') INTO contact_kind;
 IF p.id IS NOT NULL THEN
  contact_type:='customer';
  IF p_action='save' THEN
   INSERT INTO public.la_customer_master_data_v25(customer_id) VALUES(k) ON CONFLICT(customer_id) DO NOTHING;
   SELECT * INTO m FROM public.la_customer_master_data_v25 WHERE customer_id=k FOR UPDATE;
  ELSE SELECT * INTO m FROM public.la_customer_master_data_v25 WHERE customer_id=k;END IF;
  fields:=jsonb_build_object('name',coalesce(p.full_name,''),'first_name',CASE WHEN m.first_name IS NULL AND m.last_name IS NULL THEN split_part(coalesce(p.full_name,''),' ',1) ELSE coalesce(m.first_name,'') END,
   'last_name',CASE WHEN m.first_name IS NULL AND m.last_name IS NULL THEN trim(substr(coalesce(p.full_name,''),length(split_part(coalesce(p.full_name,''),' ',1))+1)) ELSE coalesce(m.last_name,'') END,
   'phone',coalesce(m.phone,CASE WHEN m.mobile IS NULL THEN p.phone END,''),'mobile',coalesce(m.mobile,''),'street',coalesce(m.street,''),'house_number',coalesce(m.house_number,''),
   'postal_code',coalesce(m.postal_code,''),'city',coalesce(m.city,''),'birth_date',coalesce(m.birth_date::text,''),
   'employer',coalesce(m.employer,''),'occupation',coalesce(m.occupation,''));
  IF contact_kind='company' THEN fields:=fields||jsonb_build_object('first_name',trim(concat_ws(' ',fields->>'first_name',fields->>'last_name')),'last_name','');END IF;
  fingerprint:=jsonb_build_object('fields',fields,'email',p.email,'profile_name',p.full_name,'profile_phone',p.phone,'kind',contact_kind);
 ELSE
  contact_type:='lead';
  IF p_action='save' THEN
   PERFORM 1 FROM private.la_workflow_cases_v91 WHERE person_key=k AND kind='customer' ORDER BY id FOR UPDATE;
  END IF;
  IF EXISTS(SELECT 1 FROM private.la_workflow_cases_v91 WHERE person_key=k AND kind='customer' AND customer_id IS NOT NULL) THEN
   RAISE EXCEPTION USING ERRCODE='40001',MESSAGE='Der Kontakt wurde einer Kundenakte zugeordnet. Bitte die Kundenliste aktualisieren.';
  END IF;
  SELECT * INTO c FROM private.la_workflow_cases_v91 WHERE person_key=k AND kind='customer' AND customer_id IS NULL ORDER BY created_at,id LIMIT 1;
  IF c.id IS NULL THEN RAISE EXCEPTION USING ERRCODE='42501',MESSAGE='Dieser Kontakt steht nicht zur Bearbeitung bereit.';END IF;
  SELECT jsonb_agg(jsonb_build_object('id',w.id,'revision',w.revision) ORDER BY w.id),array_agg(w.id ORDER BY w.id) INTO versions,ids
  FROM private.la_workflow_cases_v91 w WHERE w.person_key=k AND w.kind='customer' AND w.customer_id IS NULL;
  fields:=jsonb_build_object('name',c.person_name,'email',c.person_email,'phone',c.phone);
  fingerprint:=jsonb_build_object('fields',fields,'versions',versions,'kind',contact_kind);
 END IF;
 etag:=md5(fingerprint::text);
 IF p_action='get' THEN RETURN jsonb_build_object('type',contact_type,'kind',contact_kind,'fields',fields,'etag',etag,
  'email',CASE WHEN contact_type='customer' THEN p.email ELSE fields->>'email' END,'is_active',coalesce(p.is_active,true));END IF;
 IF etag IS DISTINCT FROM p_data->>'etag' THEN RAISE EXCEPTION USING ERRCODE='40001',MESSAGE='Der Kontakt wurde zwischenzeitlich geändert. Bitte schließen und erneut öffnen, damit nichts überschrieben wird.';END IF;
 payload:=p_data->'fields';
 IF jsonb_typeof(payload) IS DISTINCT FROM 'object' OR coalesce(p_data->>'kind','') NOT IN('person','company') THEN
  RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Bitte gültige Stammdaten angeben.';
 END IF;
 FOR item IN SELECT key,value FROM jsonb_each(payload) LOOP
  IF jsonb_typeof(item.value)<>'string' OR char_length(item.value#>>'{}')>254 THEN RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Bitte gültige Textangaben verwenden.';END IF;
 END LOOP;
 IF contact_type='customer' THEN
  IF NOT payload ?& array['first_name','last_name','phone','mobile','street','house_number','postal_code','city','birth_date','employer','occupation'] THEN RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Die Stammdaten sind unvollständig übertragen. Bitte erneut öffnen.';END IF;
  v_full_name:=trim(concat_ws(' ',nullif(trim(payload->>'first_name'),''),nullif(trim(payload->>'last_name'),'')));
  IF char_length(v_full_name) NOT BETWEEN 1 AND 160 OR char_length(payload->>'phone')>40 OR char_length(payload->>'mobile')>40
   OR char_length(payload->>'street')>120 OR char_length(payload->>'house_number')>20 OR char_length(payload->>'postal_code')>12
   OR char_length(payload->>'city')>120 OR char_length(payload->>'employer')>160 OR char_length(payload->>'occupation')>160 THEN
   RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Bitte Name und Kontaktdaten innerhalb der Feldlängen angeben.';END IF;
  IF nullif(payload->>'birth_date','') IS NOT NULL AND ((payload->>'birth_date') !~ '^\d{4}-\d{2}-\d{2}$' OR (payload->>'birth_date')::date>(now() AT TIME ZONE 'Europe/Berlin')::date) THEN
   RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Bitte ein gültiges Geburtsdatum angeben.';END IF;
  UPDATE public.la_customer_master_data_v25 SET first_name=nullif(trim(payload->>'first_name'),''),last_name=nullif(trim(payload->>'last_name'),''),
   phone=nullif(trim(payload->>'phone'),''),mobile=nullif(trim(payload->>'mobile'),''),street=nullif(trim(payload->>'street'),''),house_number=nullif(trim(payload->>'house_number'),''),
   postal_code=nullif(trim(payload->>'postal_code'),''),city=nullif(trim(payload->>'city'),''),birth_date=nullif(payload->>'birth_date','')::date,
   employer=nullif(trim(payload->>'employer'),''),occupation=nullif(trim(payload->>'occupation'),'') WHERE customer_id=k;
  UPDATE public.profiles SET full_name=v_full_name,phone=coalesce(nullif(trim(payload->>'mobile'),''),nullif(trim(payload->>'phone'),'')) WHERE id=k;
 ELSE
  IF NOT payload ?& array['name','email','phone'] OR char_length(trim(coalesce(payload->>'name',''))) NOT BETWEEN 1 AND 160
   OR char_length(payload->>'phone')>80 OR (payload->>'email'<>'' AND payload->>'email' !~ '^[^[:space:]@]+@[^[:space:]@]+$') THEN
   RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Bitte Name und gültige Kontaktdaten angeben.';END IF;
  UPDATE private.la_workflow_cases_v91 SET person_name=trim(payload->>'name'),person_email=lower(trim(payload->>'email')),phone=trim(payload->>'phone'),revision=revision+1,updated_at=now()
  WHERE id=ANY(ids) AND kind='customer' AND customer_id IS NULL;
 END IF;
 -- Kind changes preserve existing relationships; only their corresponding context is shown.
 IF contact_kind IS DISTINCT FROM p_data->>'kind' THEN
  INSERT INTO private.la_customer_kind_v95(person_key,kind,updated_by) VALUES(k,p_data->>'kind',actor)
  ON CONFLICT(person_key) DO UPDATE SET kind=excluded.kind,updated_by=actor,updated_at=now();
 END IF;
 RETURN private.la_contact_v101('get',jsonb_build_object('person_key',k));
END;$$;
CREATE FUNCTION public.la_contact_v101(p_action text,p_data jsonb DEFAULT '{}') RETURNS jsonb LANGUAGE sql SECURITY INVOKER SET search_path='' AS $$SELECT private.la_contact_v101(p_action,p_data);$$;
REVOKE ALL ON FUNCTION private.la_contact_v101(text,jsonb),public.la_contact_v101(text,jsonb) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION private.la_contact_v101(text,jsonb),public.la_contact_v101(text,jsonb) TO authenticated;
NOTIFY pgrst,'reload schema';
