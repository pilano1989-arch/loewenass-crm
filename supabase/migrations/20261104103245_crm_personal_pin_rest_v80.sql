-- Personal screen-lock PINs, scoped to the current active internal account.
-- No customer data or existing customer/table permissions are changed.
create table private.la_crm_pin_v80 (
 user_id uuid primary key references public.profiles(id) on delete cascade,
 pin_hash text,
 pin_version uuid,
 failed_attempts integer not null default 0 check(failed_attempts between 0 and 5),
 blocked_until timestamptz,
 updated_at timestamptz not null default clock_timestamp(),
 check((pin_hash is null)=(pin_version is null)),
 check(pin_hash is null or char_length(pin_hash)=60)
);
create table private.la_crm_rest_sessions_v80 (
 session_id uuid primary key references auth.sessions(id) on delete cascade,
 user_id uuid not null references public.profiles(id) on delete cascade,
 locked boolean not null default true,
 verified_pin_version uuid,
 last_verified_at timestamptz,
 expired_logged boolean not null default false
);
create index la_crm_rest_sessions_user_v80 on private.la_crm_rest_sessions_v80(user_id);
alter table private.la_crm_pin_v80 enable row level security;
alter table private.la_crm_rest_sessions_v80 enable row level security;
revoke all on private.la_crm_pin_v80,private.la_crm_rest_sessions_v80 from public,anon,authenticated;
create policy la_crm_pin_no_direct_access_v80 on private.la_crm_pin_v80 for all to anon,authenticated using(false) with check(false);
create policy la_crm_rest_no_direct_access_v80 on private.la_crm_rest_sessions_v80 for all to anon,authenticated using(false) with check(false);

create or replace function private.la_crm_rest_v80(p_action text,p_pin text default null)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
 v_uid uuid:=auth.uid();v_session_id uuid;v_started timestamptz;v_expiry timestamptz;
 v_now timestamptz:=clock_timestamp();v_recent_password boolean:=false;
 v_pin private.la_crm_pin_v80%rowtype;v_session private.la_crm_rest_sessions_v80%rowtype;
 v_version uuid;v_was_locked boolean;v_amr jsonb;v_ok boolean;
