import { createClient, type SupabaseClient } from "@supabase/supabase-js";
let pending: Promise<SupabaseClient> | undefined;
let configPending: Promise<{ url: string; key: string }> | undefined;

function readInlinedConfig(): { url: string; key: string } | null {
  const rawUrl = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim() || "";
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY?.trim() || "";
  if (!rawUrl || !key || key.startsWith("sb_secret_")) return null;
  if (!rawUrl.startsWith("https://") && !rawUrl.startsWith("http://")) return null;
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== "https:" && parsed.protocol !== "http:") return null;
    // 防呆：线上生产域名访问时，如果构建机 .env.local 误把旧/异域地址内联进来，
    // 自动弃用并回退到同源 /api/client-config，彻底杜绝 Failed to fetch。
    if (typeof window !== "undefined") {
      const host = window.location.hostname.toLowerCase();
      if ((host === "heika.cloud" || host === "www.heika.cloud") && parsed.origin !== window.location.origin) {
        return null;
      }
    }
    return { url: parsed.toString().replace(/\/$/, ""), key };
  } catch {
    return null;
  }
}

export function browserDbConfig() {
  if (configPending) return configPending;
  const inlined = readInlinedConfig();
  if (inlined) {
    configPending = Promise.resolve(inlined);
    return configPending;
  }
  return (configPending = (async () => {
    const response = await fetch("/api/client-config");
    const data = await response.json();
    if (!response.ok) throw new Error(data.error);
    return { url: data.url as string, key: data.key as string };
  })().catch((error) => {
    configPending = undefined;
    throw error;
  }));
}

export function browserDb() {
  return (pending ??= (async () => {
    const config = await browserDbConfig();
    return createClient(config.url, config.key);
  })().catch((error) => {
    pending = undefined;
    throw error;
  }));
}
