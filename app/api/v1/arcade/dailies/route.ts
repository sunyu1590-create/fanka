import { NextRequest } from "next/server";
import { context, ApiError, respond } from "@/lib/server/api";
import { adminClient } from "@/lib/server/admin-client";
import { bjDateString } from "@/lib/growth";
import {
  BLIND_BOX_BY_ID,
  BLIND_BOX_CATALOG,
  CHECKIN_MILESTONES,
  getDailyLuckyBonus,
  getThreeStarMilestones,
  getTodayTrivia,
  getWeekendFeaturedSeries,
} from "@/lib/arcade-catalog";
import { buildSeriesProgress, loadAndSyncArcadeProfile, nextArcadeUpdatedAt, pushInboxItem } from "@/lib/arcade-server";

export const dynamic = "force-dynamic";
export const revalidate = 0;

export async function GET(req: NextRequest) {
  return respond(async () => {
    const { user } = await context(req, false);
    const today = bjDateString();
    const trivia = getTodayTrivia(today);
    const lucky = getDailyLuckyBonus(today);
    const weekend = getWeekendFeaturedSeries(today);

    if (!user) {
      return {
        signedIn: false,
        today,
        trivia: { id: trivia.id, q: trivia.q, options: trivia.options, answered: false },
        lucky: { ...lucky, claimed: false },
        weekend,
        chestOpenedToday: false,
        checkinDates: [],
        makeupCards: 0,
        milestones: getThreeStarMilestones({ ownedCount: 0, checkinCount: 0, petXp: 0, roomCount: 0 }),
      };
    }

    const synced = await loadAndSyncArcadeProfile(user.id);
    const p = synced.profile;
    return {
      signedIn: true,
      today,
      trivia: { id: trivia.id, q: trivia.q, options: trivia.options, answered: p.trivia_date === today },
      lucky: { ...lucky, claimed: p.lucky_bonus_date === today },
      weekend,
      chestOpenedToday: p.daily_chest_date === today,
      checkinDates: p.checkin_dates || [],
      makeupCards: p.makeup_cards || 0,
      fragments: p.fragments,
      bonusTickets: p.bonus_tickets,
      milestones: getThreeStarMilestones({
        ownedCount: p.owned_ids.length,
        checkinCount: (p.checkin_dates || []).length,
        petXp: Number(p.pet_state?.xp || 0),
        roomCount: (p.room_layout || []).length,
      }),
    };
  });
}

