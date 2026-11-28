-- Keep the frozen source behind each automatic register edition outside the list response.
alter table private.la_document_controls_v100 add column process_source_key text, add column process_edition integer;
create unique index la_process_edition_v177 on private.la_document_controls_v100(process_source_key,process_edition) where process_source_key is not null;
create table private.la_process_document_history_v177 (
  control_id uuid primary key references private.la_document_controls_v100(id),
  before_state jsonb, after_state jsonb, reason text not null
);
create table private.la_process_change_queue_v177 (
  tx bigint not null, source_key text not null, before_state jsonb, primary key(tx,source_key)
);
create table private.la_builtin_source_cache_v177 (id text primary key, data jsonb not null);
alter table private.la_process_document_history_v177 enable row level security;
alter table private.la_process_change_queue_v177 enable row level security;
alter table private.la_builtin_source_cache_v177 enable row level security;
revoke all on private.la_process_document_history_v177,private.la_process_change_queue_v177,private.la_builtin_source_cache_v177 from public,anon,authenticated;
create function private.la_builtin_manifest_v177() returns table(id text,data jsonb)
language sql stable set search_path='' as $$
 select x->>'document_id',jsonb_build_object('title',x->'title','version',x->'version','filename',x->'filename','fingerprint',x->'fingerprint')
 from jsonb_array_elements(private.la_builtin_documents_v120()) x;
$$;
insert into private.la_builtin_source_cache_v177 select * from private.la_builtin_manifest_v177();

create function private.la_process_definition_v177(k text) returns jsonb language sql stable set search_path='' as $$
 select case k
 when 'tree' then coalesce((select nodes from private.la_process_outline_v175 where id),'[{"id":"customer","title":"Kundenprozess"},{"id":"onboarding","title":"Bewerbung & Onboarding"},{"id":"orders","title":"Materialbestellung"}]'::jsonb)
 when 'orders' then coalesce((select fields from private.la_order_forms_v108 order by version desc limit 1),private.la_order_default_fields_v108())
 when 'customer' then (select ((templates->'customer') - 'version')||jsonb_build_object('calendly_url',calendly_url,'provenexpert_url',provenexpert_url) from private.la_workflow_settings_v91 where id)
 when 'onboarding' then (select (private.la_onboarding_default_v116()-'version'-'builder_version')||jsonb_build_object('calendly_url',calendly_url) from private.la_workflow_settings_v91 where id)
 else case split_part(k,':',1)
 when 'file' then (select jsonb_build_object('id',id,'title',title,'filename',filename,'size',size,'step_id',step_id,'kind',kind,'archived',archived_at is not null,'path',path) from private.la_workflow_files_v91 where id=split_part(k,':',2)::uuid and case_id is null and confirmed)
 when 'builtin' then (select data from private.la_builtin_source_cache_v177 where id=split_part(k,':',2)) end end;
$$;
-- Include the CRM's default document for a measure only when it has no explicit assignment.
create function private.la_process_doc_ids_v177(k text,t jsonb) returns table(id text)
language sql immutable set search_path='' as $$
 select distinct doc from (
 select jsonb_array_elements_text(jsonb_path_query_array(t,'$.steps.**.document_id')) doc
 union all
 select case (s->>'id')||':'||(c->>'id')
 when 'qualify:c1' then 'vertragsbestandsaufnahme' when 'strategy:c2' then 'beduerfnispyramide'
 when 'strategy:c3' then 'maklerunterlagen' when 'preparation:c2' then 'core-satellite'
 when 'concept:c1' then 'core-satellite' when 'completion:c3' then 'antragserfassung' end
 from jsonb_array_elements(t->'steps') s cross join lateral jsonb_array_elements(s->'checks') c
 where k='customer' and not(c?'document_id')
 ) a where coalesce(doc,'')<>'';
