-- P08-D03: one existing receipt workflow, now also for actual BO bank changes.
-- No new task list, table, bucket, email or automatic change at a society.
ALTER TABLE private.la_address_changes_v165 ADD COLUMN change_kind text NOT NULL DEFAULT 'address' CHECK(change_kind IN('address','bank')),
 ADD COLUMN customer_order_confirmed boolean NOT NULL DEFAULT false;
CREATE INDEX la_master_change_kind_v166 ON private.la_address_changes_v165(customer_id,change_kind,created_at DESC,id);
CREATE FUNCTION private.la_bank_json_v166(r public.la_customer_master_data_v25) RETURNS jsonb LANGUAGE sql IMMUTABLE SET search_path='' AS $$
 SELECT jsonb_build_object('iban',upper(regexp_replace(coalesce(r.iban,''),'[[:space:]]','','g')),'bic',upper(regexp_replace(coalesce(r.bic,''),'[[:space:]]','','g')),'bank_name',trim(coalesce(r.bank_name,'')));
$$;
CREATE FUNCTION private.la_iban_valid_v166(v text) RETURNS boolean LANGUAGE plpgsql IMMUTABLE SET search_path='' AS $$
DECLARE x text:=upper(regexp_replace(coalesce(v,''),'[[:space:]]','','g'));c text;r integer:=0;i integer;
BEGIN
 IF x !~ '^[A-Z]{2}[0-9]{2}[A-Z0-9]{11,30}$' THEN RETURN false;END IF;
 x:=substr(x,5)||substr(x,1,4);
 FOR i IN 1..length(x) LOOP c:=substr(x,i,1);IF c~'^[A-Z]$' THEN r:=mod(r*100+ascii(c)-55,97);ELSE r:=mod(r*10+c::integer,97);END IF;END LOOP;
 RETURN r=1;
