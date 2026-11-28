-- The owner postponed the prequalification/self-disclosure workflow.
-- Disable its dedicated API without deleting historical notes or changing
-- the existing staff-only consultation-note and retention policies.
revoke execute on function public.la_advice_workspace_v78(text,uuid,uuid,timestamptz,jsonb,text) from public,anon,authenticated;
revoke execute on function private.la_advice_workspace_v78(text,uuid,uuid,timestamptz,jsonb,text) from public,anon,authenticated;
