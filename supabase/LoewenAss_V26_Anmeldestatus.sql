-- ==========================================================================
-- LOEWENASS V26: ANMELDESTATUS FUER ADMIN UND BACKOFFICE
-- ==========================================================================
-- Als NEUES Query im Supabase SQL Editor ausfuehren.
-- Vorher oben rechts die Rolle "postgres" auswaehlen.
-- Das Skript loescht und veraendert keine Kunden- oder Anmeldedaten.

begin;

do $$
begin
  if current_user <> 'postgres' then
    raise exception using
      errcode = '42501',
      message = format(
        'FALSCHE SQL-EDITOR-ROLLE: aktuell "%s", erforderlich "postgres". Oben rechts im Rollenmenue postgres auswaehlen und das gesamte Query erneut ausfuehren.',
        current_user
      );
  end if;
end;
$$;

do $$
begin
  if to_regprocedure('private.is_staff()') is null then
    raise exception using
      errcode = '55000',
      message = 'V26-VORAUSSETZUNG FEHLT: private.is_staff()';
  end if;
end;
$$;

create or replace function public.la_admin_auth_status_v26(target_user_id uuid)
returns table (
  account_exists boolean,
  email_confirmed boolean,
  invited_at timestamptz,
  last_sign_in_at timestamptz,
  account_created_at timestamptz
)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not private.is_staff() then
    raise exception using
      errcode = '42501',
      message = 'Keine Berechtigung fuer die Abfrage von Anmeldedaten.';
  end if;

  return query
  select
    u.id is not null,
    u.email_confirmed_at is not null,
    u.invited_at,
    u.last_sign_in_at,
    u.created_at
  from (values (target_user_id)) as requested(id)
  left join auth.users u on u.id = requested.id;
end;
$$;

revoke all on function public.la_admin_auth_status_v26(uuid)
  from public, anon;
grant execute on function public.la_admin_auth_status_v26(uuid)
  to authenticated;

commit;

select
  'loewenass_v26_anmeldestatus_erfolgreich' as result,
  to_regprocedure('public.la_admin_auth_status_v26(uuid)') is not null as function_ready;