$$;
create function private.la_process_snapshot_v177(k text) returns jsonb language plpgsql stable set search_path='' as $$
declare definition jsonb:=private.la_process_definition_v177(k); files jsonb; sources jsonb;
begin
 if k not in ('customer','onboarding') then return definition;end if;
 select coalesce(jsonb_agg(jsonb_build_object('id',f.id,'title',f.title,'filename',f.filename,'step_id',f.step_id,'size',f.size,'archived',f.archived_at is not null) order by f.id),'[]') into files
 from private.la_workflow_files_v91 f where f.case_id is null and f.kind=k and f.confirmed;
 select coalesce(jsonb_agg(jsonb_build_object('document_id',r.id,'builtin',bc.data,'versions',coalesce(v.editions,'[]')) order by r.id),'[]') into sources
 from private.la_process_doc_ids_v177(k,definition) r left join private.la_builtin_source_cache_v177 bc on bc.id=r.id
 left join lateral (select jsonb_agg(jsonb_build_object('id',d.id,'title',d.title,'version',d.version,'fingerprint',d.fingerprint,'source_reference',d.source_reference,'status',d.status,'valid_from',d.valid_from,'authority',d.authority) order by d.id) editions
 from private.la_document_controls_v100 d where d.document_id=r.id and (d.process_source_key is null or (d.process_source_key like 'builtin:%' and d.status='approved'))) v on true;
 return jsonb_build_object('definition',definition,'materials',files,'documents',sources);
end;$$;

create function private.la_process_queue_v177(k text) returns void language plpgsql set search_path='' as $$
begin
 if exists(select 1 from private.la_process_change_queue_v177 where tx=txid_current() and source_key=k) then return;end if;
 insert into private.la_process_change_queue_v177 values(txid_current(),k,private.la_process_snapshot_v177(k)) on conflict do nothing;
end;$$;
create function private.la_process_watch_v177() returns trigger language plpgsql security definer set search_path='' as $$
declare item jsonb; k text; prev jsonb; nxt jsonb;
begin
 if tg_op<>'INSERT' then prev:=to_jsonb(old);end if;
 if tg_op<>'DELETE' then nxt:=to_jsonb(new);end if;
 item:=coalesce(nxt,prev);
 case tg_table_name
 when 'la_process_outline_v175' then perform private.la_process_queue_v177('tree');
 when 'la_workflow_settings_v91' then perform private.la_process_queue_v177('customer');perform private.la_process_queue_v177('onboarding');
 when 'la_onboarding_design_v116' then perform private.la_process_queue_v177('onboarding');
 when 'la_order_forms_v108' then perform private.la_process_queue_v177('orders');
 when 'la_workflow_files_v91' then
  if prev->>'case_id' is null and prev->>'confirmed'='true' then perform private.la_process_queue_v177(prev->>'kind');perform private.la_process_queue_v177('file:'||(prev->>'id'));end if;
  if nxt->>'case_id' is null and nxt->>'confirmed'='true' then perform private.la_process_queue_v177(nxt->>'kind');perform private.la_process_queue_v177('file:'||(nxt->>'id'));end if;
 when 'la_document_controls_v100','la_builtin_source_cache_v177' then
  if tg_table_name='la_builtin_source_cache_v177' then perform private.la_process_queue_v177('builtin:'||(item->>'id'));
  elsif item->>'process_source_key' is not null and item->>'process_source_key' not like 'builtin:%' then return coalesce(new,old);end if;
  foreach k in array array['customer','onboarding'] loop
    if exists(select 1 from private.la_process_doc_ids_v177(k,private.la_process_definition_v177(k)) r where r.id in(coalesce(prev->>'document_id',prev->>'id'),coalesce(nxt->>'document_id',nxt->>'id'))) then perform private.la_process_queue_v177(k);end if;
  end loop;
 end case;
 return coalesce(new,old);
end;$$;
create trigger la_process_watch_tree_v177 before insert or update or delete on private.la_process_outline_v175 for each row execute function private.la_process_watch_v177();
create trigger la_process_watch_customers_v177 before insert or update or delete on private.la_workflow_settings_v91 for each row execute function private.la_process_watch_v177();
create trigger la_process_watch_onboarding_v177 before insert or update or delete on private.la_onboarding_design_v116 for each row execute function private.la_process_watch_v177();
create trigger la_process_watch_orders_v177 before insert or update or delete on private.la_order_forms_v108 for each row execute function private.la_process_watch_v177();
create trigger la_process_watch_files_v177 before insert or update or delete on private.la_workflow_files_v91 for each row execute function private.la_process_watch_v177();
create trigger la_process_watch_document_v177 before insert or update or delete on private.la_document_controls_v100 for each row execute function private.la_process_watch_v177();
create trigger la_process_watch_builtin_v177 before insert or update or delete on private.la_builtin_source_cache_v177 for each row execute function private.la_process_watch_v177();

