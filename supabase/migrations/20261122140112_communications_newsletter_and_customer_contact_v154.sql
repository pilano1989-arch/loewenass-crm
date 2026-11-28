-- P06-D06: two NRW workdays; central internal messages, consent-based newsletters and exit service mail.
CREATE FUNCTION private.la_contact_due_v154(d date) RETURNS date LANGUAGE plpgsql IMMUTABLE SET search_path='' AS $$
DECLARE n integer:=0;r date:=d;BEGIN IF d IS NULL THEN RETURN NULL;END IF;WHILE n<2 LOOP r:=r+1;IF extract(isodow FROM r)<=5 AND NOT EXISTS(SELECT 1 FROM private.la_nrw_holidays_v136(extract(year FROM r)::integer) WHERE holiday=r) THEN n:=n+1;END IF;END LOOP;RETURN r;END;$$;
ALTER TABLE private.la_handover_customer_info_v153 ADD first_attempt_on date,ADD first_attempt_advisor text;
-- Keep the first real attempt for the current advisor, including a later successful follow-up.
CREATE FUNCTION private.la_contact_first_attempt_v154() RETURNS trigger LANGUAGE plpgsql SET search_path='' AS $$
BEGIN
 IF NEW.status<>'open' THEN
  IF TG_OP='INSERT' OR OLD.first_attempt_on IS NULL OR lower(coalesce(OLD.first_attempt_advisor,''))<>lower(NEW.advisor_email) THEN NEW.first_attempt_on:=NEW.contacted_on;
  ELSE NEW.first_attempt_on:=least(OLD.first_attempt_on,NEW.contacted_on);END IF;
  NEW.first_attempt_advisor:=NEW.advisor_email;
 ELSIF TG_OP='UPDATE' THEN NEW.first_attempt_on:=NULL;NEW.first_attempt_advisor:=NULL;END IF;RETURN NEW;
END;$$;
CREATE TRIGGER contact_first_attempt_v154 BEFORE INSERT OR UPDATE OF status,contacted_on,advisor_email ON private.la_handover_customer_info_v153 FOR EACH ROW EXECUTE FUNCTION private.la_contact_first_attempt_v154();
ALTER FUNCTION private.la_handover_customer_info_json_v153(private.la_vp_handovers_v143) RENAME TO la_handover_customer_info_base_v154;
CREATE FUNCTION private.la_handover_customer_info_json_v153(h private.la_vp_handovers_v143) RETURNS jsonb LANGUAGE sql STABLE SET search_path='' AS $$
 WITH b AS(SELECT private.la_handover_customer_info_base_v154(h) d),r AS(SELECT x||jsonb_build_object('first_attempt_due_on',private.la_contact_due_v154(greatest((h.assigned_at AT TIME ZONE 'Europe/Berlin')::date,(x->>'current_assigned_on')::date)),
 'first_attempt_required',(x->>'pending')::boolean AND((x->>'first_attempt_on') IS NULL OR lower(coalesce(x->>'first_attempt_advisor',''))<>lower(coalesce(x->>'current_advisor_email',''))),'first_attempt_overdue',(x->>'pending')::boolean AND ((x->>'first_attempt_on') IS NULL OR lower(coalesce(x->>'first_attempt_advisor',''))<>lower(coalesce(x->>'current_advisor_email',''))) AND (now() AT TIME ZONE 'Europe/Berlin')::date>private.la_contact_due_v154(greatest((h.assigned_at AT TIME ZONE 'Europe/Berlin')::date,(x->>'current_assigned_on')::date))) v FROM b,jsonb_array_elements(d->'rows') x)
 SELECT d||jsonb_build_object('rows',coalesce((SELECT jsonb_agg(v) FROM r),'[]'),'first_attempt_due_on',(SELECT min((v->>'first_attempt_due_on')::date) FROM r WHERE(v->>'pending')::boolean AND((v->>'first_attempt_on') IS NULL OR lower(coalesce(v->>'first_attempt_advisor',''))<>lower(coalesce(v->>'current_advisor_email',''))))) FROM b;
$$;
-- Add a real due date to the existing workdesk task, without inventing a contact result.
DO $$DECLARE src text;BEGIN SELECT pg_get_functiondef('private.la_team_workdesk_v132(jsonb)'::regprocedure) INTO src;src:=replace(src,'''due_at'',NULL,''status'',''open''','''due_at'',(private.la_handover_customer_info_json_v153(h)->>''first_attempt_due_on''),''status'',''open''');EXECUTE src;END;$$;

