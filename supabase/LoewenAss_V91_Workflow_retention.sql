CREATE OR REPLACE FUNCTION private.la_archive_clear_files_v67(p_customer uuid, p_lease uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare c public.la_deleted_customers_v61%rowtype;f jsonb;
begin
 select * into c from public.la_deleted_customers_v61 where customer_id=p_customer and lease_token=p_lease and lease_until>now() and state in ('checking','clearing') and delete_requested_at is not null;
 if not found then raise exception 'archive_lease_invalid'; end if;
 if c.hold_reason is not null or exists(select 1 from public.la_retention_tasks_v59 t join public.la_deletion_requests_v17 r on r.id=t.request_id where r.customer_id=p_customer and t.state='hold') then raise exception 'archive_on_hold'; end if;
 if exists(select 1 from public.mandates where customer_id=p_customer and signed_pdf_path is not null and signed_pdf_path not like 'signed/'||p_customer::text||'/%') then raise exception 'document_ownership_mismatch'; end if;
 select coalesce(jsonb_agg(jsonb_build_object('bucket',bucket_id,'path',name)),'[]') into f from storage.objects where
 (bucket_id in ('loewenass-contract-documents','loewenass-consultation-files') and name like p_customer::text||'/%') or
 (bucket_id='loewenass-mandates' and name like 'signed/'||p_customer::text||'/%') or
 (bucket_id='loewenass-customer-archive' and name=c.archive_id::text||'.zip');
 select f||coalesce(jsonb_agg(jsonb_build_object('bucket',o.bucket_id,'path',o.name)),'[]'::jsonb) into f
 from storage.objects o join private.la_workflow_files_v91 wf on wf.path=o.name
 join private.la_workflow_cases_v91 wc on wc.id=wf.case_id
 where o.bucket_id='loewenass-workflow-files' and wc.customer_id=p_customer;
 return f;
end $function$;

CREATE FUNCTION private.la_workflow_archive_clear_v91() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
 IF OLD.state='clearing' AND NEW.state='minimal' THEN
  IF NEW.delete_requested_at IS NULL OR NEW.confirmed_at IS NULL OR NEW.cleared_at IS NULL OR NEW.external_ref IS NULL OR NEW.handover_hash IS DISTINCT FROM NEW.zip_hash THEN
   RAISE EXCEPTION 'archive_confirmation_required';
  END IF;
  IF EXISTS(SELECT 1 FROM storage.objects o JOIN private.la_workflow_files_v91 f ON f.path=o.name JOIN private.la_workflow_cases_v91 c ON c.id=f.case_id WHERE o.bucket_id='loewenass-workflow-files' AND c.customer_id=NEW.customer_id) THEN RAISE EXCEPTION 'archive_files_remaining';END IF;
  DELETE FROM private.la_workflow_cases_v91 WHERE customer_id=NEW.customer_id;
 END IF;
 RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION private.la_workflow_archive_clear_v91() FROM PUBLIC,anon,authenticated;
CREATE TRIGGER la_workflow_archive_clear_v91 BEFORE UPDATE ON public.la_deleted_customers_v61 FOR EACH ROW EXECUTE FUNCTION private.la_workflow_archive_clear_v91();
