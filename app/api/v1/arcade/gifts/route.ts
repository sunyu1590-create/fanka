import { NextRequest } from "next/server";
import { context, ApiError, respond } from "@/lib/server/api";
import { adminClient } from "@/lib/server/admin-client";
import { BLIND_BOX_BY_ID } from "@/lib/arcade-catalog";
import {
  buildSeriesProgress,
  isMissingArcadeTable,
  loadAndSyncArcadeProfile,
  makeExchangeCode,
  nextArcadeUpdatedAt,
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
      const prevDups = { ...p.duplicate_counts };
      const nextDups = { ...p.duplicate_counts };
      nextDups[itemId] = count - 1;
      if (nextDups[itemId] <= 0) delete nextDups[itemId];

      const expectedUpdatedAt = p.updated_at;
      const nextIso = nextArcadeUpdatedAt(expectedUpdatedAt);
      let deduct = admin
        .from("arcade_profiles")
        .update({ duplicate_counts: nextDups, updated_at: nextIso })
        .eq("user_id", user.id);
      if (expectedUpdatedAt) deduct = deduct.eq("updated_at", expectedUpdatedAt);
      const { data: deductedRow, error: deductErr } = await deduct.select("updated_at").maybeSingle();
      if (deductErr) throw new ApiError(500, "生成交换码失败，请重试");
      if (!deductedRow) throw new ApiError(409, "操作过于频繁，请刷新后重试");

      const ins = await admin.from("arcade_gift_codes").insert({
        code,
        sender_id: user.id,
        item_id: itemId,
        note,
      });
      if (ins.error) {
        const rollbackIso = nextArcadeUpdatedAt(deductedRow.updated_at ? String(deductedRow.updated_at) : nextIso);
        await admin
          .from("arcade_profiles")
          .update({ duplicate_counts: prevDups, updated_at: rollbackIso })
          .eq("user_id", user.id)
          .eq("updated_at", deductedRow.updated_at ? String(deductedRow.updated_at) : nextIso);
        throw new ApiError(500, "生成交换码失败，请重试");
      }

      p.duplicate_counts = nextDups;
      p.updated_at = deductedRow.updated_at ? String(deductedRow.updated_at) : nextIso;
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

      let targetProfile = p;
      let isNew = false;
      let applied = false;
      for (let attempt = 0; attempt < 3; attempt += 1) {
        const expectedUpdatedAt = targetProfile.updated_at;
        const nextIso = nextArcadeUpdatedAt(expectedUpdatedAt);
        isNew = !targetProfile.owned_ids.includes(itemId);
        const nextOwned = isNew ? [...targetProfile.owned_ids, itemId] : targetProfile.owned_ids;
        const nextDups = isNew
          ? targetProfile.duplicate_counts
          : { ...targetProfile.duplicate_counts, [itemId]: (targetProfile.duplicate_counts[itemId] || 0) + 1 };
        const nextFragments = isNew ? targetProfile.fragments : targetProfile.fragments + 1;
        let upd = admin
          .from("arcade_profiles")
          .update({
            owned_ids: nextOwned,
            duplicate_counts: nextDups,
            fragments: nextFragments,
            updated_at: nextIso,
          })
          .eq("user_id", user.id);
        if (expectedUpdatedAt) upd = upd.eq("updated_at", expectedUpdatedAt);
        const { data: updatedRow, error: updErr } = await upd.select("updated_at").maybeSingle();
        if (!updErr && updatedRow) {
          targetProfile.owned_ids = nextOwned;
          targetProfile.duplicate_counts = nextDups;
          targetProfile.fragments = nextFragments;
          targetProfile.updated_at = updatedRow.updated_at ? String(updatedRow.updated_at) : nextIso;
          applied = true;
          break;
        }
        const refreshed = await loadAndSyncArcadeProfile(user.id);
        targetProfile = refreshed.profile;
      }
      if (!applied) {
        await admin
          .from("arcade_gift_codes")
          .update({ claimed_by: null, claimed_at: null })
          .eq("code", code)
          .eq("claimed_by", user.id);
        throw new ApiError(409, "操作过于频繁，请刷新后重试");
      }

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
        profile: targetProfile,
        seriesProgress: buildSeriesProgress(targetProfile),
        notice: isNew ? `收到朋友送的「${item.name}」！` : `收到「${item.name}」，已转为 1 枚糖果碎片`,
      };
    }

    throw new ApiError(400, "不支持的操作");
  });
}
