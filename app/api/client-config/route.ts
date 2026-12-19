import { NextResponse } from "next/server";
import { config } from "@/lib/server/api";

function isPublicSupabaseKey(key: string) {
  if (key.startsWith("sb_publishable_")) return true;
  if (key.startsWith("sb_secret_") || !/^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(key)) return false;
  try {
    const payload = JSON.parse(Buffer.from(key.split(".")[1], "base64url").toString("utf8")) as { role?: unknown };
    return payload.role === "anon";
  } catch { return false; }
}

const FALLBACK_GATEWAY = "https://moonclean.shop";
const TRUSTED_PROD_HOSTS = new Set(["moonclean.shop", "www.moonclean.shop"]);
const TRUSTED_DEV_HOSTS = new Set(["localhost", "127.0.0.1"]);

/**
 * 手机端使用的同域网关。仅允许白名单域名，防止 x-forwarded-host 头投毒劫持网关地址。
 */
function gatewayOrigin(request: Request) {
  const rawHost = request.headers.get("x-forwarded-host")?.split(",")[0]?.trim().toLowerCase() || "";
  const hostOnly = rawHost.split(":")[0] || "";
  if (TRUSTED_PROD_HOSTS.has(hostOnly)) {
    return "https://moonclean.shop";
  }
  if (process.env.NODE_ENV !== "production" && TRUSTED_DEV_HOSTS.has(hostOnly)) {
    const proto = request.headers.get("x-forwarded-proto")?.split(",")[0]?.trim() === "http" ? "http" : "https";
    if (/^[a-z0-9.-]+(:\d+)?$/i.test(rawHost)) return `${proto}://${rawHost}`;
  }
  return FALLBACK_GATEWAY;
}

export async function GET(request: Request) {
  try {
    const { url, key } = config();
    const parsedUrl = new URL(url);
    if (parsedUrl.protocol !== "https:" || !isPublicSupabaseKey(key)) throw new Error("invalid public Supabase configuration");
    return NextResponse.json(
      {
        url: parsedUrl.toString().replace(/\/$/, ""),
        gateway: gatewayOrigin(request),
        key,
      },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch {
    return NextResponse.json({ error: "账户服务暂不可用" }, { status: 503, headers: { "Cache-Control": "no-store" } });
  }
}
