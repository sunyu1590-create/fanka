import { createHmac, timingSafeEqual } from "node:crypto";

const DEFAULT_TTL_SECONDS = 6 * 3600;
const PREFIX_RE = /^hls\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function signingSecret(): string {
  const secret =
    process.env.HLS_SIGNING_SECRET ||
    process.env.AI_TASK_WORKER_TOKEN ||
    process.env.SUPABASE_SERVICE_ROLE_KEY ||
    "";
  if (!secret) {
    throw new Error("HLS signing secret is not configured");
  }
  return secret;
}

function hmacSignature(payloadB64: string, secret: string): Buffer {
  return createHmac("sha256", secret).update(`heika-hls:${payloadB64}`).digest();
}

export function signHlsPrefix(prefix: string, ttlSeconds = DEFAULT_TTL_SECONDS): string {
  if (!PREFIX_RE.test(prefix)) {
    throw new Error("Invalid HLS prefix");
  }
  const exp = Math.floor(Date.now() / 1000) + Math.max(60, Math.min(86_400, ttlSeconds));
  const payloadB64 = Buffer.from(JSON.stringify({ p: prefix, e: exp }), "utf8").toString("base64url");
  const sigB64 = hmacSignature(payloadB64, signingSecret()).toString("base64url");
  return `${payloadB64}.${sigB64}`;
}

export function verifyHlsToken(token: string): { prefix: string; exp: number } | null {
  try {
    if (!token || token.length > 512) return null;
    const dot = token.indexOf(".");
    if (dot <= 0 || dot >= token.length - 1 || token.indexOf(".", dot + 1) !== -1) return null;
    const payloadB64 = token.slice(0, dot);
    const sigB64 = token.slice(dot + 1);
    const expected = hmacSignature(payloadB64, signingSecret());
    const provided = Buffer.from(sigB64, "base64url");
    if (expected.length !== provided.length || !timingSafeEqual(expected, provided)) {
      return null;
    }
    const parsed = JSON.parse(Buffer.from(payloadB64, "base64url").toString("utf8")) as {
      p?: unknown;
      e?: unknown;
    };
    const prefix = typeof parsed.p === "string" ? parsed.p : "";
    const exp = typeof parsed.e === "number" ? parsed.e : 0;
    if (!PREFIX_RE.test(prefix)) return null;
    if (!Number.isFinite(exp) || exp < Math.floor(Date.now() / 1000)) return null;
    return { prefix, exp };
  } catch {
    return null;
  }
}

export function buildHlsUrl(manifestPath: string | null | undefined, ttlSeconds = DEFAULT_TTL_SECONDS): string | null {
  if (!manifestPath || typeof manifestPath !== "string") return null;
  const normalized = manifestPath.replace(/^\/+/, "");
  if (!normalized.endsWith("/master.m3u8")) return null;
  const prefix = normalized.slice(0, -"/master.m3u8".length);
  if (!PREFIX_RE.test(prefix)) return null;
  try {
    const token = signHlsPrefix(prefix, ttlSeconds);
    return `/api/v1/hls/${token}/master.m3u8`;
  } catch {
    return null;
  }
}