END;$$;
CREATE OR REPLACE FUNCTION private.la_address_current_v165(cid uuid,rid uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 SELECT EXISTS(SELECT 1 FROM private.la_address_changes_v165 a JOIN public.la_customer_master_data_v25 m ON m.customer_id=a.customer_id
 WHERE a.customer_id=cid AND a.id=rid AND CASE WHEN a.change_kind='bank' THEN a.address-'bank_name'=private.la_bank_json_v166(m)-'bank_name' ELSE a.address=private.la_address_json_v165(m) END
 AND a.id=(SELECT x.id FROM private.la_address_changes_v165 x WHERE x.customer_id=cid AND x.change_kind=a.change_kind ORDER BY x.created_at DESC,x.id DESC LIMIT 1));
$$;
REVOKE ALL ON FUNCTION private.la_bank_json_v166(public.la_customer_master_data_v25),private.la_iban_valid_v166(text) FROM PUBLIC,anon,authenticated,service_role;

CREATE OR REPLACE FUNCTION private.la_address_changes_v165(p_action text,p_data jsonb DEFAULT '{}') RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE cid uuid;rid uuid;r private.la_address_changes_v165%rowtype;f private.la_address_proofs_v165%rowtype;rows jsonb;day date;link text;txt text;fid uuid;ext text;mtype text;bytes integer;
BEGIN
 IF coalesce(p_data->>'change_kind','address') NOT IN('address','bank','all') THEN RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Unbekannte Stammdatenänderung.';END IF;
 IF NOT coalesce(private.la_address_staff_v165(),false) THEN RAISE EXCEPTION USING ERRCODE='42501',MESSAGE='Stammdatenänderungen bestätigen nur Admin und Backoffice mit entsperrter CRM-Sitzung.';END IF;
 IF p_action IS NULL OR p_action NOT IN('get','save','file_reserve','file_confirm') OR jsonb_typeof(p_data) IS DISTINCT FROM 'object' OR octet_length(p_data::text)>6000 THEN RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Ungültige Änderungsbestätigung.';END IF;
 cid:=nullif(p_data->>'customer_id','')::uuid;
 IF NOT EXISTS(SELECT 1 FROM public.profiles p WHERE p.id=cid AND p.role='customer' AND p.is_active AND p.archived_at IS NULL AND NOT EXISTS(SELECT 1 FROM public.la_deleted_customers_v61 d WHERE d.customer_id=p.id AND d.state IN('checking','clearing','minimal'))) THEN RAISE EXCEPTION USING ERRCODE='42501',MESSAGE='Kundenakte nicht verfügbar.';END IF;
 IF p_action<>'get' THEN
  -- Same lock order as an address update: master first, then receipt. A concurrent change cannot receive an old confirmation.
  PERFORM 1 FROM public.la_customer_master_data_v25 WHERE customer_id=cid FOR UPDATE;
  rid:=nullif(p_data->>'id','')::uuid;
  SELECT * INTO r FROM private.la_address_changes_v165 WHERE id=rid AND customer_id=cid FOR UPDATE;
  IF r.id IS NULL THEN RAISE EXCEPTION USING ERRCODE='42501',MESSAGE='Stammdatenänderung nicht verfügbar.';END IF;
  IF coalesce(p_data->>'change_kind','address') NOT IN('all',r.change_kind) THEN RAISE EXCEPTION USING ERRCODE='42501',MESSAGE='Falscher Änderungsbereich.';END IF;
  IF NOT private.la_address_current_v165(cid,r.id) THEN RAISE EXCEPTION USING ERRCODE='40001',MESSAGE='Diese Stammdaten wurden erneut geändert. Bitte den aktuellen Stand öffnen.';END IF;
  IF r.revision IS DISTINCT FROM (p_data->>'revision')::integer THEN RAISE EXCEPTION USING ERRCODE='40001',MESSAGE='Die Bestätigung wurde zwischenzeitlich geändert. Bitte neu laden.';END IF;
  IF p_action='save' THEN
   link:=trim(coalesce(p_data->>'asana_url',''));txt:=trim(coalesce(p_data->>'note',''));
   IF length(link)>1000 OR (link<>'' AND link !~ '^https://app[.]asana[.]com/(0|1)/[A-Za-z0-9/_?=&%#.-]+$') OR length(txt)>1000 OR jsonb_typeof(p_data->'informed') IS DISTINCT FROM 'boolean' THEN RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Eine gültige Asana-Aufgabenadresse verwenden und die Bestätigung bewusst auswählen.';END IF;
   IF (p_data->>'informed')::boolean THEN
    IF r.change_kind='bank' AND (p_data->'customer_order_confirmed' IS DISTINCT FROM 'true'::jsonb OR NOT private.la_iban_valid_v166(r.address->>'iban') OR (coalesce(r.address->>'bic','')<>'' AND r.address->>'bic' !~ '^[A-Z]{6}[A-Z0-9]{2}([A-Z0-9]{3})?$')) THEN RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Die Bankänderung erst nach tatsächlicher Durchführung im Kundenauftrag mit geprüfter IBAN/BIC bestätigen.';END IF;
    day:=nullif(p_data->>'informed_on','')::date;
    IF day IS NULL OR NOT isfinite(day) OR day<(r.created_at AT TIME ZONE 'Europe/Berlin')::date OR day>(now() AT TIME ZONE 'Europe/Berlin')::date THEN RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Das tatsächliche Erledigungsdatum ab dieser Änderung bis heute angeben.';END IF;
   ELSIF r.confirmed_at IS NOT NULL AND length(txt)<3 THEN RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Die Rücknahme der Bestätigung kurz begründen.';END IF;
   IF r.asana_url IS DISTINCT FROM link OR r.note IS DISTINCT FROM txt OR r.informed_on IS DISTINCT FROM day OR (r.change_kind='bank' AND r.customer_order_confirmed IS DISTINCT FROM (day IS NOT NULL)) THEN
    UPDATE private.la_address_changes_v165 SET asana_url=link,note=txt,informed_on=day,customer_order_confirmed=(r.change_kind='bank' AND day IS NOT NULL),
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
   IF f.id IS NULL OR f.uploaded_by<>auth.uid() THEN RAISE EXCEPTION USING ERRCODE='42501',MESSAGE='Kein eigener Upload für diese Stammdatenänderung.';END IF;
   IF NOT EXISTS(SELECT 1 FROM storage.objects o WHERE o.bucket_id='loewenass-address-proofs' AND o.name=f.path AND (o.metadata->>'size')::bigint=f.size AND o.metadata->>'mimetype'=f.mime_type) THEN RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Die Datei wurde noch nicht vollständig hochgeladen.';END IF;
   UPDATE private.la_address_proofs_v165 SET confirmed=true WHERE id=f.id AND NOT confirmed;
  END IF;
 END IF;
 SELECT coalesce(jsonb_agg(x.data ORDER BY x.created_at DESC,x.id DESC),'[]') INTO rows FROM(
  SELECT a.id,a.created_at,to_jsonb(a)||jsonb_build_object('current',private.la_address_current_v165(cid,a.id),
   'confirmed_name',(SELECT coalesce(nullif(p.full_name,''),p.email) FROM public.profiles p WHERE p.id=a.confirmed_by),
   'files',coalesce((SELECT jsonb_agg(to_jsonb(p) ORDER BY p.created_at,p.id) FROM private.la_address_proofs_v165 p WHERE p.change_id=a.id AND (p.confirmed OR p.uploaded_by=auth.uid())),'[]')) AS data
  FROM private.la_address_changes_v165 a WHERE a.customer_id=cid AND (coalesce(p_data->>'change_kind','address') IN('all',a.change_kind)) ORDER BY private.la_address_current_v165(cid,a.id) DESC,a.created_at DESC,a.id DESC LIMIT 50
 )x;
 RETURN jsonb_build_object('rows',rows);
END;$$;

create or replace function private.la_record_master_data_event_v30()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  actor_id uuid := (select auth.uid());
  actor_role text;
  old_address jsonb;new_address jsonb;change_id uuid;old_bank jsonb;new_bank jsonb;bank_id uuid;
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

    end if;
    old_bank:=private.la_bank_json_v166(old);new_bank:=private.la_bank_json_v166(new);
    -- A bank-name formatting update is not a new bank instruction. First-time details are not a change.
    if (old_bank->>'iban'<>'' or exists(select 1 from private.la_address_changes_v165 a where a.customer_id=new.customer_id and a.change_kind='bank')) and old_bank-'bank_name'<>new_bank-'bank_name' then
      insert into private.la_address_changes_v165(customer_id,previous_address,address,changed_by,change_kind) values(new.customer_id,old_bank,new_bank,actor_id,'bank') returning id into bank_id;
    end if;
    if change_id is not null or bank_id is not null then
      insert into public.la_system_notifications_v30(customer_id,event_key,event_label,entity_type,entity_id,actor_id) values(new.customer_id,
       case when bank_id is null then 'address_change' else 'master_change' end,
       case when bank_id is null then 'Anschrift geändert · Bearbeitung in Asana, Versandbestätigung hier hinterlegen.' when change_id is null then 'Bankverbindung geändert · Backoffice führt die Änderung bei den Gesellschaften durch und bestätigt sie.' else 'Anschrift und Bankverbindung geändert · Backoffice bearbeitet in Asana und bestätigt die Durchführung.' end,
       case when bank_id is null then 'address_change' else 'master_change' end,coalesce(bank_id,change_id),actor_id);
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

  if change_id is null and bank_id is null and (to_jsonb(new) - array['goals', 'created_at', 'updated_at'])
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


CREATE FUNCTION public.la_master_changes_v166(p_action text,p_data jsonb DEFAULT '{}') RETURNS jsonb LANGUAGE sql SECURITY INVOKER SET search_path='' AS $$SELECT private.la_address_changes_v165(p_action,p_data||jsonb_build_object('change_kind','all'));$$;
REVOKE ALL ON FUNCTION public.la_master_changes_v166(text,jsonb) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.la_master_changes_v166(text,jsonb) TO authenticated;
NOTIFY pgrst,'reload schema';
