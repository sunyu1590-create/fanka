import { NextRequest } from "next/server";
import { adminClient } from "@/lib/server/admin-client";
import { ApiError, context, jsonBody, respond } from "@/lib/server/api";
import { maskPhone, normalizePhone } from "@/lib/server/phone";

/** 查看当前账号绑定的手机号（脱敏）。 */
export async function GET(req: NextRequest) {
  return respond(async () => {
    const { user } = await context(req, true);
    const db = adminClient();
    const row = await db.from("account_phones").select("phone").eq("user_id", user!.id).maybeSingle();
    if (row.error) throw new ApiError(503, "手机号信息暂不可用");
    const phone = (row.data?.phone as string | undefined) || null;
    return { phone, masked: phone ? maskPhone(phone) : null };
  });
}

/** 绑定或更换当前账号的手机号（只作为登录账号，不发短信）。 */
export async function POST(req: NextRequest) {
  return respond(async () => {
    const { user } = await context(req, true);
    const body = await jsonBody(req);
    const phone = normalizePhone(body.phone);
    const db = adminClient();
    const taken = await db.from("account_phones").select("user_id").eq("phone", phone).maybeSingle();
    if (taken.error) throw new ApiError(503, "手机号服务暂不可用");
    if (taken.data && taken.data.user_id !== user!.id) throw new ApiError(409, "该手机号已被其他账号绑定");
    const saved = await db
      .from("account_phones")
      .upsert({ user_id: user!.id, phone, updated_at: new Date().toISOString() }, { onConflict: "user_id" });
    if (saved.error) throw new ApiError(503, "手机号保存失败，请稍后重试");
    return { phone, masked: maskPhone(phone) };
  });
}
