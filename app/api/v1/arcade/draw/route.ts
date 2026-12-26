import { NextRequest } from "next/server";
import { context, ApiError, respond } from "@/lib/server/api";
import { adminClient } from "@/lib/server/admin-client";
import { bjDateString } from "@/lib/growth";
import { drawWeightedBlindBox, type BlindBoxItem } from "@/lib/arcade-catalog";
import { buildSeriesProgress, loadAndSyncArcadeProfile } from "@/lib/arcade-server";

export const dynamic = "force-dynamic";
export const revalidate = 0;

export async function POST(req: NextRequest) {
  return respond(async () => {
    const { user } = await context(req, true);
    if (!user) throw new ApiError(401, "请先登录");
    const body = (await req.json().catch(() => ({}))) as { count?: number };
    const count = body.count === 10 ? 10 : 1;
    const today = bjDateString();

    const synced = await loadAndSyncArcadeProfile(user.id);
    if (!synced.migrationReady) {
      throw new ApiError(503, "云端存档正在初始化，请稍后再试");
    }

    const p = synced.profile;
    const freeAvailable = p.last_free_date !== today;
    const totalAvailable = (freeAvailable ? 1 : 0) + p.bonus_tickets;
    if (totalAvailable < count) {
      throw new ApiError(
        400,
        count === 10
          ? `扭蛋券不足十连（当前可用 ${totalAvailable} 张），去翻卡每 3 张送 1 张`
          : "今日免费次数已用完，去主站翻 3 张卡即可领 1 张扭蛋券",
      );
    }

    let remaining = count;
    if (freeAvailable && remaining > 0) {
      p.last_free_date = today;
      remaining -= 1;
    }
    p.bonus_tickets = Math.max(0, p.bonus_tickets - remaining);

    const ownedSet = new Set(p.owned_ids);
    const dups = { ...p.duplicate_counts };
    const buffs = { ...p.active_buffs };
    const luckyBoost = buffs.luckyBoostDate === today || Boolean(buffs.wishlistAuraUnlocked);

    const results: Array<{ item: BlindBoxItem; isNew: boolean; shardGained: boolean }> = [];
    let shardsGained = 0;

    for (let i = 0; i < count; i += 1) {
      const picked = drawWeightedBlindBox({
        ownedIds: [...ownedSet],
        wishlistId: p.wishlist_id,
        luckyBoost,
      });
      const isNew = !ownedSet.has(picked.id);
      if (isNew) {
        ownedSet.add(picked.id);
      } else {
        dups[picked.id] = (dups[picked.id] || 0) + 1;
        p.fragments += 1;
        shardsGained += 1;
      }
      if (picked.buff) {
        if (picked.buff.type === "lucky_flip") buffs.luckyBoostDate = today;
        if (picked.buff.type === "oracle_reroll") buffs.oracleRerollDate = today;
        if (picked.buff.type === "poster_gold_ink") buffs.goldFontUnlocked = true;
        if (picked.buff.type === "wishlist_aura") buffs.wishlistAuraUnlocked = true;
      }
      results.push({ item: picked, isNew, shardGained: !isNew });
    }

    p.owned_ids = [...ownedSet];
    p.duplicate_counts = dups;
    p.active_buffs = buffs;
    p.draw_count += count;

    const admin = adminClient();
    await admin
      .from("arcade_profiles")
      .update({
        owned_ids: p.owned_ids,
        duplicate_counts: p.duplicate_counts,
        fragments: p.fragments,
        bonus_tickets: p.bonus_tickets,
        last_free_date: p.last_free_date,
        active_buffs: p.active_buffs,
        draw_count: p.draw_count,
        updated_at: new Date().toISOString(),
      })
      .eq("user_id", user.id);

    return {
      results,
      shardsGained,
      freeAvailable: p.last_free_date !== today,
      profile: p,
      seriesProgress: buildSeriesProgress(p),
    };
  });
}
