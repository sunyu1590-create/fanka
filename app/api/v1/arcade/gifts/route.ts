import { NextRequest } from "next/server";
import { context, ApiError, respond } from "@/lib/server/api";
import { adminClient } from "@/lib/server/admin-client";
import { BLIND_BOX_BY_ID } from "@/lib/arcade-catalog";
import {
  buildSeriesProgress,
  isMissingArcadeTable,
  loadAndSyncArcadeProfile,
  makeExchangeCode,
  pushInboxItem,
} from "@/lib/arcade-server";

export const dynamic = "force-dynamic";
export const revalidate = 0;

export async function GET(req: NextRequest) {
  return respond(async () => {
    const { user } = await context(req, false);
    if (!user) return { signedIn: false, sent: [], claimed: [] };
    const admin = adminClient();
    const [sentRes, claimedRes] = await Promise.all([
      admin
        .from("arcade_gift_codes")
        .select("code,item_id,note,claimed_by,claimed_at,expires_at,created_at")
        .eq("sender_id", user.id)
        .order("created_at", { ascending: false })
        .limit(20),
      admin
        .from("arcade_gift_codes")
        .select("code,item_id,note,claimed_at")
        .eq("claimed_by", user.id)
        .order("claimed_at", { ascending: false })
        .limit(20),
    ]);
    if (sentRes.error && isMissingArcadeTable(sentRes.error)) {
      return { signedIn: true, sent: [], claimed: [], migrationReady: false };
    }
    return {
      signedIn: true,
      migrationReady: true,
      sent: (sentRes.data || []).map((r) => ({
        ...r,
        item: BLIND_BOX_BY_ID.get(String(r.item_id)) || null,
      })),
      claimed: (claimedRes.data || []).map((r) => ({
        ...r,
        item: BLIND_BOX_BY_ID.get(String(r.item_id)) || null,
      })),
    };
  });
}

export async function POST(req: NextRequest) {
  return respond(async () => {
    const { user } = await context(req, true);
    if (!user) throw new ApiError(401, "请先登录");
    const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;
    const action = String(body.action || "");
    const synced = await loadAndSyncArcadeProfile(user.id);
    if (!synced.migrationReady) throw new ApiError(503, "交换码功能初始化中，请稍后再试");
    const admin = adminClient();
    const p = synced.profile;

    if (action === "create") {
      const itemId = String(body.itemId || "");
      const note = String(body.note || "").trim().slice(0, 30);
      const count = p.duplicate_counts[itemId] || 0;
      if (!BLIND_BOX_BY_ID.has(itemId) || count < 1) {
        throw new ApiError(400, "只能赠送抽到重复的盲盒款式");
      }
      let code = makeExchangeCode();
      for (let i = 0; i < 4; i += 1) {
        const exists = await admin.from("arcade_gift_codes").select("code").eq("code", code).maybeSingle();
        if (!exists.data) break;
        code = makeExchangeCode();
      }
      const nextDups = { ...p.duplicate_counts };
      nextDups[itemId] = count - 1;
      if (nextDups[itemId] <= 0) delete nextDups[itemId];

      const ins = await admin.from("arcade_gift_codes").insert({
        code,
        sender_id: user.id,
        item_id: itemId,
        note,
      });
      if (ins.error) throw new ApiError(500, "生成交换码失败，请重试");
      await admin
        .from("arcade_profiles")
        .update({ duplicate_counts: nextDups, updated_at: new Date().toISOString() })
        .eq("user_id", user.id);

      p.duplicate_counts = nextDups;
      return {
        code,
        item: BLIND_BOX_BY_ID.get(itemId),
        profile: p,
        seriesProgress: buildSeriesProgress(p),
        notice: `已生成 6 位交换码 ${code}`,
      };
    }

    if (action === "redeem") {
      const code = String(body.code || "").trim().toUpperCase().replace(/[^A-Z0-9]/g, "");
      if (code.length !== 6) throw new ApiError(400, "请输入正确的 6 位交换码");
      const { data: row, error } = await admin
        .from("arcade_gift_codes")
        .select("*")
        .eq("code", code)
        .maybeSingle();
      if (error || !row) throw new ApiError(404, "没找到这个交换码");
      if (row.claimed_by) throw new ApiError(400, "这个交换码已经被领走啦");
      if (String(row.sender_id) === user.id) throw new ApiError(400, "不能领取自己生成的交换码");
      if (new Date(String(row.expires_at)).getTime() < Date.now()) {
        throw new ApiError(400, "这个交换码已经过期了");
      }

      const itemId = String(row.item_id);
      const item = BLIND_BOX_BY_ID.get(itemId);
      if (!item) throw new ApiError(400, "礼物款式无效");

      const claimRes = await admin
        .from("arcade_gift_codes")
        .update({ claimed_by: user.id, claimed_at: new Date().toISOString() })
        .eq("code", code)
        .is("claimed_by", null)
        .select("code")
        .maybeSingle();
      if (!claimRes.data) throw new ApiError(400, "慢了一步，已被领取");

      const isNew = !p.owned_ids.includes(itemId);
      if (isNew) {
        p.owned_ids = [...p.owned_ids, itemId];
      } else {
        p.duplicate_counts = { ...p.duplicate_counts, [itemId]: (p.duplicate_counts[itemId] || 0) + 1 };
        p.fragments += 1;
      }
      await admin
        .from("arcade_profiles")
        .update({
          owned_ids: p.owned_ids,
          duplicate_counts: p.duplicate_counts,
          fragments: p.fragments,
          updated_at: new Date().toISOString(),
        })
        .eq("user_id", user.id);

      await pushInboxItem({
        userId: String(row.sender_id),
        kind: "gift_claimed",
        title: `你送出的「${item.name}」已被领取`,
        body: `交换码 ${code} 已成功送达好友手中。`,
        iconPath: item.image,
        href: "/explore/gacha",
      });

      return {
        item,
        isNew,
        note: String(row.note || ""),
        profile: p,
        seriesProgress: buildSeriesProgress(p),
        notice: isNew ? `收到朋友送的「${item.name}」！` : `收到「${item.name}」，已转为 1 枚糖果碎片`,
      };
    }

    throw new ApiError(400, "不支持的操作");
  });
}
