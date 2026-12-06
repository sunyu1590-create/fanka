"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { Compass, Download, Home, Search, Sparkles, UserRound } from "lucide-react";
import { PlatformBrandSwitch, useBottomCapsuleSwipe } from "@/components/platform/PlatformBrandSwitch";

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

const APPS_SNAP_KEY = "heika_platform_snap_apps";

export default function AppCenterHome() {
  const router = useRouter();
  const [tab, setTab] = useState<TabKey>("home");
  const [sections, setSections] = useState<HomeSection[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [discoverItems, setDiscoverItems] = useState<AppSummary[]>([]);
  const [discoverTotal, setDiscoverTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [selectedCategory, setSelectedCategory] = useState("");
  const [selectedOs, setSelectedOs] = useState("");
  const [selectedChannelType, setSelectedChannelType] = useState("");
  const [selectedPricing, setSelectedPricing] = useState("");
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

  const requestAbort = useRef<AbortController | null>(null);

  const { handlers: capsuleSwipeHandlers } = useBottomCapsuleSwipe((target) => {
    if (target === "heika-read") router.push("/");
  });

  // 恢复子平台非敏感导航快照（tab / 筛选 / 滚动位置）
  useEffect(() => {
    try {
      const raw = sessionStorage.getItem(APPS_SNAP_KEY);
      if (raw) {
        const snap = JSON.parse(raw) as { tab?: TabKey; scrollY?: number };
        if (snap.tab && ["home", "discover", "acquisitions", "mine"].includes(snap.tab)) {
          setTab(snap.tab);
        }
        if (typeof snap.scrollY === "number" && snap.scrollY > 0) {
          requestAnimationFrame(() => window.scrollTo({ top: snap.scrollY, behavior: "instant" }));
        }
      }
    } catch {
      /* ignore */
    }
  }, []);

  useEffect(() => {
    try {
      sessionStorage.setItem(APPS_SNAP_KEY, JSON.stringify({ tab, scrollY: typeof window !== "undefined" ? window.scrollY : 0 }));
    } catch {
      /* ignore */
    }
  }, [tab]);

  const loadHome = useCallback(async () => {
    requestAbort.current?.abort();
    const ac = new AbortController();
    requestAbort.current = ac;
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/v1/apps/home", { signal: ac.signal, cache: "no-store" });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "加载应用中心失败");
      if (ac.signal.aborted) return;
      setSections(json.data?.sections || []);
      setCategories(json.data?.categories || []);
    } catch (e) {
      if (e instanceof Error && e.name === "AbortError") return;
      setError(e instanceof Error ? e.message : "加载失败");
    } finally {
      if (!ac.signal.aborted) setLoading(false);
    }
  }, []);

  const loadDiscover = useCallback(async () => {
    requestAbort.current?.abort();
    const ac = new AbortController();
    requestAbort.current = ac;
    setLoading(true);
    setError(null);
    try {
      const sp = new URLSearchParams({ page: String(page), pageSize: "12" });
      if (selectedCategory) sp.set("category", selectedCategory);
      if (selectedOs) sp.set("os", selectedOs);
      if (selectedChannelType) sp.set("channelType", selectedChannelType);
      if (selectedPricing) sp.set("pricingMode", selectedPricing);
      if (onlyOpenSource) sp.set("openSource", "true");
      const res = await fetch(`/api/v1/apps/discover?${sp.toString()}`, { signal: ac.signal, cache: "no-store" });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "发现列表加载失败");
      if (ac.signal.aborted) return;
      setDiscoverItems(json.data?.items || []);
      setDiscoverTotal(Number(json.data?.total || 0));
    } catch (e) {
      if (e instanceof Error && e.name === "AbortError") return;
      setError(e instanceof Error ? e.message : "加载失败");
    } finally {
      if (!ac.signal.aborted) setLoading(false);
    }
  }, [page, selectedCategory, selectedOs, selectedChannelType, selectedPricing, onlyOpenSource]);

  const loadAcquisitions = useCallback(async () => {
    requestAbort.current?.abort();
    const ac = new AbortController();
    requestAbort.current = ac;
    setLoading(true);
    setError(null);
    setAcqAuthRequired(false);
    try {
      const token = typeof window !== "undefined" ? localStorage.getItem("heika_access_token") : null;
      const res = await fetch("/api/v1/apps/me/acquisitions", {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
        signal: ac.signal,
        cache: "no-store",
      });
      const json = await res.json();
      if (res.status === 401) {
        setAcqAuthRequired(true);
        setAcqData(null);
        return;
      }
      if (!res.ok) throw new Error(json.error || "获取记录加载失败");
      if (ac.signal.aborted) return;
      setAcqData(json.data);
    } catch (e) {
      if (e instanceof Error && e.name === "AbortError") return;
      setError(e instanceof Error ? e.message : "加载失败");
    } finally {
      if (!ac.signal.aborted) setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (tab === "home") void loadHome();
    else if (tab === "discover") void loadDiscover();
    else void loadAcquisitions();
    return () => requestAbort.current?.abort();
  }, [tab, loadHome, loadDiscover, loadAcquisitions]);

  return (
    <div className="apps-shell">
      <header className="apps-topbar">
        <div className="apps-topbar-left">
          <PlatformBrandSwitch currentPlatformId="heika-apps" variant="apps" />
          <span className="apps-tagline">独立开发者 · AI Agent · 开源</span>
        </div>
        <Link href="/apps/developer" className="apps-btn-secondary">
          开发者工作台
        </Link>
      </header>

      {loading ? <p className="apps-state-msg">正在加载真实数据…</p> : null}
      {error ? (
        <div className="apps-error-box">
          <p>{error}</p>
          <button
            type="button"
            className="apps-btn-secondary"
            onClick={() => (tab === "home" ? void loadHome() : tab === "discover" ? void loadDiscover() : void loadAcquisitions())}
          >
            重试
          </button>
        </div>
      ) : null}

      {!loading && !error && tab === "home" && (
        <div style={{ display: "flex", flexDirection: "column", gap: 28 }}>
          {categories.length > 0 && (
            <div className="apps-chip-row" aria-label="应用分类">
              {categories.map((cat) => (
                <button
                  key={cat.id}
                  type="button"
                  className="apps-chip"
                  onClick={() => {
                    setSelectedCategory(cat.slug);
                    setPage(1);
                    setTab("discover");
                  }}
                >
                  {cat.name}
                </button>
              ))}
            </div>
          )}

          {sections.length === 0 ? (
            <p className="apps-state-msg">暂无已启用的首页推荐栏目。</p>
          ) : (
            sections.map((sec) => (
              <section key={sec.sectionKey}>
                <div style={{ marginBottom: 10 }}>
                  <h2 style={{ fontSize: 18, fontWeight: 650 }}>{sec.title}</h2>
                  {sec.subtitle && <p style={{ fontSize: 13, color: "var(--muted, #888)" }}>{sec.subtitle}</p>}
                </div>
                {sec.insufficientData ? (
                  <p className="apps-state-msg">真实行为数据尚不足以生成榜单，暂不展示虚假排行。</p>
                ) : sec.items.length === 0 ? (
                  <p className="apps-state-msg">该栏目暂无已上架应用。</p>
                ) : (
                  <div className="apps-card-grid">
                    {sec.items.map((app) => (
                      <Link key={app.id} href={`/apps/${encodeURIComponent(app.slug)}`} className="apps-card">
                        <div className="apps-card-head">
                          <strong>{app.name}</strong>
                          <span className="apps-badge">
                            {app.pricing_mode === "free" ? "免费" : app.pricing_mode === "paid_once" ? "付费" : app.pricing_mode}
                          </span>
                        </div>
                        <p>{app.subtitle || "暂无简介"}</p>
                        {app.is_open_source && (
                          <span style={{ display: "inline-flex", alignItems: "center", gap: 4, fontSize: 11.5, opacity: 0.78 }}>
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
          <div className="apps-chip-row" style={{ marginBottom: 10 }}>
            <button type="button" className={`apps-chip${selectedOs === "" ? " is-active" : ""}`} onClick={() => { setSelectedOs(""); setPage(1); }}>全部系统</button>
            {["android", "ios", "windows", "macos", "linux", "web", "wechat_mini", "browser_ext"].map((os) => (
              <button key={os} type="button" className={`apps-chip${selectedOs === os ? " is-active" : ""}`} onClick={() => { setSelectedOs(os); setPage(1); }}>
                {os}
              </button>
            ))}
          </div>
          <div className="apps-chip-row" style={{ marginBottom: 16 }}>
            <button type="button" className={`apps-chip${selectedChannelType === "" ? " is-active" : ""}`} onClick={() => { setSelectedChannelType(""); setPage(1); }}>全部渠道</button>
            {["hosted_file", "web_app", "wechat_mini", "github_release"].map((ch) => (
              <button key={ch} type="button" className={`apps-chip${selectedChannelType === ch ? " is-active" : ""}`} onClick={() => { setSelectedChannelType(ch); setPage(1); }}>
                {ch}
              </button>
            ))}
            <button type="button" className={`apps-chip${selectedPricing === "free" ? " is-active" : ""}`} onClick={() => { setSelectedPricing((v) => (v === "free" ? "" : "free")); setPage(1); }}>免费</button>
            <button type="button" className={`apps-chip${onlyOpenSource ? " is-active" : ""}`} onClick={() => { setOnlyOpenSource((v) => !v); setPage(1); }}>仅看开源</button>
          </div>

          {discoverItems.length === 0 ? (
            <p className="apps-state-msg">没有符合当前筛选条件的公开应用。</p>
          ) : (
            <div className="apps-card-grid">
              {discoverItems.map((app) => (
                <Link key={app.id} href={`/apps/${encodeURIComponent(app.slug)}`} className="apps-card">
                  <div className="apps-card-head">
                    <strong>{app.name}</strong>
                    <span className="apps-badge">{app.pricing_mode === "free" ? "免费" : app.pricing_mode}</span>
                  </div>
                  <p>{app.subtitle || "暂无简介"}</p>
                </Link>
              ))}
            </div>
          )}
          <div className="apps-pagination">
            <button type="button" className="apps-btn-secondary" disabled={page <= 1} onClick={() => setPage((p) => Math.max(1, p - 1))}>上一页</button>
            <span>第 {page} 页 · 共 {discoverTotal} 项</span>
            <button type="button" className="apps-btn-secondary" disabled={page * 12 >= discoverTotal} onClick={() => setPage((p) => p + 1)}>下一页</button>
          </div>
        </div>
      )}

      {!loading && !error && (tab === "acquisitions" || tab === "mine") && (
        <div>
          {tab === "mine" && (
            <div className="apps-card" style={{ marginBottom: 18 }}>
              <div className="apps-card-head">
                <strong>独立开发者工作台</strong>
                <Link href="/apps/developer" className="apps-btn-primary">进入发布与管理</Link>
              </div>
              <p>管理您的应用草稿、版本发布、分发渠道、文件扫描与真实获取统计。</p>
            </div>
          )}

          {acqAuthRequired ? (
            <div className="apps-card">
              <p>登录后可查看您的应用获取记录、已购权益与收藏列表。</p>
              <Link href="/?tab=mine" className="apps-btn-secondary" style={{ alignSelf: "flex-start" }}>前往登录</Link>
            </div>
          ) : acqData ? (
            <div style={{ display: "flex", flexDirection: "column", gap: 20 }}>
              <section>
                <h2 style={{ fontSize: 16, fontWeight: 650, marginBottom: 8 }}>已获授权权益 ({acqData.entitlements.length})</h2>
                {acqData.entitlements.length === 0 ? <p className="apps-state-msg">暂无已购或授权记录。</p> : (
                  <div className="apps-card-grid">
                    {acqData.entitlements.map((e) => {
                      const app = acqData.appsById[e.app_id];
                      return (
                        <Link key={e.id} href={`/apps/${encodeURIComponent(app?.slug || e.app_id)}`} className="apps-card">
                          <strong>{app?.name || e.app_id}</strong>
                          <p>权益状态：{e.status}</p>
                        </Link>
                      );
                    })}
                  </div>
                )}
              </section>
              <section>
                <h2 style={{ fontSize: 16, fontWeight: 650, marginBottom: 8 }}>获取与点击记录 ({acqData.acquisitions.length})</h2>
                {acqData.acquisitions.length === 0 ? <p className="apps-state-msg">暂无获取记录。</p> : (
                  <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                    {acqData.acquisitions.map((ev) => {
                      const app = acqData.appsById[ev.app_id];
                      return (
                        <Link key={ev.id} href={`/apps/${encodeURIComponent(app?.slug || ev.app_id)}`} className="apps-card">
                          <div className="apps-card-head">
                            <strong>{app?.name || ev.app_id}</strong>
                            <span className="apps-badge">{ev.event_kind}</span>
                          </div>
                          <p>{new Date(ev.created_at).toLocaleString()}</p>
                        </Link>
                      );
                    })}
                  </div>
                )}
              </section>
            </div>
          ) : null}
        </div>
      )}

      {/* 应用子平台独立底栏胶囊（首页 / 发现 / 获取记录 / 我的）+ 右侧独立搜索按钮 */}
      <div className="apps-bottom-nav-shell">
        <nav className="apps-bottom-nav" aria-label="应用中心导航" {...capsuleSwipeHandlers}>
          {([
            ["home", "首页", Home],
            ["discover", "发现", Compass],
            ["acquisitions", "记录", Download],
            ["mine", "我的", UserRound],
          ] as const).map(([key, label, Icon]) => (
            <button
              key={key}
              type="button"
              className={tab === key ? "is-active" : ""}
              aria-current={tab === key ? "page" : undefined}
              onClick={() => setTab(key)}
            >
              <Icon size={18} strokeWidth={1.8} />
              <span>{label}</span>
            </button>
          ))}
        </nav>
        <Link href="/apps/search" className="apps-bottom-search" aria-label="搜索应用">
          <Search size={20} strokeWidth={1.9} />
        </Link>
      </div>
    </div>
  );
}
