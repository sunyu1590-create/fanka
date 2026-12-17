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

export type CaptchaCard = { x: number; y: number; w: number; h: number; r: number; rot: number; tone: number };
export type CaptchaGlow = { x: number; y: number; r: number; tone: number };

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
  /** 背景主色 */
  base: string;
  /** 卡片装饰 */
  cards: CaptchaCard[];
  /** 金色光斑 */
  glows: CaptchaGlow[];
  /** 品牌文字 */
  word: string;
  expiresAt: string;
};

export type CaptchaTracePoint = { t: number; x: number };

const WORDS = ["HEIKA", "黑卡", "HEIKA 黑卡"];

function randomBetween(min: number, max: number) {
  return min + Math.random() * (max - min);
}

function round(value: number, digits = 4) {
  const factor = 10 ** digits;
  return Math.round(value * factor) / factor;
}

/** 生成挑战渲染参数（黑卡原生风格：暗色底 + 金色光晕 + 玻璃卡片）。 */
export function buildCaptchaScene() {
  const base = Math.random() > 0.5 ? "#0b0b0c" : "#0d0e11";
  const cards: CaptchaCard[] = [];
  const cardCount = 4 + Math.floor(Math.random() * 3);
  for (let index = 0; index < cardCount; index += 1) {
    cards.push({
      x: round(randomBetween(-0.05, 0.95)),
      y: round(randomBetween(-0.05, 0.9)),
      w: round(randomBetween(0.16, 0.42)),
      h: round(randomBetween(0.18, 0.52)),
      r: round(randomBetween(0.02, 0.07)),
      rot: round(randomBetween(-16, 16)),
      tone: round(randomBetween(0.04, 0.16), 3),
    });
  }
  const glows: CaptchaGlow[] = [
    { x: round(randomBetween(0.05, 0.95)), y: round(randomBetween(0.05, 0.95)), r: round(randomBetween(0.25, 0.6)), tone: round(randomBetween(0.5, 1), 3) },
    { x: round(randomBetween(0.05, 0.95)), y: round(randomBetween(0.05, 0.95)), r: round(randomBetween(0.18, 0.45)), tone: round(randomBetween(0.2, 0.6), 3) },
  ];
  const word = WORDS[Math.floor(Math.random() * WORDS.length)];
  return { base, cards, glows, word };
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
    base: scene.base,
    cards: scene.cards,
    glows: scene.glows,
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
