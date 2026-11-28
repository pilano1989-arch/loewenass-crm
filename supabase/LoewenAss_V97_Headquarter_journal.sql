-- Audit data mutations; never log deployments, DDL or release notes.
CREATE OR REPLACE FUNCTION private.la_business_capture_v95() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE o jsonb:=CASE WHEN TG_OP='INSERT' THEN '{}'::jsonb ELSE to_jsonb(OLD) END;n jsonb:=CASE WHEN TG_OP='DELETE' THEN '{}'::jsonb ELSE to_jsonb(NEW) END;r jsonb:=CASE WHEN TG_OP='DELETE' THEN to_jsonb(OLD) ELSE to_jsonb(NEW) END;fields text[];cust uuid;label text;kind text;ref text;
BEGIN
 SELECT coalesce(array_agg(key ORDER BY key),'{}') INTO fields FROM jsonb_object_keys(o||n) key WHERE o->key IS DISTINCT FROM n->key AND key NOT IN('created_at','updated_at','revision','updated_by','created_by','last_read_at');
 IF cardinality(fields)=0 THEN IF TG_OP='DELETE' THEN RETURN OLD;ELSE RETURN NEW;END IF;END IF;
 ref:=coalesce(r->>'id',r->>'person_key',r->>'case_id');
 IF r->>'customer_id' ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN cust:=(r->>'customer_id')::uuid;
 ELSIF r->>'person_key' ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN SELECT p.id INTO cust FROM public.profiles p WHERE p.id=(r->>'person_key')::uuid AND p.role='customer';
 ELSIF r->>'case_id' ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN SELECT c.customer_id INTO cust FROM private.la_workflow_cases_v91 c WHERE c.id=(r->>'case_id')::uuid;END IF;
 label:=CASE TG_TABLE_NAME WHEN 'la_hq_categories_v97' THEN 'HQ-Bereich' WHEN 'la_hq_items_v97' THEN 'Inventareintrag' WHEN 'la_team_keys_v96' THEN 'Schlüssel / Transponder' WHEN 'la_team_key_assignments_v96' THEN CASE WHEN TG_OP='UPDATE' AND o->>'returned_at' IS NULL AND n->>'returned_at' IS NOT NULL THEN 'Schlüsselrückgabe' ELSE 'Schlüsselausgabe' END WHEN 'la_team_key_exemptions_v96' THEN 'Ausnahme zur Schlüsselübergabe' WHEN 'la_customer_family_v94' THEN CASE WHEN r->>'context'='employee' THEN 'Unternehmensmitarbeiter' ELSE 'Angehörigeneintrag' END WHEN 'la_customer_kind_v95' THEN 'Kontaktart' WHEN 'la_workflow_cases_v91' THEN CASE WHEN r->>'case_type'='claim' THEN 'Schadenfall' WHEN r->>'kind'='onboarding' THEN 'Onboarding' ELSE 'Kundenvorgang' END WHEN 'la_workflow_files_v91' THEN 'Vorgangsunterlage' WHEN 'la_workflow_ratings_v91' THEN 'Kundenbewertung' WHEN 'la_workflow_quality_v91' THEN 'QM-Prüfauftrag' WHEN 'la_workspace_grants_v93' THEN 'Kunden- oder Vorgangsberechtigung' ELSE 'Geschäftsdaten · '||replace(TG_TABLE_NAME,'_',' ') END;
 label:=label||CASE TG_OP WHEN 'INSERT' THEN ' angelegt' WHEN 'UPDATE' THEN ' geändert' ELSE ' entfernt' END;
 kind:=CASE WHEN TG_TABLE_NAME='la_customer_family_v94' THEN 'customer_family' WHEN TG_TABLE_NAME='la_customer_kind_v95' THEN 'customer_data' ELSE TG_TABLE_NAME END;
 PERFORM private.la_v35_write_event(CASE WHEN TG_TABLE_NAME IN('la_team_keys_v96','la_team_key_assignments_v96','la_team_key_exemptions_v96') THEN 'staff' WHEN TG_TABLE_NAME IN('la_hq_categories_v97','la_hq_items_v97') THEN 'betrieb' ELSE 'customer_data' END,'business_'||lower(TG_OP),label,auth.uid(),cust,kind,ref,fields,NULL);
 IF TG_OP='DELETE' THEN RETURN OLD;ELSE RETURN NEW;END IF;
END;$$;
REVOKE ALL ON FUNCTION private.la_business_capture_v95() FROM PUBLIC,anon,authenticated,service_role;
