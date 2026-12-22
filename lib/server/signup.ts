import { adminClient } from "./admin-client";
import { ApiError, dbError } from "./api";
import { hashAccessCode, normalizeAccessCode } from "@/lib/access-codes";
import { grantNewbieProOnSignup } from "@/lib/server/welfare";

/**
 * 注册共用逻辑：邀请码校验、每 IP 注册名额、建号与手机号绑定。
 * 网页/安卓的邮箱+密码注册、以及邮箱验证码自动建号都走这里，
 * 保证两边的规则（邀请码、IP 限额、回滚）完全一致。
 */

const DUPLICATE = /already|registered|exists|duplicate/i;

/** 每小时同一 IP 最多成功注册的账号数。 */
export const SIGNUP_LIMIT_PER_IP = 2;
const SIGNUP_WINDOW_MINUTES = 60;

export async function claimSignupSlot(ip: string): Promise<number | null> {
  const db = adminClient();
  const { data, error } = await db.rpc("claim_signup_slot", {
    p_ip: ip,
    p_limit: SIGNUP_LIMIT_PER_IP,
    p_window_minutes: SIGNUP_WINDOW_MINUTES,
  });
  if (error) throw new ApiError(503, "注册服务暂不可用，请稍后重试");
  // PostgREST 可能把 bigint 序列化成字符串，两种都接受。
  const value = typeof data === "number" ? data : typeof data === "string" ? Number(data) : NaN;
  return Number.isFinite(value) ? value : null;
}

export async function releaseSignupSlot(slot: number | null) {
  if (slot == null) return;
  await adminClient().from("signup_ip_slots").delete().eq("id", slot);
}

export function signupLimitMessage() {
  return `当前网络注册次数已达上限（每 IP ${SIGNUP_LIMIT_PER_IP} 个/小时），请稍后再试或更换网络。`;
}

/** 校验并返回邀请码哈希；未填写返回 null，格式/有效性错误直接抛出可读的 ApiError。 */
export async function validateInviteCode(raw: unknown): Promise<string | null> {
  if (raw === undefined || raw === null || String(raw).trim() === "") return null;
  const inviteCode = normalizeAccessCode(String(raw));
  if (!inviteCode) throw new ApiError(400, "邀请码格式不正确，请重新完整复制（形如 HEIKA-XXXX-XXXX-XXXX）");
  const inviteCodeHash = hashAccessCode(inviteCode);
  const admin = adminClient();
  const found = await admin.from("access_codes").select("id,batch_id,status").eq("code_hash", inviteCodeHash).maybeSingle();
  dbError(found.error);
  if (!found.data) throw new ApiError(400, "没有找到这个邀请码，请确认复制完整、没有多余字符");
  const batch = await admin.from("access_code_batches").select("code_kind,active,expires_at").eq("id", found.data.batch_id).maybeSingle();
  dbError(batch.error);
  if (found.data.status === "redeemed") throw new ApiError(409, "这个邀请码已经被使用过了");
  if (found.data.status !== "unused") throw new ApiError(409, "这个邀请码已被停用");
  if (batch.data?.code_kind === "certification") throw new ApiError(400, "这是认证码，不能用于注册。请先注册，再到「设置 → 兑换认证码」使用");
  if (batch.data?.code_kind !== "invitation") throw new ApiError(400, "这个码不是入驻邀请码");
  if (!batch.data.active) throw new ApiError(409, "这个批次已停用，请联系管理员");
  if (batch.data.expires_at && Date.parse(batch.data.expires_at) <= Date.now()) throw new ApiError(409, "这个邀请码已过期");
  return inviteCodeHash;
}

export async function createAccount({
  email,
  password,
  nickname,
  phone,
  inviteCodeHash,
  slot,
}: {
  email: string;
  password: string;
  nickname: string;
  phone?: string | null;
  inviteCodeHash?: string | null;
  slot?: number | null;
}): Promise<{ uid: string; invitation: unknown; newbiePro: { granted: boolean; days: number; until: string | null } }> {
  const db = adminClient();
  const { data, error } = await db.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
    user_metadata: { display_name: nickname },
  });
  if (error) {
    await releaseSignupSlot(slot ?? null);
    if (DUPLICATE.test(error.message)) throw new ApiError(409, "该邮箱已注册，请直接登录");
    throw new ApiError(400, error.message || "注册失败，请稍后重试");
  }
  const uid = data.user?.id;
  if (!uid) {
    await releaseSignupSlot(slot ?? null);
    throw new ApiError(500, "注册失败，请稍后重试");
  }

  // 触发器可能已经建好资料行，这里只补昵称，失败不影响建号结果。
  await db.from("profiles").update({ nickname }).eq("id", uid);

  if (phone) {
    const phoneSaved = await db.from("account_phones").insert({ user_id: uid, phone });
    if (phoneSaved.error) {
      await db.auth.admin.deleteUser(uid);
      await releaseSignupSlot(slot ?? null);
      if (phoneSaved.error.code === "23505") throw new ApiError(409, "该手机号已被其他账号绑定");
      throw new ApiError(503, "手机号保存失败，请稍后重试");
    }
  }

  if (slot != null) await db.from("signup_ip_slots").update({ email }).eq("id", slot);

  let invitation: unknown = null;
  if (inviteCodeHash) {
    const redeemed = await db.rpc("redeem_access_code", { p_code_hash: inviteCodeHash, p_user_id: uid, p_signup: true });
    if (redeemed.error || !redeemed.data) {
      if (phone) await db.from("account_phones").delete().eq("user_id", uid);
      await db.auth.admin.deleteUser(uid);
      await releaseSignupSlot(slot ?? null);
      const reason = redeemed.error?.message || "入驻邀请码兑换失败";
      if (/unavailable|already has|only be used|must be redeemed/i.test(reason)) throw new ApiError(409, "入驻邀请码刚刚失效，请更换邀请码后重试");
      throw new ApiError(503, "邀请码奖励暂不可用，请稍后重试");
    }
    invitation = redeemed.data;
  }

  // 新人注册自动赠送 Pro 会员（天数与开关由后台「福利中心配置」控制，幂等防重）
  const newbiePro = await grantNewbieProOnSignup(uid);

  return { uid, invitation, newbiePro };
}
