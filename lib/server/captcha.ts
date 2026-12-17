import { randomUUID } from "node:crypto";
import { ApiError } from "./api";
import { adminClient } from "./admin-client";

/**
 * 注册用滑动拼图人机验证。
 *
 * 设计要点：
 * - 服务端只保存「答案坐标」，下发给客户端的是渲染参数（背景色、卡片、光斑、缺口位置），
 *   两端（网页 SVG / APP Compose Canvas）各自用同一套参数自绘，视觉一致且不依赖图片解码。
 * - 校验除落点外还看轨迹：点数、耗时、方向变化，挡脚本瞬移。
 * - 通过后签发一次性 ticket，发邮箱验证码时必须核销，未过验证一律拒绝。
 */

export const CAPTCHA_TTL_SECONDS = 300;
export const CAPTCHA_TICKET_TTL_SECONDS = 300;
export const CAPTCHA_MAX_ATTEMPTS = 3;
/** 落点容差（归一化坐标，1 表示整幅宽度） */
export const CAPTCHA_TOLERANCE = 0.035;
/** 轨迹最少采样点 */
export const CAPTCHA_MIN_TRACE_POINTS = 8;
/** 轨迹最短耗时（毫秒），挡瞬移 */
export const CAPTCHA_MIN_TRACE_MS = 250;

/** 黑卡品牌视觉素材（public/captcha 下），用于滑块拼图背景。 */
export const CAPTCHA_BACKGROUNDS = [
  { url: "/captcha/heika-01-nebula.jpg", word: "黑卡" },
  { url: "/captcha/heika-02-lightwave.jpg", word: "HEIKA" },
  { url: "/captcha/heika-03-cosmic.jpg", word: "黑卡" },
  { url: "/captcha/heika-04-mountain.jpg", word: "HEIKA" },
  { url: "/captcha/heika-05-gold-ribbon.jpg", word: "黑卡" },
  { url: "/captcha/heika-06-wave.jpg", word: "HEIKA" },
  { url: "/captcha/heika-07-gold-grid.jpg", word: "黑卡" },
  { url: "/captcha/heika-08-hologram.jpg", word: "HEIKA" },
] as const;

export type CaptchaChallenge = {
  id: string;
  /** 归一化缺口横坐标 */
  answerX: number;
  /** 拼图块起始横坐标（归一化） */
  pieceX: number;
  /** 拼图块纵坐标（归一化） */
  pieceY: number;
  /** 拼图块边长（归一化，相对宽度） */
  pieceSize: number;
  /** 画布逻辑宽高（客户端按此等比缩放） */
  width: number;
  height: number;
  /** 背景图地址（品牌素材） */
  background: string;
  /** 品牌文字 */
  word: string;
  expiresAt: string;
};

export type CaptchaTracePoint = { t: number; x: number };

function randomBetween(min: number, max: number) {
  return min + Math.random() * (max - min);
}

function round(value: number, digits = 4) {
  const factor = 10 ** digits;
  return Math.round(value * factor) / factor;
}

/** 选一张黑卡品牌素材作为拼图背景（不再自造抽象图形）。 */
export function buildCaptchaScene() {
  const pick = CAPTCHA_BACKGROUNDS[Math.floor(Math.random() * CAPTCHA_BACKGROUNDS.length)];
  return { background: pick.url, word: pick.word };
}

/** 下发一个挑战。 */
export async function createCaptchaChallenge(purpose: string, ip?: string | null): Promise<CaptchaChallenge> {
  const db = adminClient();
  // 每 IP 每分钟最多 20 个挑战，避免被刷 challenge 接口
  if (ip) {
    const { count } = await db
      .from("captcha_challenges")
      .select("id", { count: "exact", head: true })
      .eq("request_ip", ip)
      .gte("created_at", new Date(Date.now() - 60_000).toISOString());
    if ((count || 0) >= 20) throw new ApiError(429, "操作过于频繁，请稍后再试");
  }

  const width = 320;
  const height = 160;
  const scene = buildCaptchaScene();
  const pieceSize = 0.14;
  const pieceY = round(randomBetween(0.28, 0.62));
  // 缺口留出拼图块可通过的横向范围
  const answerX = round(randomBetween(0.56, 0.86));
  const pieceX = 0;
  const expiresAt = new Date(Date.now() + CAPTCHA_TTL_SECONDS * 1000).toISOString();

  const payload = {
    ...scene,
    pieceX,
    pieceY,
    pieceSize,
    width,
    height,
  };

  const { data, error } = await db
    .from("captcha_challenges")
    .insert({
      purpose,
      answer_x: answerX,
      piece_x: pieceX,
      piece_y: pieceY,
      payload,
      request_ip: ip || null,
      expires_at: expiresAt,
    })
    .select("id")
    .single();
  if (error) throw new ApiError(503, "人机验证服务暂不可用，请稍后重试");
  return {
    id: data.id,
    answerX,
    pieceX,
    pieceY,
    pieceSize,
    width,
    height,
    background: scene.background,
    word: scene.word,
    expiresAt,
  };
}

