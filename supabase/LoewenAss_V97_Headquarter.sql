-- Head Quarter: user-defined hierarchy and inventory. No sample stock or release entries.
CREATE TABLE private.la_hq_categories_v97(
 id uuid PRIMARY KEY,parent_id uuid REFERENCES private.la_hq_categories_v97(id) ON DELETE RESTRICT,
 name text NOT NULL CHECK(char_length(trim(name)) BETWEEN 1 AND 160),description text NOT NULL DEFAULT '',link_url text NOT NULL DEFAULT '',
 sort_order integer NOT NULL DEFAULT 10,revision integer NOT NULL DEFAULT 1,created_by uuid NOT NULL,updated_by uuid NOT NULL,
 created_at timestamptz NOT NULL DEFAULT now(),updated_at timestamptz NOT NULL DEFAULT now(),CHECK(parent_id IS DISTINCT FROM id)
);
CREATE INDEX la_hq_category_parent_v97 ON private.la_hq_categories_v97(parent_id,sort_order);
CREATE UNIQUE INDEX la_hq_category_root_name_v97 ON private.la_hq_categories_v97(lower(trim(name))) WHERE parent_id IS NULL;
CREATE UNIQUE INDEX la_hq_category_child_name_v97 ON private.la_hq_categories_v97(parent_id,lower(trim(name))) WHERE parent_id IS NOT NULL;
CREATE TABLE private.la_hq_items_v97(
 id uuid PRIMARY KEY,category_id uuid REFERENCES private.la_hq_categories_v97(id) ON DELETE RESTRICT,
 name text NOT NULL CHECK(char_length(trim(name)) BETWEEN 1 AND 160),inventory_no text NOT NULL DEFAULT '',
 quantity numeric(12,3) NOT NULL DEFAULT 1 CHECK(quantity>=0),unit text NOT NULL DEFAULT 'Stück',status text NOT NULL DEFAULT 'Vorhanden',
 location text NOT NULL DEFAULT '',assigned_to text NOT NULL DEFAULT '',manufacturer text NOT NULL DEFAULT '',model text NOT NULL DEFAULT '',serial_no text NOT NULL DEFAULT '',
 purchased_on date,purchase_value_cents bigint CHECK(purchase_value_cents BETWEEN 0 AND 999999999999),
 min_quantity numeric(12,3) CHECK(min_quantity>=0),next_check date,notes text NOT NULL DEFAULT '',link_url text NOT NULL DEFAULT '',extra_fields jsonb NOT NULL DEFAULT '{}',
 archived_at timestamptz,revision integer NOT NULL DEFAULT 1,created_by uuid NOT NULL,updated_by uuid NOT NULL,
 created_at timestamptz NOT NULL DEFAULT now(),updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX la_hq_items_category_v97 ON private.la_hq_items_v97(category_id,archived_at);
CREATE INDEX la_hq_items_check_v97 ON private.la_hq_items_v97(next_check) WHERE archived_at IS NULL;
CREATE UNIQUE INDEX la_hq_inventory_number_v97 ON private.la_hq_items_v97(lower(trim(inventory_no))) WHERE trim(inventory_no)<>'';
ALTER TABLE private.la_hq_categories_v97 ENABLE ROW LEVEL SECURITY;
ALTER TABLE private.la_hq_items_v97 ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON private.la_hq_categories_v97,private.la_hq_items_v97 FROM PUBLIC,anon,authenticated,service_role;

CREATE FUNCTION private.la_hq_descendants_v97(cid uuid) RETURNS uuid[] LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 WITH RECURSIVE branch AS(SELECT id FROM private.la_hq_categories_v97 WHERE id=cid UNION SELECT c.id FROM private.la_hq_categories_v97 c JOIN branch b ON c.parent_id=b.id)
 SELECT coalesce(array_agg(id),'{}'::uuid[]) FROM branch;
$$;
REVOKE ALL ON FUNCTION private.la_hq_descendants_v97(uuid) FROM PUBLIC,anon,authenticated,service_role;

CREATE FUNCTION private.la_headquarter_v97(p_action text,p_data jsonb DEFAULT '{}') RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE actor uuid:=auth.uid();cid uuid;pid uuid;iid uuid;branch uuid[];c private.la_hq_categories_v97%rowtype;other private.la_hq_categories_v97%rowtype;item private.la_hq_items_v97%rowtype;
 ids uuid[];pos integer;rank_value integer;row_data jsonb;mapping jsonb:='{}';v_name text;v_link text;v_extra jsonb;result jsonb;
 search_value text:=left(trim(coalesce(p_data->>'search','')),160);scope_value text:=coalesce(p_data->>'scope','all');archive_value text:=coalesce(p_data->>'archive','active');
 offset_value integer:=greatest(0,coalesce((p_data->>'offset')::integer,0));limit_value integer:=CASE WHEN p_action='export' THEN 10001 ELSE 100 END;
BEGIN
 IF actor IS NULL OR NOT EXISTS(SELECT 1 FROM public.profiles p JOIN public.staff_access s ON lower(s.email)=lower(p.email) AND s.role=p.role AND s.is_active
  WHERE p.id=actor AND p.is_active AND p.archived_at IS NULL AND p.role IN('admin','backoffice')) THEN RAISE EXCEPTION USING ERRCODE='42501',MESSAGE='Head Quarter ist nur für Admin und Backoffice freigegeben.';END IF;
 IF jsonb_typeof(p_data) IS DISTINCT FROM 'object' OR octet_length(p_data::text)>180000 THEN RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Ungültige Angaben für Head Quarter.';END IF;
 IF p_action='bootstrap' THEN
  RETURN jsonb_build_object('categories',coalesce((SELECT jsonb_agg(to_jsonb(x) ORDER BY x.sort_order,lower(x.name),x.id) FROM
   (SELECT c0.*,(SELECT count(*) FROM private.la_hq_items_v97 i WHERE i.category_id=c0.id AND i.archived_at IS NULL) AS direct_count FROM private.la_hq_categories_v97 c0)x),'[]'::jsonb),
   'people',coalesce((SELECT jsonb_agg(jsonb_build_object('name',coalesce(nullif(s.full_name,''),s.email),'email',s.email) ORDER BY s.full_name) FROM public.staff_access s WHERE s.is_active),'[]'::jsonb));
 ELSIF p_action IN('list','export') THEN
  IF scope_value NOT IN('all','category','unassigned') OR archive_value NOT IN('active','archived','all') THEN RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Ungültiger Bestandsfilter.';END IF;
  IF scope_value='category' THEN
   cid:=nullif(p_data->>'category_id','')::uuid;
   IF NOT EXISTS(SELECT 1 FROM private.la_hq_categories_v97 WHERE id=cid) THEN RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Dieser Bereich ist nicht mehr vorhanden. Bitte aktualisieren.';END IF;
   branch:=CASE WHEN coalesce((p_data->>'include_children')::boolean,true) THEN private.la_hq_descendants_v97(cid) ELSE ARRAY[cid] END;
  END IF;
  SELECT coalesce(jsonb_agg(x ORDER BY lower(x.name),x.id),'[]'::jsonb) INTO result FROM
   (SELECT i.*,count(*) OVER() AS total_count,
    count(*) FILTER(WHERE i.min_quantity IS NOT NULL AND i.quantity<i.min_quantity) OVER() AS low_count,
    count(*) FILTER(WHERE i.next_check IS NOT NULL AND i.next_check<=(now() AT TIME ZONE 'Europe/Berlin')::date) OVER() AS due_count
    FROM private.la_hq_items_v97 i WHERE (scope_value='all' OR (scope_value='category' AND i.category_id=ANY(branch)) OR (scope_value='unassigned' AND i.category_id IS NULL))
    AND (archive_value='all' OR (archive_value='active' AND i.archived_at IS NULL) OR (archive_value='archived' AND i.archived_at IS NOT NULL))
    AND (search_value='' OR concat_ws(' ',i.name,i.inventory_no,i.serial_no,i.location,i.assigned_to,i.manufacturer,i.model,i.notes,i.extra_fields::text) ILIKE '%'||search_value||'%')
    AND (coalesce(p_data->>'status','')='' OR i.status=p_data->>'status')
    ORDER BY lower(i.name),i.id LIMIT limit_value OFFSET CASE WHEN p_action='export' THEN 0 ELSE offset_value END)x;
  IF p_action='export' AND coalesce((result->0->>'total_count')::integer,0)>10000 THEN RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Bitte den Export auf höchstens 10.000 Einträge eingrenzen.';END IF;
  RETURN jsonb_build_object('rows',result);
 END IF;
 -- Serialize structural and inventory writes; stale editors must still supply their revision.
 PERFORM pg_advisory_xact_lock(hashtext('loewenass_headquarter_v97'));
 IF p_action='starter' THEN
  IF EXISTS(SELECT 1 FROM private.la_hq_categories_v97) THEN RETURN jsonb_build_object('saved',true,'already_initialized',true);END IF;
  FOR row_data IN SELECT value FROM jsonb_array_elements('[
   {"key":"material","name":"Materialraum / Lager"},{"key":"consumables","parent":"material","name":"Verbrauchsmaterial"},{"key":"advertising","parent":"material","name":"Werbematerial & Drucksachen"},{"key":"events","parent":"material","name":"Schulungs- & Veranstaltungsmaterial"},{"key":"spares","parent":"material","name":"Ersatzteile & Zubehör"},
   {"key":"it","name":"IT & Technik"},{"key":"computers","parent":"it","name":"Rechner & mobile Geräte"},{"key":"screens","parent":"it","name":"Monitore & Zubehör"},{"key":"network","parent":"it","name":"Netzwerk & Infrastruktur"},{"key":"software","parent":"it","name":"Software & Lizenzen"},{"key":"backup","parent":"it","name":"Datensicherung & Wartung"},
   {"key":"office","name":"Büro & Einrichtung"},{"key":"furniture","parent":"office","name":"Möbel & Arbeitsplätze"},{"key":"meeting","parent":"office","name":"Besprechungsräume"},{"key":"kitchen","parent":"office","name":"Küche & Versorgung"},
   {"key":"organisation","name":"Organisation & Standorte"},{"key":"rooms","parent":"organisation","name":"Räume & Standorte"},{"key":"services","parent":"organisation","name":"Verträge & Dienstleister"},{"key":"maintenance","parent":"organisation","name":"Prüfungen & Wartung"},{"key":"templates","parent":"organisation","name":"Vorlagen & Handbücher"},
   {"key":"keys","name":"Zutritt & Schlüssel","link_url":"/crm?page=team-keys"}
  ]'::jsonb) LOOP
   cid:=gen_random_uuid();pid:=nullif(mapping->>(row_data->>'parent'),'')::uuid;
   SELECT coalesce(max(sort_order),0)+10 INTO rank_value FROM private.la_hq_categories_v97 WHERE parent_id IS NOT DISTINCT FROM pid;
   INSERT INTO private.la_hq_categories_v97(id,parent_id,name,link_url,sort_order,created_by,updated_by) VALUES(cid,pid,row_data->>'name',coalesce(row_data->>'link_url',''),rank_value,actor,actor);
   mapping:=mapping||jsonb_build_object(row_data->>'key',cid);
  END LOOP;
  RETURN jsonb_build_object('saved',true);
 ELSIF p_action IN('category_save','category_move','category_order','category_dissolve') THEN
  cid:=(p_data->>'id')::uuid;SELECT * INTO c FROM private.la_hq_categories_v97 WHERE id=cid FOR UPDATE;
  IF c.id IS NOT NULL AND c.revision<>coalesce((p_data->>'revision')::integer,-1) THEN RAISE EXCEPTION USING ERRCODE='40001',MESSAGE='Der Bereich wurde zwischenzeitlich geändert. Bitte aktualisieren.';END IF;
  IF c.id IS NULL AND p_action<>'category_save' THEN RAISE EXCEPTION USING ERRCODE='40001',MESSAGE='Dieser Bereich ist nicht mehr vorhanden.';END IF;
  pid:=nullif(p_data->>'parent_id','')::uuid;
  IF p_action='category_order' THEN
   SELECT array_agg(id ORDER BY sort_order,lower(name),id) INTO ids FROM private.la_hq_categories_v97 WHERE parent_id IS NOT DISTINCT FROM c.parent_id;
   pos:=array_position(ids,cid)+CASE WHEN p_data->>'direction'='up' THEN -1 WHEN p_data->>'direction'='down' THEN 1 ELSE 0 END;
   IF ids[pos] IS NOT NULL AND ids[pos]<>cid THEN
    SELECT * INTO other FROM private.la_hq_categories_v97 WHERE id=ids[pos];
    UPDATE private.la_hq_categories_v97 SET sort_order=other.sort_order,revision=revision+1,updated_by=actor,updated_at=now() WHERE id=cid;
    UPDATE private.la_hq_categories_v97 SET sort_order=c.sort_order,revision=revision+1,updated_by=actor,updated_at=now() WHERE id=other.id;
   END IF;
   RETURN jsonb_build_object('saved',true,'id',cid);
  END IF;
  IF pid IS NOT NULL AND NOT EXISTS(SELECT 1 FROM private.la_hq_categories_v97 WHERE id=pid) THEN RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Bitte einen vorhandenen übergeordneten Bereich wählen.';END IF;
  IF pid=cid OR pid=ANY(private.la_hq_descendants_v97(cid)) THEN RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Ein Bereich kann nicht in sich selbst oder einen eigenen Unterpunkt verschoben werden.';END IF;
  SELECT coalesce(max(sort_order),0)+10 INTO rank_value FROM private.la_hq_categories_v97 WHERE parent_id IS NOT DISTINCT FROM pid;
  IF p_action='category_dissolve' THEN
   FOR other IN SELECT * FROM private.la_hq_categories_v97 WHERE parent_id=cid ORDER BY sort_order,id LOOP
    UPDATE private.la_hq_categories_v97 SET parent_id=pid,sort_order=rank_value,revision=revision+1,updated_by=actor,updated_at=now() WHERE id=other.id;rank_value:=rank_value+10;
   END LOOP;
   UPDATE private.la_hq_items_v97 SET category_id=pid,revision=revision+1,updated_by=actor,updated_at=now() WHERE category_id=cid;
   DELETE FROM private.la_hq_categories_v97 WHERE id=cid;
   RETURN jsonb_build_object('saved',true,'id',pid,'dissolved',true);
  ELSIF p_action='category_move' THEN
   UPDATE private.la_hq_categories_v97 SET parent_id=pid,sort_order=rank_value,revision=revision+1,updated_by=actor,updated_at=now() WHERE id=cid;
  ELSE
   v_name:=trim(coalesce(p_data->>'name',''));v_link:=trim(coalesce(p_data->>'link_url',''));
   IF char_length(v_name) NOT BETWEEN 1 AND 160 OR char_length(coalesce(p_data->>'description',''))>2000 OR char_length(v_link)>2000 OR (v_link<>'' AND v_link !~ '^https://[^[:space:]]+$' AND v_link !~ '^/[A-Za-z0-9]') THEN RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Bitte Bereichsname und einen gültigen HTTPS- oder internen Link angeben.';END IF;
   INSERT INTO private.la_hq_categories_v97(id,parent_id,name,description,link_url,sort_order,created_by,updated_by) VALUES(cid,pid,v_name,coalesce(p_data->>'description',''),v_link,rank_value,actor,actor)
   ON CONFLICT(id) DO UPDATE SET parent_id=excluded.parent_id,name=excluded.name,description=excluded.description,link_url=excluded.link_url,sort_order=CASE WHEN private.la_hq_categories_v97.parent_id IS DISTINCT FROM excluded.parent_id THEN excluded.sort_order ELSE private.la_hq_categories_v97.sort_order END,revision=private.la_hq_categories_v97.revision+1,updated_by=actor,updated_at=now();
  END IF;
  RETURN jsonb_build_object('saved',true,'id',cid);
 ELSIF p_action IN('item_save','item_archive','item_restore','item_move') THEN
  iid:=(p_data->>'id')::uuid;SELECT * INTO item FROM private.la_hq_items_v97 WHERE id=iid FOR UPDATE;
  IF item.id IS NOT NULL AND item.revision<>coalesce((p_data->>'revision')::integer,-1) THEN RAISE EXCEPTION USING ERRCODE='40001',MESSAGE='Der Inventareintrag wurde zwischenzeitlich geändert. Bitte aktualisieren.';END IF;
  IF item.id IS NULL AND p_action<>'item_save' THEN RAISE EXCEPTION USING ERRCODE='40001',MESSAGE='Dieser Inventareintrag ist nicht mehr vorhanden.';END IF;
  IF p_action IN('item_archive','item_restore') THEN
   UPDATE private.la_hq_items_v97 SET archived_at=CASE WHEN p_action='item_archive' THEN now() END,revision=revision+1,updated_by=actor,updated_at=now() WHERE id=iid;
  ELSE
   cid:=nullif(p_data->>'category_id','')::uuid;
   IF cid IS NOT NULL AND NOT EXISTS(SELECT 1 FROM private.la_hq_categories_v97 WHERE id=cid) THEN RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Bitte einen vorhandenen Bereich wählen.';END IF;
   IF p_action='item_move' THEN
    UPDATE private.la_hq_items_v97 SET category_id=cid,revision=revision+1,updated_by=actor,updated_at=now() WHERE id=iid;
   ELSE
    v_name:=trim(coalesce(p_data->>'name',''));v_link:=trim(coalesce(p_data->>'link_url',''));v_extra:=coalesce(p_data->'extra_fields','{}');
    IF char_length(v_name) NOT BETWEEN 1 AND 160 OR char_length(coalesce(p_data->>'inventory_no',''))>80 OR char_length(coalesce(p_data->>'unit',''))>30 OR trim(coalesce(p_data->>'unit',''))='' OR char_length(coalesce(p_data->>'status',''))>80 OR trim(coalesce(p_data->>'status',''))='' OR char_length(coalesce(p_data->>'notes',''))>4000
     OR char_length(coalesce(p_data->>'location',''))>200 OR char_length(coalesce(p_data->>'assigned_to',''))>200 OR char_length(coalesce(p_data->>'manufacturer',''))>160 OR char_length(coalesce(p_data->>'model',''))>160 OR char_length(coalesce(p_data->>'serial_no',''))>160
     OR char_length(v_link)>2000 OR (v_link<>'' AND v_link !~ '^https://[^[:space:]]+$' AND v_link !~ '^/[A-Za-z0-9]') OR jsonb_typeof(v_extra) IS DISTINCT FROM 'object'
     THEN RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Bitte gültige Inventarangaben und einen HTTPS- oder internen Link verwenden.';END IF;
    IF (SELECT count(*) FROM jsonb_each(v_extra))>50 OR EXISTS(SELECT 1 FROM jsonb_each(v_extra) e WHERE char_length(trim(e.key)) NOT BETWEEN 1 AND 80 OR jsonb_typeof(e.value)<>'string' OR char_length(e.value#>>'{}')>2000) THEN RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Eigene Felder benötigen eine Bezeichnung und einen kurzen Textwert.';END IF;
    INSERT INTO private.la_hq_items_v97(id,category_id,name,inventory_no,quantity,unit,status,location,assigned_to,manufacturer,model,serial_no,purchased_on,purchase_value_cents,min_quantity,next_check,notes,link_url,extra_fields,created_by,updated_by)
    VALUES(iid,cid,v_name,trim(coalesce(p_data->>'inventory_no','')),coalesce((p_data->>'quantity')::numeric,1),trim(p_data->>'unit'),trim(p_data->>'status'),coalesce(p_data->>'location',''),coalesce(p_data->>'assigned_to',''),coalesce(p_data->>'manufacturer',''),coalesce(p_data->>'model',''),coalesce(p_data->>'serial_no',''),nullif(p_data->>'purchased_on','')::date,nullif(p_data->>'purchase_value_cents','')::bigint,nullif(p_data->>'min_quantity','')::numeric,nullif(p_data->>'next_check','')::date,coalesce(p_data->>'notes',''),v_link,v_extra,actor,actor)
    ON CONFLICT(id) DO UPDATE SET category_id=excluded.category_id,name=excluded.name,inventory_no=excluded.inventory_no,quantity=excluded.quantity,unit=excluded.unit,status=excluded.status,location=excluded.location,assigned_to=excluded.assigned_to,manufacturer=excluded.manufacturer,model=excluded.model,serial_no=excluded.serial_no,purchased_on=excluded.purchased_on,purchase_value_cents=excluded.purchase_value_cents,min_quantity=excluded.min_quantity,next_check=excluded.next_check,notes=excluded.notes,link_url=excluded.link_url,extra_fields=excluded.extra_fields,revision=private.la_hq_items_v97.revision+1,updated_by=actor,updated_at=now();
   END IF;
  END IF;
  RETURN jsonb_build_object('saved',true,'id',iid);
 END IF;
 RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Unbekannte Aktion für Head Quarter.';
EXCEPTION WHEN unique_violation THEN RAISE EXCEPTION USING ERRCODE='23505',MESSAGE='Der Bereichsname auf dieser Ebene oder die Inventarnummer ist bereits vergeben. Bitte prüfen.';
 WHEN check_violation OR numeric_value_out_of_range THEN RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Bitte gültige positive Mengen, Werte und vollständige Angaben eintragen.';
END;$$;
CREATE FUNCTION public.la_headquarter_v97(p_action text,p_data jsonb DEFAULT '{}') RETURNS jsonb LANGUAGE sql SECURITY INVOKER SET search_path='' AS $$SELECT private.la_headquarter_v97(p_action,p_data);$$;
REVOKE ALL ON FUNCTION public.la_headquarter_v97(text,jsonb),private.la_headquarter_v97(text,jsonb) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.la_headquarter_v97(text,jsonb),private.la_headquarter_v97(text,jsonb) TO authenticated;
NOTIFY pgrst,'reload schema';
