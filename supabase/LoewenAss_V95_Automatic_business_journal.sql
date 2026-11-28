-- Audit data mutations; never log deployments, DDL or release notes.
CREATE FUNCTION private.la_business_capture_v95() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE o jsonb:=CASE WHEN TG_OP='INSERT' THEN '{}'::jsonb ELSE to_jsonb(OLD) END;n jsonb:=CASE WHEN TG_OP='DELETE' THEN '{}'::jsonb ELSE to_jsonb(NEW) END;r jsonb:=CASE WHEN TG_OP='DELETE' THEN to_jsonb(OLD) ELSE to_jsonb(NEW) END;fields text[];cust uuid;label text;kind text;ref text;
BEGIN
 SELECT coalesce(array_agg(key ORDER BY key),'{}') INTO fields FROM jsonb_object_keys(o||n) key WHERE o->key IS DISTINCT FROM n->key AND key NOT IN('created_at','updated_at','revision','updated_by','created_by','last_read_at');
 IF cardinality(fields)=0 THEN IF TG_OP='DELETE' THEN RETURN OLD;ELSE RETURN NEW;END IF;END IF;
 ref:=coalesce(r->>'id',r->>'person_key',r->>'case_id');
 IF r->>'customer_id' ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN cust:=(r->>'customer_id')::uuid;
 ELSIF r->>'person_key' ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN SELECT p.id INTO cust FROM public.profiles p WHERE p.id=(r->>'person_key')::uuid AND p.role='customer';
 ELSIF r->>'case_id' ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN SELECT c.customer_id INTO cust FROM private.la_workflow_cases_v91 c WHERE c.id=(r->>'case_id')::uuid;END IF;
 label:=CASE TG_TABLE_NAME WHEN 'la_customer_family_v94' THEN CASE WHEN r->>'context'='employee' THEN 'Unternehmensmitarbeiter' ELSE 'Angehörigeneintrag' END WHEN 'la_customer_kind_v95' THEN 'Kontaktart' WHEN 'la_workflow_cases_v91' THEN CASE WHEN r->>'case_type'='claim' THEN 'Schadenfall' WHEN r->>'kind'='onboarding' THEN 'Onboarding' ELSE 'Kundenvorgang' END WHEN 'la_workflow_files_v91' THEN 'Vorgangsunterlage' WHEN 'la_workflow_ratings_v91' THEN 'Kundenbewertung' WHEN 'la_workflow_quality_v91' THEN 'QM-Prüfauftrag' WHEN 'la_workspace_grants_v93' THEN 'Kunden- oder Vorgangsberechtigung' ELSE 'Geschäftsdaten · '||replace(TG_TABLE_NAME,'_',' ') END;
 label:=label||CASE TG_OP WHEN 'INSERT' THEN ' angelegt' WHEN 'UPDATE' THEN ' geändert' ELSE ' entfernt' END;
 kind:=CASE WHEN TG_TABLE_NAME='la_customer_family_v94' THEN 'customer_family' WHEN TG_TABLE_NAME='la_customer_kind_v95' THEN 'customer_data' ELSE TG_TABLE_NAME END;
 PERFORM private.la_v35_write_event('customer_data','business_'||lower(TG_OP),label,auth.uid(),cust,kind,ref,fields,NULL);
 IF TG_OP='DELETE' THEN RETURN OLD;ELSE RETURN NEW;END IF;
END;$$;
REVOKE ALL ON FUNCTION private.la_business_capture_v95() FROM PUBLIC,anon,authenticated,service_role;
CREATE FUNCTION private.la_business_audit_attach_v95(t oid) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE ns text;nm text;BEGIN
 SELECT n.nspname,c.relname INTO ns,nm FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE c.oid=t AND c.relkind='r';
 IF ns NOT IN('public','private') OR nm NOT LIKE 'la\_%' ESCAPE '\' OR nm ~ '(^|_)(pin|password|secret|token|sessions?|auth|credentials?|unlocks?|leases?|migrations?|notifications?|outbox|cache|export|events?|log|history|delivery|worker|jobs?|queue|batches|gates?|control|edits)(_|$)' THEN RETURN;END IF;
 IF EXISTS(SELECT 1 FROM pg_trigger tr JOIN pg_proc p ON p.oid=tr.tgfoid WHERE tr.tgrelid=t AND NOT tr.tgisinternal AND (p.proname='la_v35_capture_change' OR tr.tgname='la_business_audit_v95')) THEN RETURN;END IF;
 EXECUTE format('CREATE TRIGGER la_business_audit_v95 AFTER INSERT OR UPDATE OR DELETE ON %I.%I FOR EACH ROW EXECUTE FUNCTION private.la_business_capture_v95()',ns,nm);
END;$$;
REVOKE ALL ON FUNCTION private.la_business_audit_attach_v95(oid) FROM PUBLIC,anon,authenticated,service_role;
CREATE FUNCTION private.la_business_audit_ddl_v95() RETURNS event_trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$DECLARE c record;BEGIN
 FOR c IN SELECT objid FROM pg_event_trigger_ddl_commands() WHERE object_type='table' LOOP PERFORM private.la_business_audit_attach_v95(c.objid);END LOOP;END;$$;
REVOKE ALL ON FUNCTION private.la_business_audit_ddl_v95() FROM PUBLIC,anon,authenticated,service_role;
CREATE EVENT TRIGGER la_business_audit_auto_v95 ON ddl_command_end WHEN TAG IN('CREATE TABLE','CREATE TABLE AS','ALTER TABLE') EXECUTE FUNCTION private.la_business_audit_ddl_v95();
DO $$DECLARE t record;BEGIN FOR t IN SELECT c.oid FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='private' AND c.relkind='r' LOOP PERFORM private.la_business_audit_attach_v95(t.oid);END LOOP;END;$$;
-- Case history remains separate; its data changes are already captured centrally.
CREATE OR REPLACE FUNCTION private.la_wf_event_v91(p_case uuid,p_label text,p_details jsonb DEFAULT '{}') RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$BEGIN
 INSERT INTO private.la_workflow_events_v91(case_id,event_label,actor_id,actor_name,details) SELECT p_case,p_label,p.id,coalesce(nullif(p.full_name,''),p.email),p_details FROM public.profiles p WHERE p.id=auth.uid();END;$$;
NOTIFY pgrst,'reload schema';