/**
 * 轨迹是否像真人拖动。
 *
 * 判定口径（刻意保守，避免误伤匀速直线的真人）：
 * - 采样点数量足够（脚本常常只提交一个落点）
 * - 拖动耗时足够（瞬移式脚本做不到）
 * - 不存在「单步吃掉大部分位移」的瞬移（真人拖动是连续的小步）
 */
export function isPlausibleTrace(trace: CaptchaTracePoint[]) {
  if (!Array.isArray(trace) || trace.length < CAPTCHA_MIN_TRACE_POINTS) return false;
  const first = trace[0];
  const last = trace[trace.length - 1];
  const duration = Number(last?.t ?? 0) - Number(first?.t ?? 0);
  if (!Number.isFinite(duration) || duration < CAPTCHA_MIN_TRACE_MS) return false;
  let maxJump = 0;
  for (let index = 1; index < trace.length; index += 1) {
    const jump = Math.abs(Number(trace[index].x ?? 0) - Number(trace[index - 1].x ?? 0));
    if (jump > maxJump) maxJump = jump;
  }
  const total = Math.abs(Number(last?.x ?? 0) - Number(first?.x ?? 0));
  // 单步位移占总位移的 60% 以上，判定为瞬移
  if (total > 0.02 && maxJump / total > 0.6) return false;
  return true;
}

/** 校验拼图答案，签发一次性 ticket。 */
export async function verifyCaptchaChallenge(
  challengeId: string,
  x: number,
  trace: CaptchaTracePoint[],
): Promise<{ ticket: string; expiresAt: string }> {
  const db = adminClient();
  const { data: challenge, error } = await db
    .from("captcha_challenges")
    .select("id, answer_x, attempts, solved, expires_at, ticket_expires_at")
    .eq("id", challengeId)
    .maybeSingle();
  if (error) throw new ApiError(503, "人机验证服务暂不可用，请稍后重试");
  if (!challenge) throw new ApiError(400, "验证已失效，请重新拖动");
  if (challenge.solved) throw new ApiError(400, "该验证已使用，请刷新后重试");
  if (new Date(challenge.expires_at).getTime() < Date.now()) throw new ApiError(400, "验证已过期，请刷新后重试");
  if ((challenge.attempts || 0) >= CAPTCHA_MAX_ATTEMPTS) throw new ApiError(429, "失败次数过多，请刷新验证");

  const normalized = Number(x);
  const distance = Math.abs(normalized - Number(challenge.answer_x));
  const plausible = isPlausibleTrace(trace);
  if (!Number.isFinite(normalized) || distance > CAPTCHA_TOLERANCE || !plausible) {
    await db.from("captcha_challenges").update({ attempts: (challenge.attempts || 0) + 1 }).eq("id", challengeId);
    throw new ApiError(400, plausible ? "没有对准缺口，请重试" : "操作太快或不像真人滑动，请重试");
  }

  const ticket = randomUUID();
  const expiresAt = new Date(Date.now() + CAPTCHA_TICKET_TTL_SECONDS * 1000).toISOString();
  const { error: updateError } = await db
    .from("captcha_challenges")
    .update({ solved: true, ticket, ticket_expires_at: expiresAt })
    .eq("id", challengeId);
  if (updateError) throw new ApiError(503, "人机验证服务暂不可用，请稍后重试");
  return { ticket, expiresAt };
}

/** 核销人机验证票据：发邮箱验证码前必须调用，未持有有效票据一律拒绝。 */
export async function consumeCaptchaTicket(ticket: string, purpose: string): Promise<void> {
  if (!ticket) throw new ApiError(403, "请先完成人机验证");
  const db = adminClient();
  const { data, error } = await db
    .from("captcha_challenges")
    .select("id, purpose, solved, ticket_expires_at")
    .eq("ticket", ticket)
    .maybeSingle();
  if (error) throw new ApiError(503, "人机验证服务暂不可用，请稍后重试");
  if (!data) throw new ApiError(403, "人机验证已失效，请重新验证");
  if (!data.solved) throw new ApiError(403, "人机验证未通过，请重新验证");
  if (!data.ticket_expires_at || new Date(data.ticket_expires_at).getTime() < Date.now()) {
    throw new ApiError(403, "人机验证已过期，请重新验证");
  }
  if (data.purpose !== purpose) throw new ApiError(403, "人机验证与当前操作不匹配，请重新验证");
  // 票据一次性：核销后清空票据，但保留 solved 标记，避免同一挑战被重复使用
  await db.from("captcha_challenges").update({ ticket: null }).eq("id", data.id);
}
