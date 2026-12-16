import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { ApiError, config } from "./api";

const TTL_SECONDS = 60;
const usedNonces = new Map<string, number>();

function secret() {
  return process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY || config().key;
}

function sign(payload: string) {
  return createHmac("sha256", secret()).update(payload).digest("base64url");
}

function prune(now: number) {
  for (const [nonce, expires] of usedNonces) {
    if (expires < now) usedNonces.delete(nonce);
  }
}

export function createWebSessionTicket(email: string) {
  const now = Math.floor(Date.now() / 1000);
  const payload = Buffer.from(JSON.stringify({
    email: email.toLowerCase(),
    exp: now + TTL_SECONDS,
    nonce: randomBytes(12).toString("base64url"),
  })).toString("base64url");
  return { ticket: `${payload}.${sign(payload)}`, expiresIn: TTL_SECONDS };
}

export function consumeWebSessionTicket(ticket: string) {
  const [payload, signature] = ticket.split(".");
  if (!payload || !signature) throw new ApiError(400, "登录凭证无效");
  const expected = sign(payload);
  const left = Buffer.from(signature);
  const right = Buffer.from(expected);
  if (left.length !== right.length || !timingSafeEqual(left, right)) {
    throw new ApiError(400, "登录凭证无效");
  }
  let parsed: { email?: string; exp?: number; nonce?: string };
  try {
    parsed = JSON.parse(Buffer.from(payload, "base64url").toString("utf8"));
  } catch {
    throw new ApiError(400, "登录凭证无效");
  }
  const now = Math.floor(Date.now() / 1000);
  if (!parsed.email || !parsed.exp || parsed.exp < now) throw new ApiError(400, "登录凭证已过期，请返回 APP 重新进入");
  if (!parsed.nonce) throw new ApiError(400, "登录凭证无效");
  prune(now);
  if (usedNonces.has(parsed.nonce)) throw new ApiError(409, "登录凭证已使用，请返回 APP 重新进入");
  usedNonces.set(parsed.nonce, parsed.exp);
  return parsed.email;
}
