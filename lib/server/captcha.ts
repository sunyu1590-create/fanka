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

export const CAPTCHA_TTL_SECONDS = 180;
export const CAPTCHA_TICKET_TTL_SECONDS = 240;
export const CAPTCHA_MAX_ATTEMPTS = 3;
/** 落点容差（归一化坐标，1 表示整幅宽度） */
export const CAPTCHA_TOLERANCE = 0.032;
/** 轨迹最少采样点 */
export const CAPTCHA_MIN_TRACE_POINTS = 6;
/** 轨迹最短耗时（毫秒），挡瞬移 */
export const CAPTCHA_MIN_TRACE_MS = 220;
/** 轨迹最长耗时（毫秒），挡长时间回放 */
export const CAPTCHA_MAX_TRACE_MS = 25_000;
/** 单 IP 每分钟最多拉取挑战次数 */
const CAPTCHA_IP_CHALLENGE_LIMIT_PER_MIN = 12;
/** 单 IP 10 分钟内累计失败次数阈值（触发防爆破冷却） */
const CAPTCHA_IP_FAIL_WINDOW_MS = 10 * 60_000;
const CAPTCHA_IP_FAIL_MAX = 12;

/** 内存级 IP 连续失败窗口计数（防高频爆破，配合 DB 次数校验双保险） */
const ipFailBuckets = new Map<string, { count: number; resetAt: number }>();

function recordIpFail(ip: string) {
  const now = Date.now();
  const cur = ipFailBuckets.get(ip);
  if (!cur || cur.resetAt <= now) {
    ipFailBuckets.set(ip, { count: 1, resetAt: now + CAPTCHA_IP_FAIL_WINDOW_MS });
  } else {
    cur.count += 1;
  }
  if (ipFailBuckets.size > 4096) {
    for (const [k, v] of ipFailBuckets) {
      if (v.resetAt <= now) ipFailBuckets.delete(k);
    }
  }
}

function assertIpNotLocked(ip: string) {
  const cur = ipFailBuckets.get(ip);
  if (cur && cur.resetAt > Date.now() && cur.count >= CAPTCHA_IP_FAIL_MAX) {
    throw new ApiError(429, "验证失败次数过多，请 10 分钟后再试");
  }
}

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

export type CaptchaTracePoint = { t: number; x: number; y?: number };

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

/** 生成异形拼图轮廓路径（带随机方向凹凸耳，提高边缘检测与模板匹配难度） */
function buildJigsawPath(size: number, topTab: 1 | -1, rightTab: 1 | -1): string {
  const r = Math.max(4, Math.round(size * 0.14));
  const tabR = Math.max(4, Math.round(size * 0.13));
  const pad = tabR + 2;
  const x0 = pad;
  const y0 = pad;
  const w = size - pad * 2;
  const h = size - pad * 2;
  const mx = x0 + w / 2;
  const my = y0 + h / 2;
  const tSign = topTab;
  const rSign = rightTab;

  return [
    `M ${x0 + r} ${y0}`,
    `L ${mx - tabR} ${y0}`,
    `C ${mx - tabR} ${y0 - tabR * 1.15 * tSign}, ${mx + tabR} ${y0 - tabR * 1.15 * tSign}, ${mx + tabR} ${y0}`,
    `L ${x0 + w - r} ${y0}`,
    `Q ${x0 + w} ${y0}, ${x0 + w} ${y0 + r}`,
    `L ${x0 + w} ${my - tabR}`,
    `C ${x0 + w + tabR * 1.15 * rSign} ${my - tabR}, ${x0 + w + tabR * 1.15 * rSign} ${my + tabR}, ${x0 + w} ${my + tabR}`,
    `L ${x0 + w} ${y0 + h - r}`,
    `Q ${x0 + w} ${y0 + h}, ${x0 + w - r} ${y0 + h}`,
    `L ${x0 + r} ${y0 + h}`,
    `Q ${x0} ${y0 + h}, ${x0} ${y0 + h - r}`,
    `L ${x0} ${y0 + r}`,
    `Q ${x0} ${y0}, ${x0 + r} ${y0}`,
    "Z",
  ].join(" ");
}

