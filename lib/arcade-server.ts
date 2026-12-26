import { adminClient } from "@/lib/server/admin-client";
import { bjDateString } from "@/lib/growth";
import { BLIND_BOX_BY_ID, BLIND_BOX_SERIES, getTimeOfDayEgg } from "@/lib/arcade-catalog";

export type ShowcaseItem = {
  kind: "badge" | "box";
  id: string;
};

export type ArcadeBuffs = {
  luckyBoostDate?: string | null;
  oracleRerollDate?: string | null;
  goldFontUnlocked?: boolean;
  wishlistAuraUnlocked?: boolean;
};

export type ArcadeProfileRow = {
  user_id: string;
  owned_ids: string[];
  duplicate_counts: Record<string, number>;
  fragments: number;
  wishlist_id: string | null;
  bonus_tickets: number;
  last_free_date: string | null;
  active_buffs: ArcadeBuffs;
  showcase_items: ShowcaseItem[];
  showcase_skin: "velvet" | "wood" | "candy";
  claimed_series: string[];
  draw_count: number;
  flip_bonus_date: string | null;
  flip_bonus_steps: number;
};

export function isMissingArcadeTable(err: unknown): boolean {
  const msg = String((err as { message?: string } | null)?.message || err || "");
  return (
    msg.includes("arcade_") &&
    (msg.includes("does not exist") || msg.includes("schema cache") || msg.includes("relation"))
  );
}

export function bjHourNow(): number {
  const h = new Date(Date.now() + 8 * 3600 * 1000).getUTCHours();
  return Number.isFinite(h) ? h : 12;
}

export function emptyArcadeProfile(userId: string): ArcadeProfileRow {
  return {
    user_id: userId,
    owned_ids: [],
    duplicate_counts: {},
    fragments: 0,
    wishlist_id: null,
    bonus_tickets: 0,
    last_free_date: null,
    active_buffs: {},
    showcase_items: [],
    showcase_skin: "velvet",
    claimed_series: [],
    draw_count: 0,
    flip_bonus_date: null,
    flip_bonus_steps: 0,
  };
}

export function normalizeArcadeProfile(row: Record<string, unknown>, userId: string): ArcadeProfileRow {
  const rawOwned = Array.isArray(row.owned_ids) ? row.owned_ids.map(String) : [];
  const owned = [...new Set(rawOwned.filter((id) => BLIND_BOX_BY_ID.has(id)))];
  const rawDup =
    row.duplicate_counts && typeof row.duplicate_counts === "object"
      ? (row.duplicate_counts as Record<string, unknown>)
      : {};
  const dups: Record<string, number> = {};
  for (const [k, v] of Object.entries(rawDup)) {
    const n = Math.max(0, Math.floor(Number(v) || 0));
    if (n > 0 && BLIND_BOX_BY_ID.has(k)) dups[k] = n;
  }
  const rawShowcase = Array.isArray(row.showcase_items) ? row.showcase_items : [];
  const showcase: ShowcaseItem[] = rawShowcase
    .map((entry) => {
      if (!entry || typeof entry !== "object") return null;
      const e = entry as { kind?: unknown; id?: unknown };
      const kind = e.kind === "box" ? "box" : "badge";
      const id = String(e.id || "").trim();
      if (!id) return null;
      return { kind, id } as ShowcaseItem;
    })
    .filter((x): x is ShowcaseItem => Boolean(x))
    .slice(0, 6);

  const skin =
    row.showcase_skin === "wood" || row.showcase_skin === "candy" ? row.showcase_skin : "velvet";

  const buffs =
    row.active_buffs && typeof row.active_buffs === "object"
      ? (row.active_buffs as ArcadeBuffs)
      : {};

  return {
    user_id: userId,
    owned_ids: owned,
    duplicate_counts: dups,
    fragments: Math.max(0, Math.floor(Number(row.fragments) || 0)),
    wishlist_id: typeof row.wishlist_id === "string" && BLIND_BOX_BY_ID.has(row.wishlist_id) ? row.wishlist_id : null,
    bonus_tickets: Math.max(0, Math.floor(Number(row.bonus_tickets) || 0)),
    last_free_date: row.last_free_date ? String(row.last_free_date).slice(0, 10) : null,
    active_buffs: buffs,
    showcase_items: showcase,
    showcase_skin: skin,
    claimed_series: Array.isArray(row.claimed_series) ? row.claimed_series.map(String) : [],
    draw_count: Math.max(0, Math.floor(Number(row.draw_count) || 0)),
    flip_bonus_date: row.flip_bonus_date ? String(row.flip_bonus_date).slice(0, 10) : null,
    flip_bonus_steps: Math.max(0, Math.floor(Number(row.flip_bonus_steps) || 0)),
  };
}

