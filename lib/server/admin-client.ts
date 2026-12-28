import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { ApiError } from "@/lib/server/api";

const ADMIN_CLIENT_OPTIONS = { auth: { persistSession: false, autoRefreshToken: false } } as const;
const adminHolder = globalThis as unknown as {
  __heikaAdminClient?: { cacheKey: string; client: SupabaseClient };
};

export function adminClient(): SupabaseClient {
  const url = process.env.SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_SECRET_KEY;
  if (!url || !key) throw new ApiError(503, "账号恢复服务暂不可用");
  const cacheKey = `${url}\0${key}`;
  const cached = adminHolder.__heikaAdminClient;
  if (cached && cached.cacheKey === cacheKey) return cached.client;
  const created = createClient(url, key, ADMIN_CLIENT_OPTIONS);
  adminHolder.__heikaAdminClient = { cacheKey, client: created };
  return created;
}
