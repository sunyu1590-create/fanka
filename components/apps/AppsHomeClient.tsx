"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { ArrowUpRight, Code2, Globe, Package, RefreshCw, Sparkles, Star } from "lucide-react";
import AppsShell from "./AppsShell";

export type AppCardItem = {
  id: string;
  slug: string;
  name: string;
  tagline: string;
  iconUrl: string | null;
  coverUrl: string | null;
  isOpenSource: boolean;
  pricingType: string;
  priceCoins: number;
  featured: boolean;
  acquisitionCount: number;
  ratingAverage: number;
  ratingCount: number;
  developer: { slug?: string; displayName: string; verified: boolean } | null;
  category: { slug: string; name: string } | null;
  channels: { channelType: string; label: string }[];
};

type HomeSection = {
  section_key: string;
  title: string;
  subtitle: string;
  items: AppCardItem[];
};

type Category = { id: number; slug: string; name: string };

function priceText(item: AppCardItem) {
  if (item.pricingType === "free" || item.priceCoins <= 0) return "免费";
  return `${item.priceCoins} 黑卡币`;
}

export default function AppsHomeClient() {
  const searchParams = useSearchParams();
  const suffix = searchParams?.get("app") === "1" ? "?app=1" : "";
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [enabled, setEnabled] = useState(true);
  const [categories, setCategories] = useState<Category[]>([]);
  const [sections, setSections] = useState<HomeSection[]>([]);
  const [activeCategory, setActiveCategory] = useState("all");

  const load = useCallback(async (cat: string) => {
    setLoading(true);
    setError("");
    try {
      const qs = new URLSearchParams({ view: "home" });
      if (cat !== "all") qs.set("category", cat);
      const res = await fetch(`/api/v1/apps?${qs.toString()}`, { cache: "no-store" });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "应用中心加载失败");
      setEnabled(json.data?.enabled !== false);
      setCategories(json.data?.categories || []);
      setSections(json.data?.sections || []);
    } catch (e) {
      setError(e instanceof Error ? e.message : "加载失败");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load(activeCategory);
  }, [activeCategory, load]);

  const nonEmptySections = sections.filter((s) => s.items.length > 0);

  return (
    <AppsShell>
      <div style={{ display: "grid", gap: 28 }}>
        <div className="apps-scroll-row" role="tablist" aria-label="应用分类">
          <button
            type="button"
            role="tab"
            aria-selected={activeCategory === "all"}
            className={activeCategory === "all" ? "primary-button" : "soft-button"}
            onClick={() => setActiveCategory("all")}
          >
            全部
          </button>
          {categories.map((cat) => (
            <button
              key={cat.slug}
              type="button"
              role="tab"
              aria-selected={activeCategory === cat.slug}
              className={activeCategory === cat.slug ? "primary-button" : "soft-button"}
              onClick={() => setActiveCategory(cat.slug)}
              style={{ whiteSpace: "nowrap" }}
            >
              {cat.name}
            </button>
          ))}
        </div>

        {!enabled ? (
          <div style={{ padding: 32, borderRadius: 16, border: "1px solid var(--line)", background: "var(--surface)", textAlign: "center" }}>
            <h2 style={{ margin: "0 0 8px" }}>HEIKA APPS 正在维护</h2>
            <p style={{ margin: 0, color: "var(--muted)", fontSize: 14 }}>应用分发频道暂时关闭，原有黑卡社区与阅读服务不受影响。</p>
          </div>
        ) : error ? (
          <div style={{ padding: 24, borderRadius: 16, border: "1px solid var(--line)", background: "var(--surface)", textAlign: "center", display: "grid", gap: 10, justifyItems: "center" }}>
            <p style={{ margin: 0, color: "#c44343" }}>{error}</p>
            <button type="button" className="soft-button" onClick={() => void load(activeCategory)}>
              <RefreshCw size={14} /> 重试
            </button>
          </div>
        ) : loading ? (
          <div className="apps-skeleton-grid" aria-label="正在加载应用">
            {[0, 1, 2, 3, 4, 5].map((i) => <div key={i} className="apps-skeleton-card" />)}
          </div>
        ) : !nonEmptySections.length ? (
          <div style={{ padding: 32, borderRadius: 16, border: "1px solid var(--line)", background: "var(--surface)", textAlign: "center", display: "grid", gap: 12, justifyItems: "center" }}>
            <Sparkles size={26} style={{ color: "var(--action, var(--brand-accent))" }} />
            <h2 style={{ margin: 0, fontSize: 18 }}>暂无已上架应用</h2>
            <p style={{ margin: 0, color: "var(--muted)", fontSize: 14, maxWidth: 420 }}>
              HEIKA APPS 专注独立开发者、AI Agent、Skill、工作流与开源项目。欢迎前往开发者工作台提交你的第一个作品。
            </p>
            <Link href={`/apps/developer${suffix}`} className="primary-button" style={{ textDecoration: "none" }}>
              前往开发者工作台
            </Link>
          </div>
        ) : (
          nonEmptySections.map((sec) => (
            <section key={sec.section_key} style={{ display: "grid", gap: 12 }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", gap: 12 }}>
                <div>
                  <h2 style={{ margin: 0, fontSize: 18, fontWeight: 700 }}>{sec.title}</h2>
                  {sec.subtitle && <small style={{ color: "var(--muted)", fontSize: 12 }}>{sec.subtitle}</small>}
                </div>
                <Link
                  href={`/apps/discover${activeCategory !== "all" ? `?category=${encodeURIComponent(activeCategory)}${suffix ? "&app=1" : ""}` : suffix}`}
                  style={{ fontSize: 12, color: "var(--action, var(--brand-accent))", textDecoration: "none", display: "inline-flex", alignItems: "center", gap: 2 }}
                >
                  查看更多 <ArrowUpRight size={13} />
                </Link>
              </div>

              <div
                style={{
                  display: "grid",
                  gridTemplateColumns: sec.section_key === "hero" ? "repeat(auto-fill, minmax(320px, 1fr))" : "repeat(auto-fill, minmax(260px, 1fr))",
                  gap: 12,
                }}
              >
                {sec.items.map((item) =>
                  sec.section_key === "hero" && item.coverUrl ? (
                    <Link key={item.id} href={`/apps/${encodeURIComponent(item.slug)}${suffix}`} className="apps-hero-card">
                      <img src={item.coverUrl} alt={item.name} className="apps-hero-cover" />
                      <div style={{ padding: 14, display: "grid", gap: 8 }}>
                        <div style={{ display: "flex", gap: 10, alignItems: "center" }}>
                          {item.iconUrl ? (
                            <img src={item.iconUrl} alt={item.name} style={{ width: 42, height: 42, borderRadius: 10, objectFit: "cover", flexShrink: 0 }} />
                          ) : (
                            <div style={{ width: 42, height: 42, borderRadius: 10, background: "color-mix(in srgb, var(--action) 14%, var(--bg))", display: "grid", placeItems: "center", flexShrink: 0 }}>
                              <Package size={18} />
                            </div>
                          )}
                          <div style={{ minWidth: 0, flex: 1 }}>
                            <strong style={{ display: "block", fontSize: 15, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{item.name}</strong>
                            <small style={{ color: "var(--muted)", fontSize: 12 }}>{item.developer?.displayName || "独立开发者"}{item.developer?.verified ? " ✓" : ""}</small>
                          </div>
                          <strong style={{ fontSize: 13 }}>{priceText(item)}</strong>
                        </div>
                        <p style={{ margin: 0, fontSize: 13, color: "var(--muted)", lineHeight: 1.45 }}>{item.tagline || "编辑精选独立应用"}</p>
                      </div>
                    </Link>
                  ) : (
                  <Link
                    key={item.id}
                    href={`/apps/${encodeURIComponent(item.slug)}${suffix}`}
                    className="apps-card"
                  >
                    <div style={{ display: "flex", gap: 12, alignItems: "center" }}>
                      {item.iconUrl ? (
                        <img src={item.iconUrl} alt={item.name} style={{ width: 52, height: 52, borderRadius: 12, objectFit: "cover", flexShrink: 0 }} />
                      ) : (
                        <div style={{ width: 52, height: 52, borderRadius: 12, background: "color-mix(in srgb, var(--action) 14%, var(--bg))", display: "grid", placeItems: "center", flexShrink: 0 }}>
                          <Package size={22} />
                        </div>
                      )}
                      <div style={{ minWidth: 0, flex: 1 }}>
                        <strong style={{ display: "block", fontSize: 15, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{item.name}</strong>
                        <small style={{ color: "var(--muted)", fontSize: 12, display: "block", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                          {item.developer?.displayName || "独立开发者"}{item.developer?.verified ? " ✓" : ""}
                        </small>
                      </div>
                    </div>
                    <p style={{ margin: 0, fontSize: 13, color: "var(--muted)", lineHeight: 1.45, display: "-webkit-box", WebkitLineClamp: 2, WebkitBoxOrient: "vertical", overflow: "hidden" }}>
                      {item.tagline || "独立应用与效率工具"}
                    </p>
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", fontSize: 12, color: "var(--muted)" }}>
                      <span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
                        {item.isOpenSource && <span style={{ display: "inline-flex", alignItems: "center", gap: 3 }}><Code2 size={12} />开源</span>}
                        {item.channels.some((c) => c.channelType === "web_app") && <span style={{ display: "inline-flex", alignItems: "center", gap: 3 }}><Globe size={12} />Web</span>}
                        {item.ratingCount > 0 && <span style={{ display: "inline-flex", alignItems: "center", gap: 2 }}><Star size={12} />{item.ratingAverage}</span>}
                      </span>
                      <strong style={{ color: "var(--ink)" }}>{priceText(item)}</strong>
                    </div>
                  </Link>
                  )
                )}
              </div>
            </section>
          ))
        )}
      </div>
    </AppsShell>
  );
}