CREATE TABLE private.la_newsletter_preferences_v154(
 customer_id uuid PRIMARY KEY REFERENCES public.profiles(id) ON DELETE CASCADE,email text NOT NULL,
 status text NOT NULL CHECK(status IN('pending','subscribed','unsubscribed')),consent_version text NOT NULL,consent_text text NOT NULL,
 requested_at timestamptz NOT NULL,confirmed_at timestamptz,withdrawn_at timestamptz,revision integer NOT NULL DEFAULT 1,updated_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
CREATE TABLE private.la_newsletter_token_v154(
 customer_id uuid PRIMARY KEY REFERENCES public.profiles(id) ON DELETE CASCADE,request_id uuid NOT NULL,confirm_token text NOT NULL,unsubscribe_token text NOT NULL,
 expires_at timestamptz NOT NULL,created_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
CREATE TABLE private.la_communications_v154(
 id uuid PRIMARY KEY,kind text NOT NULL CHECK(kind IN('team','newsletter','handover')),handover_id uuid REFERENCES private.la_vp_handovers_v143(id),
 lifecycle text NOT NULL DEFAULT 'scheduled' CHECK(lifecycle IN('draft','scheduled','cancelled')),send_at timestamptz,approved_by uuid REFERENCES public.profiles(id),revision integer NOT NULL DEFAULT 1,
 subject text NOT NULL CHECK(length(subject) BETWEEN 3 AND 160 AND subject!~E'[\r\n]'),body text NOT NULL CHECK(length(body) BETWEEN 3 AND 10000),scope_hash text NOT NULL,
 created_by uuid NOT NULL REFERENCES public.profiles(id),created_at timestamptz NOT NULL DEFAULT clock_timestamp(),CHECK((kind='handover')=(handover_id IS NOT NULL))
);
CREATE TABLE private.la_communication_delivery_v154(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),campaign_id uuid NOT NULL REFERENCES private.la_communications_v154(id) ON DELETE CASCADE,
 recipient_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,email text NOT NULL,name text NOT NULL,body text NOT NULL,
 info_id uuid REFERENCES private.la_handover_customer_info_v153(id) ON DELETE CASCADE,info_revision integer,advisor_email text,mail_key text NOT NULL,
 skipped boolean NOT NULL DEFAULT false,skip_reason text,proof_recorded boolean NOT NULL DEFAULT false,
 UNIQUE(campaign_id,recipient_id),UNIQUE(campaign_id,email)
);
ALTER TABLE private.la_newsletter_preferences_v154 ENABLE ROW LEVEL SECURITY;
ALTER TABLE private.la_newsletter_token_v154 ENABLE ROW LEVEL SECURITY;
ALTER TABLE private.la_communications_v154 ENABLE ROW LEVEL SECURITY;
ALTER TABLE private.la_communication_delivery_v154 ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON private.la_newsletter_preferences_v154,private.la_newsletter_token_v154,private.la_communications_v154,private.la_communication_delivery_v154 FROM PUBLIC,anon,authenticated,service_role;
SELECT private.la_business_audit_attach_v95('private.la_newsletter_preferences_v154'::regclass);
SELECT private.la_business_audit_attach_v95('private.la_communications_v154'::regclass);

CREATE FUNCTION private.la_newsletter_text_v154() RETURNS text LANGUAGE sql IMMUTABLE SET search_path='' AS $$SELECT 'Ich möchte per E-Mail den Newsletter der Löwen Assurance GmbH mit Neuigkeiten und Angeboten zu Versicherungen, Geldanlage und Finanzplanung erhalten. Die Anmeldung ist freiwillig; ich kann sie jederzeit über den Abmeldelink oder in der App widerrufen.'::text;$$;
CREATE FUNCTION private.la_communications_guard_v154() RETURNS void LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $$
BEGIN IF coalesce(private.la_management_role_v100(),'') NOT IN('admin','backoffice') OR NOT private.la_crm_session_open_v132() THEN RAISE EXCEPTION USING ERRCODE='42501',MESSAGE='Nachrichten verfassen Admin und Backoffice mit entsperrter CRM-Sitzung.';END IF;END;$$;
CREATE FUNCTION private.la_newsletter_v154(p_action text,p_data jsonb) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE me uuid:=auth.uid();p public.profiles%rowtype;r private.la_newsletter_preferences_v154%rowtype;k private.la_newsletter_token_v154%rowtype;
BEGIN
 SELECT * INTO p FROM public.profiles WHERE id=me AND role='customer' AND is_active AND archived_at IS NULL;
 IF p.id IS NULL THEN RAISE EXCEPTION USING ERRCODE='42501',MESSAGE='Bitte im aktiven Kundenkonto anmelden.';END IF;
 SELECT * INTO r FROM private.la_newsletter_preferences_v154 WHERE customer_id=me FOR UPDATE;
 IF p_action='request' THEN
  IF p_data->'consent' IS DISTINCT FROM 'true'::jsonb OR p_data->>'version' IS DISTINCT FROM '2026-11-22' THEN RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Die freiwillige Newsletter-Anmeldung bitte ausdrücklich bestätigen.';END IF;
  IF r.status='subscribed' AND r.email=lower(p.email) THEN RETURN jsonb_build_object('status','subscribed');END IF;
  IF r.status='pending' AND r.email=lower(p.email) AND r.requested_at>clock_timestamp()-interval '48 hours' THEN SELECT * INTO k FROM private.la_newsletter_token_v154 WHERE customer_id=me;RETURN jsonb_build_object('status','pending','request_id',k.request_id);END IF;
  INSERT INTO private.la_newsletter_preferences_v154(customer_id,email,status,consent_version,consent_text,requested_at) VALUES(me,lower(p.email),'pending','2026-11-22',private.la_newsletter_text_v154(),clock_timestamp())
   ON CONFLICT(customer_id) DO UPDATE SET email=excluded.email,status='pending',consent_version=excluded.consent_version,consent_text=excluded.consent_text,requested_at=excluded.requested_at,confirmed_at=NULL,withdrawn_at=NULL,revision=la_newsletter_preferences_v154.revision+1,updated_at=clock_timestamp();
  INSERT INTO private.la_newsletter_token_v154(customer_id,request_id,confirm_token,unsubscribe_token,expires_at) VALUES(me,gen_random_uuid(),encode(extensions.gen_random_bytes(32),'hex'),encode(extensions.gen_random_bytes(32),'hex'),clock_timestamp()+interval '48 hours')
   ON CONFLICT(customer_id) DO UPDATE SET request_id=excluded.request_id,confirm_token=excluded.confirm_token,expires_at=excluded.expires_at RETURNING * INTO k;
  RETURN jsonb_build_object('status','pending','request_id',k.request_id);
 ELSIF p_action='unsubscribe' THEN
  IF r.customer_id IS NOT NULL THEN UPDATE private.la_newsletter_preferences_v154 SET status='unsubscribed',withdrawn_at=clock_timestamp(),revision=revision+1,updated_at=clock_timestamp() WHERE customer_id=me;END IF;
 ELSIF p_action<>'get' THEN RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Unbekannte Newsletter-Anfrage.';END IF;
 SELECT * INTO r FROM private.la_newsletter_preferences_v154 WHERE customer_id=me;
 RETURN jsonb_build_object('status',CASE WHEN r.email=lower(p.email) THEN r.status ELSE 'none' END,'confirmed_at',r.confirmed_at,'consent_text',private.la_newsletter_text_v154(),'version','2026-11-22');
END;$$;
CREATE FUNCTION public.la_newsletter_v154(p_action text,p_data jsonb DEFAULT '{}') RETURNS jsonb LANGUAGE sql SECURITY INVOKER SET search_path='' AS $$SELECT private.la_newsletter_v154(p_action,p_data);$$;
REVOKE ALL ON FUNCTION public.la_newsletter_v154(text,jsonb),private.la_newsletter_v154(text,jsonb) FROM PUBLIC,anon,service_role;
GRANT EXECUTE ON FUNCTION public.la_newsletter_v154(text,jsonb),private.la_newsletter_v154(text,jsonb) TO authenticated;

-- Only the authenticated Edge function can retrieve a confirmation message or process a mailbox token.
CREATE FUNCTION private.la_newsletter_service_v154(p_action text,p_data jsonb) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE r private.la_newsletter_preferences_v154%rowtype;k private.la_newsletter_token_v154%rowtype;old_sub text:=current_setting('request.jwt.claim.sub',true);
BEGIN
 IF p_action='payload' THEN
  SELECT * INTO k FROM private.la_newsletter_token_v154 WHERE request_id=nullif(p_data->>'request_id','')::uuid AND customer_id=nullif(p_data->>'user_id','')::uuid;
  SELECT * INTO r FROM private.la_newsletter_preferences_v154 WHERE customer_id=k.customer_id AND status='pending' AND email=(SELECT lower(email) FROM public.profiles WHERE id=k.customer_id AND is_active AND archived_at IS NULL);
  IF r.customer_id IS NULL OR k.expires_at<clock_timestamp() THEN RETURN NULL;END IF;
  RETURN jsonb_build_object('to',r.email,'subject','Bitte bestätige deinen Löwen Assurance Newsletter','text','Bitte bestätige deine freiwillige Newsletter-Anmeldung über diesen Link (48 Stunden gültig):'||E'\nhttps://loewenass.pillig-koeln.de/newsletter#confirm='||k.confirm_token||E'\n\n'||r.consent_text||E'\n\nFalls du dich nicht angemeldet hast, ignoriere diese E-Mail. Es werden keine Newsletter versendet.\n\nLöwen Assurance GmbH · Alexander Pillig\nDünnwalder Mauspfad 384 · 51069 Köln\ninfo@loewenass.de\nImpressum: https://loewenass.de/impressum/\nDatenschutz: https://loewenass.de/datenschutz/','key','newsletter-confirm-v154/'||k.request_id::text);
 END IF;
 IF p_action NOT IN('confirm','unsubscribe') OR coalesce(p_data->>'token','')!~'^[a-f0-9]{64}$' THEN RETURN jsonb_build_object('ok',false);END IF;
 SELECT * INTO k FROM private.la_newsletter_token_v154 WHERE CASE WHEN p_action='confirm' THEN confirm_token ELSE unsubscribe_token END=p_data->>'token' FOR UPDATE;
 SELECT * INTO r FROM private.la_newsletter_preferences_v154 WHERE customer_id=k.customer_id FOR UPDATE;
 IF r.customer_id IS NULL THEN RETURN jsonb_build_object('ok',false);END IF;
 IF p_action='confirm' AND(k.expires_at<clock_timestamp() OR r.status NOT IN('pending','subscribed') OR NOT EXISTS(SELECT 1 FROM public.profiles WHERE id=r.customer_id AND lower(email)=r.email AND is_active AND archived_at IS NULL)) THEN RETURN jsonb_build_object('ok',false);END IF;
 -- The secret mailbox token identifies this customer's action; audit only field names and their customer ID.
 PERFORM set_config('request.jwt.claim.sub',r.customer_id::text,true);
 IF p_action='confirm' AND r.status='pending' THEN UPDATE private.la_newsletter_preferences_v154 SET status='subscribed',confirmed_at=clock_timestamp(),revision=revision+1,updated_at=clock_timestamp() WHERE customer_id=r.customer_id;
 ELSIF p_action='unsubscribe' AND r.status<>'unsubscribed' THEN UPDATE private.la_newsletter_preferences_v154 SET status='unsubscribed',withdrawn_at=clock_timestamp(),revision=revision+1,updated_at=clock_timestamp() WHERE customer_id=r.customer_id;END IF;
 PERFORM set_config('request.jwt.claim.sub',coalesce(old_sub,''),true);RETURN jsonb_build_object('ok',true);
END;$$;
CREATE FUNCTION public.la_newsletter_service_v154(p_action text,p_data jsonb) RETURNS jsonb LANGUAGE sql SECURITY INVOKER SET search_path='' AS $$SELECT private.la_newsletter_service_v154(p_action,p_data);$$;
REVOKE ALL ON FUNCTION public.la_newsletter_service_v154(text,jsonb),private.la_newsletter_service_v154(text,jsonb) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.la_newsletter_service_v154(text,jsonb),private.la_newsletter_service_v154(text,jsonb) TO service_role;

CREATE FUNCTION private.la_newsletter_next_monday_v154(t timestamptz) RETURNS timestamptz LANGUAGE sql IMMUTABLE SET search_path='' AS $$
 SELECT (((t AT TIME ZONE 'Europe/Berlin')::date+(8-extract(isodow FROM t AT TIME ZONE 'Europe/Berlin')::integer))::timestamp+interval '10 hours') AT TIME ZONE 'Europe/Berlin';
$$;
-- Database-derived recipient scope. Clients cannot supply a recipient email or promote newsletter consent.
CREATE FUNCTION private.la_communication_preview_v154(d jsonb) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE kind_name text:=d->>'kind';subj text:=trim(coalesce(d->>'subject',''));txt text:=trim(coalesce(d->>'body',''));hid uuid:=nullif(d->>'handover_id','')::uuid;h private.la_vp_handovers_v143%rowtype;recipients jsonb;scope_hash text;selected_ids jsonb:=d->'recipient_ids';planned timestamptz;
BEGIN
 PERFORM private.la_communications_guard_v154();
 IF kind_name IS NULL OR kind_name NOT IN('team','newsletter','handover') OR length(subj) NOT BETWEEN 3 AND 160 OR subj~E'[\r\n]' OR length(txt) NOT BETWEEN 3 AND 10000 OR (selected_ids IS NOT NULL AND jsonb_typeof(selected_ids)<>'array') THEN RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Empfängergruppe, Betreff und Nachricht prüfen.';END IF;
 IF kind_name='handover' THEN
  SELECT * INTO h FROM private.la_vp_handovers_v143 WHERE id=hid;
  IF h.id IS NULL OR h.state<>'assigned' OR h.exit_closed_at IS NOT NULL THEN RAISE EXCEPTION USING ERRCODE='42501',MESSAGE='Kundeninformation erst nach endgültiger Zuordnung im offenen Partner-Exit.';END IF;
  subj:='Dein neuer Ansprechpartner bei Löwen Assurance';txt:='Serviceinformation zum Beraterwechsel';
  SELECT coalesce(jsonb_agg(jsonb_build_object('id',p.id,'name',coalesce(nullif(p.full_name,''),p.email),'email',lower(p.email),'info_id',r.id,'info_revision',r.revision,'advisor_email',lower(a.advisor_email),'text',
   'Hallo '||coalesce(nullif(p.full_name,''),'')||E',\n\ndein neuer Ansprechpartner bei Löwen Assurance ist '||coalesce(nullif(v.full_name,''),v.email)||E'.\nE-Mail: '||v.email||CASE WHEN nullif(v.phone,'') IS NOT NULL THEN E'\nTelefon: '||v.phone ELSE '' END||E'\n\nBei Fragen erreichst du unser Backoffice unter info@loewenass.de.\n\nViele Grüße\nDein Team von Löwen Assurance') ORDER BY p.id),'[]') INTO recipients
   FROM private.la_handover_customer_info_v153 r JOIN public.profiles p ON p.id=r.customer_id JOIN public.la_customer_advisors_v28 a ON a.customer_id=r.customer_id JOIN public.profiles v ON lower(v.email)=lower(a.advisor_email) AND v.is_active
   WHERE r.handover_id=hid AND(r.status<>'informed' OR lower(r.advisor_email)<>lower(a.advisor_email)) AND p.is_active AND p.archived_at IS NULL AND p.email~'^[^\s<>@,;]+@[^\s<>@,;]+\.[^\s<>@,;]+$' AND(selected_ids IS NULL OR selected_ids ? p.id::text);
 ELSE
  hid:=NULL;
  SELECT coalesce(jsonb_agg(jsonb_build_object('id',p.id,'name',coalesce(nullif(p.full_name,''),p.email),'email',lower(p.email)) ORDER BY p.id),'[]') INTO recipients FROM public.profiles p
   WHERE p.is_active AND p.archived_at IS NULL AND p.email~'^[^\s<>@,;]+@[^\s<>@,;]+\.[^\s<>@,;]+$' AND(selected_ids IS NULL OR selected_ids ? p.id::text) AND
   CASE WHEN kind_name='team' THEN p.role='advisor' AND NOT EXISTS(SELECT 1 FROM private.la_vp_handovers_v143 departed WHERE departed.profile_id=p.id)
   ELSE p.role='customer' AND EXISTS(SELECT 1 FROM private.la_newsletter_preferences_v154 n WHERE n.customer_id=p.id AND n.email=lower(p.email) AND n.status='subscribed') END;
 END IF;
 IF jsonb_array_length(recipients)>5000 THEN RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Bitte den Verteiler auf höchstens 5000 Empfänger begrenzen.';END IF;
 planned:=CASE WHEN kind_name='handover' THEN NULL ELSE private.la_newsletter_next_monday_v154(clock_timestamp()) END;
 scope_hash:=encode(sha256(convert_to(jsonb_build_object('send_at',planned,'kind',kind_name,'handover_id',hid,'subject',subj,'body',txt,'recipients',recipients)::text,'UTF8')),'hex');
 RETURN jsonb_build_object('send_at',planned,'kind',kind_name,'handover_id',hid,'subject',subj,'body',txt,'recipients',recipients,'scope_hash',scope_hash);
END;$$;
CREATE FUNCTION private.la_communications_v154(p_action text,p_data jsonb) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE me uuid:=auth.uid();c private.la_communications_v154%rowtype;r private.la_communication_delivery_v154%rowtype;preview jsonb;x jsonb;receipt public.la_mail_outbox_v48%rowtype;rows jsonb;eligible boolean;role_name text:=private.la_management_role_v100();n private.la_newsletter_token_v154%rowtype;txt text;key_name text;proof private.la_handover_customer_info_v153%rowtype;h private.la_vp_handovers_v143%rowtype;current_email text;
BEGIN
 IF p_action='inbox' THEN
  IF role_name IS NULL OR role_name NOT IN('admin','backoffice','advisor') OR NOT private.la_crm_session_open_v132() THEN RAISE EXCEPTION USING ERRCODE='42501',MESSAGE='Bitte im CRM anmelden und entsperren.';END IF;
  RETURN coalesce((SELECT jsonb_agg(to_jsonb(v) ORDER BY v.created_at DESC) FROM(SELECT sent.id,sent.subject,sent.body,sent.created_at FROM private.la_communications_v154 sent JOIN private.la_communication_delivery_v154 d ON d.campaign_id=sent.id WHERE sent.kind='team' AND sent.lifecycle='scheduled' AND sent.send_at<=clock_timestamp() AND d.recipient_id=me ORDER BY sent.created_at DESC LIMIT 100)v),'[]');
 END IF;
 PERFORM private.la_communications_guard_v154();
 IF octet_length(p_data::text)>500000 THEN RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Nachricht zu groß.';END IF;
 IF p_action='preview' THEN RETURN private.la_communication_preview_v154(p_data);END IF;
 IF p_action='list' THEN RETURN coalesce((SELECT jsonb_agg(to_jsonb(v) ORDER BY v.created_at DESC) FROM(SELECT sent.id,sent.kind,sent.subject,sent.created_at,sent.lifecycle,sent.send_at,sent.revision,(SELECT count(*) FROM private.la_communication_delivery_v154 WHERE campaign_id=sent.id) recipient_count FROM private.la_communications_v154 sent ORDER BY sent.created_at DESC LIMIT 100)v),'[]');END IF;
 IF p_action='draft_save' THEN
  IF p_data->>'kind' NOT IN('team','newsletter') OR length(trim(coalesce(p_data->>'subject',''))) NOT BETWEEN 3 AND 160 OR length(trim(coalesce(p_data->>'body',''))) NOT BETWEEN 3 AND 10000 THEN RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Betreff und Nachricht für den Entwurf eintragen.';END IF;
  SELECT * INTO c FROM private.la_communications_v154 WHERE id=nullif(p_data->>'id','')::uuid FOR UPDATE;
  IF c.id IS NOT NULL AND(c.lifecycle<>'draft' OR c.revision<>coalesce((p_data->>'revision')::integer,-1)) THEN RAISE EXCEPTION USING ERRCODE='40001',MESSAGE='Entwurf inzwischen geändert. Bitte neu öffnen.';END IF;
  IF c.id IS NULL THEN INSERT INTO private.la_communications_v154(id,kind,subject,body,scope_hash,created_by,lifecycle) VALUES((p_data->>'id')::uuid,p_data->>'kind',trim(p_data->>'subject'),trim(p_data->>'body'),'draft',me,'draft') RETURNING * INTO c;
  ELSE UPDATE private.la_communications_v154 SET kind=p_data->>'kind',subject=trim(p_data->>'subject'),body=trim(p_data->>'body'),revision=revision+1 WHERE id=c.id RETURNING * INTO c;END IF;
  RETURN jsonb_build_object('id',c.id,'revision',c.revision);
 END IF;
 IF p_action='create' THEN
  SELECT * INTO c FROM private.la_communications_v154 WHERE id=nullif(p_data->>'id','')::uuid FOR UPDATE;
  IF c.id IS NOT NULL AND c.lifecycle<>'draft' THEN IF c.approved_by<>me OR c.lifecycle<>'scheduled' OR c.scope_hash IS DISTINCT FROM p_data->>'scope_hash' THEN RAISE EXCEPTION USING ERRCODE='40001',MESSAGE='Diese Nachricht wurde bereits anders gespeichert.';END IF;RETURN jsonb_build_object('id',c.id);END IF;
  IF c.id IS NOT NULL AND c.revision<>coalesce((p_data->>'revision')::integer,-1) THEN RAISE EXCEPTION USING ERRCODE='40001',MESSAGE='Entwurf geändert. Bitte neu öffnen.';END IF;
  preview:=private.la_communication_preview_v154(p_data);
  IF p_data->'confirmed' IS DISTINCT FROM 'true'::jsonb OR preview->>'scope_hash' IS DISTINCT FROM p_data->>'scope_hash' OR jsonb_array_length(preview->'recipients')=0 THEN RAISE EXCEPTION USING ERRCODE='40001',MESSAGE='Empfänger oder Nachricht geändert. Bitte die Vorschau erneut prüfen und bestätigen.';END IF;
  IF c.id IS NULL THEN
   INSERT INTO private.la_communications_v154(id,kind,handover_id,subject,body,scope_hash,created_by,approved_by,send_at) VALUES((p_data->>'id')::uuid,preview->>'kind',nullif(preview->>'handover_id','')::uuid,preview->>'subject',preview->>'body',preview->>'scope_hash',me,me,CASE WHEN preview->>'kind'='handover' THEN clock_timestamp() ELSE (preview->>'send_at')::timestamptz END) RETURNING * INTO c;
  ELSE UPDATE private.la_communications_v154 SET kind=preview->>'kind',subject=preview->>'subject',body=preview->>'body',scope_hash=preview->>'scope_hash',lifecycle='scheduled',approved_by=me,send_at=(preview->>'send_at')::timestamptz,revision=revision+1 WHERE id=c.id RETURNING * INTO c;END IF;
  FOR x IN SELECT * FROM jsonb_array_elements(preview->'recipients') LOOP
   IF c.kind='newsletter' THEN SELECT * INTO n FROM private.la_newsletter_token_v154 WHERE customer_id=(x->>'id')::uuid;END IF;
   txt:=CASE WHEN c.kind='handover' THEN x->>'text' ELSE c.body END;
   IF c.kind='newsletter' THEN txt:=txt||E'\n\nNewsletter abbestellen: https://loewenass.pillig-koeln.de/newsletter#unsubscribe='||n.unsubscribe_token;END IF;
   txt:=txt||E'\n\nLöwen Assurance GmbH · Alexander Pillig\nDünnwalder Mauspfad 384 · 51069 Köln\ninfo@loewenass.de\nImpressum: https://loewenass.de/impressum/\nDatenschutz: https://loewenass.de/datenschutz/';
   key_name:=CASE WHEN c.kind='handover' THEN 'handover-info-v154/'||(x->>'info_id')||'/'||(x->>'info_revision')||'/'||(x->>'advisor_email') ELSE 'communication-v154/'||c.id::text||'/'||(x->>'id') END;
   INSERT INTO private.la_communication_delivery_v154(campaign_id,recipient_id,email,name,body,info_id,info_revision,advisor_email,mail_key) VALUES(c.id,(x->>'id')::uuid,x->>'email',x->>'name',txt,nullif(x->>'info_id','')::uuid,nullif(x->>'info_revision','')::integer,x->>'advisor_email',key_name);
  END LOOP;RETURN jsonb_build_object('id',c.id);
 END IF;
 SELECT * INTO c FROM private.la_communications_v154 WHERE id=nullif(p_data->>'id','')::uuid;
 IF c.id IS NULL THEN RAISE EXCEPTION USING ERRCODE='42501',MESSAGE='Nachricht nicht gefunden.';END IF;
 IF p_action='cancel' THEN
  IF c.kind='handover' THEN RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Servicekontakte im Partner-Exit bearbeiten.';END IF;
  UPDATE private.la_communications_v154 SET lifecycle='cancelled',revision=revision+1 WHERE id=c.id;RETURN jsonb_build_object('id',c.id,'lifecycle','cancelled');
 END IF;
 IF p_action='status' THEN
  SELECT coalesce(jsonb_agg(jsonb_build_object('id',d.id,'name',d.name,'email',d.email,'state',CASE WHEN m.state='accepted' THEN 'accepted' WHEN d.skipped THEN 'skipped' WHEN m.state='sending' THEN 'uncertain' ELSE coalesce(m.state,'pending') END,'retryable',c.kind='handover' AND c.lifecycle='scheduled' AND NOT d.skipped AND(m.key_hash IS NULL OR(m.state='rejected' AND m.attempts<3)),'needs_proof',c.kind='handover' AND m.state='accepted' AND NOT d.proof_recorded AND NOT d.skipped,'accepted_at',m.accepted_at,'reason',d.skip_reason) ORDER BY d.name,d.id),'[]') INTO rows
   FROM private.la_communication_delivery_v154 d LEFT JOIN public.la_mail_outbox_v48 m ON m.key_hash=encode(sha256(convert_to(d.mail_key,'UTF8')),'hex') WHERE d.campaign_id=c.id;
  RETURN jsonb_build_object('id',c.id,'kind',c.kind,'subject',c.subject,'body',c.body,'created_at',c.created_at,'lifecycle',c.lifecycle,'send_at',c.send_at,'revision',c.revision,'recipients',rows);
 END IF;
 SELECT * INTO r FROM private.la_communication_delivery_v154 WHERE id=nullif(p_data->>'delivery_id','')::uuid AND campaign_id=c.id FOR UPDATE;
 IF r.id IS NULL THEN RAISE EXCEPTION USING ERRCODE='42501',MESSAGE='Empfänger gehört nicht zur Nachricht.';END IF;
 SELECT * INTO receipt FROM public.la_mail_outbox_v48 WHERE key_hash=encode(sha256(convert_to(r.mail_key,'UTF8')),'hex');
 IF p_action='finish' THEN
  IF receipt.state IS DISTINCT FROM 'accepted' THEN RETURN jsonb_build_object('ok',false);END IF;
  IF c.kind='handover' AND NOT r.proof_recorded THEN
   SELECT * INTO h FROM private.la_vp_handovers_v143 WHERE id=c.handover_id FOR UPDATE;
   SELECT * INTO proof FROM private.la_handover_customer_info_v153 WHERE id=r.info_id FOR UPDATE;
   SELECT lower(advisor_email) INTO current_email FROM public.la_customer_advisors_v28 WHERE customer_id=r.recipient_id FOR UPDATE;
   IF h.exit_closed_at IS NULL AND proof.revision=r.info_revision AND current_email=r.advisor_email AND EXISTS(SELECT 1 FROM public.profiles WHERE id=r.recipient_id AND lower(email)=r.email) THEN
    UPDATE private.la_handover_customer_info_v153 SET status='informed',contacted_on=(receipt.accepted_at AT TIME ZONE 'Europe/Berlin')::date,channel='email',note='Service-E-Mail zum neuen Ansprechpartner vom Mailserver angenommen.',advisor_email=r.advisor_email,revision=revision+1,updated_by=me,updated_at=clock_timestamp() WHERE id=r.info_id;
    UPDATE private.la_vp_handovers_v143 SET revision=revision+1,exit_revision=exit_revision+1,updated_by=me,updated_at=clock_timestamp() WHERE id=h.id;
    UPDATE private.la_communication_delivery_v154 SET proof_recorded=true WHERE id=r.id;
   ELSE UPDATE private.la_communication_delivery_v154 SET skipped=true,skip_reason='E-Mail angenommen; Zuordnung oder Nachweis danach geändert. Kontakt im Partner-Exit prüfen.' WHERE id=r.id;END IF;
  END IF;RETURN jsonb_build_object('ok',true);
 END IF;
 IF p_action<>'payload' THEN RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Unbekannte Nachrichtenaktion.';END IF;
 IF c.kind<>'handover' OR c.lifecycle<>'scheduled' THEN RAISE EXCEPTION USING ERRCODE='42501',MESSAGE='Newsletter werden ausschließlich zum geplanten Montagstermin automatisch versendet.';END IF;
 IF receipt.state='accepted' THEN RETURN jsonb_build_object('accepted',true);END IF;
 IF r.skipped OR(receipt.state IS NOT NULL AND(receipt.state<>'rejected' OR receipt.attempts>=3)) THEN RETURN NULL;END IF;
 SELECT EXISTS(SELECT 1 FROM public.profiles p WHERE p.id=r.recipient_id AND lower(p.email)=r.email AND p.is_active AND p.archived_at IS NULL AND
  CASE WHEN c.kind='team' THEN p.role='advisor' AND NOT EXISTS(SELECT 1 FROM private.la_vp_handovers_v143 WHERE profile_id=p.id)
  WHEN c.kind='newsletter' THEN p.role='customer' AND EXISTS(SELECT 1 FROM private.la_newsletter_preferences_v154 WHERE customer_id=p.id AND email=r.email AND status='subscribed')
  ELSE EXISTS(SELECT 1 FROM private.la_handover_customer_info_v153 i JOIN private.la_vp_handovers_v143 hx ON hx.id=i.handover_id JOIN public.la_customer_advisors_v28 a ON a.customer_id=i.customer_id WHERE i.id=r.info_id AND i.handover_id=c.handover_id AND i.revision=r.info_revision AND lower(a.advisor_email)=r.advisor_email AND hx.exit_closed_at IS NULL) END) INTO eligible;
 IF NOT eligible THEN UPDATE private.la_communication_delivery_v154 SET skipped=true,skip_reason='Berechtigung, Anmeldung oder Zuordnung inzwischen geändert.' WHERE id=r.id;RETURN NULL;END IF;
 RETURN jsonb_build_object('to',r.email,'subject',c.subject,'text',r.body,'key',r.mail_key);
END;$$;
CREATE FUNCTION public.la_communications_v154(p_action text,p_data jsonb DEFAULT '{}') RETURNS jsonb LANGUAGE sql SECURITY INVOKER SET search_path='' AS $$SELECT private.la_communications_v154(p_action,p_data);$$;
REVOKE ALL ON FUNCTION public.la_communications_v154(text,jsonb),private.la_communications_v154(text,jsonb) FROM PUBLIC,anon,service_role;
GRANT EXECUTE ON FUNCTION public.la_communications_v154(text,jsonb),private.la_communications_v154(text,jsonb) TO authenticated;
REVOKE ALL ON FUNCTION private.la_newsletter_next_monday_v154(timestamptz),private.la_contact_due_v154(date),private.la_contact_first_attempt_v154(),private.la_handover_customer_info_base_v154(private.la_vp_handovers_v143),private.la_newsletter_text_v154(),private.la_communications_guard_v154(),private.la_communication_preview_v154(jsonb) FROM PUBLIC,anon,authenticated,service_role;
-- Refresh cached SQL dependencies after wrappers.
DO $$BEGIN EXECUTE pg_get_functiondef('private.la_handover_json_v143(private.la_vp_handovers_v143)'::regprocedure);EXECUTE pg_get_functiondef('private.la_vp_exit_snapshot_v148(private.la_vp_handovers_v143)'::regprocedure);END;$$;
NOTIFY pgrst,'reload schema';

-- Protected scheduler: no CRM impersonation, no supplied recipients, and no sends before the saved Monday slot.
CREATE FUNCTION private.la_communication_worker_v154(p_action text,p_data jsonb) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE secret text;d private.la_communication_delivery_v154%rowtype;c private.la_communications_v154%rowtype;m public.la_mail_outbox_v48%rowtype;eligible boolean;
BEGIN
 SELECT encode(sha256(convert_to('communications-v154/'||j.secret,'UTF8')),'hex') INTO secret FROM public.la_offboarding_job_v47 j WHERE id=1;
 IF secret IS NULL OR coalesce(p_data->>'job_secret','')<>secret THEN RAISE EXCEPTION USING ERRCODE='42501',MESSAGE='scheduler_only';END IF;
 IF p_action='claim' THEN RETURN coalesce((SELECT jsonb_agg(jsonb_build_object('id',q.id)) FROM(SELECT delivery.id FROM private.la_communication_delivery_v154 delivery JOIN private.la_communications_v154 campaign ON campaign.id=delivery.campaign_id LEFT JOIN public.la_mail_outbox_v48 receipt ON receipt.key_hash=encode(sha256(convert_to(delivery.mail_key,'UTF8')),'hex') WHERE campaign.kind IN('team','newsletter') AND campaign.lifecycle='scheduled' AND campaign.send_at<=clock_timestamp() AND NOT delivery.skipped AND(receipt.key_hash IS NULL OR(receipt.state='rejected' AND receipt.attempts<3)) ORDER BY campaign.send_at,delivery.id LIMIT 10)q),'[]');END IF;
 IF p_action<>'authorize' THEN RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='invalid_scheduler_action';END IF;
 SELECT * INTO d FROM private.la_communication_delivery_v154 WHERE id=nullif(p_data->>'id','')::uuid FOR UPDATE;
 SELECT * INTO c FROM private.la_communications_v154 WHERE id=d.campaign_id;
 IF c.id IS NULL OR c.kind NOT IN('team','newsletter') OR c.lifecycle<>'scheduled' OR c.send_at>clock_timestamp() OR d.skipped THEN RETURN NULL;END IF;
 SELECT * INTO m FROM public.la_mail_outbox_v48 WHERE key_hash=encode(sha256(convert_to(d.mail_key,'UTF8')),'hex');
 IF m.key_hash IS NOT NULL AND(m.state<>'rejected' OR m.attempts>=3) THEN RETURN NULL;END IF;
 SELECT EXISTS(SELECT 1 FROM public.profiles approver JOIN public.staff_access access ON lower(access.email)=lower(approver.email) WHERE approver.id=c.approved_by AND approver.is_active AND approver.archived_at IS NULL AND approver.role IN('admin','backoffice') AND access.is_active AND access.role=approver.role)
  AND EXISTS(SELECT 1 FROM public.profiles recipient WHERE recipient.id=d.recipient_id AND recipient.is_active AND recipient.archived_at IS NULL AND lower(recipient.email)=d.email AND
   CASE WHEN c.kind='team' THEN recipient.role='advisor' AND NOT EXISTS(SELECT 1 FROM private.la_vp_handovers_v143 departed WHERE departed.profile_id=recipient.id)
   ELSE recipient.role='customer' AND EXISTS(SELECT 1 FROM private.la_newsletter_preferences_v154 pref WHERE pref.customer_id=recipient.id AND pref.email=d.email AND pref.status='subscribed') END) INTO eligible;
 IF NOT eligible THEN UPDATE private.la_communication_delivery_v154 SET skipped=true,skip_reason='Empfänger oder Versandfreigabe inzwischen nicht mehr gültig.' WHERE id=d.id;RETURN NULL;END IF;
 RETURN jsonb_build_object('to',d.email,'subject',c.subject,'text',d.body,'key',d.mail_key);
END;$$;
CREATE FUNCTION public.la_communication_worker_v154(p_action text,p_data jsonb) RETURNS jsonb LANGUAGE sql SECURITY INVOKER SET search_path='' AS $$SELECT private.la_communication_worker_v154(p_action,p_data);$$;
REVOKE ALL ON FUNCTION public.la_communication_worker_v154(text,jsonb),private.la_communication_worker_v154(text,jsonb) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.la_communication_worker_v154(text,jsonb),private.la_communication_worker_v154(text,jsonb) TO service_role;
CREATE FUNCTION private.la_communication_dispatch_v154() RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
 IF NOT EXISTS(SELECT 1 FROM private.la_communications_v154 c JOIN private.la_communication_delivery_v154 d ON d.campaign_id=c.id LEFT JOIN public.la_mail_outbox_v48 m ON m.key_hash=encode(sha256(convert_to(d.mail_key,'UTF8')),'hex') WHERE c.kind IN('team','newsletter') AND c.lifecycle='scheduled' AND c.send_at<=clock_timestamp() AND NOT d.skipped AND(m.key_hash IS NULL OR(m.state='rejected' AND m.attempts<3))) THEN RETURN;END IF;
 PERFORM net.http_post(url:='https://bmsxecqzhfiazbcvcpgz.supabase.co/functions/v1/communications-scheduled',headers:=jsonb_build_object('Content-Type','application/json'),body:=jsonb_build_object('jobSecret',(SELECT encode(sha256(convert_to('communications-v154/'||secret,'UTF8')),'hex') FROM public.la_offboarding_job_v47 WHERE id=1)),timeout_milliseconds:=60000);
END;$$;
REVOKE ALL ON FUNCTION private.la_communication_dispatch_v154() FROM PUBLIC,anon,authenticated,service_role;
SELECT cron.schedule('loewenass-newsletters-v154','* * * * *','select private.la_communication_dispatch_v154()');
NOTIFY pgrst,'reload schema';
