import { NextRequest } from "next/server";
import { context, respond, ApiError } from "@/lib/server/api";
import { adminClient } from "@/lib/server/admin-client";
import { bjDateString } from "@/lib/growth";
import {
  BLIND_BOX_BY_ID,
  BLIND_BOX_SERIES,
  computeCollectorTier,
  getDailyLuckyBonus,
  getTimeOfDayEgg,
  getWeekendFeaturedSeries,
} from "@/lib/arcade-catalog";
import {
  bjHourNow,
  buildSeriesProgress,
  emptyArcadeProfile,
  loadAndSyncArcadeProfile,
  nextArcadeUpdatedAt,
} from "@/lib/arcade-server";

export const dynamic = "force-dynamic";
export const revalidate = 0;

export async function GET(req: NextRequest) {
  return respond(async () => {
    const { user } = await context(req, false);
    const today = bjDateString();
    const timeEgg = getTimeOfDayEgg(bjHourNow());

    if (!user) {
      const guest = emptyArcadeProfile("guest");
      return {
        signedIn: false,
        migrationReady: true,
        today,
        freeAvailable: true,
        todayFlips: 0,
        earnedToday: 0,
        profile: guest,
        seriesProgress: buildSeriesProgress(guest),
        collectorTier: computeCollectorTier(0),
        lucky: { ...getDailyLuckyBonus(today), claimed: false },
        weekend: getWeekendFeaturedSeries(today),
        inboxUnread: 0,
        timeEgg,
        unreadBadgeCount: 1,
      };
    }

    const synced = await loadAndSyncArcadeProfile(user.id);
    const freeAvailable = synced.profile.last_free_date !== today;
    const claimableSeries = synced.seriesProgress.filter((s) => s.completed && !s.claimed).length;
    const canRedeemFragment = synced.profile.fragments >= 3 ? 1 : 0;
    const admin = adminClient();
    const { count: inboxUnread } = await admin
      .from("arcade_inbox")
      .select("id", { count: "exact", head: true })
      .eq("user_id", user.id)
      .eq("is_read", false);

    return {
      signedIn: true,
      migrationReady: synced.migrationReady,
      today,
      freeAvailable,
      todayFlips: synced.todayFlips,
      earnedToday: synced.earnedToday,
      profile: synced.profile,
      seriesProgress: synced.seriesProgress,
      collectorTier: synced.collectorTier,
      lucky: { ...getDailyLuckyBonus(today), claimed: synced.profile.lucky_bonus_date === today },
      weekend: getWeekendFeaturedSeries(today),
      inboxUnread: Number(inboxUnread || 0),
      timeEgg,
      unreadBadgeCount:
        (freeAvailable ? 1 : 0) +
        (synced.profile.bonus_tickets > 0 ? 1 : 0) +
        claimableSeries +
        canRedeemFragment +
        Number(inboxUnread || 0),
    };
  });
}

