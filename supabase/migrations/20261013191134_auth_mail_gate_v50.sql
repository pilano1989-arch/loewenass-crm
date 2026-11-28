create table public.la_auth_mail_gate_v50(
 key_hash text primary key check(key_hash ~ '^[a-f0-9]{64}$'),
 last_sent_at timestamptz not null default now(),
 window_start timestamptz not null default now(),
 attempts integer not null default 0
);
alter table public.la_auth_mail_gate_v50 enable row level security;
revoke all on public.la_auth_mail_gate_v50 from public,anon,authenticated;
grant all on public.la_auth_mail_gate_v50 to service_role;
create policy auth_mail_service_only on public.la_auth_mail_gate_v50 for all to service_role using(true) with check(true);
create function public.la_auth_mail_claim_v50(p_actor text,p_target text)
returns boolean language plpgsql security invoker set search_path='' as $$
declare a public.la_auth_mail_gate_v50;t public.la_auth_mail_gate_v50;
begin
 if p_actor is null or p_target is null or p_actor !~ '^[a-f0-9]{64}$' or p_target !~ '^[a-f0-9]{64}$' or p_actor=p_target then raise exception 'invalid_claim';end if;
 insert into public.la_auth_mail_gate_v50(key_hash,last_sent_at) values(p_actor,'epoch'),(p_target,'epoch') on conflict do nothing;
 -- Same ordering across requests avoids actor/target deadlocks.
 perform 1 from public.la_auth_mail_gate_v50 where key_hash in(p_actor,p_target) order by key_hash for update;
 select * into a from public.la_auth_mail_gate_v50 where key_hash=p_actor;
 select * into t from public.la_auth_mail_gate_v50 where key_hash=p_target;
 if t.last_sent_at>now()-interval '60 seconds' or (a.window_start>now()-interval '1 hour' and a.attempts>=20) then return false;end if;
 update public.la_auth_mail_gate_v50 set last_sent_at=now(),attempts=case when window_start<=now()-interval '1 hour' then 1 else attempts+1 end,window_start=case when window_start<=now()-interval '1 hour' then now() else window_start end where key_hash=p_actor;
 update public.la_auth_mail_gate_v50 set last_sent_at=now() where key_hash=p_target;
 return true;
end $$;
revoke all on function public.la_auth_mail_claim_v50(text,text) from public,anon,authenticated;
grant execute on function public.la_auth_mail_claim_v50(text,text) to service_role;
