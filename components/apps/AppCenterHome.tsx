"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { Compass, Download, Home, Search, Sparkles, UserRound } from "lucide-react";
import { PlatformBrandSwitch } from "@/components/platform/PlatformBrandSwitch";

type AppSummary = {
  id: string;
  slug: string;
  name: string;
  subtitle: string | null;
  icon_url: string | null;
  is_open_source: boolean;
  pricing_mode: string;
  published_at: string | null;
};

type HomeSection = {
  sectionKey: string;
  title: string;
  subtitle: string | null;
  sectionType: string;
  insufficientData: boolean;
  items: AppSummary[];
};

type Category = { id: string; slug: string; name: string; description: string | null };

type TabKey = "home" | "discover" | "acquisitions" | "mine";

export default function AppCenterHome() {
  const [tab, setTab] = useState<TabKey>("home");
  const [sections, setSections] = useState<HomeSection[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [discoverItems, setDiscoverItems] = useState<AppSummary[]>([]);
  const [discoverTotal, setDiscoverTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [query, setQuery] = useState("");
  const [selectedCategory, setSelectedCategory] = useState("");
  const [selectedOs, setSelectedOs] = useState("");
  const [onlyOpenSource, setOnlyOpenSource] = useState(false);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [acqData, setAcqData] = useState<{
    acquisitions: Array<{ id: number; app_id: string; event_kind: string; created_at: string }>;
    entitlements: Array<{ id: string; app_id: string; status: string; valid_until: string | null }>;
    favorites: Array<{ app_id: string; created_at: string }>;
    appsById: Record<string, AppSummary>;
  } | null>(null);
  const [acqAuthRequired, setAcqAuthRequired] = useState(false);

  const loadHome = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/v1/apps/home", { cache: "no-store" });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "加载应用中心失败");
      setSections(json.data?.sections || []);
      setCategories(json.data?.categories || []);
    } catch (e) {
      setError(e instanceof Error ? e.message : "加载失败");
    } finally {
      setLoading(false);
    }
  }, []);

  const loadDiscover = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const sp = new URLSearchParams({ page: String(page), pageSize: "12" });
      if (query.trim()) sp.set("q", query.trim());
      if (selectedCategory) sp.set("category", selectedCategory);
      if (selectedOs) sp.set("os", selectedOs);
      if (onlyOpenSource) sp.set("openSource", "true");
      const res = await fetch(`/api/v1/apps/discover?${sp.toString()}`, { cache: "no-store" });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "发现列表加载失败");
      setDiscoverItems(json.data?.items || []);
      setDiscoverTotal(Number(json.data?.total || 0));
    } catch (e) {
      setError(e instanceof Error ? e.message : "加载失败");
    } finally {
      setLoading(false);
    }
  }, [page, query, selectedCategory, selectedOs, onlyOpenSource]);

  const loadAcquisitions = useCallback(async () => {
    setLoading(true);
    setError(null);
    setAcqAuthRequired(false);
    try {
      const token = typeof window !== "undefined" ? localStorage.getItem("heika_access_token") : null;
      const res = await fetch("/api/v1/apps/me/acquisitions", {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
        cache: "no-store",
      });
      const json = await res.json();
      if (res.status === 401) {
        setAcqAuthRequired(true);
        setAcqData(null);
        return;
      }
      if (!res.ok) throw new Error(json.error || "获取记录加载失败");
      setAcqData(json.data);
    } catch (e) {
      setError(e instanceof Error ? e.message : "加载失败");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (tab === "home") void loadHome();
    else if (tab === "discover") void loadDiscover();
    else if (tab === "acquisitions" || tab === "mine") void loadAcquisitions();
  }, [tab, loadHome, loadDiscover, loadAcquisitions]);

  return (
    <div className="apps-shell">
      <header style={{ display: "flex", flexWrap: "wrap", gap: 12, justifyContent: "space-between", alignItems: "center", marginBottom: 20 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
          <PlatformBrandSwitch currentPlatformId="heika-apps" variant="apps" />
          <span style={{ fontSize: 12, opacity: 0.65 }}>独立开发者 · AI Agent · 开源创新</span>
        </div>
        <div style={{ display: "flex", gap: 10, alignItems: "center" }}>
          <Link href="/apps/developer" style={{ fontSize: 13, padding: "6px 12px", border: "1px solid var(--line, #ddd)", borderRadius: 8 }}>
            开发者工作台
          </Link>
          <Link href="/" style={{ fontSize: 13, opacity: 0.8, textDecoration: "underline" }}>
            返回黑卡阅读
          </Link>
        </div>
      </header>

      <nav aria-label="应用中心导航" style={{ display: "flex", gap: 8, marginBottom: 16, flexWrap: "wrap" }}>
        {([
          ["home", "首页", Home],
          ["discover", "发现", Compass],
          ["acquisitions", "获取记录", Download],
          ["mine", "我的", UserRound],
        ] as const).map(([key, label, Icon]) => (
          <button
            key={key}
            type="button"
            onClick={() => setTab(key)}
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: 6,
              padding: "8px 14px",
              borderRadius: 999,
              border: "1px solid var(--line, #ddd)",
              background: tab === key ? "var(--ink, #111)" : "transparent",
              color: tab === key ? "var(--bg, #fff)" : "inherit",
              fontSize: 13,
              cursor: "pointer",
            }}
          >
            <Icon size={15} />
            {label}
          </button>
        ))}
      </nav>

      <form
        onSubmit={(e) => {
          e.preventDefault();
          setPage(1);
          setTab("discover");
        }}
        style={{ display: "flex", gap: 8, marginBottom: 20 }}
      >
        <input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="搜索应用名称、简介、标签或开源项目"
          style={{ flex: 1, padding: "9px 12px", borderRadius: 10, border: "1px solid var(--line, #ddd)", fontSize: 14 }}
        />
        <button type="submit" style={{ display: "inline-flex", alignItems: "center", gap: 6, padding: "9px 14px", borderRadius: 10, border: "1px solid var(--line, #ddd)", cursor: "pointer" }}>
          <Search size={15} /> 搜索
        </button>
      </form>

      {loading ? <p style={{ opacity: 0.7 }}>正在加载真实数据…</p> : null}
      {error ? (
        <div style={{ padding: 16, borderRadius: 10, border: "1px solid #e55", marginBottom: 16 }}>
          <p style={{ marginBottom: 8 }}>{error}</p>
          <button type="button" onClick={() => (tab === "home" ? void loadHome() : tab === "discover" ? void loadDiscover() : void loadAcquisitions())}>
            重试
          </button>
        </div>
      ) : null}

      {!loading && !error && tab === "home" && (
        <div style={{ display: "flex", flexDirection: "column", gap: 28 }}>
          {categories.length > 0 && (
            <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
              {categories.map((cat) => (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => {
                    setSelectedCategory(cat.slug);
                    setPage(1);
                    setTab("discover");
                  }}
                  style={{ padding: "6px 12px", borderRadius: 999, border: "1px solid var(--line, #ddd)", fontSize: 12, cursor: "pointer" }}
                >
                  {cat.name}
                </button>
              ))}
            </div>
          )}

          {sections.length === 0 ? (
            <p style={{ opacity: 0.7 }}>暂无已启用的首页推荐栏目。</p>
          ) : (
            sections.map((sec) => (
              <section key={sec.sectionKey}>
                <div style={{ marginBottom: 10 }}>
                  <h2 style={{ fontSize: 18, fontWeight: 650 }}>{sec.title}</h2>
                  {sec.subtitle && <p style={{ fontSize: 13, opacity: 0.7 }}>{sec.subtitle}</p>}
                </div>
                {sec.insufficientData ? (
                  <p style={{ fontSize: 13, opacity: 0.65 }}>真实行为数据尚不足以生成榜单，暂不展示虚假排行。</p>
                ) : sec.items.length === 0 ? (
                  <p style={{ fontSize: 13, opacity: 0.65 }}>该栏目暂无已上架应用。</p>
                ) : (
                  <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(240px, 1fr))", gap: 12 }}>
                    {sec.items.map((app) => (
                      <Link
                        key={app.id}
                        href={`/apps/${encodeURIComponent(app.slug)}`}
                        style={{ display: "block", padding: 14, borderRadius: 12, border: "1px solid var(--line, #e5e5e5)" }}
                      >
                        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 6 }}>
                          <strong style={{ fontSize: 15 }}>{app.name}</strong>
                          <span style={{ fontSize: 11, opacity: 0.7 }}>
                            {app.pricing_mode === "free" ? "免费" : app.pricing_mode === "paid_once" ? "付费" : app.pricing_mode}
                          </span>
                        </div>
                        <p style={{ fontSize: 13, opacity: 0.75, lineHeight: 1.45 }}>
                          {app.subtitle || "暂无简介"}
                        </p>
                        {app.is_open_source && (
                          <span style={{ display: "inline-flex", alignItems: "center", gap: 4, marginTop: 8, fontSize: 11, opacity: 0.8 }}>
                            <Sparkles size={12} /> 开源
                          </span>
                        )}
                      </Link>
                    ))}
                  </div>
                )}
              </section>
            ))
          )}
        </div>
      )}

      {!loading && !error && tab === "discover" && (
        <div>
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginBottom: 16 }}>
            <button type="button" onClick={() => { setSelectedOs(""); setPage(1); }} style={{ padding: "5px 10px", borderRadius: 8, border: "1px solid var(--line, #ddd)", fontWeight: selectedOs === "" ? 600 : 400 }}>全部系统</button>
            {["android", "ios", "windows", "macos", "linux", "web", "wechat_mini"].map((os) => (
              <button key={os} type="button" onClick={() => { setSelectedOs(os); setPage(1); }} style={{ padding: "5px 10px", borderRadius: 8, border: "1px solid var(--line, #ddd)", fontWeight: selectedOs === os ? 600 : 400 }}>
                {os}
              </button>
            ))}
            <button type="button" onClick={() => { setOnlyOpenSource((v) => !v); setPage(1); }} style={{ padding: "5px 10px", borderRadius: 8, border: "1px solid var(--line, #ddd)", fontWeight: onlyOpenSource ? 600 : 400 }}>
              仅看开源
            </button>
          </div>
          {discoverItems.length === 0 ? (
            <p style={{ opacity: 0.7 }}>没有符合条件的公开应用。</p>
          ) : (
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(240px, 1fr))", gap: 12 }}>
              {discoverItems.map((app) => (
                <Link key={app.id} href={`/apps/${encodeURIComponent(app.slug)}`} style={{ display: "block", padding: 14, borderRadius: 12, border: "1px solid var(--line, #e5e5e5)" }}>
                  <strong style={{ fontSize: 15 }}>{app.name}</strong>
                  <p style={{ fontSize: 13, opacity: 0.75, marginTop: 6 }}>{app.subtitle || "暂无简介"}</p>
                </Link>
              ))}
            </div>
          )}
          <div style={{ display: "flex", gap: 12, marginTop: 16, alignItems: "center" }}>
            <button type="button" disabled={page <= 1} onClick={() => setPage((p) => Math.max(1, p - 1))}>上一页</button>
            <span style={{ fontSize: 13 }}>第 {page} 页 · 共 {discoverTotal} 项</span>
            <button type="button" disabled={page * 12 >= discoverTotal} onClick={() => setPage((p) => p + 1)}>下一页</button>
          </div>
        </div>
      )}

      {!loading && !error && (tab === "acquisitions" || tab === "mine") && (
        <div>
          {acqAuthRequired ? (
            <div style={{ padding: 20, borderRadius: 12, border: "1px solid var(--line, #ddd)" }}>
              <p style={{ marginBottom: 10 }}>登录后可查看您的应用获取记录、已购权益与收藏列表。</p>
              <Link href="/?tab=mine" style={{ textDecoration: "underline" }}>前往登录</Link>
            </div>
          ) : acqData ? (
            <div style={{ display: "flex", flexDirection: "column", gap: 20 }}>
              <section>
                <h2 style={{ fontSize: 16, fontWeight: 650, marginBottom: 8 }}>已获授权权益 ({acqData.entitlements.length})</h2>
                {acqData.entitlements.length === 0 ? <p style={{ opacity: 0.7, fontSize: 13 }}>暂无已购或授权记录。</p> : (
                  <ul style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                    {acqData.entitlements.map((e) => {
                      const app = acqData.appsById[e.app_id];
                      return (
                        <li key={e.id} style={{ padding: 10, borderRadius: 8, border: "1px solid var(--line, #e5e5e5)" }}>
                          <Link href={`/apps/${encodeURIComponent(app?.slug || e.app_id)}`}>{app?.name || e.app_id}</Link>
                          <span style={{ marginLeft: 10, fontSize: 12, opacity: 0.75 }}>状态：{e.status}</span>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </section>
              <section>
                <h2 style={{ fontSize: 16, fontWeight: 650, marginBottom: 8 }}>获取与点击记录 ({acqData.acquisitions.length})</h2>
                {acqData.acquisitions.length === 0 ? <p style={{ opacity: 0.7, fontSize: 13 }}>暂无获取记录。</p> : (
                  <ul style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                    {acqData.acquisitions.map((ev) => {
                      const app = acqData.appsById[ev.app_id];
                      return (
                        <li key={ev.id} style={{ padding: 10, borderRadius: 8, border: "1px solid var(--line, #e5e5e5)", fontSize: 13 }}>
                          <Link href={`/apps/${encodeURIComponent(app?.slug || ev.app_id)}`}>{app?.name || ev.app_id}</Link>
                          <span style={{ marginLeft: 10, opacity: 0.75 }}>{ev.event_kind}</span>
                          <span style={{ marginLeft: 10, opacity: 0.6 }}>{new Date(ev.created_at).toLocaleString()}</span>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </section>
            </div>
          ) : null}
        </div>
      )}
    </div>
  );
}
