import { NextRequest, NextResponse } from "next/server";
import { context, dbError } from "@/lib/server/api";
import { adminClient } from "@/lib/server/admin-client";

// GET /api/v1/ads/serve?slot=home.banner&surface=web&device=desktop
// GET /api/v1/ads/serve?slots=home.banner,article.inline&surface=web&device=desktop
// 判断顺序（不可颠倒）：全局配置 → 场景/设备开关 → 槽位启用 → 会员策略 → 有效期 placement
//   → 用户隐藏过滤 → 频控 → 稳定加权排序 → 跨槽位去重 → 页面数量上限
// 无填充一律 200 + 空数组；不返回广告主敏感字段。

const SLOT_RE = /^(AD-[0-9]{2}|[a-z][a-z0-9_]*([.][a-z][a-z0-9_]*)+)$/;
const MAX_SLOTS = 8;

type Settings = {
  master_enabled: boolean;
  desktop_enabled: boolean;
  mobile_enabled: boolean;
  home_enabled: boolean;
  feed_enabled: boolean;
  comment_enabled: boolean;
  sidebar_enabled: boolean;
  inline_enabled: boolean;
  video_enabled: boolean;
  sponsored_content_enabled: boolean;
  personalized_enabled: boolean;
  feed_interval: number;
  comment_interval: number;
  comment_max_per_thread: number;
  daily_user_impression_cap: number;
  page_ad_cap: number;
  config_version: number;
};

const SCENE_SWITCH: Record<string, keyof Settings> = {
  home: "home_enabled",
  discover: "feed_enabled",
  ai: "feed_enabled",
  collection: "feed_enabled",
  shop: "feed_enabled",
  search: "feed_enabled",
  recommendation: "feed_enabled",
  article: "inline_enabled",
  comment: "comment_enabled",
  company: "sidebar_enabled",
  profile: "sponsored_content_enabled",
  legacy: "home_enabled",
};

const CATEGORY_SWITCH: Record<string, keyof Settings> = {
  sidebar: "sidebar_enabled",
  inline: "inline_enabled",
  comment: "comment_enabled",
  video: "video_enabled",
  sponsored: "sponsored_content_enabled",
};

type SlotRow = {
  id: string; code: string; surface: string; format: string;
  member_policy: string; freq_window_hours: number | null; freq_cap: number | null;
  scene_group: string | null; ad_category: string | null; devices: string[] | null;
};

type PlacementRow = {
  id: string; weight: number; priority: number; slot_id: string;
  creative: { id: string; kind: string; title: string; body: string | null; image_path: string | null; landing_url: string | null; extra_meta?: Record<string, unknown> | null } | null;
  campaign: { id: string; status: string } | null;
};

let settingsCache: { at: number; value: Settings } | null = null;
const SETTINGS_TTL_MS = 30_000;

function defaultSettings(): Settings {
  return {
    master_enabled: false, desktop_enabled: true, mobile_enabled: true,
    home_enabled: true, feed_enabled: true, comment_enabled: true, sidebar_enabled: true,
    inline_enabled: true, video_enabled: true, sponsored_content_enabled: true, personalized_enabled: true,
    feed_interval: 10, comment_interval: 8, comment_max_per_thread: 1,
    daily_user_impression_cap: 3, page_ad_cap: 5, config_version: 0,
  };
}

async function loadSettings(svc: ReturnType<typeof adminClient>): Promise<Settings> {
  if (settingsCache && Date.now() - settingsCache.at < SETTINGS_TTL_MS) return settingsCache.value;
  const fallback = defaultSettings();
  try {
    const { data } = await svc.from("ad_settings").select("*").eq("id", 1).maybeSingle();
    const value = data ? ({ ...fallback, ...(data as object) } as Settings) : fallback;
    settingsCache = { at: Date.now(), value };
    return value;
  } catch {
    return fallback;
  }
}

