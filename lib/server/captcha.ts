import { randomInt, randomUUID } from "node:crypto";
import path from "node:path";
import sharp from "sharp";
import { ApiError } from "./api";
import { adminClient } from "./admin-client";

/**
 * 注册用滑动拼图人机验证。
 *
 * 安全设计要点：
 * - 答案坐标 `answerX` 仅保存在服务端数据库 `captcha_challenges.answer_x`，绝不下发给客户端。
 * - 服务端使用 sharp 将缺口凹槽绘制到底图并独立裁剪出拼图块（均为 Data URL），
 *   防止脚本直接从 JSON 响应读取缺口位置绕过验证。
 * - 校验同时核查落点容差与拖动轨迹真实性，并采用原子条件更新防止并发重放。
 * - 通过后签发一次性 ticket，发邮箱验证码时原子核销，未过验证一律拒绝。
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
  /** 拼图块起始横坐标（归一化） */
  pieceX: number;
  /** 拼图块纵坐标（归一化） */
  pieceY: number;
  /** 拼图块边长（归一化，相对宽度） */
  pieceSize: number;
  /** 画布逻辑宽高（客户端按此等比缩放） */
  width: number;
  height: number;
  /** 已烧录缺口凹槽的背景图（Data URL） */
  background: string;
  /** 独立裁剪的拼图块图像（Data URL） */
  pieceImage: string;
  /** 品牌文字 */
  word: string;
  expiresAt: string;
};

export type CaptchaTracePoint = { t: number; x: number };

function randomBetween(min: number, max: number) {
  return min + (randomInt(0, 1_000_000) / 1_000_000) * (max - min);
}

function round(value: number, digits = 4) {
  const factor = 10 ** digits;
  return Math.round(value * factor) / factor;
}

/** 选一张黑卡品牌素材作为拼图背景。 */
export function buildCaptchaScene() {
  const pick = CAPTCHA_BACKGROUNDS[randomInt(0, CAPTCHA_BACKGROUNDS.length)];
  return { background: pick.url, word: pick.word };
}

/**
 * 在服务端生成带缺口背景图与独立拼图块（不向客户端泄露 answerX）。
 */
async function renderPuzzleImages({
  backgroundUrl,
  width,
  height,
  answerX,
  pieceY,
  pieceSize,
}: {
  backgroundUrl: string;
  width: number;
  height: number;
  answerX: number;
  pieceY: number;
  pieceSize: number;
}): Promise<{ background: string; pieceImage: string }> {
  const rel = backgroundUrl.replace(/^\/+/, "");
  const filePath = path.join(process.cwd(), "public", rel);

  const piecePx = Math.max(16, Math.round(pieceSize * width));
  const holeLeft = Math.min(width - piecePx, Math.max(0, Math.round(answerX * width)));
  const holeTop = Math.min(height - piecePx, Math.max(0, Math.round(pieceY * height)));

  const baseBuffer = await sharp(filePath)
    .resize(width, height, { fit: "cover" })
    .toBuffer();

  const pieceBuffer = await sharp(baseBuffer)
    .extract({ left: holeLeft, top: holeTop, width: piecePx, height: piecePx })
    .png()
    .toBuffer();

  const holeOverlaySvg = Buffer.from(
    `<svg width="${piecePx}" height="${piecePx}" xmlns="http://www.w3.org/2000/svg">`
    + `<rect x="0.75" y="0.75" width="${piecePx - 1.5}" height="${piecePx - 1.5}" rx="6" ry="6"`
    + ` fill="rgba(8,12,20,0.68)" stroke="rgba(255,255,255,0.45)" stroke-width="1.5"/>`
    + `</svg>`,
  );

  const bgWithHoleBuffer = await sharp(baseBuffer)
    .composite([{ input: holeOverlaySvg, left: holeLeft, top: holeTop }])
    .jpeg({ quality: 82 })
    .toBuffer();

  return {
    background: `data:image/jpeg;base64,${bgWithHoleBuffer.toString("base64")}`,
    pieceImage: `data:image/png;base64,${pieceBuffer.toString("base64")}`,
  };
}

