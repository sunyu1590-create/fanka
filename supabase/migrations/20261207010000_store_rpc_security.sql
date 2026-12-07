-- HEIKA Store hardening migration. Safe to apply before the value-migration guard.

revoke all on function public.store_withdraw_request(uuid, bigint, uuid, text) from public, anon, authenticated;
grant execute on function public.store_withdraw_request(uuid, bigint, uuid, text) to service_role;


-- These SECURITY DEFINER functions accept actor/user ids as parameters. They
-- must never be callable by browser roles; the authenticated API performs the
-- permission check and invokes them through the server-only service role.
revoke all on function public.store_wallet_apply(uuid, text, bigint, text, text, text, text, text, uuid) from public, anon, authenticated;
revoke all on function public.store_purchase(uuid, uuid, text) from public, anon, authenticated;
revoke all on function public.store_recharge_approve(uuid, uuid, text) from public, anon, authenticated;
revoke all on function public.store_release_earnings() from public, anon, authenticated;
revoke all on function public.store_refund_complete(uuid, uuid, text) from public, anon, authenticated;
revoke all on function public.store_withdraw_settle(uuid, uuid, text, text, text) from public, anon, authenticated;
revoke all on function public.store_product_version_snapshot() from public, anon, authenticated;

grant execute on function public.store_wallet_apply(uuid, text, bigint, text, text, text, text, text, uuid) to service_role;
grant execute on function public.store_purchase(uuid, uuid, text) to service_role;
grant execute on function public.store_recharge_approve(uuid, uuid, text) to service_role;
grant execute on function public.store_release_earnings() to service_role;
grant execute on function public.store_refund_complete(uuid, uuid, text) to service_role;
grant execute on function public.store_withdraw_settle(uuid, uuid, text, text, text) to service_role;
