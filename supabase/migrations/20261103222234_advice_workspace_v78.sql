-- Curated advice documents reuse consultation notes, including their journal,
-- customer handover and deletion lifecycle. Existing table policies are unchanged.
create or replace function private.la_advice_workspace_v78(
  p_action text, p_customer_id uuid default null, p_document_id uuid default null,
  p_expected_updated_at timestamptz default null, p_data jsonb default '{}'::jsonb,
  p_query text default ''
) returns jsonb language plpgsql security definer set search_path = '' set timezone = 'Europe/Berlin' as $$
declare
  v_actor uuid := (select auth.uid());
  v_role text;
  v_customer uuid := p_customer_id;
  v_note public.la_consultation_notes_v32%rowtype;
  v_result jsonb;
  v_documents jsonb;
  v_contracts jsonb;
  v_count bigint;
  v_text text := 'Beratungsbogen | Version 1';
  v_value text;
  v_date date;
  v_values jsonb := '{}'::jsonb;
  v_keys text[] := array['kind','documentDate','name','birthDate','address','email','phone','maritalStatus','employmentStatus','employer','occupation','household','income','expenses','assets','liabilities','goals','coverage','notes','nextSteps'];
  v_labels text[] := array['Dokumentenart','Stand','Name','Geburtsdatum','Anschrift','E-Mail','Telefon','Familienstand','Beschäftigung','Arbeitgeber','Beruf','Haushalt / Angehörige','Monatliches Nettoeinkommen','Regelmäßige monatliche Ausgaben','Vermögen / Rücklagen','Verbindlichkeiten','Ziele & Wünsche','Bestehende Absicherung (Auszug)','Gesprächsnotizen','Nächste Schritte'];
  v_limits int[] := array[40,10,160,10,240,160,80,100,140,160,160,180,80,80,160,160,900,1800,1400,900];