/**
 * Loads the user's cloud arcade profile AND automatically grants earned voucher tickets
 * from real main-site flips today (1 ticket per 3 flips, capped at 5 bonus tickets/day).
 */
export async function loadAndSyncArcadeProfile(userId: string): Promise<{
  profile: ArcadeProfileRow;
  migrationReady: boolean;
  earnedToday: number;
  todayFlips: number;
  seriesProgress: Array<{
    id: string;
    name: string;
    ownedCount: number;
    totalCount: number;
    completed: boolean;
    claimed: boolean;
    rewardLabel: string;
    unlockThemeId: string;
  }>;
  timeEgg: ReturnType<typeof getTimeOfDayEgg>;
}> {
  const admin = adminClient();
  const today = bjDateString();
  const todayStartIso = new Date(Date.parse(`${today}T00:00:00Z`) - 8 * 3600 * 1000).toISOString();

  const [profRes, flipRes] = await Promise.all([
    admin.from("arcade_profiles").select("*").eq("user_id", userId).maybeSingle(),
    admin
      .from("user_interactions")
      .select("post_id", { count: "exact", head: true })
      .eq("user_id", userId)
      .not("opened_at", "is", null)
      .gte("opened_at", todayStartIso),
  ]);

  const todayFlips = Number(flipRes.count || 0);
  const timeEgg = getTimeOfDayEgg(bjHourNow());

  if (profRes.error && isMissingArcadeTable(profRes.error)) {
    const empty = emptyArcadeProfile(userId);
    return {
      profile: empty,
      migrationReady: false,
      earnedToday: 0,
      todayFlips,
      seriesProgress: buildSeriesProgress(empty),
      timeEgg,
    };
  }

  let profile = profRes.data
    ? normalizeArcadeProfile(profRes.data as Record<string, unknown>, userId)
    : emptyArcadeProfile(userId);

  // Compute flip-linked bonus tickets (every 3 flips today -> +1 ticket, max 5/day)
  const targetSteps = Math.min(5, Math.floor(todayFlips / 3));
  const prevSteps = profile.flip_bonus_date === today ? profile.flip_bonus_steps : 0;
  let earnedToday = 0;

  if (!profRes.data) {
    earnedToday = targetSteps;
    profile = {
      ...profile,
      bonus_tickets: earnedToday,
      flip_bonus_date: today,
      flip_bonus_steps: targetSteps,
    };
    await admin.from("arcade_profiles").upsert({
      user_id: userId,
      owned_ids: [],
      duplicate_counts: {},
      fragments: 0,
      bonus_tickets: profile.bonus_tickets,
      flip_bonus_date: today,
      flip_bonus_steps: targetSteps,
    });
  } else if (targetSteps > prevSteps) {
    earnedToday = targetSteps - prevSteps;
    profile = {
      ...profile,
      bonus_tickets: profile.bonus_tickets + earnedToday,
      flip_bonus_date: today,
      flip_bonus_steps: targetSteps,
    };
    await admin
      .from("arcade_profiles")
      .update({
        bonus_tickets: profile.bonus_tickets,
        flip_bonus_date: today,
        flip_bonus_steps: targetSteps,
        updated_at: new Date().toISOString(),
      })
      .eq("user_id", userId);
  }

  return {
    profile,
    migrationReady: true,
    earnedToday,
    todayFlips,
    seriesProgress: buildSeriesProgress(profile),
    timeEgg,
  };
}

export function buildSeriesProgress(profile: ArcadeProfileRow) {
  const owned = new Set(profile.owned_ids);
  const claimed = new Set(profile.claimed_series);
  return BLIND_BOX_SERIES.map((series) => {
    // Hardcoded 8 per series
    let ownedCount = 0;
    for (const id of owned) {
      const item = BLIND_BOX_BY_ID.get(id);
      if (item && item.seriesId === series.id) ownedCount += 1;
    }
    return {
      id: series.id,
      name: series.name,
      ownedCount,
      totalCount: 8,
      completed: ownedCount >= 8,
      claimed: claimed.has(series.id),
      rewardLabel: series.rewardLabel,
      unlockThemeId: series.unlockThemeId,
    };
  });
}

export function makeExchangeCode(): string {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  let out = "";
  for (let i = 0; i < 6; i += 1) {
    out += chars[Math.floor(Math.random() * chars.length)];
  }
  return out;
}
