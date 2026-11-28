-- V46: explicit consent, valid decisions, duplicate protection and least privilege.
create or replace function public.la_request_deletion_v17(
  p_request_type text,
  p_confirm_app_deletion boolean,
  p_confirm_mandate_cancel boolean default false
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  actor_id uuid := (select auth.uid());
  customer_name text;
  customer_email text;
  new_request_id uuid;
begin
  select p.full_name, p.email
  into customer_name, customer_email
  from public.profiles p
  where p.id = actor_id
    and p.role = 'customer'
    and p.is_active;

  if not found then
    raise exception 'customer_not_authorized';
  end if;

  if p_request_type is null or p_request_type not in ('app_only', 'app_and_mandate') then
    raise exception 'invalid_request_type';
  end if;

  if p_confirm_app_deletion is distinct from true then
    raise exception 'app_confirmation_required';
  end if;

  if p_request_type = 'app_and_mandate'
     and p_confirm_mandate_cancel is distinct from true then
    raise exception 'mandate_confirmation_required';
  end if;

  if exists (
    select 1
    from public.la_deletion_requests_v17 r
    where r.customer_id = actor_id
      and r.status in ('requested', 'approved', 'processing')
  ) then
    raise exception 'open_request_exists';
  end if;

  insert into public.la_deletion_requests_v17 (
    customer_id,
    request_type,
    customer_name_snapshot,
    customer_email_snapshot,
    customer_confirmed_app_deletion,
    customer_confirmed_mandate_cancel
  ) values (
    actor_id,
    p_request_type,
    coalesce(nullif(trim(customer_name), ''), customer_email),
    customer_email,
    true,
    p_request_type = 'app_and_mandate'
  )
  returning id into new_request_id;

  return jsonb_build_object(
    'id', new_request_id,
    'status', 'requested',
    'request_type', p_request_type
  );
end;
$$;

create or replace function public.la_cancel_deletion_v17(p_request_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  actor_id uuid := (select auth.uid());
begin
  if not exists (select 1 from public.profiles p
    where p.id = actor_id and p.role = 'customer' and p.is_active) then
    raise exception 'customer_not_authorized';
  end if;
  update public.la_deletion_requests_v17
  set status = 'cancelled',
      cancelled_at = now(),
      updated_at = now()
  where id = p_request_id
    and customer_id = actor_id
    and status = 'requested';

  if not found then
    raise exception 'request_not_cancellable';
  end if;

  return jsonb_build_object('id', p_request_id, 'status', 'cancelled');
end;
$$;

create or replace function public.la_review_deletion_v17(
  p_request_id uuid,
  p_decision text,
  p_review_note text default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  actor_id uuid := (select auth.uid());
  customer_id_value uuid;
  request_type_value text;
  deadline timestamptz;
begin
  if not exists (
    select 1
    from public.profiles p
    where p.id = actor_id
      and p.is_active
      and p.role in ('admin', 'backoffice')
  ) then
    raise exception 'actor_not_authorized';
  end if;

  if p_decision is null or p_decision not in ('approve', 'decline') then
    raise exception 'invalid_decision';
  end if;

  select r.customer_id, r.request_type
  into customer_id_value, request_type_value
  from public.la_deletion_requests_v17 r
  where r.id = p_request_id
    and r.status = 'requested'
  for update;

  if not found then
    raise exception 'request_not_reviewable';
  end if;

  if p_decision = 'decline' then
    update public.la_deletion_requests_v17
    set status = 'declined',
        reviewed_by = actor_id,
        reviewed_at = now(),
        review_note = nullif(trim(coalesce(p_review_note, '')), ''),
        updated_at = now()
    where id = p_request_id;

    return jsonb_build_object('id', p_request_id, 'status', 'declined');
  end if;

  deadline := now() + interval '24 hours';

  update public.la_deletion_requests_v17
  set status = 'approved',
      reviewed_by = actor_id,
      reviewed_at = now(),
      review_note = nullif(trim(coalesce(p_review_note, '')), ''),
      deletion_due_at = deadline,
      mandate_cancelled_at = case
        when request_type = 'app_and_mandate' then now()
        else null
      end,
      updated_at = now()
  where id = p_request_id;

  if request_type_value = 'app_and_mandate' then
    insert into public.mandate_audit_events (
      mandate_id, actor_id, event_type, metadata
    )
    select
      m.id,
      actor_id,
      'customer_termination_approved',
      jsonb_build_object('deletion_request_id', p_request_id)
    from public.mandates m
    where m.customer_id = customer_id_value
      and m.status = 'signed';

    update public.mandates
    set status = 'revoked',
        revoked_at = now()
    where customer_id = customer_id_value
      and status = 'signed';
  end if;

  return jsonb_build_object(
    'id', p_request_id,
    'status', 'approved',
    'request_type', request_type_value,
    'deletion_due_at', deadline
  );
end;
$$;

create or replace function public.submit_referral(
  p_referral_code text,
  p_first_name text,
  p_last_name text,
  p_email text,
  p_phone text,
  p_preferred_contact text,
  p_consent boolean
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  target_referrer uuid;
  new_referral uuid;
  recent_count integer;
begin
  if p_consent is distinct from true then raise exception 'consent_required'; end if;
  if length(trim(coalesce(p_first_name, ''))) < 2 then raise exception 'invalid_first_name'; end if;
  if nullif(trim(coalesce(p_email, '')), '') is null and nullif(trim(coalesce(p_phone, '')), '') is null then raise exception 'contact_required'; end if;
  if p_preferred_contact is null or p_preferred_contact not in ('email', 'phone', 'whatsapp', 'either') then raise exception 'invalid_contact_method'; end if;
  if nullif(trim(coalesce(p_email, '')), '') is not null
     and (length(trim(p_email)) > 200 or trim(p_email) !~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$') then
    raise exception 'invalid_email';
  end if;
  if (p_preferred_contact = 'email' and nullif(trim(coalesce(p_email, '')), '') is null)
     or (p_preferred_contact in ('phone', 'whatsapp') and nullif(trim(coalesce(p_phone, '')), '') is null) then
    raise exception 'contact_required';
  end if;

  select p.id into target_referrer
  from public.profiles p
  where upper(p.referral_code) = upper(trim(p_referral_code)) and p.is_active
  for update;
  if target_referrer is null then raise exception 'invalid_referral_code'; end if;

  -- Serialize requests for this referral code. A repeated submit within 24 hours
  -- returns the existing receipt without creating another lead or reward.
  select r.id into new_referral
  from public.referrals r join public.referral_contacts c on c.referral_id = r.id
  where r.referrer_id = target_referrer and r.created_at >= now() - interval '24 hours'
    and ((nullif(trim(coalesce(p_email, '')), '') is not null and c.email = lower(trim(p_email)))
      or (nullif(trim(coalesce(p_phone, '')), '') is not null and c.phone = trim(p_phone)))
  order by r.created_at limit 1;
  if new_referral is not null then return new_referral; end if;

  select count(*)::integer into recent_count
  from public.referrals r
  where r.referrer_id = target_referrer and r.created_at >= now() - interval '24 hours';
  if recent_count >= 5 then raise exception 'rate_limit'; end if;

  insert into public.referrals (referrer_id, referred_first_name)
  values (target_referrer, left(trim(p_first_name), 80))
  returning id into new_referral;

  insert into public.referral_contacts
    (referral_id, last_name, email, phone, preferred_contact, consent_at)
  values
    (new_referral,
     nullif(left(trim(coalesce(p_last_name, '')), 100), ''),
     nullif(lower(left(trim(coalesce(p_email, '')), 200)), ''),
     nullif(left(trim(coalesce(p_phone, '')), 60), ''),
     p_preferred_contact,
     now());

  return new_referral;
end;
$$;

revoke all on function public.la_verify_operations_log_password_v35(text) from public, anon;
grant execute on function public.la_verify_operations_log_password_v35(text) to authenticated;
revoke all on function public.la_get_operations_log_v35(text,integer,integer) from public, anon;
grant execute on function public.la_get_operations_log_v35(text,integer,integer) to authenticated;
revoke all on function public.la_add_operations_log_entry_v35(text,text,text,text) from public, anon;
grant execute on function public.la_add_operations_log_entry_v35(text,text,text,text) to authenticated;
revoke all on function public.la_record_client_activity_v35(text,text) from public, anon;
grant execute on function public.la_record_client_activity_v35(text,text) to authenticated;