/**
 * 在服务端生成带异形缺口与干扰轮廓的背景图 + 独立拼图块（不向客户端泄露 answerX）。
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

  const piecePx = Math.max(24, Math.round(pieceSize * width));
  const holeLeft = Math.min(width - piecePx, Math.max(0, Math.round(answerX * width)));
  const holeTop = Math.min(height - piecePx, Math.max(0, Math.round(pieceY * height)));
  const topTab: 1 | -1 = randomInt(0, 2) === 0 ? 1 : -1;
  const rightTab: 1 | -1 = randomInt(0, 2) === 0 ? 1 : -1;
  const pathD = buildJigsawPath(piecePx, topTab, rightTab);

  // 轻微随机亮度/饱和度扰动，防止基于已知底图库的像素差分爆破
  const brightness = round(randomBetween(0.92, 1.08), 3);
  const saturation = round(randomBetween(0.9, 1.12), 3);
  const baseBuffer = await sharp(filePath)
    .resize(width, height, { fit: "cover" })
    .modulate({ brightness, saturation })
    .toBuffer();

  // 用异形 SVG 蒙版裁剪出真正透明边缘的拼图块
  const maskSvg = Buffer.from(
    `<svg width="${piecePx}" height="${piecePx}" xmlns="http://www.w3.org/2000/svg">`
    + `<path d="${pathD}" fill="#ffffff"/>`
    + `</svg>`,
  );
  const borderSvg = Buffer.from(
    `<svg width="${piecePx}" height="${piecePx}" xmlns="http://www.w3.org/2000/svg">`
    + `<path d="${pathD}" fill="none" stroke="rgba(255,255,255,0.85)" stroke-width="1.6"/>`
    + `<path d="${pathD}" fill="none" stroke="rgba(232,180,100,0.65)" stroke-width="0.9"/>`
    + `</svg>`,
  );

  const rawCrop = await sharp(baseBuffer)
    .extract({ left: holeLeft, top: holeTop, width: piecePx, height: piecePx })
    .ensureAlpha()
    .toBuffer();

  const maskedPiece = await sharp(rawCrop)
    .composite([{ input: maskSvg, blend: "dest-in" }])
    .png()
    .toBuffer();

  const pieceBuffer = await sharp(maskedPiece)
    .composite([{ input: borderSvg, blend: "over" }])
    .png()
    .toBuffer();

  const holeOverlaySvg = Buffer.from(
    `<svg width="${piecePx}" height="${piecePx}" xmlns="http://www.w3.org/2000/svg">`
    + `<path d="${pathD}" fill="rgba(6,8,14,0.72)" stroke="rgba(255,255,255,0.52)" stroke-width="1.4"/>`
    + `</svg>`,
  );

  // 低透明度干扰轮廓（放在与真实缺口保持距离的位置，干扰自动化边缘检测，肉眼清晰可辨）
  const decoyXRatio = answerX > 0.65 ? randomBetween(0.24, 0.42) : randomBetween(0.72, 0.85);
  const decoyLeft = Math.min(width - piecePx, Math.max(0, Math.round(decoyXRatio * width)));
  const decoyTop = Math.min(height - piecePx, Math.max(0, holeTop + randomInt(-10, 11)));
  const decoySvg = Buffer.from(
    `<svg width="${piecePx}" height="${piecePx}" xmlns="http://www.w3.org/2000/svg">`
    + `<path d="${pathD}" fill="rgba(8,10,16,0.18)" stroke="rgba(255,255,255,0.14)" stroke-width="1"/>`
    + `</svg>`,
  );

  const composites: Array<{ input: Buffer; left: number; top: number }> = [];
  if (Math.abs(decoyLeft - holeLeft) > piecePx * 1.15) {
    composites.push({ input: decoySvg, left: decoyLeft, top: decoyTop });
  }
  composites.push({ input: holeOverlaySvg, left: holeLeft, top: holeTop });

  const bgWithHoleBuffer = await sharp(baseBuffer)
    .composite(composites)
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
  assertIpNotLocked(safeIp);

  // 每 IP 每分钟最多 12 个挑战，避免被刷 challenge 接口
  const { count } = await db
    .from("captcha_challenges")
    .select("id", { count: "exact", head: true })
    .eq("request_ip", safeIp)
    .gte("created_at", new Date(Date.now() - 60_000).toISOString());
  if ((count || 0) >= CAPTCHA_IP_CHALLENGE_LIMIT_PER_MIN) {
    throw new ApiError(429, "操作过于频繁，请稍后再试");
  }

  const width = 320;
  const height = 160;
  const scene = buildCaptchaScene();
  const pieceSize = round(randomBetween(0.15, 0.175), 3);
  const pieceY = round(randomBetween(0.22, 0.56));
  // 缺口留出拼图块可通过的横向范围（仅存服务端，不下发前端）
  const answerX = round(randomBetween(0.46, 0.80));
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
 * 轨迹是否像真人拖动（强制时间戳单调不减、合理耗时、速度非绝对匀速、终点对齐）。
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
  if (!Number.isFinite(duration) || duration < CAPTCHA_MIN_TRACE_MS || duration > CAPTCHA_MAX_TRACE_MS) {
    return false;
  }

  let maxJump = 0;
  let maxTraceX = Math.abs(firstX);
  const velocities: number[] = [];
  for (let index = 1; index < trace.length; index += 1) {
    const prevT = Number(trace[index - 1]?.t);
    const currT = Number(trace[index]?.t);
    const prevX = Number(trace[index - 1]?.x);
    const currX = Number(trace[index]?.x);
    if (!Number.isFinite(prevT) || !Number.isFinite(currT) || !Number.isFinite(prevX) || !Number.isFinite(currX)) {
      return false;
    }
    if (currT < prevT) return false;
    const dt = currT - prevT;
    const dx = currX - prevX;
    const jump = Math.abs(dx);
    if (jump > maxJump) maxJump = jump;
    const absX = Math.abs(currX);
    if (absX > maxTraceX) maxTraceX = absX;
    if (dt > 0) velocities.push(dx / dt);
  }

  const isPixelScale = maxTraceX > 1.5;
  const safeWidth = Math.max(1, canvasWidth);
  if (typeof submittedX === "number" && Number.isFinite(submittedX)) {
    const normalizedLastX = isPixelScale ? lastX / safeWidth : lastX;
    if (Math.abs(normalizedLastX - submittedX) > 0.08) return false;
  }

  const total = Math.abs(lastX - firstX);
  const minTotal = isPixelScale ? 0.04 * safeWidth : 0.04;
  if (total < minTotal) return false;
  if (maxJump / total > 0.55) return false;

  // 采样点足够多时，拦截绝对匀速的纯线性脚本轨迹
  if (velocities.length >= 10) {
    const mean = velocities.reduce((a, b) => a + b, 0) / velocities.length;
    const variance = velocities.reduce((acc, v) => acc + (v - mean) ** 2, 0) / velocities.length;
    const std = Math.sqrt(variance);
    if (Math.abs(mean) > 1e-6 && std / Math.abs(mean) < 0.025) {
      return false;
    }
  }
  return true;
}

/** 校验拼图答案，核查同 IP 绑定、防爆破冷却、原子更新状态并签发一次性 ticket。 */
export async function verifyCaptchaChallenge(
  challengeId: string,
  x: number,
  trace: CaptchaTracePoint[],
  ip?: string | null,
): Promise<{ ticket: string; expiresAt: string }> {
  const safeIp = (ip || "").trim() || "unknown";
  assertIpNotLocked(safeIp);

  const db = adminClient();
  const { data: challenge, error } = await db
    .from("captcha_challenges")
    .select("id, answer_x, attempts, solved, expires_at, ticket_expires_at, payload, request_ip")
    .eq("id", challengeId)
    .maybeSingle();
  if (error) throw new ApiError(503, "人机验证服务暂不可用，请稍后重试");
  if (!challenge) throw new ApiError(400, "验证已失效，请重新拖动");
  if (challenge.request_ip && safeIp !== "unknown" && challenge.request_ip !== safeIp) {
    recordIpFail(safeIp);
    throw new ApiError(403, "验证环境发生变化，请刷新重试");
  }
  if (challenge.solved) throw new ApiError(400, "该验证已使用，请刷新后重试");
  if (new Date(challenge.expires_at).getTime() < Date.now()) throw new ApiError(400, "验证已过期，请刷新后重试");
  if ((challenge.attempts || 0) >= CAPTCHA_MAX_ATTEMPTS) throw new ApiError(429, "失败次数过多，请刷新验证");

  const normalized = Number(x);
  const canvasWidth = Number((challenge.payload as { width?: number } | null)?.width) || 320;
  const distance = Math.abs(normalized - Number(challenge.answer_x));
  const plausible = isPlausibleTrace(trace, normalized, canvasWidth);
  if (!Number.isFinite(normalized) || distance > CAPTCHA_TOLERANCE || !plausible) {
    recordIpFail(safeIp);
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
    throw new ApiError(400, plausible ? "没有对准缺口，请重试" : "滑动速度异常，请重新拖动");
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
