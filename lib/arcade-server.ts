import { randomInt } from "node:crypto";
import { adminClient } from "@/lib/server/admin-client";
import { dispatchUserInboxNotice } from "@/lib/server/inbox-notices";
import { bjDateString } from "@/lib/growth";
import {
  BLIND_BOX_BY_ID,
  BLIND_BOX_SERIES,
  computeCollectorTier,
  getTimeOfDayEgg,
} from "@/lib/arcade-catalog";

export type ShowcaseItem = {
  kind: "badge" | "box";
  id: string;
};

export type PetTravelState = {
  active: boolean;
  destName: string;
  startedAt: string;
  returnAt: string;
};

export type PetDiaryEntry = {
  date: string;
  line: string;
  stickerId: string;
};

export type PetRosterMember = {
  petId: "mochi" | "puff" | "yuzu" | "star" | "boba";
  name: string;
  xp: number;
  mood: number;
  hunger?: number;
  clean?: number;
  bond?: number;
  outfit?: string[];
  lastFedDate?: string | null;
  lastPetDate?: string | null;
  travel?: PetTravelState | null;
};

export type PetState = {
  petId?: "mochi" | "puff" | "yuzu" | "star" | "boba";
  name?: string;
  xp?: number;
  mood?: number;
  hunger?: number;
  clean?: number;
  bond?: number;
  lastFedDate?: string | null;
  lastPetDate?: string | null;
  lastPlayDate?: string | null;
  lastCleanDate?: string | null;
  travel?: PetTravelState | null;
};

export type RoomPlacedItem = {
  uid: string;
  kind: "furn" | "box";
  id: string;
  x: number;
  y: number;
  scale: number;
  flipX?: boolean;
  locked?: boolean;
  z?: number;
};

export type OwnedBoxMeta = {
  serial: number;
  foundAt: string;
};

export type PullHistoryItem = {
  id: string;
  name: string;
  rarity: string;
  at: string;
  isNew: boolean;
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
  pet_state: PetState;
  room_layout: RoomPlacedItem[];
  room_skin: string;
  owned_meta: Record<string, OwnedBoxMeta>;
  pity_counter: number;
  pull_history: PullHistoryItem[];
  checkin_dates: string[];
  makeup_cards: number;
  daily_chest_date: string | null;
  lucky_bonus_date: string | null;
  trivia_date: string | null;
  showcase_code: string | null;
  showcase_hugs: number;
  sync_sys_notify: boolean;
  pet_roster: PetRosterMember[];
  pet_inventory: Record<string, number>;
  pet_outfit: string[];
  pet_diary: PetDiaryEntry[];
  room_preset: string;
  updated_at?: string | null;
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
    pet_state: {},
    room_layout: [],
    room_skin: "cream",
    owned_meta: {},
    pity_counter: 0,
    pull_history: [],
    checkin_dates: [],
    makeup_cards: 0,
    daily_chest_date: null,
    lucky_bonus_date: null,
    trivia_date: null,
    showcase_code: null,
    showcase_hugs: 0,
    sync_sys_notify: true,
    pet_roster: [],
    pet_inventory: { "food-milk": 2, "food-cookie": 1, "toy-yarn": 1 },
    pet_outfit: [],
    pet_diary: [],
    room_preset: "custom",
    updated_at: null,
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
    pet_state: row.pet_state && typeof row.pet_state === "object" ? (row.pet_state as PetState) : {},
    room_layout: Array.isArray(row.room_layout) ? (row.room_layout as RoomPlacedItem[]).slice(0, 60) : [],
    room_skin: typeof row.room_skin === "string" ? row.room_skin : "cream",
    owned_meta: row.owned_meta && typeof row.owned_meta === "object" ? (row.owned_meta as Record<string, OwnedBoxMeta>) : {},
    pity_counter: Math.max(0, Math.min(20, Math.floor(Number(row.pity_counter) || 0))),
    pull_history: Array.isArray(row.pull_history) ? (row.pull_history as PullHistoryItem[]).slice(0, 50) : [],
    checkin_dates: Array.isArray(row.checkin_dates) ? row.checkin_dates.map(String).slice(-60) : [],
    makeup_cards: Math.max(0, Math.floor(Number(row.makeup_cards) || 0)),
    daily_chest_date: row.daily_chest_date ? String(row.daily_chest_date).slice(0, 10) : null,
    lucky_bonus_date: row.lucky_bonus_date ? String(row.lucky_bonus_date).slice(0, 10) : null,
    trivia_date: row.trivia_date ? String(row.trivia_date).slice(0, 10) : null,
    showcase_code: row.showcase_code ? String(row.showcase_code) : null,
    showcase_hugs: Math.max(0, Math.floor(Number(row.showcase_hugs) || 0)),
    sync_sys_notify: row.sync_sys_notify === false ? false : true,
    pet_roster: Array.isArray(row.pet_roster) ? (row.pet_roster as PetRosterMember[]).slice(0, 5) : [],
    pet_inventory: row.pet_inventory && typeof row.pet_inventory === "object" ? (row.pet_inventory as Record<string, number>) : {},
    pet_outfit: Array.isArray(row.pet_outfit) ? row.pet_outfit.map(String).slice(0, 6) : [],
    pet_diary: Array.isArray(row.pet_diary) ? (row.pet_diary as PetDiaryEntry[]).slice(0, 30) : [],
    room_preset: typeof row.room_preset === "string" ? row.room_preset : "custom",
    updated_at: row.updated_at ? String(row.updated_at) : null,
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
  collectorTier: ReturnType<typeof computeCollectorTier>;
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
      collectorTier: computeCollectorTier(0),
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
    const initIso = new Date().toISOString();
    profile = {
      ...profile,
      bonus_tickets: earnedToday,
      flip_bonus_date: today,
      flip_bonus_steps: targetSteps,
      updated_at: initIso,
    };
    const { data: createdRow } = await admin.from("arcade_profiles").upsert({
      user_id: userId,
      owned_ids: [],
      duplicate_counts: {},
      fragments: 0,
      bonus_tickets: profile.bonus_tickets,
      flip_bonus_date: today,
      flip_bonus_steps: targetSteps,
      updated_at: initIso,
    }, { onConflict: "user_id", ignoreDuplicates: true }).select("*").maybeSingle();
    if (createdRow) {
      profile = normalizeArcadeProfile(createdRow as Record<string, unknown>, userId);
    } else {
      const { data: existingRow } = await admin
        .from("arcade_profiles")
        .select("*")
        .eq("user_id", userId)
        .maybeSingle();
      if (existingRow) {
        profile = normalizeArcadeProfile(existingRow as Record<string, unknown>, userId);
      }
      earnedToday = 0;
    }
  } else if (targetSteps > prevSteps) {
    earnedToday = targetSteps - prevSteps;
    const expectedUpdatedAt = profile.updated_at;
    const nextIso = nextArcadeUpdatedAt(expectedUpdatedAt);
    profile = {
      ...profile,
      bonus_tickets: profile.bonus_tickets + earnedToday,
      flip_bonus_date: today,
      flip_bonus_steps: targetSteps,
    };
    let upd = admin
      .from("arcade_profiles")
      .update({
        bonus_tickets: profile.bonus_tickets,
        flip_bonus_date: today,
        flip_bonus_steps: targetSteps,
        updated_at: nextIso,
      })
      .eq("user_id", userId);
    if (expectedUpdatedAt) upd = upd.eq("updated_at", expectedUpdatedAt);
    const { data: updatedRow, error: updErr } = await upd.select("updated_at").maybeSingle();
    if (updErr || !updatedRow) {
      const { data: fresh } = await admin.from("arcade_profiles").select("*").eq("user_id", userId).maybeSingle();
      if (fresh) {
        profile = normalizeArcadeProfile(fresh as Record<string, unknown>, userId);
      }
      earnedToday = 0;
    } else {
      profile.updated_at = updatedRow.updated_at ? String(updatedRow.updated_at) : nextIso;
    }
  }

  return {
    profile,
    migrationReady: true,
    earnedToday,
    todayFlips,
    seriesProgress: buildSeriesProgress(profile),
    collectorTier: computeCollectorTier(profile.owned_ids.length),
    timeEgg,
  };
}