/** 下发一个挑战（响应体绝不包含 answerX）。 */
export async function createCaptchaChallenge(purpose: string, ip?: string | null): Promise<CaptchaChallenge> {
  const db = adminClient();
  const safeIp = (ip || "").trim() || "unknown";
  // 每 IP 每分钟最多 20 个挑战，避免被刷 challenge 接口
  const { count } = await db
    .from("captcha_challenges")
    .select("id", { count: "exact", head: true })
    .eq("request_ip", safeIp)
    .gte("created_at", new Date(Date.now() - 60_000).toISOString());
  if ((count || 0) >= 20) throw new ApiError(429, "操作过于频繁，请稍后再试");

  const width = 320;
  const height = 160;
  const scene = buildCaptchaScene();
  const pieceSize = 0.14;
  const pieceY = round(randomBetween(0.28, 0.62));
  // 缺口留出拼图块可通过的横向范围（仅存服务端，不下发前端）
  const answerX = round(randomBetween(0.56, 0.86));
  const pieceX = 0;
  const expiresAt = new Date(Date.now() + CAPTCHA_TTL_SECONDS * 1000).toISOString();

  const rendered = await renderPuzzleImages({
    backgroundUrl: scene.background,
    width,
    height,
    answerX,
    pieceY,
    pieceSize,
  });

  const payload = {
    source: scene.background,
    word: scene.word,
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
      request_ip: safeIp,
      expires_at: expiresAt,
    })
    .select("id")
    .single();
  if (error) throw new ApiError(503, "人机验证服务暂不可用，请稍后重试");
  return {
    id: data.id,
    pieceX,
    pieceY,
    pieceSize,
    width,
    height,
    background: rendered.background,
    pieceImage: rendered.pieceImage,
    word: scene.word,
    expiresAt,
  };
}

/**
 * 轨迹是否像真人拖动（强制时间戳单调不减，且终点 x 与提交坐标合理对齐）。
 * 自动兼容像素坐标系（Web CaptchaSlider: 0..canvasWidth）与归一化坐标系（0..1）。
 */
export function isPlausibleTrace(
  trace: CaptchaTracePoint[],
  submittedX?: number,
  canvasWidth = 320,
) {
  if (!Array.isArray(trace) || trace.length < CAPTCHA_MIN_TRACE_POINTS) return false;
  const first = trace[0];
  const last = trace[trace.length - 1];
  const firstT = Number(first?.t);
  const lastT = Number(last?.t);
  const firstX = Number(first?.x);
  const lastX = Number(last?.x);
  if (!Number.isFinite(firstT) || !Number.isFinite(lastT) || !Number.isFinite(firstX) || !Number.isFinite(lastX)) {
    return false;
  }
  const duration = lastT - firstT;
  if (!Number.isFinite(duration) || duration < CAPTCHA_MIN_TRACE_MS) return false;

  let maxJump = 0;
  let maxTraceX = Math.abs(firstX);
  for (let index = 1; index < trace.length; index += 1) {
    const prevT = Number(trace[index - 1]?.t);
    const currT = Number(trace[index]?.t);
    const prevX = Number(trace[index - 1]?.x);
    const currX = Number(trace[index]?.x);
    if (!Number.isFinite(prevT) || !Number.isFinite(currT) || !Number.isFinite(prevX) || !Number.isFinite(currX)) {
      return false;
    }
    if (currT < prevT) return false;
    const jump = Math.abs(currX - prevX);
    if (jump > maxJump) maxJump = jump;
    const absX = Math.abs(currX);
    if (absX > maxTraceX) maxTraceX = absX;
  }

  const isPixelScale = maxTraceX > 1.5;
  const safeWidth = Math.max(1, canvasWidth);
  if (typeof submittedX === "number" && Number.isFinite(submittedX)) {
    const normalizedLastX = isPixelScale ? lastX / safeWidth : lastX;
    if (Math.abs(normalizedLastX - submittedX) > 0.12) return false;
  }

  const total = Math.abs(lastX - firstX);
  const minTotal = isPixelScale ? 0.02 * safeWidth : 0.02;
  if (total > minTotal && maxJump / total > 0.6) return false;
  return true;
}