create function private.la_process_publish_change_v177() returns trigger language plpgsql security definer set search_path='' as $$
declare
 k text:=new.source_key; prior jsonb:=new.before_state; final_state jsonb; label text; code text; reason text;
 actor uuid:=coalesce(auth.uid(),'00000000-0000-0000-0000-000000000000'::uuid);
 owner_mail text; issuer text; seq integer; fingerprint_value text; edition_id uuid; printed_version text;
begin
 delete from private.la_process_change_queue_v177 where tx=new.tx and source_key=k;
 final_state:=private.la_process_snapshot_v177(k);
 if prior is not distinct from final_state then return null;end if;
 perform pg_advisory_xact_lock(hashtext('la_process_edition_v177'),hashtext(k));
 case k
 when 'tree' then code:='SO-PR_Prozessbaum';label:='Prozessbaum';reason:='Gliederung oder Reihenfolge geändert';
 when 'orders' then code:='SO-FO_Materialbestellung';label:='Materialbestellung';reason:='Bestellformular geändert';
 when 'customer','onboarding' then
   code:=case k when 'customer' then 'SO-PR_Kundenprozess' else 'SO-PR_Bewerbung-Onboarding' end;
   label:=case k when 'customer' then 'Kundenprozess' else 'Bewerbung & Onboarding' end;
   reason:=concat_ws(' · ',case when prior->'definition' is distinct from final_state->'definition' then 'Prozessvorlage geändert' end,
       case when prior->'materials' is distinct from final_state->'materials' then 'Zentrale Prozessunterlage geändert' end,
       case when prior->'documents' is distinct from final_state->'documents' then 'Verknüpfte Dokumente geändert' end);
 else
   if k like 'file:%' then code:='SO-FO_Prozessdatei-'||split_part(k,':',2);else code:=split_part(k,':',2);end if;
   label:=coalesce(final_state->>'title',prior->>'title',code);
   reason:=case when final_state is null then 'Vorlage entfernt' when prior is null then 'Vorlage hinzugefügt' else 'Vorlage geändert' end;
 end case;
 fingerprint_value:=case when k like 'builtin:%' and final_state is not null then final_state->>'fingerprint'
  else encode(sha256(convert_to(coalesce(final_state,'null'::jsonb)::text,'UTF8')),'hex') end;
 select coalesce(max(process_edition),0)+1 into seq from private.la_document_controls_v100 where process_source_key=k;
 select d.responsible_email,d.authority into owner_mail,issuer from private.la_document_controls_v100 d
 where d.document_id=code order by (d.status='approved') desc,d.created_at desc limit 1;
 if owner_mail is null or not exists(select 1 from public.staff_access s where s.is_active and lower(s.email)=lower(owner_mail)) then
   select lower(s.email) into owner_mail from public.staff_access s left join public.profiles p on p.id=actor
    where s.is_active and (lower(s.email)=lower(p.email) or s.role='admin') order by (lower(s.email)=lower(p.email)) desc nulls last,lower(s.email) limit 1;
 end if;
 printed_version:='CRM-Stand '||seq;
 while exists(select 1 from private.la_document_controls_v100 where document_id=code and version=printed_version) loop
   seq:=seq+1;printed_version:='CRM-Stand '||seq;
 end loop;
 insert into private.la_document_controls_v100(document_id,title,version,fingerprint,source_reference,responsible_email,authority,status,created_by,updated_by,process_source_key,process_edition)
 values(code,label,printed_version,fingerprint_value,'CRM · Dokumentenlenkung · '||reason,coalesce(owner_mail,''),case when code in('maklerunterlagen','antragserfassung') then 'wk' else coalesce(issuer,'loewen') end,'draft',actor,actor,k,seq)
 returning id into edition_id;
 insert into private.la_process_document_history_v177 values(edition_id,prior,final_state,reason);
 return null;
end;$$;
create constraint trigger la_publish_process_change_v177 after insert on private.la_process_change_queue_v177
deferrable initially deferred for each row execute function private.la_process_publish_change_v177();