begin
  select role into v_role from public.profiles where id=v_actor and is_active and archived_at is null;
  if v_actor is null or v_role is null or v_role not in ('admin','backoffice','advisor') then
    raise exception using errcode='42501',message='Aktiver interner Zugang erforderlich.';
  end if;
  if p_action not in ('search','context','get','save','export') then raise exception using errcode='22023',message='Unbekannte Aktion.'; end if;

  if p_action='search' then
    if char_length(coalesce(p_query,''))>100 then raise exception using errcode='22023',message='Suchbegriff zu lang.'; end if;
    select coalesce(jsonb_agg(to_jsonb(c)),'[]'::jsonb) into v_result from (
      select p.id,p.full_name,p.email from public.profiles p
      where p.role='customer' and p.is_active and p.archived_at is null
        and private.la_can_access_chat_customer_v30(p.id)
        and (coalesce(trim(p_query),'')='' or p.full_name ilike '%'||trim(p_query)||'%' or p.email ilike '%'||trim(p_query)||'%')
      order by p.full_name,p.id limit 30
    ) c;
    return jsonb_build_object('customers',v_result);
  end if;

  if p_action='get' or (p_action='export' and p_document_id is not null) then
    select * into v_note from public.la_consultation_notes_v32 where id=p_document_id
      and starts_with(note,E'Beratungsbogen | Version 1\n\n');
    if not found then raise exception using errcode='42501',message='Beratungsbogen nicht verfügbar.'; end if;
    v_customer:=v_note.customer_id;
  end if;
  if not(p_action='export' and p_document_id is null) then
    if v_customer is null or not exists(select 1 from public.profiles p where p.id=v_customer and p.role='customer' and p.is_active and p.archived_at is null)
      or not private.la_can_access_chat_customer_v30(v_customer) then
      raise exception using errcode='42501',message='Kein Zugriff auf diese Kundenakte.';
    end if;
  end if;

  if p_action='context' then
    select jsonb_build_object(
      'customer',jsonb_build_object('id',p.id,'full_name',p.full_name,'email',p.email,'phone',p.phone),
      'master',jsonb_build_object('first_name',m.first_name,'last_name',m.last_name,'birth_date',m.birth_date,'street',m.street,'house_number',m.house_number,'postal_code',m.postal_code,'city',m.city,'phone',m.phone,'mobile',m.mobile,'marital_status',m.marital_status,'employment_status',m.employment_status,'employer',m.employer,'occupation',m.occupation,'goals',coalesce(to_jsonb(m.goals),'[]'::jsonb))
    ) into v_result from public.profiles p left join public.la_customer_master_data_v25 m on m.customer_id=p.id where p.id=v_customer;
    select count(*) into v_count from public.contracts where customer_id=v_customer;
    select coalesce(jsonb_agg(to_jsonb(c)),'[]'::jsonb) into v_contracts from (
      select left(category,50) as category,left(provider,65) as provider,left(product_name,80) as product_name,status
      from public.contracts where customer_id=v_customer order by created_at desc,id limit 6
    ) c;
    select coalesce(jsonb_agg(to_jsonb(n)),'[]'::jsonb) into v_documents from (
      select id,note_date,title,updated_at from public.la_consultation_notes_v32
      where customer_id=v_customer and starts_with(note,E'Beratungsbogen | Version 1\n\n') order by updated_at desc,id limit 30
    ) n;
    return v_result||jsonb_build_object('contracts',v_contracts,'contractCount',v_count,'documents',v_documents);
  end if;
  if p_action='get' then
    return jsonb_build_object('id',v_note.id,'customerId',v_note.customer_id,'updatedAt',v_note.updated_at,'text',v_note.note);
  end if;
  if p_action='export' then
    if p_document_id is not null and v_note.updated_at is distinct from p_expected_updated_at then raise exception using errcode='40001',message='Der Bogen wurde zwischenzeitlich geändert. Bitte neu laden.'; end if;
    perform private.la_v35_write_event('documents','advice_pdf_generated','Beratungsbogen als PDF erzeugt',v_actor,case when p_document_id is null then null else v_customer end,'consultation_note',p_document_id::text,'{}',null);
    return jsonb_build_object('ok',true);
  end if;

  if p_document_id is null or jsonb_typeof(p_data)<>'object' or exists(select 1 from jsonb_object_keys(p_data) k where not(k=any(v_keys))) then
    raise exception using errcode='22023',message='Ungültiger Beratungsbogen.';
  end if;
  for i in 1..array_length(v_keys,1) loop
    if p_data ? v_keys[i] and jsonb_typeof(p_data->v_keys[i])<>'string' then raise exception using errcode='22023',message='Textangaben erforderlich.'; end if;
    v_value:=btrim(regexp_replace(replace(coalesce(p_data->>v_keys[i],''),E'\r',''),E'\n{2,}',E'\n','g'),E' \t\n');
    if char_length(v_value)>v_limits[i] then raise exception using errcode='22023',message='Eine Angabe ist zu lang.'; end if;
    v_values:=v_values||jsonb_build_object(v_keys[i],v_value);
    v_text:=v_text||E'\n\n'||v_labels[i]||E':\n'||v_value;
  end loop;
  v_text:=rtrim(v_text,E' \t\n');
  if v_values->>'kind' not in ('Kundenkurzakte','Selbstauskunft') or v_values->>'name'='' then raise exception using errcode='22023',message='Dokumentenart und Name ergänzen.'; end if;
  if not(v_values->>'documentDate' ~ '^\d{4}-\d{2}-\d{2}$') then raise exception using errcode='22023',message='Gültiges Standdatum erforderlich.'; end if;
  v_date:=(v_values->>'documentDate')::date;
  if v_date<date '1900-01-01' or v_date>(now() at time zone 'Europe/Berlin')::date then raise exception using errcode='22023',message='Ungültiges Standdatum.'; end if;
  if v_values->>'birthDate'<>'' then
    if not(v_values->>'birthDate' ~ '^\d{4}-\d{2}-\d{2}$') or (v_values->>'birthDate')::date>(now() at time zone 'Europe/Berlin')::date then raise exception using errcode='22023',message='Ungültiges Geburtsdatum.'; end if;
  end if;
  select * into v_note from public.la_consultation_notes_v32 where id=p_document_id for update;
  if found then
    if v_note.customer_id<>v_customer or not starts_with(v_note.note,E'Beratungsbogen | Version 1\n\n') then raise exception using errcode='42501',message='Beratungsbogen nicht verfügbar.'; end if;
    if v_note.note=v_text and v_note.note_date=v_date then
      return jsonb_build_object('id',v_note.id,'customerId',v_note.customer_id,'updatedAt',v_note.updated_at,'text',v_note.note);
    end if;
    if v_note.updated_at is distinct from p_expected_updated_at then raise exception using errcode='40001',message='Der Bogen wurde zwischenzeitlich geändert. Bitte neu laden.'; end if;
    update public.la_consultation_notes_v32 set title='Beratung · '||(v_values->>'kind'),note_date=v_date,note=v_text,updated_by=v_actor where id=p_document_id returning * into v_note;
  else
    if p_expected_updated_at is not null then raise exception using errcode='40001',message='Der Bogen ist nicht mehr verfügbar. Bitte neu laden.'; end if;
    insert into public.la_consultation_notes_v32(id,customer_id,note_date,title,note,created_by,updated_by)
      values(p_document_id,v_customer,v_date,'Beratung · '||(v_values->>'kind'),v_text,v_actor,v_actor) returning * into v_note;
  end if;
  return jsonb_build_object('id',v_note.id,'customerId',v_note.customer_id,'updatedAt',v_note.updated_at,'text',v_note.note);
end;
$$;
revoke all on function private.la_advice_workspace_v78(text,uuid,uuid,timestamptz,jsonb,text) from public,anon;
grant execute on function private.la_advice_workspace_v78(text,uuid,uuid,timestamptz,jsonb,text) to authenticated;

create or replace function public.la_advice_workspace_v78(
  p_action text, p_customer_id uuid default null, p_document_id uuid default null,
  p_expected_updated_at timestamptz default null, p_data jsonb default '{}'::jsonb,
  p_query text default ''
) returns jsonb language sql security invoker set search_path = '' as $$
  select private.la_advice_workspace_v78(p_action,p_customer_id,p_document_id,p_expected_updated_at,p_data,p_query);
$$;
revoke all on function public.la_advice_workspace_v78(text,uuid,uuid,timestamptz,jsonb,text) from public,anon;
grant execute on function public.la_advice_workspace_v78(text,uuid,uuid,timestamptz,jsonb,text) to authenticated;
