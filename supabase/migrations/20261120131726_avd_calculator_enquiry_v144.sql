CREATE TABLE private.la_avd_enquiries_v144(
 id uuid PRIMARY KEY,customer_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
 payload jsonb NOT NULL CHECK(jsonb_typeof(payload)='object' AND octet_length(payload::text)<20000),
 form_text text NOT NULL CHECK(length(form_text) BETWEEN 20 AND 4000),
 mail_key text NOT NULL UNIQUE CHECK(mail_key ~ '^[a-f0-9]{64}$'),
 message_id uuid UNIQUE REFERENCES public.la_chat_messages_v30(id) ON DELETE SET NULL,
 consent_version text NOT NULL CHECK(consent_version='AVD-Anfrage-2026-11-20'),
 created_by uuid NOT NULL,created_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
CREATE INDEX la_avd_customer_created_v144 ON private.la_avd_enquiries_v144(customer_id,created_at DESC);
ALTER TABLE private.la_avd_enquiries_v144 ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON private.la_avd_enquiries_v144 FROM PUBLIC,anon,authenticated,service_role;
SELECT private.la_business_audit_attach_v95('private.la_avd_enquiries_v144'::regclass);

-- This facade is server-only. The Edge Function verifies the customer's token before calling it.
CREATE FUNCTION private.la_avd_enquiry_v144(p_customer uuid,p_action text,p_data jsonb DEFAULT '{}') RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE h private.la_avd_enquiries_v144%rowtype;p public.profiles%rowtype;m public.la_mail_outbox_v48%rowtype;rid uuid;mid uuid;
BEGIN
 IF p_action IS NULL OR p_action NOT IN('get','prepare') OR jsonb_typeof(p_data) IS DISTINCT FROM 'object' OR octet_length(p_data::text)>24000 THEN RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Ungültige Anfrage.';END IF;
 SELECT x.* INTO p FROM public.profiles x JOIN auth.users u ON u.id=x.id AND u.email_confirmed_at IS NOT NULL AND lower(u.email)=lower(x.email) WHERE x.id=p_customer AND x.role='customer' AND x.is_active AND x.archived_at IS NULL;
 IF p.id IS NULL THEN RAISE EXCEPTION USING ERRCODE='42501',MESSAGE='Ein aktives bestätigtes Kundenkonto ist erforderlich.';END IF;
 rid:=nullif(p_data->>'id','')::uuid;IF rid IS NULL THEN RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Anfragenummer fehlt.';END IF;
 PERFORM pg_advisory_xact_lock(hashtext('la_avd_enquiry_v144'),hashtext(p_customer::text));
 SELECT * INTO h FROM private.la_avd_enquiries_v144 WHERE id=rid AND customer_id=p_customer;
 IF p_action='prepare' AND h.id IS NULL THEN
  IF EXISTS(SELECT 1 FROM private.la_avd_enquiries_v144 WHERE id=rid) THEN RAISE EXCEPTION USING ERRCODE='42501',MESSAGE='Diese Anfragenummer ist nicht verfügbar.';END IF;
  IF (SELECT count(*) FROM private.la_avd_enquiries_v144 WHERE customer_id=p_customer AND created_at>now()-interval '24 hours')>=3 THEN RAISE EXCEPTION USING ERRCODE='53400',MESSAGE='Deine Anfragen sind gespeichert. Bitte warte auf unsere Rückmeldung.';END IF;
  IF p_data->'consent' IS DISTINCT FROM 'true'::jsonb OR p_data->>'consent_version' IS DISTINCT FROM 'AVD-Anfrage-2026-11-20' OR jsonb_typeof(p_data->'payload') IS DISTINCT FROM 'object' OR length(coalesce(p_data->>'form_text','')) NOT BETWEEN 20 AND 4000 OR coalesce(p_data->>'mail_key','') !~ '^[a-f0-9]{64}$' THEN RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Angaben und Übermittlung bitte ausdrücklich bestätigen.';END IF;
  -- Business audit and the existing chat/intake guards see the actual verified customer.
  PERFORM set_config('request.jwt.claim.sub',p_customer::text,true);
  PERFORM set_config('request.jwt.claims',jsonb_build_object('sub',p_customer,'role','customer')::text,true);
  INSERT INTO public.la_chat_messages_v30(customer_id,body) VALUES(p_customer,p_data->>'form_text') RETURNING id INTO mid;
  INSERT INTO private.la_avd_enquiries_v144(id,customer_id,payload,form_text,mail_key,message_id,consent_version,created_by)
  VALUES(rid,p_customer,p_data->'payload',p_data->>'form_text',p_data->>'mail_key',mid,p_data->>'consent_version',p_customer) RETURNING * INTO h;
 END IF;
 IF h.id IS NULL THEN RETURN NULL;END IF;
 SELECT * INTO m FROM public.la_mail_outbox_v48 WHERE key_hash=h.mail_key;
 RETURN to_jsonb(h)||jsonb_build_object('state',coalesce(m.state,'pending'),'retryable',m.key_hash IS NULL OR(m.state='rejected' AND m.attempts<3),'mail_error',m.error_code);
END;$$;
CREATE FUNCTION public.la_avd_enquiry_v144(p_customer uuid,p_action text,p_data jsonb DEFAULT '{}') RETURNS jsonb LANGUAGE sql SECURITY INVOKER SET search_path='' AS $$SELECT private.la_avd_enquiry_v144(p_customer,p_action,p_data);$$;
REVOKE ALL ON FUNCTION private.la_avd_enquiry_v144(uuid,text,jsonb),public.la_avd_enquiry_v144(uuid,text,jsonb) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION private.la_avd_enquiry_v144(uuid,text,jsonb),public.la_avd_enquiry_v144(uuid,text,jsonb) TO service_role;
GRANT USAGE ON SCHEMA private TO service_role;
NOTIFY pgrst,'reload schema';
