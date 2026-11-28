-- Process organization is independent of case data and template execution order.
create table private.la_process_outline_v175 (
  id boolean primary key default true check (id),
  revision integer not null check (revision > 0),
  nodes jsonb not null
);
alter table private.la_process_outline_v175 enable row level security;
revoke all on private.la_process_outline_v175 from public, anon, authenticated;

-- A parent must be on the current branch. This also enforces depth-first execution.
create function private.la_validate_process_tree_v175(nodes jsonb, max_nodes int)
returns void language plpgsql immutable set search_path='' as $$
declare
  node jsonb; node_id text; parent text; at_parent integer;
  seen text[] := '{}'; branch text[] := '{}';
begin
  if jsonb_typeof(nodes) is distinct from 'array' then
    raise exception using errcode='22023',message='Die Prozessstruktur fehlt.';
  end if;
  if jsonb_array_length(nodes) not between 1 and max_nodes then
    raise exception using errcode='22023',message='Die Anzahl der Einträge ist ungültig.';
  end if;
  for node in select value from jsonb_array_elements(nodes) loop
    node_id := node->>'id'; parent := node->>'tree_parent';
    if jsonb_typeof(node->'id') is distinct from 'string' or node_id='' or node_id=any(seen)
       or char_length(btrim(coalesce(node->>'title',''))) not between 1 and 160 then
      raise exception using errcode='22023',message='Jeder Eintrag braucht eine eindeutige Kennung und eine Bezeichnung.';
    end if;
    if parent is null then branch := '{}';
    else
      at_parent := array_position(branch,parent);
      if at_parent is null then
        raise exception using errcode='22023',message='Der übergeordnete Eintrag muss vor seinen Unterpunkten stehen.';
      end if;
      branch := branch[1:at_parent];
    end if;
    seen := array_append(seen,node_id); branch := array_append(branch,node_id);
  end loop;
end;$$;
revoke all on function private.la_validate_process_tree_v175(jsonb,int) from public,anon,authenticated;

create function private.la_onboarding_tree_check_v175() returns trigger
language plpgsql set search_path='' as $$
begin
  if jsonb_path_exists(new.template,'$.steps[*].tree_parent') then
    perform private.la_validate_process_tree_v175(new.template->'steps',30);
  end if;
  return new;
end;$$;
revoke all on function private.la_onboarding_tree_check_v175() from public,anon,authenticated;
create trigger la_onboarding_tree_check_v175 before insert or update of template on private.la_onboarding_design_v116
for each row execute function private.la_onboarding_tree_check_v175();

create function private.la_process_tree_v175(p_action text,p_data jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  actor_role text := private.la_management_role_v100();
  outline private.la_process_outline_v175%rowtype;
  cfg private.la_workflow_settings_v91%rowtype;
  defaults constant jsonb := '[{"id":"customer","title":"Kundenprozess"},{"id":"onboarding","title":"Bewerbung & Onboarding"},{"id":"orders","title":"Materialbestellung"}]';
  desired jsonb; current_steps jsonb; canonical jsonb; rebuilt jsonb; result jsonb;
begin
  if coalesce(actor_role,'') not in ('admin','backoffice') or not coalesce(private.la_crm_session_open_v132(),false) then
    raise exception using errcode='42501',message='Bitte die CRM-Sitzung entsperren.';
  end if;
  if p_action='get' then
    select * into outline from private.la_process_outline_v175 where id;
    return jsonb_build_object('nodes',coalesce(outline.nodes,defaults),'revision',coalesce(outline.revision,0));
  end if;
  if actor_role<>'admin' then raise exception using errcode='42501',message='Nur die Administration kann die Prozessstruktur ändern.';end if;
  if jsonb_typeof(p_data) is distinct from 'object' or octet_length(p_data::text)>240000 then
    raise exception using errcode='22023',message='Ungültige Prozessdaten.';
  end if;
  if p_action='save' then
    perform pg_advisory_xact_lock(hashtext('la_process_outline_v175'));
    select * into outline from private.la_process_outline_v175 where id for update;
    if (p_data->>'revision')::integer is distinct from coalesce(outline.revision,0) then
      raise exception using errcode='40001',message='Der Prozessbaum wurde zwischenzeitlich geändert. Bitte neu laden.';
    end if;
    desired:=p_data->'nodes';perform private.la_validate_process_tree_v175(desired,150);
    if exists(select 1 from jsonb_array_elements(defaults) d where not exists(select 1 from jsonb_array_elements(desired) n where n->>'id'=d->>'id'))
       or exists(select 1 from jsonb_array_elements(desired) n where n - array['id','title','tree_parent'] <> '{}'::jsonb
          or n->>'id' !~ '^(customer|onboarding|orders|node-[a-z0-9-]{1,64})$') then
      raise exception using errcode='22023',message='Die verknüpften Prozesse müssen erhalten bleiben.';
    end if;
    insert into private.la_process_outline_v175 as old (id,revision,nodes) values(true,1,desired)
    on conflict(id) do update set revision=old.revision+1,nodes=excluded.nodes returning * into outline;
    return jsonb_build_object('nodes',outline.nodes,'revision',outline.revision);
  elsif p_action='customer_save' then
    select * into strict cfg from private.la_workflow_settings_v91 where id for update;
    if (p_data->>'revision')::integer is distinct from cfg.revision then
      raise exception using errcode='40001',message='Die Vorlage wurde zwischenzeitlich geändert. Bitte neu öffnen.';
    end if;
    current_steps:=cfg.templates#>'{customer,steps}';desired:=p_data#>'{templates,customer,steps}';
    perform private.la_validate_process_tree_v175(desired,jsonb_array_length(current_steps));
    select jsonb_agg(n order by old.ord) into canonical from jsonb_array_elements(current_steps) with ordinality old(s,ord)
      join jsonb_array_elements(desired) n on old.s->>'id'=n->>'id';
    if jsonb_array_length(canonical) is distinct from jsonb_array_length(current_steps) then
      raise exception using errcode='22023',message='Die vorhandenen Prozessschritte müssen erhalten bleiben.';
    end if;
    -- Preserve the normal document, link, revision, and checklist validation by matching each original step ID.
    result:=public.la_workflow_v91('settings_save',jsonb_set(p_data,'{templates,customer,steps}',canonical));
    select templates#>'{customer,steps}' into current_steps from private.la_workflow_settings_v91 where id;
    select jsonb_agg((actual - 'tree_parent') || case when req.n ? 'tree_parent' then jsonb_build_object('tree_parent',req.n->'tree_parent') else '{}'::jsonb end order by req.ord)
      into rebuilt from jsonb_array_elements(desired) with ordinality req(n,ord) join jsonb_array_elements(current_steps) actual on actual->>'id'=req.n->>'id';
    if current_steps is distinct from rebuilt then
      update private.la_workflow_settings_v91 set templates=jsonb_set(templates,'{customer,steps}',rebuilt) where id;
    end if;
    return jsonb_build_object('saved',true);
  end if;
  raise exception using errcode='22023',message='Unbekannte Baumaktion.';
end;$$;
create function public.la_process_tree_v175(p_action text,p_data jsonb default '{}')
returns jsonb language sql security invoker set search_path='' as $$select private.la_process_tree_v175(p_action,p_data);$$;
revoke all on function private.la_process_tree_v175(text,jsonb), public.la_process_tree_v175(text,jsonb) from public,anon;
grant execute on function private.la_process_tree_v175(text,jsonb), public.la_process_tree_v175(text,jsonb) to authenticated;
