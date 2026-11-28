-- P08-D02: Asana owns work, CRM stores one address-change receipt and optional evidence.
-- No task, email, backfill or automatic Asana write is created by this migration.
CREATE TABLE private.la_address_changes_v165(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),customer_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
 previous_address jsonb NOT NULL,address jsonb NOT NULL,changed_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
 created_at timestamptz NOT NULL DEFAULT clock_timestamp(),asana_url text NOT NULL DEFAULT '',note text NOT NULL DEFAULT '',
 informed_on date,confirmed_at timestamptz,confirmed_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
 revision integer NOT NULL DEFAULT 1,updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),updated_by uuid,
 CHECK((informed_on IS NULL)=(confirmed_at IS NULL)),CHECK(length(note)<=1000),CHECK(length(asana_url)<=1000)
);
CREATE INDEX la_address_customer_v165 ON private.la_address_changes_v165(customer_id,created_at DESC,id);
CREATE INDEX la_address_actor_v165 ON private.la_address_changes_v165(changed_by);
CREATE INDEX la_address_confirmer_v165 ON private.la_address_changes_v165(confirmed_by);
CREATE TABLE private.la_address_proofs_v165(
 id uuid PRIMARY KEY,change_id uuid NOT NULL REFERENCES private.la_address_changes_v165(id) ON DELETE CASCADE,
 customer_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,path text NOT NULL UNIQUE,filename text NOT NULL,
 mime_type text NOT NULL,size integer NOT NULL CHECK(size BETWEEN 1 AND 10485760),confirmed boolean NOT NULL DEFAULT false,
 uploaded_by uuid NOT NULL,created_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
CREATE INDEX la_address_proof_change_v165 ON private.la_address_proofs_v165(change_id);
CREATE INDEX la_address_proof_customer_v165 ON private.la_address_proofs_v165(customer_id);
ALTER TABLE private.la_address_changes_v165 ENABLE ROW LEVEL SECURITY;
ALTER TABLE private.la_address_proofs_v165 ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON private.la_address_changes_v165,private.la_address_proofs_v165 FROM PUBLIC,anon,authenticated,service_role;
CREATE OR REPLACE TRIGGER la_business_audit_v95 AFTER INSERT OR UPDATE OR DELETE ON private.la_address_changes_v165 FOR EACH ROW EXECUTE FUNCTION private.la_business_capture_v95();
CREATE OR REPLACE TRIGGER la_business_audit_v95 AFTER INSERT OR UPDATE OR DELETE ON private.la_address_proofs_v165 FOR EACH ROW EXECUTE FUNCTION private.la_business_capture_v95();

CREATE FUNCTION private.la_address_staff_v165() RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 SELECT EXISTS(SELECT 1 FROM public.profiles p JOIN public.staff_access s ON lower(s.email)=lower(p.email) AND s.role=p.role AND s.is_active
 WHERE p.id=auth.uid() AND p.role IN('admin','backoffice') AND p.is_active AND p.archived_at IS NULL) AND private.la_crm_session_open_v132();
$$;
CREATE FUNCTION private.la_address_json_v165(r public.la_customer_master_data_v25) RETURNS jsonb LANGUAGE sql IMMUTABLE SET search_path='' AS $$
 SELECT jsonb_build_object('street',trim(coalesce(r.street,'')),'house_number',trim(coalesce(r.house_number,'')),'postal_code',trim(coalesce(r.postal_code,'')),'city',trim(coalesce(r.city,'')));
$$;
CREATE FUNCTION private.la_address_current_v165(cid uuid,rid uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 SELECT EXISTS(SELECT 1 FROM private.la_address_changes_v165 a JOIN public.la_customer_master_data_v25 m ON m.customer_id=a.customer_id
 WHERE a.customer_id=cid AND a.id=rid AND a.address=private.la_address_json_v165(m)
 AND a.id=(SELECT x.id FROM private.la_address_changes_v165 x WHERE x.customer_id=cid ORDER BY x.created_at DESC,x.id DESC LIMIT 1));
$$;
CREATE FUNCTION private.la_address_changes_v165(p_action text,p_data jsonb DEFAULT '{}') RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE cid uuid;rid uuid;r private.la_address_changes_v165%rowtype;f private.la_address_proofs_v165%rowtype;rows jsonb;day date;link text;txt text;fid uuid;ext text;mtype text;bytes integer;
BEGIN
 IF NOT coalesce(private.la_address_staff_v165(),false) THEN RAISE EXCEPTION USING ERRCODE='42501',MESSAGE='Adressänderungen bestätigen nur Admin und Backoffice mit entsperrter CRM-Sitzung.';END IF;
 IF p_action IS NULL OR p_action NOT IN('get','save','file_reserve','file_confirm') OR jsonb_typeof(p_data) IS DISTINCT FROM 'object' OR octet_length(p_data::text)>6000 THEN RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Ungültige Adressbestätigung.';END IF;
 cid:=nullif(p_data->>'customer_id','')::uuid;
 IF NOT EXISTS(SELECT 1 FROM public.profiles p WHERE p.id=cid AND p.role='customer' AND p.is_active AND p.archived_at IS NULL AND NOT EXISTS(SELECT 1 FROM public.la_deleted_customers_v61 d WHERE d.customer_id=p.id AND d.state IN('checking','clearing','minimal'))) THEN RAISE EXCEPTION USING ERRCODE='42501',MESSAGE='Kundenakte nicht verfügbar.';END IF;
 IF p_action<>'get' THEN
  -- Same lock order as an address update: master first, then receipt. A concurrent change cannot receive an old confirmation.
  PERFORM 1 FROM public.la_customer_master_data_v25 WHERE customer_id=cid FOR UPDATE;
  rid:=nullif(p_data->>'id','')::uuid;
  SELECT * INTO r FROM private.la_address_changes_v165 WHERE id=rid AND customer_id=cid FOR UPDATE;
  IF r.id IS NULL THEN RAISE EXCEPTION USING ERRCODE='42501',MESSAGE='Adressänderung nicht verfügbar.';END IF;
  IF NOT private.la_address_current_v165(cid,r.id) THEN RAISE EXCEPTION USING ERRCODE='40001',MESSAGE='Die Anschrift wurde erneut geändert. Bitte den aktuellen Stand öffnen.';END IF;
  IF r.revision IS DISTINCT FROM (p_data->>'revision')::integer THEN RAISE EXCEPTION USING ERRCODE='40001',MESSAGE='Die Bestätigung wurde zwischenzeitlich geändert. Bitte neu laden.';END IF;
  IF p_action='save' THEN
   link:=trim(coalesce(p_data->>'asana_url',''));txt:=trim(coalesce(p_data->>'note',''));
   IF length(link)>1000 OR (link<>'' AND link !~ '^https://app[.]asana[.]com/(0|1)/[A-Za-z0-9/_?=&%#.-]+$') OR length(txt)>1000 OR jsonb_typeof(p_data->'informed') IS DISTINCT FROM 'boolean' THEN RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Eine gültige Asana-Aufgabenadresse verwenden und die Bestätigung bewusst auswählen.';END IF;
   IF (p_data->>'informed')::boolean THEN
    day:=nullif(p_data->>'informed_on','')::date;
    IF day IS NULL OR NOT isfinite(day) OR day<(r.created_at AT TIME ZONE 'Europe/Berlin')::date OR day>(now() AT TIME ZONE 'Europe/Berlin')::date THEN RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Das tatsächliche Versanddatum ab dieser Adressänderung bis heute angeben.';END IF;
   ELSIF r.confirmed_at IS NOT NULL AND length(txt)<3 THEN RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Die Rücknahme der Bestätigung kurz begründen.';END IF;
   IF r.asana_url IS DISTINCT FROM link OR r.note IS DISTINCT FROM txt OR r.informed_on IS DISTINCT FROM day THEN
    UPDATE private.la_address_changes_v165 SET asana_url=link,note=txt,informed_on=day,
     confirmed_at=CASE WHEN day IS NULL THEN NULL WHEN r.informed_on=day THEN r.confirmed_at ELSE clock_timestamp() END,
     confirmed_by=CASE WHEN day IS NULL THEN NULL WHEN r.informed_on=day THEN r.confirmed_by ELSE auth.uid() END,
     updated_by=auth.uid(),updated_at=clock_timestamp(),revision=revision+1 WHERE id=r.id;
   END IF;
  ELSE
   IF p_action='file_reserve' THEN
    fid:=nullif(p_data->>'file_id','')::uuid;txt:=trim(coalesce(p_data->>'filename',''));mtype:=p_data->>'mime_type';bytes:=nullif(p_data->>'size','')::integer;
    ext:=lower(substring(txt from '[.]([^.]+)$'));
    IF fid IS NULL OR length(txt) NOT BETWEEN 1 AND 180 OR txt~'[/\\\x00-\x1f]' OR bytes IS NULL OR bytes NOT BETWEEN 1 AND 10485760 OR NOT coalesce((ext='pdf' AND mtype='application/pdf') OR (ext='png' AND mtype='image/png') OR (ext IN('jpg','jpeg') AND mtype='image/jpeg') OR (ext='eml' AND mtype='message/rfc822'),false) THEN RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='PDF, PNG, JPG oder EML bis 10 MB auswählen.';END IF;
    SELECT * INTO f FROM private.la_address_proofs_v165 WHERE id=fid;
    IF f.id IS NOT NULL AND (f.change_id<>r.id OR f.uploaded_by<>auth.uid() OR f.filename<>txt OR f.mime_type<>mtype OR f.size<>bytes) THEN RAISE EXCEPTION USING ERRCODE='40001',MESSAGE='Dieser Upload gehört zu einer anderen Datei.';END IF;
    IF f.id IS NULL THEN INSERT INTO private.la_address_proofs_v165(id,change_id,customer_id,path,filename,mime_type,size,uploaded_by) VALUES(fid,r.id,cid,cid::text||'/'||r.id::text||'/'||fid::text||'.'||ext,txt,mtype,bytes,auth.uid()) RETURNING * INTO f;END IF;
    RETURN to_jsonb(f);
   END IF;
   SELECT * INTO f FROM private.la_address_proofs_v165 WHERE id=nullif(p_data->>'file_id','')::uuid AND change_id=r.id;
   IF f.id IS NULL OR f.uploaded_by<>auth.uid() THEN RAISE EXCEPTION USING ERRCODE='42501',MESSAGE='Kein eigener Upload für diese Adressänderung.';END IF;
   IF NOT EXISTS(SELECT 1 FROM storage.objects o WHERE o.bucket_id='loewenass-address-proofs' AND o.name=f.path AND (o.metadata->>'size')::bigint=f.size AND o.metadata->>'mimetype'=f.mime_type) THEN RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Die Datei wurde noch nicht vollständig hochgeladen.';END IF;
   UPDATE private.la_address_proofs_v165 SET confirmed=true WHERE id=f.id AND NOT confirmed;
  END IF;
 END IF;
 SELECT coalesce(jsonb_agg(x.data ORDER BY x.created_at DESC,x.id DESC),'[]') INTO rows FROM(
  SELECT a.id,a.created_at,to_jsonb(a)||jsonb_build_object('current',private.la_address_current_v165(cid,a.id),
   'confirmed_name',(SELECT coalesce(nullif(p.full_name,''),p.email) FROM public.profiles p WHERE p.id=a.confirmed_by),
   'files',coalesce((SELECT jsonb_agg(to_jsonb(p) ORDER BY p.created_at,p.id) FROM private.la_address_proofs_v165 p WHERE p.change_id=a.id AND (p.confirmed OR p.uploaded_by=auth.uid())),'[]')) AS data
  FROM private.la_address_changes_v165 a WHERE a.customer_id=cid ORDER BY a.created_at DESC,a.id DESC LIMIT 50
 )x;
 RETURN jsonb_build_object('rows',rows);
END;$$;
CREATE FUNCTION public.la_address_changes_v165(p_action text,p_data jsonb DEFAULT '{}') RETURNS jsonb LANGUAGE sql SECURITY INVOKER SET search_path='' AS $$SELECT private.la_address_changes_v165(p_action,p_data);$$;
REVOKE ALL ON FUNCTION private.la_address_staff_v165(),private.la_address_json_v165(public.la_customer_master_data_v25),private.la_address_current_v165(uuid,uuid),private.la_address_changes_v165(text,jsonb),public.la_address_changes_v165(text,jsonb) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION private.la_address_changes_v165(text,jsonb),public.la_address_changes_v165(text,jsonb) TO authenticated;

INSERT INTO storage.buckets(id,name,public,file_size_limit,allowed_mime_types) VALUES('loewenass-address-proofs','loewenass-address-proofs',false,10485760,ARRAY['application/pdf','image/png','image/jpeg','message/rfc822']);
CREATE FUNCTION private.la_address_storage_v165(p_path text,p_write boolean DEFAULT false) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 SELECT coalesce(private.la_address_staff_v165(),false) AND EXISTS(SELECT 1 FROM private.la_address_proofs_v165 f JOIN private.la_address_changes_v165 a ON a.id=f.change_id
 JOIN public.profiles p ON p.id=a.customer_id AND p.role='customer' AND p.is_active AND p.archived_at IS NULL AND NOT EXISTS(SELECT 1 FROM public.la_deleted_customers_v61 d WHERE d.customer_id=p.id AND d.state IN('checking','clearing','minimal'))
 WHERE f.path=p_path AND CASE WHEN p_write THEN f.uploaded_by=auth.uid() AND NOT f.confirmed AND private.la_address_current_v165(a.customer_id,a.id) ELSE f.confirmed OR f.uploaded_by=auth.uid() END);
$$;
REVOKE ALL ON FUNCTION private.la_address_storage_v165(text,boolean) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION private.la_address_storage_v165(text,boolean) TO authenticated;
CREATE POLICY la_address_proof_read_v165 ON storage.objects FOR SELECT TO authenticated USING(bucket_id='loewenass-address-proofs' AND private.la_address_storage_v165(name,false));
CREATE POLICY la_address_proof_insert_v165 ON storage.objects FOR INSERT TO authenticated WITH CHECK(bucket_id='loewenass-address-proofs' AND private.la_address_storage_v165(name,true));
NOTIFY pgrst,'reload schema';

-- Keep the existing retention gate, lease and holds. Internal proof files are never published to the app.
ALTER FUNCTION private.la_archive_clear_files_v67(uuid,uuid) RENAME TO la_archive_clear_files_base_v165;
REVOKE ALL ON FUNCTION private.la_archive_clear_files_base_v165(uuid,uuid) FROM PUBLIC,anon,authenticated,service_role;
CREATE FUNCTION private.la_archive_clear_files_v67(p_customer uuid,p_lease uuid) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE files jsonb;extra jsonb;BEGIN
 files:=private.la_archive_clear_files_base_v165(p_customer,p_lease);
 SELECT coalesce(jsonb_agg(jsonb_build_object('bucket',bucket_id,'path',name)),'[]') INTO extra FROM storage.objects WHERE bucket_id='loewenass-address-proofs' AND name LIKE p_customer::text||'/%';
 RETURN files||extra;
END;$$;
CREATE OR REPLACE FUNCTION public.la_archive_clear_files_v67(p_customer uuid,p_lease uuid) RETURNS jsonb LANGUAGE sql SECURITY INVOKER SET search_path='' AS $$SELECT private.la_archive_clear_files_v67(p_customer,p_lease);$$;
REVOKE ALL ON FUNCTION private.la_archive_clear_files_v67(uuid,uuid),public.la_archive_clear_files_v67(uuid,uuid) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION private.la_archive_clear_files_v67(uuid,uuid),public.la_archive_clear_files_v67(uuid,uuid) TO service_role;
CREATE FUNCTION private.la_address_archive_v165() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
 IF OLD.state='clearing' AND NEW.state='minimal' THEN
  IF EXISTS(SELECT 1 FROM storage.objects WHERE bucket_id='loewenass-address-proofs' AND name LIKE NEW.customer_id::text||'/%') THEN RAISE EXCEPTION 'archive_files_remaining';END IF;
  DELETE FROM private.la_address_changes_v165 WHERE customer_id=NEW.customer_id;
 END IF;RETURN NEW;
END;$$;
REVOKE ALL ON FUNCTION private.la_address_archive_v165() FROM PUBLIC,anon,authenticated,service_role;
CREATE TRIGGER la_address_archive_v165 BEFORE UPDATE ON public.la_deleted_customers_v61 FOR EACH ROW EXECUTE FUNCTION private.la_address_archive_v165();

-- Reuse the existing master-data notification; never create a parallel chat or work item.
create or replace function private.la_record_master_data_event_v30()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  actor_id uuid := (select auth.uid());
  actor_role text;
  old_address jsonb;new_address jsonb;change_id uuid;
begin
  select p.role into actor_role
  from public.profiles p
  where p.id = actor_id
    and p.is_active;

  if actor_id is null or not ((actor_role='customer' and actor_id=new.customer_id) or (actor_role in('admin','backoffice') and exists(select 1 from public.profiles p join public.staff_access s on lower(s.email)=lower(p.email) and s.role=p.role and s.is_active where p.id=actor_id and p.archived_at is null))) then
    return new;
  end if;

  if tg_op='UPDATE' then
    old_address:=private.la_address_json_v165(old);new_address:=private.la_address_json_v165(new);
    if old_address<>new_address and old_address<>jsonb_build_object('street','','house_number','','postal_code','','city','') then
      insert into private.la_address_changes_v165(customer_id,previous_address,address,changed_by) values(new.customer_id,old_address,new_address,actor_id) returning id into change_id;
      insert into public.la_system_notifications_v30(customer_id,event_key,event_label,entity_type,entity_id,actor_id) values(new.customer_id,'address_change','Anschrift geändert · Bearbeitung in Asana, Versandbestätigung hier hinterlegen.','address_change',change_id,actor_id);
    end if;
  end if;

  if actor_role<>'customer' then return new;end if;

  if tg_op = 'INSERT' then
    insert into public.la_system_notifications_v30 (
      customer_id, event_key, event_label, entity_type, entity_id, actor_id
    ) values (
      new.customer_id, 'master_data_insert', 'Stammdaten wurden erstmalig hinterlegt.',
      'master_data', new.customer_id, actor_id
    );

    if cardinality(new.goals) > 0 then
      insert into public.la_system_notifications_v30 (
        customer_id, event_key, event_label, entity_type, entity_id, actor_id
      ) values (
        new.customer_id, 'goals_insert', 'Beratungsziele wurden erstmalig hinterlegt.',
        'goals', new.customer_id, actor_id
      );
    end if;
    return new;
  end if;

  if new.goals is distinct from old.goals then
    insert into public.la_system_notifications_v30 (
      customer_id, event_key, event_label, entity_type, entity_id, actor_id
    ) values (
      new.customer_id, 'goals_update', 'Beratungsziele wurden geändert.',
      'goals', new.customer_id, actor_id
    );
  end if;

  if change_id is null and (to_jsonb(new) - array['goals', 'created_at', 'updated_at'])
      is distinct from
     (to_jsonb(old) - array['goals', 'created_at', 'updated_at']) then
    insert into public.la_system_notifications_v30 (
      customer_id, event_key, event_label, entity_type, entity_id, actor_id
    ) values (
      new.customer_id, 'master_data_update', 'Stammdaten wurden geändert.',
      'master_data', new.customer_id, actor_id
    );
  end if;

  return new;
end;
$$;

revoke all on function private.la_record_master_data_event_v30() from public;