/** 校验拼图答案，原子更新状态并签发一次性 ticket。 */
export async function verifyCaptchaChallenge(
  challengeId: string,
  x: number,
  trace: CaptchaTracePoint[],
): Promise<{ ticket: string; expiresAt: string }> {
  const db = adminClient();
  const { data: challenge, error } = await db
    .from("captcha_challenges")
    .select("id, answer_x, attempts, solved, expires_at, ticket_expires_at, payload")
    .eq("id", challengeId)
    .maybeSingle();
  if (error) throw new ApiError(503, "人机验证服务暂不可用，请稍后重试");
  if (!challenge) throw new ApiError(400, "验证已失效，请重新拖动");
  if (challenge.solved) throw new ApiError(400, "该验证已使用，请刷新后重试");
  if (new Date(challenge.expires_at).getTime() < Date.now()) throw new ApiError(400, "验证已过期，请刷新后重试");
  if ((challenge.attempts || 0) >= CAPTCHA_MAX_ATTEMPTS) throw new ApiError(429, "失败次数过多，请刷新验证");

  const normalized = Number(x);
  const canvasWidth = Number((challenge.payload as { width?: number } | null)?.width) || 320;
  const distance = Math.abs(normalized - Number(challenge.answer_x));
  const plausible = isPlausibleTrace(trace, normalized, canvasWidth);
  if (!Number.isFinite(normalized) || distance > CAPTCHA_TOLERANCE || !plausible) {
    const rpcRes = await db.rpc("increment_captcha_attempt", { p_id: challenge.id, p_max: CAPTCHA_MAX_ATTEMPTS });
    if (rpcRes.error) {
      const currentAttempts = Number(challenge.attempts || 0);
      await db
        .from("captcha_challenges")
        .update({ attempts: currentAttempts + 1 })
        .eq("id", challengeId)
        .eq("attempts", currentAttempts)
        .lt("attempts", CAPTCHA_MAX_ATTEMPTS)
        .eq("solved", false);
      if (currentAttempts + 1 >= CAPTCHA_MAX_ATTEMPTS) {
        throw new ApiError(429, "失败次数过多，请刷新验证");
      }
    } else if (
      rpcRes.data === false
      || (typeof rpcRes.data === "number" && (rpcRes.data < 0 || rpcRes.data >= CAPTCHA_MAX_ATTEMPTS))
    ) {
      throw new ApiError(429, "失败次数过多，请刷新验证");
    }
    throw new ApiError(400, plausible ? "没有对准缺口，请重试" : "操作太快或不像真人滑动，请重试");
  }

  const ticket = randomUUID();
  const expiresAt = new Date(Date.now() + CAPTCHA_TICKET_TTL_SECONDS * 1000).toISOString();
  const { data: updated, error: updateError } = await db
    .from("captcha_challenges")
    .update({ solved: true, ticket, ticket_expires_at: expiresAt })
    .eq("id", challengeId)
    .eq("solved", false)
    .select("id")
    .maybeSingle();
  if (updateError) throw new ApiError(503, "人机验证服务暂不可用，请稍后重试");
  if (!updated) throw new ApiError(400, "该验证已使用，请刷新后重试");
  return { ticket, expiresAt };
}

/** 核销人机验证票据：原子清空 ticket，防止并发重放。 */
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
  const { data: consumed } = await db
    .from("captcha_challenges")
    .update({ ticket: null })
    .eq("id", data.id)
    .eq("ticket", ticket)
    .select("id")
    .maybeSingle();
  if (!consumed) throw new ApiError(403, "人机验证已使用，请重新验证");
}