export async function POST(req: NextRequest) {
  return respond(async () => {
    const { user } = await context(req, true);
    if (!user) throw new ApiError(401, "请先登录");
    const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;
    const action = String(body.action || "");
    const today = bjDateString();
    const synced = await loadAndSyncArcadeProfile(user.id);
    if (!synced.migrationReady) throw new ApiError(503, "乐园日常功能初始化中");

    const admin = adminClient();
    const p = synced.profile;
    const expectedUpdatedAt = p.updated_at;
    const nowIso = nextArcadeUpdatedAt(expectedUpdatedAt);

    const persistProfile = async (patch: Record<string, unknown>) => {
      let upd = admin
        .from("arcade_profiles")
        .update({ ...patch, updated_at: nowIso })
        .eq("user_id", user.id);
      if (expectedUpdatedAt) upd = upd.eq("updated_at", expectedUpdatedAt);
      const { data: updatedRow, error: updErr } = await upd.select("updated_at").maybeSingle();
      if (updErr) throw new ApiError(500, "保存失败，请重试");
      if (!updatedRow) throw new ApiError(409, "操作过于频繁，请刷新后重试");
      p.updated_at = updatedRow.updated_at ? String(updatedRow.updated_at) : nowIso;
    };

    if (action === "chest") {
      if (p.daily_chest_date === today) throw new ApiError(400, "今天的幸运宝箱已经开过啦，明天再来");
      const pick = Math.floor(Math.random() * 3);
      p.daily_chest_date = today;
      let rewardTitle = "";
      let rewardKind: "ticket" | "shard" | "gold" = "shard";
      let amount = 1;
      if (pick === 0) {
        p.bonus_tickets += 1;
        rewardKind = "ticket";
        amount = 1;
        rewardTitle = "扭蛋券 ×1";
      } else if (pick === 1) {
        p.fragments += 2;
        rewardKind = "shard";
        amount = 2;
        rewardTitle = "糖果碎片 ×2";
      } else {
        p.bonus_tickets += 2;
        rewardKind = "gold";
        amount = 2;
        rewardTitle = "好运大礼：扭蛋券 ×2";
      }
      await persistProfile({
        daily_chest_date: today,
        bonus_tickets: p.bonus_tickets,
        fragments: p.fragments,
      });
      return { rewardKind, amount, rewardTitle, bonusTickets: p.bonus_tickets, fragments: p.fragments, notice: `开出「${rewardTitle}」！` };
    }

    if (action === "lucky") {
      if (p.lucky_bonus_date === today) throw new ApiError(400, "今天的幸运物加成已经领过啦");
      const lucky = getDailyLuckyBonus(today);
      p.lucky_bonus_date = today;
      if (lucky.rewardLabel.includes("券")) p.bonus_tickets += 1;
      else p.fragments += 1;
      await persistProfile({
        lucky_bonus_date: today,
        bonus_tickets: p.bonus_tickets,
        fragments: p.fragments,
      });
      return { notice: `已沾上今日「${lucky.colorName}」好运，${lucky.rewardLabel}`, bonusTickets: p.bonus_tickets, fragments: p.fragments };
    }

    if (action === "trivia") {
      if (p.trivia_date === today) throw new ApiError(400, "今天的趣味小题已经答完啦");
      const trivia = getTodayTrivia(today);
      const selected = Number(body.selected);
      const correct = selected === trivia.answer;
      p.trivia_date = today;
      if (correct) p.bonus_tickets += 1;
      else p.fragments += 1;
      await persistProfile({
        trivia_date: today,
        bonus_tickets: p.bonus_tickets,
        fragments: p.fragments,
      });
      return {
        correct,
        answer: trivia.answer,
        fact: trivia.fact,
        bonusTickets: p.bonus_tickets,
        fragments: p.fragments,
        notice: correct ? "答对啦！奖励扭蛋券 ×1" : "也很棒！送你鼓励碎片 ×1",
      };
    }

    if (action === "checkin") {
      const dates = new Set(p.checkin_dates || []);
      if (dates.has(today)) throw new ApiError(400, "今天已经打卡签过啦");
      dates.add(today);
      const nextDates = [...dates].sort().slice(-60);
      p.checkin_dates = nextDates;
      const ms = CHECKIN_MILESTONES.find((m) => m.day === nextDates.length);
      if (ms) {
        if (ms.reward === "ticket") p.bonus_tickets += ms.amount;
        else p.fragments += ms.amount;
      }
      await persistProfile({
        checkin_dates: nextDates,
        bonus_tickets: p.bonus_tickets,
        fragments: p.fragments,
      });
      if (ms) {
        await pushInboxItem({
          userId: user.id,
          kind: "checkin_milestone",
          title: `满 ${ms.day} 天打卡礼已到账`,
          body: `获得「${ms.label}」，继续点亮 21 日签吧！`,
          iconPath: "/images/explore/props/prop-trophy.webp",
          href: "/explore/book",
        });
      }
      return {
        checkinDates: nextDates,
        bonusTickets: p.bonus_tickets,
        fragments: p.fragments,
        notice: ms ? `第 ${nextDates.length} 天打卡成功！额外领取「${ms.label}」` : `打卡成功！已累计 ${nextDates.length} / 21 天`,
      };
    }

    if (action === "buy_makeup") {
      if (p.fragments < 2) throw new ApiError(400, "糖果碎片不足 2 枚");
      p.fragments -= 2;
      p.makeup_cards = (p.makeup_cards || 0) + 1;
      await persistProfile({ fragments: p.fragments, makeup_cards: p.makeup_cards });
      return { fragments: p.fragments, makeupCards: p.makeup_cards, notice: "已兑换 1 张补签卡" };
    }

    if (action === "makeup") {
      const targetDate = String(body.date || "").slice(0, 10);
      const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(targetDate);
      if (!match) throw new ApiError(400, "日期格式不正确");
      const parsed = new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3])));
      if (Number.isNaN(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== targetDate) {
        throw new ApiError(400, "日期无效");
      }
      if (targetDate >= today) throw new ApiError(400, "只能补签今天之前的日期");
      if ((p.makeup_cards || 0) < 1) throw new ApiError(400, "补签卡不足，可用 2 枚碎片兑换");
      const dates = new Set(p.checkin_dates || []);
      if (dates.has(targetDate)) throw new ApiError(400, "这一天已经打过卡啦");
      dates.add(targetDate);
      const nextDates = [...dates].sort().slice(-60);
      p.makeup_cards -= 1;
      p.checkin_dates = nextDates;
      await persistProfile({ checkin_dates: nextDates, makeup_cards: p.makeup_cards });
      return { checkinDates: nextDates, makeupCards: p.makeup_cards, notice: `已补签 ${targetDate}` };
    }

    if (action === "synthesize") {
      // 3 duplicate blind boxes -> 1 guaranteed rare/epic/hidden unowned (or random epic/hidden) box!
      const itemId = String(body.itemId || "");
      const dups = { ...p.duplicate_counts };
      let consumed: string[] = [];

      if (itemId && (dups[itemId] || 0) >= 3) {
        dups[itemId] -= 3;
        if (dups[itemId] <= 0) delete dups[itemId];
        consumed = [itemId, itemId, itemId];
      } else {
        // Consume any 3 duplicate copies across inventory
        const keys = Object.keys(dups);
        for (const k of keys) {
          while (consumed.length < 3 && (dups[k] || 0) > 0) {
            dups[k] -= 1;
            consumed.push(k);
            if (dups[k] <= 0) delete dups[k];
          }
        }
      }
      if (consumed.length < 3) {
        throw new ApiError(400, "重复款不足 3 份，再抽几颗扭蛋就能升阶合成啦");
      }

      const ownedSet = new Set(p.owned_ids);
      const highPool = BLIND_BOX_CATALOG.filter((i) => i.rarity === "epic" || i.rarity === "hidden");
      const unownedHigh = highPool.filter((i) => !ownedSet.has(i.id));
      const pool = unownedHigh.length ? unownedHigh : highPool;
      const result = pool[Math.floor(Math.random() * pool.length)];
      const isNew = !ownedSet.has(result.id);
      if (isNew) {
        ownedSet.add(result.id);
        p.owned_meta = {
          ...p.owned_meta,
          [result.id]: { serial: ownedSet.size, foundAt: today },
        };
      } else {
        dups[result.id] = (dups[result.id] || 0) + 1;
      }
      p.owned_ids = [...ownedSet];
      p.duplicate_counts = dups;

      await persistProfile({
        owned_ids: p.owned_ids,
        duplicate_counts: p.duplicate_counts,
        owned_meta: p.owned_meta,
      });

      const consumedNames = consumed.map((id) => BLIND_BOX_BY_ID.get(id)?.name || id);
      return {
        result,
        isNew,
        consumedNames,
        profile: p,
        seriesProgress: buildSeriesProgress(p),
        notice: `升阶成功！合成了「${result.name}」`,
      };
    }

    throw new ApiError(400, "不支持的操作");
  });
}
