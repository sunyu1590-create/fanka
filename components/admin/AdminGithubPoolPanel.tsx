"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { cloudRequest } from "@/lib/cloud";
import { useAdminToastSync } from "./AdminUIKit";
import { IpCheck, IpClose, IpExternal, IpRefresh } from "../apps/IconParkIcons";

type PoolItem = {
  id: string;
  repo_key: string;
  repo_full_name: string;
  html_url: string;
  language: string | null;
  license: string | null;
  stars: number;
  ai_title: string | null;
  ai_tagline: string | null;
  ai_category: string | null;
  search_hits: number;
  view_hits: number;
  unique_viewers: number;
  heat_score: number;
  status: "cached" | "todo_promote" | "promoted" | "ignored";
  promoted_slug: string | null;
  admin_note: string | null;
  last_accessed_at: string;
};

type PoolStats = {
  total: number;
  cached: number;
  todoPromote: number;
  promoted: number;
  ignored: number;
  expirable: number;
};

type PoolConfig = {
  todoUniqueViewersThreshold: number;
  todoHeatScoreThreshold: number;
  cacheTtlDays: number;
};

const STATUS_LABEL: Record<string, string> = {
  all: "全部",
  todo_promote: "待上架待办",
  cached: "临时缓存",
  promoted: "已转正",
  ignored: "已忽略",
};

function formatIdleDays(iso: string, ttlDays: number): { text: string; isStale: boolean } {
  const days = Math.max(0, Math.floor((Date.now() - Date.parse(iso)) / (24 * 3600_000)));
  if (days === 0) return { text: "今天访问", isStale: false };
  if (days >= ttlDays) return { text: `${days} 天未访问（可清理）`, isStale: true };
  return { text: `${days} 天前访问`, isStale: false };
}

