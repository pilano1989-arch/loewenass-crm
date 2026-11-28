-- Durable claim before SMTP: a lost reply must never cause automatic duplicates.
create table public.la_mail_outbox_v48 (
 key_hash text primary key check(key_hash ~ '^[a-f0-9]{64}$'),
 payload_hash text not null check(payload_hash ~ '^[a-f0-9]{64}$'),
 state text not null check(state in ('sending','accepted','rejected','uncertain')),
 attempts integer not null default 1 check(attempts between 1 and 3),
 attempt_id uuid not null,
 claimed_at timestamptz not null default now(),
 accepted_at timestamptz,
 message_id text,
 error_code text
);
alter table public.la_mail_outbox_v48 enable row level security;
revoke all on public.la_mail_outbox_v48 from public,anon,authenticated;
grant all on public.la_mail_outbox_v48 to service_role;
create policy mail_outbox_service_only on public.la_mail_outbox_v48 for all to service_role using(true) with check(true);

create function public.la_mail_claim_v48(p_key text,p_payload text,p_attempt uuid)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare r public.la_mail_outbox_v48;
begin
 if p_key is null or p_key !~ '^[a-f0-9]{64}$' or p_payload is null or p_payload !~ '^[a-f0-9]{64}$' or p_attempt is null then raise exception 'invalid_mail_claim'; end if;
 insert into public.la_mail_outbox_v48(key_hash,payload_hash,state,attempt_id)
 values(p_key,p_payload,'sending',p_attempt) on conflict(key_hash) do nothing;
 select * into r from public.la_mail_outbox_v48 where key_hash=p_key for update;
 if r.payload_hash<>p_payload then return jsonb_build_object('state','payload_changed'); end if;
 if r.state='accepted' then return jsonb_build_object('state','accepted','messageId',r.message_id); end if;
 if r.attempt_id=p_attempt and r.state='sending' then return jsonb_build_object('state','claimed'); end if;
 if r.state='rejected' and r.attempts<3 then
  update public.la_mail_outbox_v48 set state='sending',attempts=attempts+1,attempt_id=p_attempt,claimed_at=now(),error_code=null where key_hash=p_key;
  return jsonb_build_object('state','claimed');
 end if;
 return jsonb_build_object('state',case when r.state='rejected' then 'retry_exhausted' else 'uncertain' end);
end $$;

create function public.la_mail_finish_v48(p_key text,p_attempt uuid,p_state text,p_message text,p_error text)
returns boolean language plpgsql security invoker set search_path='' as $$
begin
 if p_state is null or p_state not in ('accepted','rejected','uncertain') then raise exception 'invalid_mail_state'; end if;
 if p_state='accepted' and (p_message is null or length(p_message)>128 or p_message !~ '^<la-[a-f0-9]{64}@loewenass[.]de>$') then raise exception 'invalid_mail_receipt'; end if;
 if p_error is not null and p_error not in ('mail_provider_rejected','smtp_auth_failed','smtp_connection_failed','mail_result_uncertain') then raise exception 'invalid_mail_error'; end if;
 update public.la_mail_outbox_v48 set state=p_state,message_id=case when p_state='accepted' then p_message else null end,
 accepted_at=case when p_state='accepted' then now() else null end,error_code=p_error
 where key_hash=p_key and attempt_id=p_attempt and state='sending';
 return found;
end $$;
revoke all on function public.la_mail_claim_v48(text,text,uuid),public.la_mail_finish_v48(text,uuid,text,text,text) from public,anon,authenticated;
grant execute on function public.la_mail_claim_v48(text,text,uuid),public.la_mail_finish_v48(text,uuid,text,text,text) to service_role;

alter table public.la_offboarding_job_v47 add column mail_checked_at timestamptz,
 add column mail_verified_at timestamptz,add column mail_error_code text;
comment on table public.la_mail_outbox_v48 is 'SMTP duplicate prevention. Hashes and status only; no recipient, body or secret. Keep receipts while retries are possible; no expiry-based automatic resend.';