create function private.la_process_edition_guard_v177() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if tg_table_name='la_document_files_v105' then
   if exists(select 1 from private.la_document_controls_v100 where id=new.document_version_id and process_source_key is not null) then
     raise exception using errcode='22023',message='Die Quelldatei bitte am ursprünglichen Prozess oder in der zugeordneten Vorlage ändern.';
   end if;
 elsif tg_op='UPDATE' and old.process_source_key is not null and new.status='approved' and old.status<>'approved' and exists(
   select 1 from private.la_document_controls_v100 d where d.process_source_key=old.process_source_key and d.process_edition>old.process_edition
 ) then raise exception using errcode='22023',message='Es liegt bereits ein neuerer Quellstand zur Prüfung vor.';
 elsif old.process_source_key is not null and (tg_op='DELETE' or
   (new.document_id,new.title,new.version,new.fingerprint,new.source_reference,new.process_source_key,new.process_edition)
   is distinct from (old.document_id,old.title,old.version,old.fingerprint,old.source_reference,old.process_source_key,old.process_edition)) then
     raise exception using errcode='22023',message='Der dokumentierte Quellstand bleibt erhalten. Den Inhalt bitte an der Quelle ändern.';
 end if;
 return coalesce(new,old);
end;$$;
create trigger la_process_edition_immutable_v177 before update or delete on private.la_document_controls_v100 for each row execute function private.la_process_edition_guard_v177();
create trigger la_process_edition_file_v177 before insert or update of document_version_id on private.la_document_files_v105 for each row execute function private.la_process_edition_guard_v177();

create function private.la_refresh_builtin_sources_v177() returns void language plpgsql security definer set search_path='' as $$
begin
  perform pg_advisory_xact_lock(hashtext('la_builtin_source_cache_v177'));
  insert into private.la_builtin_source_cache_v177 as b(id,data)
    select m.id,m.data from private.la_builtin_manifest_v177() m left join private.la_builtin_source_cache_v177 old on old.id=m.id
    where old.data is distinct from m.data on conflict(id) do update set data=excluded.data;
  delete from private.la_builtin_source_cache_v177 b where not exists(select 1 from private.la_builtin_manifest_v177() m where m.id=b.id);
end;$$;
create function private.la_builtin_release_watch_v177() returns event_trigger language plpgsql security definer set search_path='' as $$
begin
 if exists(select 1 from pg_event_trigger_ddl_commands() where classid='pg_proc'::regclass and objid=to_regprocedure('private.la_builtin_documents_v120()')) then
  perform private.la_refresh_builtin_sources_v177();
 end if;
end;$$;
revoke all on function private.la_refresh_builtin_sources_v177(),private.la_builtin_release_watch_v177() from public,anon,authenticated;
create event trigger la_builtin_release_watch_v177 on ddl_command_end when tag in ('CREATE FUNCTION') execute function private.la_builtin_release_watch_v177();

create function private.la_process_register_v177(p_action text,p_id uuid default null) returns jsonb language plpgsql security definer set search_path='' as $$
declare reply jsonb;
begin
 if coalesce(private.la_management_role_v100(),'') not in ('admin','backoffice') or not coalesce(private.la_crm_session_open_v132(),false) then
  raise exception using errcode='42501',message='Kein Zugriff auf die Dokumentenlenkung.';
 end if;
 if p_action='get' then
  select jsonb_build_object('before',before_state,'after',after_state,'reason',reason) into reply from private.la_process_document_history_v177 where control_id=p_id;
  return reply;
 elsif p_action='sync' then
  perform private.la_refresh_builtin_sources_v177();
  return jsonb_build_object('ok',true);
 end if;
 raise exception using errcode='22023',message='Unbekannte Registeraktion.';
end;$$;
create function public.la_process_register_v177(p_action text,p_id uuid default null) returns jsonb language sql security invoker set search_path='' as $$select private.la_process_register_v177(p_action,p_id);$$;
revoke all on function private.la_builtin_manifest_v177(), private.la_process_definition_v177(text),private.la_process_doc_ids_v177(text,jsonb),private.la_process_snapshot_v177(text),private.la_process_queue_v177(text),private.la_process_watch_v177(),private.la_process_publish_change_v177(),private.la_process_edition_guard_v177(),private.la_process_register_v177(text,uuid),public.la_process_register_v177(text,uuid) from public,anon,authenticated;
grant execute on function private.la_process_register_v177(text,uuid),public.la_process_register_v177(text,uuid) to authenticated;
