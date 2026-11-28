-- P09-D04: change only the standard, unresolved concept decision check.
-- Serialize the snapshot update with workflow saves and case creation.
LOCK TABLE private.la_workflow_settings_v91, private.la_workflow_cases_v91 IN SHARE ROW EXCLUSIVE MODE;

WITH target AS (
 SELECT w.id,(s.ord-1)::text AS si,(ch.ord-1)::text AS ci
 FROM private.la_workflow_settings_v91 w
 CROSS JOIN LATERAL jsonb_array_elements(w.templates->'customer'->'steps') WITH ORDINALITY s(value,ord)
 CROSS JOIN LATERAL jsonb_array_elements(s.value->'checks') WITH ORDINALITY ch(value,ord)
 WHERE s.value->>'id'='concept' AND ch.value->>'id'='c3'
 AND ch.value->>'label'='Entscheidung und nächste Schritte dokumentiert'
)
UPDATE private.la_workflow_settings_v91 w
SET templates=jsonb_set(jsonb_set(w.templates,ARRAY['customer','steps',t.si,'checks',t.ci,'label'],'"Kundenentscheidung und nächste Schritte dokumentiert"'::jsonb),'{customer,version}',to_jsonb(w.revision+1)),
 revision=w.revision+1,updated_at=now()
FROM target t WHERE w.id=t.id;

WITH target AS (
 SELECT c.id,(s.ord-1)::text AS si,(ch.ord-1)::text AS ci
 FROM private.la_workflow_cases_v91 c
 CROSS JOIN LATERAL jsonb_array_elements(c.template->'steps') WITH ORDINALITY s(value,ord)
 CROSS JOIN LATERAL jsonb_array_elements(s.value->'checks') WITH ORDINALITY ch(value,ord)
 WHERE c.kind='customer' AND c.case_type='consultation' AND c.lifecycle<>'closed'
 AND coalesce(c.steps->'concept'->>'status','open') NOT IN('done','na')
 AND nullif(c.steps->'concept'->>'completed_at','') IS NULL
 AND coalesce(c.steps->'concept'->'checks'->>'c3','false')='false'
 AND coalesce(c.steps->'concept'->'measures'->'c3'->>'status','open') NOT IN('done','na')
 AND s.value->>'id'='concept' AND ch.value->>'id'='c3'
 AND ch.value->>'label'='Entscheidung und nächste Schritte dokumentiert'
)
UPDATE private.la_workflow_cases_v91 c
SET template=jsonb_set(jsonb_set(c.template,ARRAY['steps',t.si,'checks',t.ci,'label'],'"Kundenentscheidung und nächste Schritte dokumentiert"'::jsonb),'{version}',to_jsonb(coalesce((c.template->>'version')::integer,1)+1)),
 revision=c.revision+1,updated_at=now()
FROM target t WHERE c.id=t.id;

-- An entry is both the immutable confirmation and the internal role-inbox message.
-- No mail or customer-chat side effects. Reads are individual to staff members.
CREATE TABLE private.la_concept_revenue_v171 (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 case_id uuid NOT NULL REFERENCES private.la_workflow_cases_v91(id) ON DELETE CASCADE,
 revision integer NOT NULL CHECK (revision>0),
 ae numeric(20,6) NOT NULL CHECK (ae>=0),
 credited_profile_id uuid,
 credited_email text NOT NULL,
 credited_name text NOT NULL,
 sale_day date,
 confirmed_by uuid NOT NULL,
 confirmed_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 UNIQUE(case_id,revision)
);
CREATE INDEX la_concept_revenue_period_v171 ON private.la_concept_revenue_v171(sale_day,case_id,revision DESC);
CREATE INDEX la_concept_revenue_recent_v171 ON private.la_concept_revenue_v171(confirmed_at DESC,id);
CREATE TABLE private.la_concept_revenue_notification_seen_v171 (
 recipient_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
 entry_id uuid NOT NULL REFERENCES private.la_concept_revenue_v171(id) ON DELETE CASCADE,
 seen_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 PRIMARY KEY(recipient_id,entry_id)
);
CREATE INDEX la_concept_revenue_seen_entry_v171 ON private.la_concept_revenue_notification_seen_v171(entry_id);
ALTER TABLE private.la_concept_revenue_v171 ENABLE ROW LEVEL SECURITY;
ALTER TABLE private.la_concept_revenue_notification_seen_v171 ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON private.la_concept_revenue_v171,private.la_concept_revenue_notification_seen_v171 FROM PUBLIC,anon,authenticated,service_role;