function stableHash(input: string): number {
  let h = 2166136261;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function today(): string {
  return new Date().toISOString().slice(0, 10);
}

// AD-01 兼容回退：无商业填充时读 exploration_ad_settings(id=1) 的启用公告（非商业广告）
async function announcement(svc: ReturnType<typeof adminClient>) {
  const { data } = await svc.from("exploration_ad_settings").select("enabled,title,body,image_url,post_id").eq("id", 1).maybeSingle();
  if (!data?.enabled || !data.title) return [];
  return [{
    slot: "AD-01", fallback: true as const, kind: "text" as const,
    title: data.title as string, body: (data.body as string | null) || null,
    image: (data.image_url as string | null) || null,
    landingUrl: data.post_id ? `/p/${data.post_id}` : null,
  }];
}

export async function GET(req: NextRequest) {
  const noStore = { headers: { "Cache-Control": "no-store" } };
  const empty = () => NextResponse.json({ data: [] }, noStore);

  try {
    const params = req.nextUrl.searchParams;
    const surface = params.get("surface") === "app" ? "app" : "web";
    const device = params.get("device") === "mobile" ? "mobile" : "desktop";
    const anonKey = (params.get("ak") || req.headers.get("x-ad-anon") || "").slice(0, 64);

    const rawSlots = (params.get("slots") || params.get("slot") || "")
      .split(",").map((s) => s.trim()).filter(Boolean);
    const slots = Array.from(new Set(rawSlots))
      .filter((s) => SLOT_RE.test(s))
      // 翻卡页硬性禁投：绝不允许 home.banner 或 flip.* 返回商业广告
      .filter((s) => s !== "home.banner" && !s.startsWith("flip."))
      .slice(0, MAX_SLOTS);
    if (!slots.length) return empty();

    const { db, user } = await context(req, false);
    const svc = adminClient();

    // 1. 全局总开关：关闭即停止一切正式投放（AD-01 公告回退例外）
    const settings = await loadSettings(svc);
    if (!settings.master_enabled) {
      if (slots.includes("AD-01")) return NextResponse.json({ data: await announcement(svc) }, noStore);
      return empty();
    }
    if (surface === "web" && !settings.desktop_enabled) return empty();
    if (surface === "app" && !settings.mobile_enabled) return empty();

    // 2. 会员身份（服务端校验）
    let tier = "free";
    if (user) {
      const prof = await db.from("profiles").select("membership_tier").eq("id", user.id).maybeSingle();
      tier = (prof.data?.membership_tier as string) || "free";
    }
    const isPaid = tier === "plus" || tier === "pro";

    // 3. 槽位批量读取（单次查询）
    const slotRes = await svc.from("ad_slots")
      .select("id,code,surface,format,member_policy,freq_window_hours,freq_cap,scene_group,ad_category,devices")
      .in("code", slots).eq("enabled", true);
    if (slotRes.error) dbError(slotRes.error);
    const slotRows = (slotRes.data || []) as SlotRow[];
    if (!slotRows.length) return empty();

    // 4. 场景 / 格式 / 设备开关过滤
    const usable = slotRows.filter((row) => {
      if (row.scene_group === "flip" || row.code === "home.banner" || row.code.startsWith("flip.")) return false;
      if (row.surface !== "both" && row.surface !== surface) return false;
      if (row.devices && row.devices.length && !row.devices.includes(device)) return false;
      const sceneSwitch = SCENE_SWITCH[row.scene_group || "legacy"];
      if (sceneSwitch && !settings[sceneSwitch]) return false;
      const catSwitch = CATEGORY_SWITCH[row.ad_category || "feed"];
      if (catSwitch && !settings[catSwitch]) return false;
      if (row.format === "video" && !settings.video_enabled) return false;
      return true;
    });
    if (!usable.length) return empty();

    // 5. 会员广告策略（ad_member_policies：show / reduce / hide）
    const policies: Record<string, { mode: string; reduce_percent: number }> = {};
    if (isPaid) {
      const polRes = await svc.from("ad_member_policies").select("ad_category,mode,reduce_percent").eq("tier", tier);
      for (const p of (polRes.data || []) as { ad_category: string; mode: string; reduce_percent: number }[]) {
        policies[p.ad_category] = { mode: p.mode, reduce_percent: p.reduce_percent };
      }
    }
    const eligible = usable.filter((row) => {
      const pol = policies[row.ad_category || "feed"];
      if (!pol) {
        // 旧 member_policy 字段兜底（兼容 AD-xx 历史广告位）
        if (row.member_policy === "none" && isPaid) return false;
        if (row.member_policy === "partial" && tier === "pro") return false;
        if (row.member_policy === "partial" && tier === "plus") {
          if (stableHash(`${user?.id || anonKey || "anon"}:${row.code}:partial`) % 100 < 60) return false;
        }
        return true;
      }
      if (pol.mode === "hide") return false;
      if (pol.mode === "reduce") {
        const key = `${user?.id || anonKey || "anon"}:${row.code}:reduce:${today()}`;
        if (stableHash(key) % 100 < Math.max(0, Math.min(100, pol.reduce_percent))) return false;
      }
      return true;
    });
    if (!eligible.length) return empty();

    // 6. 有效 placement 批量读取（启用 + 时间窗 + 计划 running + 素材 approved）
    const now = new Date().toISOString();
    const plRes = await svc.from("ad_placements")
      .select("id,weight,priority,slot_id,creative:ad_creatives!inner(id,kind,title,body,image_path,landing_url,extra_meta,review_status),campaign:ad_campaigns!inner(id,status)")
      .in("slot_id", eligible.map((r) => r.id)).eq("enabled", true)
      .lte("starts_at", now).gte("ends_at", now)
      .eq("ad_creatives.review_status", "approved")
      .eq("ad_campaigns.status", "running");
    if (plRes.error) dbError(plRes.error);
    let placements = (plRes.data || []) as unknown as PlacementRow[];
    if (!placements.length) {
      if (slots.includes("AD-01")) return NextResponse.json({ data: await announcement(svc) }, noStore);
      return empty();
    }

    // 7. 用户主动隐藏的素材过滤（隐藏后不补位、不重复出现）
    const hiddenRes = user
      ? await svc.from("ad_feedback").select("creative_id").eq("action", "hide").eq("user_id", user.id)
      : anonKey
        ? await svc.from("ad_feedback").select("creative_id").eq("action", "hide").eq("anon_key", anonKey)
        : { data: [] as { creative_id: string }[] };
    const hidden = new Set(((hiddenRes.data || []) as { creative_id: string }[]).map((r) => r.creative_id));
    if (hidden.size) placements = placements.filter((p) => !hidden.has(p.creative!.id));

    // 8. 频控：同一用户同槽位在时间窗内达到上限则跳过该槽位
    const cappedSlots = new Set<string>();
    if (user) {
      for (const row of eligible.filter((r) => r.freq_window_hours && r.freq_cap)) {
        const since = new Date(Date.now() - row.freq_window_hours! * 3600_000).toISOString();
        const cnt = await svc.from("ad_events").select("id", { count: "exact", head: true })
          .eq("user_id", user.id).eq("slot_code", row.code).gte("occurred_at", since);
        if ((cnt.count || 0) >= row.freq_cap!) cappedSlots.add(row.id);
      }
    }

    // 9. 逐槽位优先级 + 加权稳定排序，跨槽位去重，受页面广告数量上限约束
    const seedBase = `${user?.id || anonKey || "anon"}:${today()}`;
    const picked: { slot: SlotRow; placement: PlacementRow }[] = [];
    const usedCreatives = new Set<string>();
    for (const row of eligible) {
      if (cappedSlots.has(row.id)) continue;
      if (picked.length >= settings.page_ad_cap) break;
      const pool = placements.filter((p) => p.slot_id === row.id && !usedCreatives.has(p.creative!.id));
      if (!pool.length) continue;
      pool.sort((a, b) => b.priority - a.priority);
      const top = pool.filter((p) => p.priority === pool[0].priority);
      const total = top.reduce((s, p) => s + Math.max(1, p.weight), 0);
      let roll = stableHash(`${seedBase}:${row.code}`) % total;
      let chosen = top[0];
      for (const p of top) { roll -= Math.max(1, p.weight); if (roll < 0) { chosen = p; break; } }
      usedCreatives.add(chosen.creative!.id);
      picked.push({ slot: row, placement: chosen });
    }

    if (!picked.length) {
      if (slots.includes("AD-01")) return NextResponse.json({ data: await announcement(svc) }, noStore);
      return empty();
    }

    const data = picked.map(({ slot, placement }) => {
      const c = placement.creative!;
      return {
        slot: slot.code,
        format: slot.format,
        placementId: placement.id,
        creativeId: c.id,
        kind: c.kind,
        title: c.title,
        body: c.body,
        image: c.image_path,
        landingUrl: c.landing_url,
        extraMeta: c.extra_meta && typeof c.extra_meta === "object" ? c.extra_meta : undefined,
        isSponsored: true,
      };
    });

    return NextResponse.json({ data, feedInterval: settings.feed_interval, configVersion: settings.config_version }, noStore);
  } catch (error) {
    console.error("[ads/serve]", error);
    return empty();
  }
}