begin
 if v_uid is null or not exists(select 1 from public.profiles where id=v_uid and is_active and role in ('admin','backoffice','advisor')) then
  raise exception using errcode='42501',message='actor_not_authorized';
 end if;
 if p_action not in ('status','lock','verify_pin','set_pin','reset_pin') then raise exception 'invalid_action';end if;
 begin v_session_id:=nullif(auth.jwt()->>'session_id','')::uuid;exception when invalid_text_representation then v_session_id:=null;end;
 select created_at into v_started from auth.sessions where id=v_session_id and user_id=v_uid and (not_after is null or not_after>v_now);
 if not found or v_started is null then return jsonb_build_object('ok',false,'reason','session_unavailable');end if;
 v_expiry:=v_started+interval '12 hours';
 -- A token refresh or PIN verification never changes auth.sessions.created_at.
 -- Only a real new password sign-in creates a new twelve-hour window.
 for v_amr in select value from jsonb_array_elements(coalesce(auth.jwt()->'amr','[]'::jsonb)) loop
  if v_amr->>'method'='password' and coalesce(v_amr->>'timestamp','') ~ '^[0-9]{1,12}$' then
   if to_timestamp((v_amr->>'timestamp')::double precision) between v_now-interval '5 minutes' and v_now+interval '30 seconds' then v_recent_password:=true;end if;
  end if;
 end loop;
 insert into private.la_crm_pin_v80(user_id) values(v_uid) on conflict(user_id) do nothing;
 select * into v_pin from private.la_crm_pin_v80 where user_id=v_uid for update;
 insert into private.la_crm_rest_sessions_v80(session_id,user_id) values(v_session_id,v_uid) on conflict(session_id) do nothing;
 select * into v_session from private.la_crm_rest_sessions_v80 where session_id=v_session_id and user_id=v_uid for update;
 if not found then raise exception using errcode='42501',message='session_not_owned';end if;
 if v_expiry<=v_now then
  if not v_session.expired_logged then
   perform private.la_v35_write_event('account','crm_session_expired','CRM-Sitzung nach zwölf Stunden beendet',v_uid,null,'staff_access',v_uid::text,'{}',null);
   update private.la_crm_rest_sessions_v80 set locked=true,expired_logged=true where session_id=v_session_id;
  end if;
  return jsonb_build_object('ok',false,'reason','session_expired','expired',true,'remaining_ms',0,'expires_at',v_expiry);
 end if;
 if p_action='status' then
  return jsonb_build_object('ok',true,'session_id',v_session_id,'expired',false,'expires_at',v_expiry,'remaining_ms',floor(extract(epoch from v_expiry-v_now)*1000),'pin_configured',v_pin.pin_hash is not null,'pin_version',v_pin.pin_version,'locked',v_session.locked or v_session.verified_pin_version is distinct from v_pin.pin_version,'can_set_pin',v_recent_password,'retry_after_seconds',greatest(0,ceil(extract(epoch from v_pin.blocked_until-v_now))));
 end if;
 if p_action='lock' then
  if not v_session.locked then perform private.la_v35_write_event('account','crm_rest_locked','CRM-Ruhemodus aktiviert',v_uid,null,'staff_access',v_uid::text,'{}',null);end if;
  update private.la_crm_rest_sessions_v80 set locked=true where session_id=v_session_id;
  return jsonb_build_object('ok',true,'locked',true);
 end if;
 if p_pin is null or p_pin !~ '^[0-9]{4}$' then return jsonb_build_object('ok',false,'reason','invalid_pin');end if;
 if p_action in ('set_pin','reset_pin') then
  if not v_recent_password then return jsonb_build_object('ok',false,'reason','reauth_required');end if;
  if p_action='set_pin' and v_pin.pin_hash is not null then return jsonb_build_object('ok',false,'reason','pin_already_set');end if;
  v_version:=gen_random_uuid();
  update private.la_crm_pin_v80 set pin_hash=extensions.crypt(p_pin,extensions.gen_salt('bf',12)),pin_version=v_version,failed_attempts=0,blocked_until=null,updated_at=clock_timestamp() where user_id=v_uid;
  update private.la_crm_rest_sessions_v80 set locked=true,verified_pin_version=null where user_id=v_uid;
  update private.la_crm_rest_sessions_v80 set locked=false,verified_pin_version=v_version,last_verified_at=clock_timestamp() where session_id=v_session_id;
  perform private.la_v35_write_event('account',case when v_pin.pin_hash is null then 'crm_personal_pin_set' else 'crm_personal_pin_changed' end,case when v_pin.pin_hash is null then 'Persönliche CRM-PIN eingerichtet' else 'Persönliche CRM-PIN geändert' end,v_uid,null,'staff_access',v_uid::text,array['personal_pin'],null);
  return jsonb_build_object('ok',true,'pin_version',v_version);
 end if;
 if v_pin.pin_hash is null then return jsonb_build_object('ok',false,'reason','pin_not_set');end if;
 if v_pin.blocked_until>v_now then return jsonb_build_object('ok',false,'reason','rate_limited','retry_after_seconds',ceil(extract(epoch from v_pin.blocked_until-v_now)));end if;
 if v_pin.blocked_until is not null then v_pin.failed_attempts:=0;end if;
 v_ok:=extensions.crypt(p_pin,v_pin.pin_hash)=v_pin.pin_hash;
 if not v_ok then
  update private.la_crm_pin_v80 set failed_attempts=least(5,v_pin.failed_attempts+1),blocked_until=case when v_pin.failed_attempts+1>=5 then clock_timestamp()+interval '15 minutes' else null end where user_id=v_uid;
  if v_pin.failed_attempts+1>=5 then perform private.la_v35_write_event('account','crm_pin_rate_limited','Persönliche CRM-PIN nach Fehlversuchen vorübergehend gesperrt',v_uid,null,'staff_access',v_uid::text,'{}',null);end if;
  return jsonb_build_object('ok',false,'reason',case when v_pin.failed_attempts+1>=5 then 'rate_limited' else 'wrong_pin' end);
 end if;
 if clock_timestamp()>=v_expiry then return jsonb_build_object('ok',false,'reason','session_expired','expired',true,'remaining_ms',0,'expires_at',v_expiry);end if;
 update private.la_crm_pin_v80 set failed_attempts=0,blocked_until=null where user_id=v_uid;
 update private.la_crm_rest_sessions_v80 set locked=false,verified_pin_version=v_pin.pin_version,last_verified_at=clock_timestamp() where session_id=v_session_id;
 perform private.la_v35_write_event('account',case when v_session.locked then 'crm_rest_unlocked' else 'crm_pin_verified' end,case when v_session.locked then 'CRM-Ruhemodus mit persönlicher PIN entsperrt' else 'Persönliche CRM-PIN bestätigt' end,v_uid,null,'staff_access',v_uid::text,'{}',null);
 return jsonb_build_object('ok',true,'pin_version',v_pin.pin_version);
end;
$$;
revoke all on function private.la_crm_rest_v80(text,text) from public,anon;
grant execute on function private.la_crm_rest_v80(text,text) to authenticated;
create or replace function public.la_crm_rest_v80(p_action text,p_pin text default null)
returns jsonb language sql security invoker set search_path='' as $$select private.la_crm_rest_v80(p_action,p_pin);$$;
revoke all on function public.la_crm_rest_v80(text,text) from public,anon;
grant execute on function public.la_crm_rest_v80(text,text) to authenticated;
