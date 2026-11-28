CREATE OR REPLACE FUNCTION private.la_budget_v121(p_action text,p_data jsonb DEFAULT '{}') RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE actor uuid:=auth.uid();me public.profiles%rowtype;cid uuid;role_name text;rest jsonb;access_row private.la_budget_access_v121%rowtype;
 item private.la_budget_items_v121%rowtype;entry private.la_budget_transactions_v121%rowtype;goal private.la_budget_goals_v121%rowtype;plan private.la_budget_freedom_v121%rowtype;
 rid uuid;v jsonb;rev integer;month_value date;day_value date;result jsonb;contract_id uuid;source_item uuid;is_plus boolean;can_write boolean;amount bigint;
BEGIN
 IF jsonb_typeof(p_data) IS DISTINCT FROM 'object' OR octet_length(p_data::text)>12000 THEN RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Ungültige Budgetangaben.';END IF;
 SELECT * INTO me FROM public.profiles WHERE id=actor AND is_active AND archived_at IS NULL;
 IF actor IS NULL OR me.id IS NULL OR me.role NOT IN('customer','admin','backoffice','advisor') THEN RAISE EXCEPTION USING ERRCODE='42501',MESSAGE='Kein Zugriff auf dieses Budget.';END IF;
 cid:=coalesce(nullif(p_data->>'customer_id','')::uuid,CASE WHEN me.role='customer' THEN actor END);
 IF me.role='customer' THEN
  IF cid IS DISTINCT FROM actor THEN RAISE EXCEPTION USING ERRCODE='42501',MESSAGE='Dieses Budget gehört nicht zu deinem Zugang.';END IF;can_write:=true;
 ELSE
  role_name:=private.la_management_role_v100();rest:=private.la_crm_rest_v80('status',NULL);
  IF role_name IS NULL OR rest->>'ok' IS DISTINCT FROM 'true' OR rest->>'locked' IS DISTINCT FROM 'false' OR NOT coalesce(private.la_wide_access_v93(cid),false) THEN RAISE EXCEPTION USING ERRCODE='42501',MESSAGE='Diese Kundenakte ist nicht verfügbar oder die Sitzung ist gesperrt.';END IF;
  can_write:=role_name IN('admin','backoffice');
 END IF;
 IF NOT EXISTS(SELECT 1 FROM public.profiles WHERE id=cid AND role='customer' AND is_active AND archived_at IS NULL) THEN RAISE EXCEPTION USING ERRCODE='42501',MESSAGE='Dieser aktive Kunden-App-Zugang ist nicht verfügbar.';END IF;
 SELECT * INTO access_row FROM private.la_budget_access_v121 WHERE customer_id=cid;is_plus:=coalesce(access_row.enabled,false);
 IF p_action='access_save' THEN
  IF role_name IS DISTINCT FROM 'admin' THEN RAISE EXCEPTION USING ERRCODE='42501',MESSAGE='Budget Plus schaltet ausschließlich der Admin frei.';END IF;
  PERFORM pg_advisory_xact_lock(hashtext('la_budget_access_v121'),hashtext(cid::text));SELECT * INTO access_row FROM private.la_budget_access_v121 WHERE customer_id=cid FOR UPDATE;
  IF coalesce(access_row.revision,0)<>coalesce((p_data->>'revision')::integer,-1) THEN RAISE EXCEPTION USING ERRCODE='40001',MESSAGE='Die Freischaltung wurde geändert. Bitte aktualisieren.';END IF;
  IF jsonb_typeof(p_data->'enabled') IS DISTINCT FROM 'boolean' THEN RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Bitte einen gültigen Freigabestatus wählen.';END IF;
  INSERT INTO private.la_budget_access_v121(customer_id,enabled,updated_by) VALUES(cid,(p_data->>'enabled')::boolean,actor) ON CONFLICT(customer_id) DO UPDATE SET enabled=excluded.enabled,revision=private.la_budget_access_v121.revision+1,updated_by=actor,updated_at=now() RETURNING * INTO access_row;
  RETURN jsonb_build_object('enabled',access_row.enabled,'revision',access_row.revision);
 END IF;
 IF p_action='access_get' THEN RETURN jsonb_build_object('enabled',is_plus,'revision',coalesce(access_row.revision,0),'can_manage',role_name='admin');END IF;
 IF p_action='bootstrap' THEN
  RETURN jsonb_build_object('plus',is_plus,'can_write',can_write,'access_revision',coalesce(access_row.revision,0),'items',coalesce((SELECT jsonb_agg(to_jsonb(i) ORDER BY i.category,i.created_at) FROM private.la_budget_items_v121 i WHERE i.customer_id=cid),'[]'),
   'goals',CASE WHEN is_plus THEN coalesce((SELECT jsonb_agg(to_jsonb(g) ORDER BY g.created_at) FROM private.la_budget_goals_v121 g WHERE g.customer_id=cid),'[]') ELSE '[]'::jsonb END,
   'freedom',coalesce((SELECT to_jsonb(q) FROM private.la_budget_freedom_v121 q WHERE q.customer_id=cid),'{}'),
   'contracts',coalesce((SELECT jsonb_agg(jsonb_build_object('id',c.id,'title',concat_ws(' · ',c.provider,c.product_name),'amount_cents',c.contribution_cents,'frequency',c.payment_frequency) ORDER BY c.provider,c.product_name) FROM public.contracts c WHERE c.customer_id=cid AND c.contribution_cents>0 AND c.payment_frequency IN('monthly','quarterly','semiannual','annual') AND coalesce(c.status,'') NOT IN('cancelled','ended','terminated') AND (c.end_date IS NULL OR c.end_date>=(now() AT TIME ZONE 'Europe/Berlin')::date)),'[]'));
 END IF;
 IF p_action IN('month','transaction_save','transaction_delete','goal_save','goal_delete') AND NOT is_plus THEN RAISE EXCEPTION USING ERRCODE='42501',MESSAGE='Für diese Funktion muss Budget Plus freigeschaltet sein.';END IF;
 IF p_action='month' THEN
  month_value:=nullif(p_data->>'month','')::date;
  IF month_value IS NULL OR extract(day FROM month_value)<>1 OR extract(year FROM month_value) NOT BETWEEN 2000 AND 2200 THEN RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Bitte einen gültigen Monat wählen.';END IF;
  RETURN coalesce((SELECT jsonb_agg(to_jsonb(t) ORDER BY t.booked_on DESC,t.created_at DESC) FROM private.la_budget_transactions_v121 t WHERE t.customer_id=cid AND t.period_month=month_value),'[]');
 END IF;
 IF NOT can_write THEN RAISE EXCEPTION USING ERRCODE='42501',MESSAGE='Budgetänderungen nehmen der Kunde, Admin oder Backoffice vor.';END IF;
 rid:=nullif(p_data->>'id','')::uuid;rev:=coalesce((p_data->>'revision')::integer,-1);v:=coalesce(p_data->'values','{}');
 IF p_action='freedom_save' THEN
  IF jsonb_typeof(v) IS DISTINCT FROM 'object' OR (SELECT count(*) FROM jsonb_object_keys(v)) NOT IN(9,12) OR EXISTS(SELECT 1 FROM jsonb_object_keys(v) k WHERE k NOT IN('monthly_income_cents','capital_cents','monthly_saving_cents','current_age','target_age','end_age','return_pct','inflation_pct','consume_capital','annual_cost_pct','tax_pct','model_version')) THEN RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Ungültige Rechenannahmen.';END IF;
  IF v ? 'model_version' THEN
   IF v->>'model_version'<>'2' OR (SELECT count(*) FROM jsonb_object_keys(v))<>12 OR NOT(v ?& ARRAY['annual_cost_pct','tax_pct']) OR jsonb_typeof(v->'annual_cost_pct') IS DISTINCT FROM 'number' OR jsonb_typeof(v->'tax_pct') IS DISTINCT FROM 'number' OR (v->>'annual_cost_pct')::numeric NOT BETWEEN 0 AND 20 OR (v->>'tax_pct')::numeric NOT BETWEEN 0 AND 60 THEN RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Bitte gültige Kosten und Steuerannahmen eingeben.';END IF;
  ELSIF (SELECT count(*) FROM jsonb_object_keys(v))<>9 OR v ?| ARRAY['annual_cost_pct','tax_pct'] THEN RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Die Modellversion fehlt.';END IF;
  -- Existing nine-field net models remain readable; no silent reinterpretation or backfill.
  IF jsonb_typeof(v->'consume_capital') IS DISTINCT FROM 'boolean' OR EXISTS(SELECT 1 FROM jsonb_each(v) e WHERE e.key<>'consume_capital' AND jsonb_typeof(e.value) IS DISTINCT FROM 'number') THEN RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Bitte gültige Rechenwerte eingeben.';END IF;
  IF (v->>'monthly_income_cents')::numeric NOT BETWEEN 1 AND 100000000000 OR (v->>'capital_cents')::numeric NOT BETWEEN 0 AND 100000000000 OR (v->>'monthly_saving_cents')::numeric NOT BETWEEN 0 AND 100000000000 OR (v->>'current_age')::numeric NOT BETWEEN 18 AND 99 OR (v->>'target_age')::numeric NOT BETWEEN 19 AND 100 OR (v->>'target_age')::numeric<=(v->>'current_age')::numeric OR (v->>'end_age')::numeric NOT BETWEEN 20 AND 120 OR ((v->>'consume_capital')::boolean AND (v->>'end_age')::numeric<=(v->>'target_age')::numeric) OR (v->>'return_pct')::numeric NOT BETWEEN 0 AND 20 OR (v->>'inflation_pct')::numeric NOT BETWEEN 0 AND 15 THEN RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Bitte Zeitraum, Beträge und Annahmen prüfen.';END IF;
  PERFORM pg_advisory_xact_lock(hashtext('la_budget_freedom_v121'),hashtext(cid::text));SELECT * INTO plan FROM private.la_budget_freedom_v121 WHERE customer_id=cid FOR UPDATE;
  IF coalesce(plan.revision,0)<>rev THEN RAISE EXCEPTION USING ERRCODE='40001',MESSAGE='Die Rechenannahmen wurden geändert. Bitte aktualisieren.';END IF;
  INSERT INTO private.la_budget_freedom_v121(customer_id,settings,updated_by) VALUES(cid,v,actor) ON CONFLICT(customer_id) DO UPDATE SET settings=excluded.settings,revision=private.la_budget_freedom_v121.revision+1,updated_by=actor,updated_at=now() RETURNING * INTO plan;RETURN to_jsonb(plan);
 END IF;
 IF rid IS NULL THEN RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Die Kennung fehlt.';END IF;
 PERFORM pg_advisory_xact_lock(hashtext('la_budget_records_v121'),hashtext(cid::text));
 IF p_action IN('item_save','item_delete') THEN
  SELECT * INTO item FROM private.la_budget_items_v121 WHERE id=rid FOR UPDATE;
  IF item.id IS NOT NULL AND item.customer_id IS DISTINCT FROM cid THEN RAISE EXCEPTION USING ERRCODE='42501',MESSAGE='Dieser Budgetposten gehört nicht zur Akte.';END IF;
  IF coalesce(item.revision,0)<>rev THEN RAISE EXCEPTION USING ERRCODE='40001',MESSAGE='Der Budgetposten wurde geändert. Bitte aktualisieren.';END IF;
  IF p_action='item_delete' THEN DELETE FROM private.la_budget_items_v121 WHERE id=rid AND customer_id=cid;RETURN jsonb_build_object('saved',true);END IF;
  IF item.id IS NULL AND (SELECT count(*) FROM private.la_budget_items_v121 WHERE customer_id=cid)>=150 THEN RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Bitte vorhandene Budgetposten zusammenfassen. Es sind höchstens 150 Posten vorgesehen.';END IF;
  contract_id:=nullif(v->>'source_contract_id','')::uuid;
  IF contract_id IS NOT NULL AND NOT EXISTS(SELECT 1 FROM public.contracts WHERE id=contract_id AND customer_id=cid) THEN RAISE EXCEPTION USING ERRCODE='42501',MESSAGE='Dieser Vertrag gehört nicht zur Kundenakte.';END IF;
  IF jsonb_typeof(v->'amount_cents') IS DISTINCT FROM 'number' OR (v->>'amount_cents')::numeric<>trunc((v->>'amount_cents')::numeric) THEN RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Bitte einen Betrag in vollen Cent angeben.';END IF;
  INSERT INTO private.la_budget_items_v121(id,customer_id,title,category,amount_cents,frequency,first_due_on,source_contract_id,created_by,updated_by)
  VALUES(rid,cid,trim(v->>'title'),v->>'category',(v->>'amount_cents')::bigint,v->>'frequency',nullif(v->>'first_due_on','')::date,contract_id,actor,actor)
  ON CONFLICT(id) DO UPDATE SET title=excluded.title,category=excluded.category,amount_cents=excluded.amount_cents,frequency=excluded.frequency,first_due_on=excluded.first_due_on,source_contract_id=excluded.source_contract_id,revision=private.la_budget_items_v121.revision+1,updated_by=actor,updated_at=now() RETURNING * INTO item;RETURN to_jsonb(item);
 ELSIF p_action IN('transaction_save','transaction_delete') THEN
  SELECT * INTO entry FROM private.la_budget_transactions_v121 WHERE id=rid FOR UPDATE;
  IF entry.id IS NOT NULL AND entry.customer_id IS DISTINCT FROM cid THEN RAISE EXCEPTION USING ERRCODE='42501',MESSAGE='Diese Zahlung gehört nicht zur Akte.';END IF;
  IF coalesce(entry.revision,0)<>rev THEN RAISE EXCEPTION USING ERRCODE='40001',MESSAGE='Die Zahlung wurde geändert. Bitte aktualisieren.';END IF;
  IF p_action='transaction_delete' THEN DELETE FROM private.la_budget_transactions_v121 WHERE id=rid AND customer_id=cid;RETURN jsonb_build_object('saved',true);END IF;
  IF entry.id IS NULL AND (SELECT count(*) FROM private.la_budget_transactions_v121 WHERE customer_id=cid AND period_month=date_trunc('month',nullif(v->>'booked_on','')::date)::date)>=2000 THEN RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='In diesem Monat sind bereits 2000 Zahlungen erfasst.';END IF;
  source_item:=nullif(v->>'item_id','')::uuid;day_value:=nullif(v->>'booked_on','')::date;amount:=(v->>'amount_cents')::bigint;
  IF day_value IS NULL OR day_value>(now() AT TIME ZONE 'Europe/Berlin')::date OR extract(year FROM day_value) NOT BETWEEN 2000 AND 2200 OR jsonb_typeof(v->'amount_cents') IS DISTINCT FROM 'number' OR (v->>'amount_cents')::numeric<>trunc((v->>'amount_cents')::numeric) THEN RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Bitte Zahlungsdatum und Betrag prüfen.';END IF;
  IF source_item IS NOT NULL THEN
   SELECT * INTO item FROM private.la_budget_items_v121 WHERE id=source_item AND customer_id=cid;
   IF item.id IS NULL OR v->>'kind' IS DISTINCT FROM (CASE item.category WHEN 'income' THEN 'income' WHEN 'reserve' THEN 'reserve' WHEN 'investment' THEN 'investment' ELSE 'expense' END) THEN RAISE EXCEPTION USING ERRCODE='42501',MESSAGE='Diese Zahlung passt nicht zum Budgetposten.';END IF;
  END IF;
  INSERT INTO private.la_budget_transactions_v121(id,customer_id,title,kind,amount_cents,booked_on,item_id,period_month,created_by,updated_by)
  VALUES(rid,cid,trim(v->>'title'),v->>'kind',amount,day_value,source_item,date_trunc('month',day_value)::date,actor,actor)
  ON CONFLICT(id) DO UPDATE SET title=excluded.title,kind=excluded.kind,amount_cents=excluded.amount_cents,booked_on=excluded.booked_on,item_id=excluded.item_id,period_month=excluded.period_month,revision=private.la_budget_transactions_v121.revision+1,updated_by=actor,updated_at=now() RETURNING * INTO entry;RETURN to_jsonb(entry);
 ELSIF p_action IN('goal_save','goal_delete') THEN
  SELECT * INTO goal FROM private.la_budget_goals_v121 WHERE id=rid FOR UPDATE;
  IF goal.id IS NOT NULL AND goal.customer_id IS DISTINCT FROM cid THEN RAISE EXCEPTION USING ERRCODE='42501',MESSAGE='Dieses Sparziel gehört nicht zur Akte.';END IF;
  IF coalesce(goal.revision,0)<>rev THEN RAISE EXCEPTION USING ERRCODE='40001',MESSAGE='Das Sparziel wurde geändert. Bitte aktualisieren.';END IF;
  IF p_action='goal_delete' THEN DELETE FROM private.la_budget_goals_v121 WHERE id=rid AND customer_id=cid;RETURN jsonb_build_object('saved',true);END IF;
  IF goal.id IS NULL AND (SELECT count(*) FROM private.la_budget_goals_v121 WHERE customer_id=cid)>=30 THEN RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Es sind höchstens 30 laufende Sparziele vorgesehen.';END IF;
  IF jsonb_typeof(v->'target_cents') IS DISTINCT FROM 'number' OR jsonb_typeof(v->'saved_cents') IS DISTINCT FROM 'number' OR (v->>'target_cents')::numeric<>trunc((v->>'target_cents')::numeric) OR (v->>'saved_cents')::numeric<>trunc((v->>'saved_cents')::numeric) OR nullif(v->>'as_of','')::date>(now() AT TIME ZONE 'Europe/Berlin')::date THEN RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Bitte Zielbetrag, tatsächlichen Sparstand und Datum prüfen.';END IF;
  INSERT INTO private.la_budget_goals_v121(id,customer_id,title,target_cents,saved_cents,as_of,image_key,created_by,updated_by)
  VALUES(rid,cid,trim(v->>'title'),(v->>'target_cents')::bigint,(v->>'saved_cents')::bigint,(v->>'as_of')::date,v->>'image_key',actor,actor)
  ON CONFLICT(id) DO UPDATE SET title=excluded.title,target_cents=excluded.target_cents,saved_cents=excluded.saved_cents,as_of=excluded.as_of,image_key=excluded.image_key,revision=private.la_budget_goals_v121.revision+1,updated_by=actor,updated_at=now() RETURNING * INTO goal;RETURN to_jsonb(goal);
 END IF;
 RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Unbekannte Budgetaktion.';
