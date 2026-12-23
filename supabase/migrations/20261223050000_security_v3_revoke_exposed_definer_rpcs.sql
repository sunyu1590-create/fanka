-- Security hardening v3 (remediates R4-01)
-- Revoke public/anon/authenticated EXECUTE privileges on sensitive SECURITY DEFINER RPCs
-- that are invoked exclusively by server-side service_role (adminClient).

revoke all on function public.auth_user_email_by_id(uuid) from public, anon, authenticated;
grant execute on function public.auth_user_email_by_id(uuid) to service_role;

revoke all on function public.auth_user_id_by_email(text) from public, anon, authenticated;
grant execute on function public.auth_user_id_by_email(text) to service_role;

revoke all on function public.run_heika_archive_batch(integer, integer, integer, integer, integer) from public, anon, authenticated;
grant execute on function public.run_heika_archive_batch(integer, integer, integer, integer, integer) to service_role;

revoke all on function public.heika_cover_template_bump(text) from public, anon, authenticated;
grant execute on function public.heika_cover_template_bump(text) to service_role;

-- Defense-in-depth: legacy 3-arg announcement_save overload should never be callable by anon
revoke execute on function public.announcement_save(text, text, boolean) from public, anon;
