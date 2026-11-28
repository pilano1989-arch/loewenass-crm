-- Only the existing background worker may record its annual check timestamp.
grant update(annual_last_success_at) on public.la_retention_settings_v59 to service_role;