export async function PATCH(req: NextRequest) {
  return respond(async () => {
    const { user } = await context(req, true);
    if (!user) throw new ApiError(401, "请先登录");
    const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;
    const action = String(body.action || "");
    const synced = await loadAndSyncArcadeProfile(user.id);
    if (!synced.migrationReady) {
      throw new ApiError(503, "云端存档正在初始化，请稍后再试");
    }

    const admin = adminClient();
    const p = synced.profile;
    const expectedUpdatedAt = p.updated_at;
    const nowIso = nextArcadeUpdatedAt(expectedUpdatedAt);

    if (action === "wishlist") {
      const rawId = body.itemId ? String(body.itemId) : null;
      if (rawId && !BLIND_BOX_BY_ID.has(rawId)) throw new ApiError(400, "无效的盲盒款式");
      let upd = admin
        .from("arcade_profiles")
        .update({ wishlist_id: rawId, updated_at: nowIso })
        .eq("user_id", user.id);
      if (expectedUpdatedAt) upd = upd.eq("updated_at", expectedUpdatedAt);
      const { data: updatedRow, error: updErr } = await upd.select("updated_at").maybeSingle();
      if (updErr) throw new ApiError(500, "更新心愿失败，请重试");
      if (!updatedRow) throw new ApiError(409, "操作过于频繁，请刷新后重试");
      p.wishlist_id = rawId;
      p.updated_at = updatedRow.updated_at ? String(updatedRow.updated_at) : nowIso;
      return { profile: p, seriesProgress: buildSeriesProgress(p), notice: rawId ? "已设为心愿，抽中概率翻倍" : "已取消心愿" };
    }

    if (action === "showcase") {
      const skin = body.skin === "wood" || body.skin === "candy" ? body.skin : body.skin === "velvet" ? "velvet" : p.showcase_skin;
      const items = Array.isArray(body.items)
        ? body.items
            .map((e) => {
              if (!e || typeof e !== "object") return null;
              const rec = e as { kind?: unknown; id?: unknown };
              const kind = rec.kind === "box" ? "box" : "badge";
              const id = String(rec.id || "").trim();
              if (!id) return null;
              if (kind === "box" && !p.owned_ids.includes(id)) return null;
              return { kind, id };
            })
            .filter((x): x is { kind: "badge" | "box"; id: string } => Boolean(x))
            .slice(0, 6)
        : p.showcase_items;
      let upd = admin
        .from("arcade_profiles")
        .update({ showcase_items: items, showcase_skin: skin, updated_at: nowIso })
        .eq("user_id", user.id);
      if (expectedUpdatedAt) upd = upd.eq("updated_at", expectedUpdatedAt);
      const { data: updatedRow, error: updErr } = await upd.select("updated_at").maybeSingle();
      if (updErr) throw new ApiError(500, "同步展台失败，请重试");
      if (!updatedRow) throw new ApiError(409, "操作过于频繁，请刷新后重试");
      p.showcase_items = items;
      p.showcase_skin = skin;
      p.updated_at = updatedRow.updated_at ? String(updatedRow.updated_at) : nowIso;
      return { profile: p, seriesProgress: buildSeriesProgress(p), notice: "展台已同步到云端" };
    }

    if (action === "redeem_fragment") {
      const itemId = String(body.itemId || "");
      const target = BLIND_BOX_BY_ID.get(itemId);
      if (!target) throw new ApiError(400, "无效的盲盒款式");
      if (p.fragments < 3) throw new ApiError(400, "糖果碎片不足 3 枚");
      if (p.owned_ids.includes(itemId)) throw new ApiError(400, "你已经拥有这一款啦");
      p.fragments -= 3;
      p.owned_ids = [...p.owned_ids, itemId];
      let upd = admin
        .from("arcade_profiles")
        .update({ fragments: p.fragments, owned_ids: p.owned_ids, updated_at: nowIso })
        .eq("user_id", user.id);
      if (expectedUpdatedAt) upd = upd.eq("updated_at", expectedUpdatedAt);
      const { data: updatedRow, error: updErr } = await upd.select("updated_at").maybeSingle();
      if (updErr) throw new ApiError(500, "兑换失败，请重试");
      if (!updatedRow) throw new ApiError(409, "操作过于频繁，请刷新后重试");
      p.updated_at = updatedRow.updated_at ? String(updatedRow.updated_at) : nowIso;
      return { profile: p, seriesProgress: buildSeriesProgress(p), redeemed: target, notice: `已用 3 枚碎片兑换「${target.name}」` };
    }

    if (action === "claim_series") {
      const seriesId = String(body.seriesId || "");
      if (!BLIND_BOX_SERIES.some((s) => s.id === seriesId)) throw new ApiError(400, "无效的系列");
      const progress = buildSeriesProgress(p).find((s) => s.id === seriesId);
      if (!progress || !progress.completed) throw new ApiError(400, "集齐整套 8 款后即可领奖");
      if (progress.claimed) throw new ApiError(400, "这套奖励已经领取过啦");
      p.claimed_series = [...p.claimed_series, seriesId];
      p.bonus_tickets += 2;
      let upd = admin
        .from("arcade_profiles")
        .update({ claimed_series: p.claimed_series, bonus_tickets: p.bonus_tickets, updated_at: nowIso })
        .eq("user_id", user.id);
      if (expectedUpdatedAt) upd = upd.eq("updated_at", expectedUpdatedAt);
      const { data: updatedRow, error: updErr } = await upd.select("updated_at").maybeSingle();
      if (updErr) throw new ApiError(500, "领奖失败，请重试");
      if (!updatedRow) throw new ApiError(409, "操作过于频繁，请刷新后重试");
      p.updated_at = updatedRow.updated_at ? String(updatedRow.updated_at) : nowIso;
      return { profile: p, seriesProgress: buildSeriesProgress(p), notice: `端盒达成！解锁「${progress.rewardLabel}」并送 2 张扭蛋券` };
    }

    if (action === "sync_local") {
      // 禁止客户端任意注入 ownedIds；仅允许返回当前服务端存档。
      const localOwned = Array.isArray(body.ownedIds) ? body.ownedIds : [];
      if (localOwned.length > 0) {
        throw new ApiError(403, "请通过游戏内抽取获取藏品");
      }
      return { profile: p, seriesProgress: buildSeriesProgress(p) };
    }

    throw new ApiError(400, "不支持的操作");
  });
}
