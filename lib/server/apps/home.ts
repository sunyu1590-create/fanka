import { appsAdminDb } from "./db.ts";

export type HomeSectionResult = {
  sectionKey: string;
  title: string;
  subtitle: string | null;
  sectionType: string;
  insufficientData: boolean;
  items: Array<Record<string, unknown>>;
};

/**
 * 构建应用中心首页可配置栏目：
 * - 严格按 app_home_sections 后台配置顺序与数量返回；
 * - 榜单仅基于真实 app_acquisition_events / app_favorites 行为统计，数据不足时不造假。
 */
export async function buildAppsHomeSections(): Promise<HomeSectionResult[]> {
  const db = appsAdminDb();
  const [{ data: sections }, { data: publishedApps }] = await Promise.all([
    db
      .from("app_home_sections")
      .select("section_key,title,subtitle,section_type,config,sort_order,limit_count")
      .eq("enabled", true)
      .order("sort_order", { ascending: true }),
    db
      .from("apps")
      .select("id,slug,name,subtitle,icon_url,cover_url,is_open_source,pricing_mode,published_at,developer_id")
      .eq("status", "published")
      .is("deleted_at", null)
      .order("published_at", { ascending: false })
      .limit(100),
  ]);

  const apps = (publishedApps || []) as Array<Record<string, unknown>>;
  const byId = new Map(apps.map((a) => [String(a.id), a]));
  const result: HomeSectionResult[] = [];

  for (const sec of sections || []) {
    const limit = Math.max(1, Math.min(40, Number(sec.limit_count || 8)));
    const cfg = (sec.config && typeof sec.config === "object" ? sec.config : {}) as Record<string, unknown>;
    let items: Array<Record<string, unknown>> = [];
    let insufficientData = false;

    if (sec.section_type === "editor_pick") {
      const ids = Array.isArray(cfg.appIds) ? cfg.appIds.map(String) : [];
      items = ids.map((id) => byId.get(id)).filter((x): x is Record<string, unknown> => Boolean(x)).slice(0, limit);
      if (!items.length) items = apps.slice(0, limit);
    } else if (sec.section_type === "open_source") {
      items = apps.filter((a) => Boolean(a.is_open_source)).slice(0, limit);
    } else if (sec.section_type === "trending") {
      const minEvents = Math.max(1, Number(cfg.minEvents || 5));
      const windowDays = Math.max(1, Number(cfg.windowDays || 14));
      const since = new Date(Date.now() - windowDays * 86400 * 1000).toISOString();
      const { data: events } = await db
        .from("app_acquisition_events")
        .select("app_id")
        .gte("created_at", since)
        .limit(2000);
      const counts = new Map<string, number>();
      for (const ev of events || []) {
        const id = String((ev as { app_id: string }).app_id);
        if (byId.has(id)) counts.set(id, (counts.get(id) || 0) + 1);
      }
      const totalEvents = [...counts.values()].reduce((s, n) => s + n, 0);
      if (totalEvents < minEvents) {
        insufficientData = true;
        items = [];
      } else {
        items = [...counts.entries()]
          .sort((a, b) => b[1] - a[1])
          .slice(0, limit)
          .map(([id]) => byId.get(id)!)
          .filter(Boolean);
      }
    } else {
      items = apps.slice(0, limit);
    }

    result.push({
      sectionKey: String(sec.section_key),
      title: String(sec.title),
      subtitle: (sec.subtitle as string | null) ?? null,
      sectionType: String(sec.section_type),
      insufficientData,
      items,
    });
  }

  return result;
}
