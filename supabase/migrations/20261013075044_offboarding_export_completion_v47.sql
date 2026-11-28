-- V47 follow-up: include existing contribution history without initializing or mutating it.
grant usage on schema private to service_role;
grant select on private.la_payment_bases_v41,private.la_payment_changes_v41 to service_role;
create function public.la_offboarding_payments_v47(p_customer_id uuid)
returns jsonb language sql stable security invoker set search_path='' as $$
 select jsonb_build_object(
 'bases',coalesce((select jsonb_agg(to_jsonb(x) order by x.investment_id) from (
 select b.investment_id,b.effective_from,b.end_date,b.amount_cents,b.payment_frequency,b.one_off_cents
 from private.la_payment_bases_v41 b join public.investment_accounts a on a.id=b.investment_id where a.customer_id=p_customer_id) x),'[]'::jsonb),
 'changes',coalesce((select jsonb_agg(to_jsonb(x) order by x.investment_id,x.effective_from) from (
 select c.investment_id,c.effective_from,c.amount_cents,c.payment_frequency
 from private.la_payment_changes_v41 c join public.investment_accounts a on a.id=c.investment_id where a.customer_id=p_customer_id) x),'[]'::jsonb));
$$;
revoke all on function public.la_offboarding_payments_v47(uuid) from public,anon,authenticated;
grant execute on function public.la_offboarding_payments_v47(uuid) to service_role;
-- Explicit server-only policies document the closed access model.
create policy offboarding_service_only on public.la_offboarding_v47 to service_role using(true) with check(true);
create policy offboarding_events_service_only on public.la_offboarding_events_v47 to service_role using(true) with check(true);
create policy offboarding_job_service_only on public.la_offboarding_job_v47 to service_role using(true) with check(true);
create or replace function private.la_offboarding_cleanup_dispatch_v47()
returns void language plpgsql security definer set search_path='' as $$
begin
 perform net.http_post(
  url:='https://bmsxecqzhfiazbcvcpgz.supabase.co/functions/v1/customer-offboarding',
  headers:=jsonb_build_object('Content-Type','application/json','x-region','eu-central-1'),
  body:=jsonb_build_object('action','cleanup','jobSecret',(select secret from public.la_offboarding_job_v47 where id=1)),
  timeout_milliseconds:=60000);
end; $$;
revoke all on function private.la_offboarding_cleanup_dispatch_v47() from public,anon,authenticated,service_role;
