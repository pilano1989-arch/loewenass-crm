-- P08-D04: transactional app receipts in the existing customer chat, without bank values or parallel tasks.
-- No historic backfill or message is sent by installing this migration.
ALTER TABLE private.la_address_changes_v165
 ADD COLUMN last_customer_message_id uuid REFERENCES public.la_chat_messages_v30(id) ON DELETE SET NULL,
 ADD COLUMN customer_notice_state text CHECK(customer_notice_state IN('confirmed','reopened')),
 ADD COLUMN customer_notice_at timestamptz;
CREATE INDEX la_master_change_message_v167 ON private.la_address_changes_v165(last_customer_message_id);
CREATE FUNCTION private.la_master_change_notice_v167() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE msg text;state text;mid uuid;
BEGIN
 IF OLD.confirmed_at IS NULL AND NEW.confirmed_at IS NOT NULL THEN
  state:='confirmed';
  IF NEW.confirmed_by IS DISTINCT FROM auth.uid() THEN RAISE EXCEPTION USING ERRCODE='42501',MESSAGE='Die tatsächliche bestätigende Person muss angemeldet sein.';END IF;
 ELSIF OLD.confirmed_at IS NOT NULL AND NEW.confirmed_at IS NULL AND OLD.last_customer_message_id IS NOT NULL AND OLD.customer_notice_state='confirmed' THEN
  state:='reopened';
 ELSE RETURN NEW;
 END IF;
 IF NOT coalesce(private.la_address_staff_v165(),false) OR NEW.customer_id<>OLD.customer_id OR NEW.change_kind<>OLD.change_kind
  OR NOT private.la_address_current_v165(NEW.customer_id,NEW.id)
  OR NOT EXISTS(SELECT 1 FROM public.profiles p WHERE p.id=NEW.customer_id AND p.role='customer' AND p.is_active AND p.archived_at IS NULL)
  OR EXISTS(SELECT 1 FROM public.la_deleted_customers_v61 a WHERE a.customer_id=NEW.customer_id AND a.state IN('checking','clearing','minimal'))
 THEN RAISE EXCEPTION USING ERRCODE='42501',MESSAGE='Kundenbestätigung nur für die aktuelle Änderung und eine aktive CRM-Sitzung.';END IF;
 IF state='confirmed' THEN
  msg:=CASE WHEN NEW.change_kind='bank' THEN 'Deine Bankänderung wurde bei den betroffenen Gesellschaften durchgeführt.' ELSE 'Deine Adressänderung wurde an die betroffenen Gesellschaften weitergegeben.' END;
 ELSE
  msg:=CASE WHEN NEW.change_kind='bank' THEN 'Die Bestätigung zu Deiner Bankänderung wurde zurückgenommen. Wir prüfen den Vorgang erneut und melden uns bei Dir.' ELSE 'Die Bestätigung zu Deiner Adressänderung wurde zurückgenommen. Wir prüfen den Vorgang erneut und melden uns bei Dir.' END;
 END IF;
 -- Existing chat preparation assigns the actual actor and staff role; its intake ignores staff replies.
 -- A failed insert aborts the completion too, so the CRM never claims an app receipt that was not stored.
 INSERT INTO public.la_chat_messages_v30(customer_id,body) VALUES(NEW.customer_id,msg) RETURNING id INTO mid;
 NEW.last_customer_message_id:=mid;NEW.customer_notice_state:=state;NEW.customer_notice_at:=clock_timestamp();
 RETURN NEW;
END;$$;
REVOKE ALL ON FUNCTION private.la_master_change_notice_v167() FROM PUBLIC,anon,authenticated,service_role;
CREATE TRIGGER la_master_change_notice_v167 BEFORE UPDATE OF confirmed_at ON private.la_address_changes_v165 FOR EACH ROW EXECUTE FUNCTION private.la_master_change_notice_v167();
NOTIFY pgrst,'reload schema';