export default function AdminGithubPoolPanel() {
  const [items, setItems] = useState<PoolItem[]>([]);
  const [selectedKeys, setSelectedKeys] = useState<string[]>([]);
  const [stats, setStats] = useState<PoolStats>({
    total: 0,
    cached: 0,
    todoPromote: 0,
    promoted: 0,
    ignored: 0,
    expirable: 0,
  });
  const [config, setConfig] = useState<PoolConfig>({
    todoUniqueViewersThreshold: 5,
    todoHeatScoreThreshold: 15,
    cacheTtlDays: 30,
  });
  const [statusFilter, setStatusFilter] = useState("todo_promote");
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  useAdminToastSync(notice, error);

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const qs = new URLSearchParams();
      if (statusFilter !== "all") qs.set("status", statusFilter);
      if (search.trim()) qs.set("q", search.trim());
      const res = (await cloudRequest(`/api/v1/admin/apps/github-pool?${qs.toString()}`)) as {
        items?: PoolItem[];
        stats?: PoolStats;
        config?: PoolConfig;
      } | null;
      if (!res) throw new Error("GitHub 热度池加载失败");
      setItems(res.items || []);
      setSelectedKeys([]);
      if (res.stats) setStats(res.stats);
      if (res.config) setConfig(res.config);
    } catch (e) {
      setError(e instanceof Error ? e.message : "加载失败");
    } finally {
      setLoading(false);
    }
  }, [statusFilter, search]);

  useEffect(() => {
    void load();
  }, [load]);

  const mutate = async (payload: Record<string, unknown>, successMsg: string) => {
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const res = (await cloudRequest("/api/v1/admin/apps/github-pool", payload, "PATCH")) as Record<string, unknown> | null;
      if (payload.action === "cleanup_expired" && res && typeof res.deletedCount === "number") {
        setNotice(`已清理 ${res.deletedCount} 条超过 ${res.ttlDays || config.cacheTtlDays} 天未访问的冷缓存`);
      } else {
        setNotice(successMsg);
      }
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : "操作失败");
    } finally {
      setBusy(false);
    }
  };

  const copyUrls = async (onlySelected: boolean) => {
    const targetItems = onlySelected
      ? items.filter((x) => selectedKeys.includes(x.repo_key))
      : items.filter((x) => x.status === "todo_promote");
    const urls = targetItems.map((x) => x.html_url);
    if (!urls.length) {
      setError(onlySelected ? "请先勾选要复制的仓库" : "当前列表没有待上架待办仓库");
      return;
    }
    try {
      await navigator.clipboard.writeText(urls.join("\n"));
      setNotice(`已复制 ${urls.length} 个仓库链接，可直接用于批量 AI 补图上架`);
    } catch {
      setError("剪贴板复制失败，请手动复制");
    }
  };

  const allChecked = items.length > 0 && items.every((x) => selectedKeys.includes(x.repo_key));

  return (
    <div style={{ display: "grid", gap: 14 }}>
      <div className="admin-users-stats">
        <div className="admin-users-stat-card">
          <strong>{stats.todoPromote}</strong>
          <span>待上架待办</span>
        </div>
        <div className="admin-users-stat-card">
          <strong>{stats.cached}</strong>
          <span>临时缓存中</span>
        </div>
        <div className="admin-users-stat-card">
          <strong>{stats.promoted}</strong>
          <span>已正式转正</span>
        </div>
        <div className="admin-users-stat-card">
          <strong>{stats.expirable}</strong>
          <span>待清理冷缓存</span>
        </div>
      </div>

      {/* 热度阈值与 30 天冷缓存清理配置 */}
      <section className="admin-user-detail-section" style={{ display: "grid", gap: 10 }}>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 8 }}>
          <h3 style={{ margin: 0 }}>热度自动入待办与缓存淘汰策略</h3>
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            <button
              type="button"
              className="soft-button"
              disabled={busy}
              onClick={() => void mutate({ action: "cleanup_expired" }, "已执行过期缓存清理")}
            >
              清理超 {config.cacheTtlDays} 天冷缓存（{stats.expirable}）
            </button>
            <button
              type="button"
              className="primary-button"
              disabled={busy || stats.todoPromote === 0}
              onClick={() => void copyUrls(false)}
            >
              复制全部待办链接
            </button>
          </div>
        </div>

        <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap", fontSize: 13 }}>
          <label style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
            <span>独立查看阈值</span>
            <input
              type="number"
              className="apps-input"
              style={{ width: 72 }}
              min={1}
              max={200}
              value={config.todoUniqueViewersThreshold}
              onChange={(e) =>
                setConfig((prev) => ({
                  ...prev,
                  todoUniqueViewersThreshold: Math.max(1, Number(e.target.value || 1)),
                }))
              }
            />
          </label>
          <label style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
            <span>热度分阈值</span>
            <input
              type="number"
              className="apps-input"
              style={{ width: 72 }}
              min={3}
              max={500}
              value={config.todoHeatScoreThreshold}
              onChange={(e) =>
                setConfig((prev) => ({
                  ...prev,
                  todoHeatScoreThreshold: Math.max(3, Number(e.target.value || 3)),
                }))
              }
            />
          </label>
          <label style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
            <span>冷缓存保留天数</span>
            <input
              type="number"
              className="apps-input"
              style={{ width: 72 }}
              min={7}
              max={180}
              value={config.cacheTtlDays}
              onChange={(e) =>
                setConfig((prev) => ({
                  ...prev,
                  cacheTtlDays: Math.max(7, Number(e.target.value || 30)),
                }))
              }
            />
          </label>
          <button
            type="button"
            className="soft-button"
            disabled={busy}
            onClick={() => void mutate({ action: "save_config", ...config }, "已保存热度池与缓存淘汰阈值")}
          >
            保存阈值
          </button>
        </div>
      </section>

      {/* 筛选条与批量操作栏 */}
      <section className="admin-user-detail-section" style={{ display: "grid", gap: 12 }}>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 8 }}>
          <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
            {(["todo_promote", "cached", "promoted", "ignored", "all"] as const).map((st) => (
              <button
                key={st}
                type="button"
                className={statusFilter === st ? "primary-button" : "soft-button"}
                style={{ fontSize: 12.5, padding: "6px 12px" }}
                onClick={() => setStatusFilter(st)}
              >
                {STATUS_LABEL[st]}
              </button>
            ))}
          </div>
          <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
            <input
              className="apps-input"
              placeholder="搜索仓库名或中文标题"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              style={{ width: 200 }}
            />
            <button type="button" className="soft-button" disabled={loading} onClick={() => void load()}>
              <IpRefresh size={14} />
            </button>
          </div>
        </div>

        {items.length > 0 && (
          <div
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              flexWrap: "wrap",
              gap: 8,
              padding: "8px 12px",
              borderRadius: 12,
              background: "rgba(255,255,255,0.025)",
              border: "1px solid var(--line, rgba(255,255,255,0.08))",
              fontSize: 12.5,
            }}
          >
            <label style={{ display: "inline-flex", alignItems: "center", gap: 7, cursor: "pointer" }}>
              <input
                type="checkbox"
                checked={allChecked}
                onChange={(e) => setSelectedKeys(e.target.checked ? items.map((x) => x.repo_key) : [])}
              />
              <span>全选（已选 {selectedKeys.length} / {items.length}）</span>
            </label>
            <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
              <button
                type="button"
                className="soft-button"
                style={{ fontSize: 12, padding: "5px 9px" }}
                disabled={busy || selectedKeys.length === 0}
                onClick={() => void copyUrls(true)}
              >
                复制所选链接
              </button>
              <button
                type="button"
                className="primary-button"
                style={{ fontSize: 12, padding: "5px 9px" }}
                disabled={busy || selectedKeys.length === 0}
                onClick={() =>
                  void mutate(
                    { action: "mark_todo", repoKeys: selectedKeys },
                    `已将 ${selectedKeys.length} 个仓库批量加入上架待办`,
                  )
                }
              >
                批量加入待办
              </button>
              <button
                type="button"
                className="admin-user-delete"
                style={{ fontSize: 12, padding: "5px 9px" }}
                disabled={busy || selectedKeys.length === 0}
                onClick={() =>
                  void mutate(
                    { action: "ignore", repoKeys: selectedKeys },
                    `已批量忽略 ${selectedKeys.length} 个仓库`,
                  )
                }
              >
                批量忽略
              </button>
            </div>
          </div>
        )}

        {loading ? (
          <p className="moderation-empty">正在加载 GitHub 热度池…</p>
        ) : items.length === 0 ? (
          <p className="moderation-empty">当前筛选条件下暂无仓库记录</p>
        ) : (
          <div style={{ display: "grid", gap: 10 }}>
            {items.map((item) => {
              const idle = formatIdleDays(item.last_accessed_at, config.cacheTtlDays);
              const checked = selectedKeys.includes(item.repo_key);
              return (
                <div
                  key={item.id}
                  style={{
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                    flexWrap: "wrap",
                    gap: 10,
                    padding: "12px 14px",
                    borderRadius: 14,
                    border: "1px solid var(--line, rgba(255,255,255,0.08))",
                    background: "rgba(255,255,255,0.02)",
                  }}
                >
                  <div style={{ display: "flex", alignItems: "flex-start", gap: 10, minWidth: 220, flex: 1 }}>
                    <input
                      type="checkbox"
                      style={{ marginTop: 4 }}
                      checked={checked}
                      onChange={(e) =>
                        setSelectedKeys((prev) =>
                          e.target.checked
                            ? [...prev, item.repo_key]
                            : prev.filter((k) => k !== item.repo_key),
                        )
                      }
                    />
                    <div style={{ minWidth: 0, flex: 1 }}>
                      <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                        <strong>{item.ai_title || item.repo_full_name}</strong>
                        <span style={{ fontSize: 12, color: "#FACC15", fontVariantNumeric: "tabular-nums" }}>
                          热度 {item.heat_score}
                        </span>
                        <span style={{ fontSize: 12, color: "var(--muted)", fontVariantNumeric: "tabular-nums" }}>
                          独立查看 {item.unique_viewers} · 浏览 {item.view_hits} · 搜索 {item.search_hits}
                        </span>
                      </div>
                      <div style={{ fontSize: 12.5, color: "var(--muted)", marginTop: 4 }}>
                        {item.ai_tagline || item.repo_full_name}
                      </div>
                      <div style={{ fontSize: 11.5, color: "var(--muted)", marginTop: 4 }}>
                        {item.repo_full_name} · ★ {item.stars}
                        {item.language ? ` · ${item.language}` : ""} ·{" "}
                        <span style={{ color: idle.isStale ? "#f87171" : "inherit" }}>{idle.text}</span>
                      </div>
                    </div>
                  </div>

                  <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
                    <a
                      href={item.html_url}
                      target="_blank"
                      rel="noreferrer"
                      className="soft-button"
                      style={{ fontSize: 12, padding: "5px 9px" }}
                    >
                      <IpExternal size={12} /> 仓库
                    </a>
                    {item.status !== "promoted" && (
                      <Link
                        href={`/apps/developer/publish?github=${encodeURIComponent(item.html_url)}`}
                        className="soft-button"
                        style={{ fontSize: 12, padding: "5px 9px" }}
                      >
                        发布预填
                      </Link>
                    )}
                    {item.status !== "todo_promote" && item.status !== "promoted" && (
                      <button
                        type="button"
                        className="primary-button"
                        style={{ fontSize: 12, padding: "5px 10px" }}
                        disabled={busy}
                        onClick={() =>
                          void mutate({ action: "mark_todo", repoKey: item.repo_key }, `已将 ${item.repo_full_name} 加入上架待办`)
                        }
                      >
                        <IpCheck size={12} /> 加入待办
                      </button>
                    )}
                    {item.status === "todo_promote" && (
                      <button
                        type="button"
                        className="soft-button"
                        style={{ fontSize: 12, padding: "5px 10px" }}
                        disabled={busy}
                        onClick={() =>
                          void mutate({ action: "mark_promoted", repoKey: item.repo_key }, `已标记 ${item.repo_full_name} 为已转正`)
                        }
                      >
                        标为已转正
                      </button>
                    )}
                    {item.status !== "ignored" ? (
                      <button
                        type="button"
                        className="admin-user-delete"
                        style={{ fontSize: 12, padding: "5px 9px" }}
                        disabled={busy}
                        onClick={() =>
                          void mutate({ action: "ignore", repoKey: item.repo_key }, `已忽略 ${item.repo_full_name}`)
                        }
                      >
                        <IpClose size={12} /> 忽略
                      </button>
                    ) : (
                      <button
                        type="button"
                        className="soft-button"
                        style={{ fontSize: 12, padding: "5px 9px" }}
                        disabled={busy}
                        onClick={() =>
                          void mutate({ action: "restore_cached", repoKey: item.repo_key }, `已恢复 ${item.repo_full_name} 为缓存状态`)
                        }
                      >
                        恢复缓存
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