CREATE FUNCTION private.la_concept_revenue_v171(p_action text,p_data jsonb) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE
 actor uuid:=auth.uid();
 actor_role text:=private.la_management_role_v100();
 c private.la_workflow_cases_v91%rowtype;
 entry private.la_concept_revenue_v171%rowtype;
 amount numeric;
 unit text;
 editable boolean;
 result jsonb;
 period_start date;
 period_end date;
 owner_name text;
 owner_id uuid;
BEGIN
 IF actor IS NULL OR actor_role IS NULL OR NOT coalesce(private.la_crm_session_open_v132(),false) THEN
  RAISE EXCEPTION USING ERRCODE='42501',MESSAGE='Bitte das CRM mit deinem Mitarbeiterkonto entsperren.';
 END IF;
 IF p_action='report' THEN
  IF actor_role<>'admin' THEN RAISE EXCEPTION USING ERRCODE='42501',MESSAGE='Die VP-Umsätze stehen der Geschäftsführung zur Verfügung.';END IF;
  IF coalesce(p_data->>'period','') NOT IN ('week','month') OR coalesce(p_data->>'day','') !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' THEN
   RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Bitte Woche oder Monat und ein gültiges Datum auswählen.';
  END IF;
  period_start:=date_trunc(p_data->>'period',(p_data->>'day')::date::timestamp)::date;
  period_end:=CASE WHEN p_data->>'period'='week' THEN period_start+7 ELSE (period_start+interval '1 month')::date END;
  WITH latest AS (
   SELECT DISTINCT ON(e.case_id) e.case_id,coalesce(e.credited_profile_id::text,p.id::text,e.credited_email) AS vp_key,e.credited_name,e.ae
   FROM private.la_concept_revenue_v171 e LEFT JOIN public.profiles p ON e.credited_profile_id IS NULL AND lower(p.email)=e.credited_email AND p.role IN ('admin','backoffice','advisor')
   WHERE e.sale_day>=period_start AND e.sale_day<period_end
    AND private.la_wf_access_v91(e.case_id,false)
   ORDER BY e.case_id,e.revision DESC
  ), totals AS (
   SELECT vp_key,max(credited_name) AS name,sum(ae) AS ae FROM latest GROUP BY vp_key
  ), roster AS (
   SELECT coalesce(p.id::text,lower(s.email)) AS vp_key,coalesce(nullif(s.full_name,''),s.email) AS name
   FROM public.staff_access s LEFT JOIN public.profiles p ON lower(p.email)=lower(s.email) AND p.role=s.role
   WHERE s.is_active AND (s.role='advisor' OR s.is_customer_advisor)
  ), combined AS (
   SELECT coalesce(roster.vp_key,t.vp_key) AS vp_key,coalesce(roster.name,t.name) AS name,
    coalesce(t.ae,0) AS ae FROM roster FULL JOIN totals t ON t.vp_key=roster.vp_key
  )
  SELECT jsonb_build_object('start',period_start,'end',period_end-1,'total_ae',coalesce(sum(ae),0)::text,
   'rows',coalesce(jsonb_agg(jsonb_build_object('name',name,'key',vp_key,'ae',ae::text) ORDER BY ae DESC,name,vp_key),'[]'::jsonb))
   INTO result FROM combined;
  RETURN result;
 END IF;
 IF p_action IN ('inbox','seen') THEN
  IF actor_role NOT IN ('admin','backoffice') THEN RAISE EXCEPTION USING ERRCODE='42501',MESSAGE='Umsatzmeldungen sind für Geschäftsführung und Backoffice bestimmt.';END IF;
  IF p_action='seen' THEN
   INSERT INTO private.la_concept_revenue_notification_seen_v171(recipient_id,entry_id)
   SELECT actor,e.id FROM private.la_concept_revenue_v171 e
   WHERE e.id=(p_data->>'id')::uuid AND private.la_wf_access_v91(e.case_id,false)
   ON CONFLICT DO NOTHING;
   RETURN jsonb_build_object('saved',true);
  END IF;
  SELECT coalesce(jsonb_agg(to_jsonb(n) ORDER BY (n.seen_at IS NULL) DESC,n.confirmed_at DESC,n.id),'[]'::jsonb) INTO result FROM (
   SELECT e.id,e.case_id,e.revision,e.ae::text AS ae,e.confirmed_at,w.person_name,e.credited_name,reader.seen_at
   FROM private.la_concept_revenue_v171 e JOIN private.la_workflow_cases_v91 w ON w.id=e.case_id
   LEFT JOIN private.la_concept_revenue_notification_seen_v171 reader ON reader.recipient_id=actor AND reader.entry_id=e.id
   WHERE private.la_wf_access_v91(e.case_id,false)
   ORDER BY (reader.seen_at IS NULL) DESC,e.confirmed_at DESC,e.id LIMIT 100
  ) n;
  RETURN result;
 END IF;
 IF p_action NOT IN ('get','confirm') OR p_action IS NULL THEN RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Unbekannte Umsatzaktion.';END IF;
 IF p_action='confirm' THEN
  SELECT * INTO c FROM private.la_workflow_cases_v91 WHERE id=(p_data->>'case_id')::uuid FOR UPDATE;
 ELSE
  SELECT * INTO c FROM private.la_workflow_cases_v91 WHERE id=(p_data->>'case_id')::uuid;
 END IF;
 IF c.id IS NULL OR c.kind<>'customer' OR c.case_type<>'consultation'
    OR NOT coalesce(private.la_wf_access_v91(c.id,false),false)
    OR NOT EXISTS(SELECT 1 FROM jsonb_array_elements(c.template->'steps') s WHERE s->>'id'='concept') THEN
  RAISE EXCEPTION USING ERRCODE='42501',MESSAGE='Dieses Konzeptgespräch ist für dein Konto nicht verfügbar.';
 END IF;
 editable:=c.lifecycle<>'closed' AND private.la_wf_access_v91(c.id,true) AND
  (private.la_wf_access_before_rep_v133(c.id,true) OR private.la_rep_context_v133(c.id)->>'step_id'='concept');
 SELECT * INTO entry FROM private.la_concept_revenue_v171 WHERE case_id=c.id ORDER BY revision DESC LIMIT 1;
 IF p_action='confirm' THEN
  IF NOT coalesce(editable,false) THEN RAISE EXCEPTION USING ERRCODE='42501',MESSAGE='Keine Umsatzänderung in diesem Vorgang möglich.';END IF;
  unit:=p_data->>'unit';
  IF unit IS NULL OR unit NOT IN ('ep','ae') OR coalesce(p_data->>'value','') !~ '^[0-9]{1,14}([.][0-9]{1,6})?$' THEN
   RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Bitte einen gültigen Umsatz mit höchstens sechs Nachkommastellen eingeben.';
  END IF;
  amount:=(p_data->>'value')::numeric * CASE unit WHEN 'ep' THEN 28 ELSE 1 END;
  IF amount>=100000000000000 THEN RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Der Umsatz ist zu groß.';END IF;
  IF entry.id IS NULL OR entry.ae<>amount THEN
   IF coalesce(entry.revision,0) IS DISTINCT FROM (p_data->>'revision')::integer THEN
    RAISE EXCEPTION USING ERRCODE='40001',MESSAGE='Der Umsatz wurde inzwischen geändert. Bitte den aktuellen Stand neu laden.';
   END IF;
   SELECT coalesce(nullif(s.full_name,''),s.email),p.id INTO owner_name,owner_id
   FROM public.staff_access s LEFT JOIN public.profiles p ON lower(p.email)=lower(s.email) AND p.role=s.role WHERE lower(s.email)=lower(c.owner_email);
   INSERT INTO private.la_concept_revenue_v171(case_id,revision,ae,confirmed_by,credited_profile_id,credited_email,credited_name,sale_day)
   VALUES(c.id,coalesce(entry.revision,0)+1,amount,actor,
    CASE WHEN entry.sale_day IS NULL THEN owner_id ELSE entry.credited_profile_id END,
    CASE WHEN entry.sale_day IS NULL THEN lower(c.owner_email) ELSE entry.credited_email END,
    CASE WHEN entry.sale_day IS NULL THEN coalesce(owner_name,c.owner_email) ELSE entry.credited_name END,
    coalesce(entry.sale_day,CASE WHEN amount>0 THEN (clock_timestamp() AT TIME ZONE 'Europe/Berlin')::date END))
   RETURNING * INTO entry;
   PERFORM private.la_wf_event_v91(c.id,'Umsatz im Konzeptgespräch bestätigt',jsonb_build_object('step','concept'));
  END IF;
 END IF;
 RETURN jsonb_build_object('ae',coalesce(entry.ae,0)::text,'revision',coalesce(entry.revision,0),'confirmed_at',entry.confirmed_at,'editable',coalesce(editable,false));
END;$$;
CREATE FUNCTION public.la_concept_revenue_v171(p_action text,p_data jsonb DEFAULT '{}') RETURNS jsonb
LANGUAGE sql SECURITY INVOKER SET search_path='' AS $$ SELECT private.la_concept_revenue_v171(p_action,p_data) $$;
REVOKE ALL ON FUNCTION private.la_concept_revenue_v171(text,jsonb),public.la_concept_revenue_v171(text,jsonb) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION private.la_concept_revenue_v171(text,jsonb),public.la_concept_revenue_v171(text,jsonb) TO authenticated;
NOTIFY pgrst,'reload schema';