const SYS_SYNC_KINDS = new Set([
  "pet_evolve",
  "pet_postcard",
  "pet_return",
  "pet_diary",
  "bottle_reply",
  "compliment_received",
  "hug_received",
  "showcase_hug",
  "room_joined",
  "room_revealed",
  "gift_redeemed",
  "series_claimed",
  "room_note",
  "achievement_unlocked",
]);

export async function pushInboxItem(opts: {
  userId: string;
  kind: string;
  title: string;
  body: string;
  iconPath?: string;
  href?: string;
}) {
  try {
    const admin = adminClient();
    await admin.from("arcade_inbox").insert({
      user_id: opts.userId,
      kind: opts.kind,
      title: opts.title.slice(0, 48),
      body: opts.body.slice(0, 140),
      icon_path: opts.iconPath || "/images/explore/props/prop-bell.webp",
      href: opts.href || "/?mine=explore",
      is_read: false,
    });
    // Route meaningful Explore events through the unified Notification Center (Web + Android)
    // so items render with clickable deep links instead of dead app_notifications rows.
    if (SYS_SYNC_KINDS.has(opts.kind)) {
      const { data: prof } = await admin
        .from("arcade_profiles")
        .select("sync_sys_notify")
        .eq("user_id", opts.userId)
        .maybeSingle();
      if (prof?.sync_sys_notify !== false) {
        await dispatchUserInboxNotice(admin, {
          userId: opts.userId,
          title: opts.title.slice(0, 120),
          body: opts.body.slice(0, 1800),
          actionLabel: "前往查看",
          actionUrl: opts.href || "/?mine=explore",
        });
      }
    }
  } catch {
    // Non-fatal if migration hasn't run yet
  }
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

export function nextArcadeUpdatedAt(prev?: string | null): string {
  const now = Date.now();
  const prevMs = prev ? Date.parse(prev) : 0;
  return new Date(Math.max(now, Number.isFinite(prevMs) ? prevMs + 1 : now)).toISOString();
}

export function makeExchangeCode(): string {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  let out = "";
  for (let i = 0; i < 6; i += 1) {
    out += chars[randomInt(chars.length)];
  }
  return out;
}
