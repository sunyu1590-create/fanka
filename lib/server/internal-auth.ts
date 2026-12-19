import { timingSafeEqual } from "node:crypto";
import type { NextRequest } from "next/server";

const MIN_SECRET_LENGTH = 32;

/**
 * 恒定时间比对两个字符串（先校验长度，避免直接抛出 RangeError）。
 */
export function constantTimeEqual(left: string, right: string): boolean {
  const a = Buffer.from(left, "utf8");
  const b = Buffer.from(right, "utf8");
  if (a.length === 0 || a.length !== b.length) return false;
  return timingSafeEqual(a, b);
}

/**
 * 提取请求头中的 Bearer 令牌。
 */
export function extractBearerToken(req: NextRequest): string {
  const match = /^Bearer (.+)$/i.exec(req.headers.get("authorization") || "");
  return match?.[1]?.trim() || "";
}

/**
 * 统一校验内部接口 Bearer 令牌（Fail-Closed，最低 32 字符，恒定时间比对）。
 * 支持按顺序传入多个候选环境变量名（用于平滑拆分 METRICS_AGENT_TOKEN 与 AI_TASK_WORKER_TOKEN）。
 */
export function verifyInternalBearer(req: NextRequest, envNames: string[]): boolean {
  const provided = extractBearerToken(req);
  if (provided.length < MIN_SECRET_LENGTH) return false;
  for (const name of envNames) {
    const expected = (process.env[name] || "").trim();
    if (expected.length >= MIN_SECRET_LENGTH && constantTimeEqual(expected, provided)) {
      return true;
    }
  }
  return false;
}

/**
 * 校验自定义请求头（例如 x-cron-secret）中的高熵密钥。
 */
export function verifyHeaderSecret(req: NextRequest, headerName: string, envNames: string[]): {
  configured: boolean;
  valid: boolean;
} {
  const candidates = envNames
    .map((name) => (process.env[name] || "").trim())
    .filter((val) => val.length >= MIN_SECRET_LENGTH);
  if (!candidates.length) {
    return { configured: false, valid: false };
  }
  const provided = (req.headers.get(headerName) || "").trim();
  if (provided.length < MIN_SECRET_LENGTH) {
    return { configured: true, valid: false };
  }
  const valid = candidates.some((expected) => constantTimeEqual(expected, provided));
  return { configured: true, valid };
}
