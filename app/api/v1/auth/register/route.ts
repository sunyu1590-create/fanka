import { NextRequest } from "next/server";
import { adminClient } from "@/lib/server/admin-client";
import { ApiError, guardAccess, jsonBody, respond, textField } from "@/lib/server/api";
import { clientIp } from "@/lib/server/client-ip";
import { requireFeature } from "@/lib/server/feature-flags";
import { consumeEmailCode, isValidEmail, normalizeEmail, restoreEmailCode } from "@/lib/server/email-codes";
import { tryNormalizePhone } from "@/lib/server/phone";
import { claimSignupSlot, createAccount, releaseSignupSlot, signupLimitMessage, validateInviteCode } from "@/lib/server/signup";

/**
 * 注册入口（网页与原生客户端共用）。
 *
 * 现在必须绑定手机号并用邮箱验证码确认邮箱归属：
 * 手机号只作为登录账号（不发短信），邮箱验证码由本站验证码服务发送。
 * 邀请码、每 IP 每小时 2 个账号的限额与之前保持一致。
 */
export async function POST(req: NextRequest) {
  return respond(async () => {
    await guardAccess(req, "auth");
    await requireFeature("register");
    const body = await jsonBody(req);
    const email = normalizeEmail(body.email);
    if (!isValidEmail(email)) throw new ApiError(400, "邮箱格式不正确");
    const password = textField(body.password, "密码", 8, 128);
    // 手机号与昵称后置：注册时都可以不填，昵称默认取邮箱前缀，手机号可之后在设置里补绑。
    const rawPhone = typeof body.phone === "string" ? body.phone.trim() : "";
    const phone = rawPhone ? tryNormalizePhone(rawPhone) : null;
    if (rawPhone && !phone) throw new ApiError(400, "手机号格式不正确，请输入 11 位中国大陆手机号");
    const rawNickname = typeof body.nickname === "string" ? body.nickname.trim() : "";
    const nickname = rawNickname ? textField(rawNickname, "昵称", 1, 24) : email.split("@")[0].slice(0, 24);
    // 分步注册：第 2 步已校验验证码并签发票据，第 3 步凭票据建号。
    const ticket = String(body.ticket ?? "").trim();
    const code = String(body.code ?? "").trim();

    const db = adminClient();

    if (ticket) {
      const { data: ticketRow, error: ticketError } = await db
        .from("signup_tickets")
        .select("id, email, used, expires_at")
        .eq("ticket", ticket)
        .maybeSingle();
      if (ticketError) throw new ApiError(503, "注册服务暂不可用，请稍后重试");
      if (!ticketRow) throw new ApiError(400, "验证票据无效，请重新验证邮箱");
      if (ticketRow.used) throw new ApiError(400, "验证票据已使用，请重新验证邮箱");
      if (new Date(ticketRow.expires_at).getTime() < Date.now()) throw new ApiError(400, "验证票据已过期，请重新验证邮箱");
      if (normalizeEmail(ticketRow.email) !== email) throw new ApiError(400, "验证票据与邮箱不匹配");
    } else {
      if (!/^\d{6}$/.test(code)) throw new ApiError(400, "请先完成邮箱验证码校验");
    }

    if (phone) {
      const phoneTaken = await db.from("account_phones").select("user_id").eq("phone", phone).maybeSingle();
      if (phoneTaken.error) throw new ApiError(503, "注册服务暂不可用，请稍后重试");
      if (phoneTaken.data) throw new ApiError(409, "该手机号已被其他账号绑定，请更换手机号或直接登录");
    }

    const inviteCodeHash = await validateInviteCode(body.inviteCode);

    const ip = clientIp(req) || "unknown";
    const slot = await claimSignupSlot(ip);
    if (slot == null) throw new ApiError(429, signupLimitMessage());

    let codeId: string | null = null;
    let claimedTicket: string | null = null;
    try {
      if (ticket) {
        const rpcRes = await db.rpc("claim_signup_ticket", { p_ticket: ticket });
        if (!rpcRes.error) {
          const rawClaim = rpcRes.data;
          const okClaim = Array.isArray(rawClaim) ? rawClaim.length > 0 : Boolean(rawClaim);
          if (!okClaim) throw new ApiError(400, "验证票据无效、已过期或已使用，请重新验证邮箱");
          const claimObj = Array.isArray(rawClaim) ? rawClaim[0] : rawClaim;
          if (claimObj && typeof claimObj === "object" && "email" in (claimObj as Record<string, unknown>)) {
            if (normalizeEmail((claimObj as Record<string, unknown>).email) !== email) {
              await db.from("signup_tickets").update({ used: false }).eq("ticket", ticket);
              throw new ApiError(400, "验证票据与邮箱不匹配");
            }
          }
          claimedTicket = ticket;
        } else {
          // 本地开发缺少 RPC 迁移时的原子条件更新回退
          const { data: claimedRow, error: claimErr } = await db
            .from("signup_tickets")
            .update({ used: true })
            .eq("ticket", ticket)
            .eq("used", false)
            .gt("expires_at", new Date().toISOString())
            .select("ticket")
            .maybeSingle();
          if (claimErr) throw new ApiError(503, "注册服务暂不可用，请稍后重试");
          if (!claimedRow) throw new ApiError(400, "验证票据无效、已过期或已使用，请重新验证邮箱");
          claimedTicket = String(claimedRow.ticket);
        }
      } else {
        codeId = await consumeEmailCode({ email, purpose: "signup", code });
      }
      const { uid, invitation } = await createAccount({ email, password, nickname, phone, inviteCodeHash, slot });
      return { uid, email, invitation };
    } catch (error) {
      await releaseSignupSlot(slot);
      // 验证码本身有效、只是后续步骤失败（手机号/邀请码冲突等）：恢复验证码，避免用户被迫重新收信
      if (codeId) await restoreEmailCode(codeId);
      if (claimedTicket) {
        try {
          await db.from("signup_tickets").update({ used: false }).eq("ticket", claimedTicket);
        } catch {
          // 恢复失败不影响主错误返回
        }
      }
      throw error;
    }
  });
}