END;$$;

CREATE TABLE private.la_advisor_portraits_v123(user_id uuid PRIMARY KEY REFERENCES public.profiles(id) ON DELETE CASCADE,photo text,revision integer NOT NULL DEFAULT 1,updated_by uuid NOT NULL,updated_at timestamptz NOT NULL DEFAULT now(),CHECK(photo IS NULL OR length(photo)<=180000));
ALTER TABLE private.la_advisor_portraits_v123 ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON private.la_advisor_portraits_v123 FROM PUBLIC,anon,authenticated,service_role;
CREATE FUNCTION private.la_advisor_contact_v123(p_action text,p_data jsonb DEFAULT '{}') RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE actor uuid:=auth.uid();me public.profiles%rowtype;r private.la_advisor_portraits_v123%rowtype;rest jsonb;photo_value text;answer jsonb;
BEGIN
 SELECT * INTO me FROM public.profiles WHERE id=actor AND is_active;
 IF actor IS NULL OR me.id IS NULL THEN RAISE EXCEPTION USING ERRCODE='42501',MESSAGE='Bitte mit deinem aktiven Zugang anmelden.';END IF;
 IF p_action='customer_contact' THEN
  IF me.role<>'customer' THEN RAISE EXCEPTION USING ERRCODE='42501',MESSAGE='Dieser Kontakt ist nur für die eigene Kundenansicht bestimmt.';END IF;
  SELECT jsonb_build_object('full_name',coalesce(s.full_name,s.email),'email',s.email,'mobile',s.mobile,'photo',pic.photo)
  INTO answer FROM public.la_customer_advisors_v28 a JOIN public.staff_access s ON s.email=a.advisor_email
  LEFT JOIN public.profiles advisor ON lower(advisor.email)=lower(s.email)
  LEFT JOIN private.la_advisor_portraits_v123 pic ON pic.user_id=advisor.id
  WHERE a.customer_id=actor AND s.is_active AND s.is_customer_advisor AND (advisor.id IS NULL OR (advisor.is_active AND advisor.role IN('advisor','admin','backoffice'))) LIMIT 1;
  RETURN answer;
 END IF;
 IF me.role NOT IN('admin','backoffice','advisor') OR private.la_management_role_v100() IS NULL THEN RAISE EXCEPTION USING ERRCODE='42501',MESSAGE='Kein Zugriff auf dieses Beraterprofil.';END IF;
 rest:=private.la_crm_rest_v80('status',NULL);IF rest->>'ok' IS DISTINCT FROM 'true' OR rest->>'locked' IS DISTINCT FROM 'false' THEN RAISE EXCEPTION USING ERRCODE='42501',MESSAGE='Die CRM-Sitzung ist gesperrt oder abgelaufen.';END IF;
 IF p_action NOT IN('own_get','own_save') THEN RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Unbekannte Profilaktion.';END IF;
 PERFORM pg_advisory_xact_lock(hashtext('la_advisor_portraits_v123'),hashtext(actor::text));
 SELECT * INTO r FROM private.la_advisor_portraits_v123 WHERE user_id=actor FOR UPDATE;
 IF p_action='own_save' THEN
  IF (SELECT count(*) FROM jsonb_object_keys(p_data))<>2 OR NOT(p_data ?& ARRAY['revision','photo']) OR jsonb_typeof(p_data->'revision') IS DISTINCT FROM 'number' OR (p_data->>'revision')::numeric<>coalesce(r.revision,0) THEN RAISE EXCEPTION USING ERRCODE='40001',MESSAGE='Das Profil wurde geändert. Bitte den gespeicherten Stand neu laden.';END IF;
  photo_value:=p_data->>'photo';
  IF photo_value IS NOT NULL AND (jsonb_typeof(p_data->'photo') IS DISTINCT FROM 'string' OR length(photo_value)>180000 OR photo_value !~ '^data:image/jpeg;base64,[A-Za-z0-9+/]+={0,2}$') THEN RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Bitte ein gültiges Beraterfoto verwenden.';END IF;
  IF photo_value IS NOT NULL AND (substring(decode(split_part(photo_value,',',2),'base64') from 1 for 3)<>decode('ffd8ff','hex') OR octet_length(decode(split_part(photo_value,',',2),'base64'))>135000) THEN RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Bitte ein gültiges kompaktes JPG-Foto verwenden.';END IF;
  INSERT INTO private.la_advisor_portraits_v123(user_id,photo,updated_by) VALUES(actor,photo_value,actor) ON CONFLICT(user_id) DO UPDATE SET photo=excluded.photo,revision=private.la_advisor_portraits_v123.revision+1,updated_by=actor,updated_at=now() RETURNING * INTO r;
 END IF;
 RETURN jsonb_build_object('full_name',coalesce(me.full_name,me.email),'email',me.email,'mobile',(SELECT s.mobile FROM public.staff_access s WHERE lower(s.email)=lower(me.email) AND s.is_active),'photo',r.photo,'revision',coalesce(r.revision,0));
END;$$;
CREATE FUNCTION public.la_advisor_contact_v123(p_action text,p_data jsonb DEFAULT '{}') RETURNS jsonb LANGUAGE sql SECURITY INVOKER SET search_path='' AS $$SELECT private.la_advisor_contact_v123(p_action,p_data);$$;
REVOKE ALL ON FUNCTION private.la_advisor_contact_v123(text,jsonb),public.la_advisor_contact_v123(text,jsonb) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION private.la_advisor_contact_v123(text,jsonb),public.la_advisor_contact_v123(text,jsonb) TO authenticated;
NOTIFY pgrst,'reload schema';
