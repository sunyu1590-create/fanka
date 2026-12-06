"use client";

import { useCallback, useEffect, useState } from "react";

type AdminTab = "apps" | "files" | "reports" | "developers" | "sections" | "config";

export default function AdminAppsCenter() {
  const [tab, setTab] = useState<AdminTab>("apps");
  const [apps, setApps] = useState<Array<{ id: string; name: string; slug: string; status: string; review_status: string }>>([]);
  const [files, setFiles] = useState<Array<{ id: string; original_filename: string; scan_status: string; review_status: string; is_public_ready: boolean }>>([]);
  const [reports, setReports] = useState<Array<{ id: string; app_id: string; reason_code: string; status: string; details: string | null }>>([]);
  const [developers, setDevelopers] = useState<Array<{ id: string; display_name: string; verification_status: string }>>([]);
  const [sections, setSections] = useState<Array<{ section_key: string; title: string; sort_order: number; limit_count: number; enabled: boolean }>>([]);
  const [config, setConfig] = useState<Record<string, unknown> | null>(null);

  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [confirmBatch, setConfirmBatch] = useState<{ targetStatus: "published" | "suspended"; reason: string } | null>(null);
  const [maxFileMb, setMaxFileMb] = useState("100");
  const [notice, setNotice] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const authHeader = (): Record<string, string> => {
    const token = typeof window !== "undefined" ? localStorage.getItem("heika_access_token") : null;
    return token ? { Authorization: `Bearer ${token}` } : {};
  };

  const loadView = useCallback(async () => {
    setLoading(true);
    setNotice(null);
    try {
      if (tab === "config") {
        const res = await fetch("/api/v1/admin/apps/config", { headers: authHeader(), cache: "no-store" });
        const json = await res.json();
        if (!res.ok) throw new Error(json.error || "无权读取配置");
        setConfig(json.data?.config || null);
        if (json.data?.config?.maxFileBytes) {
          setMaxFileMb(String(Math.round(Number(json.data.config.maxFileBytes) / (1024 * 1024))));
        }
        return;
      }
      const res = await fetch(`/api/v1/admin/apps?view=${tab}`, { headers: authHeader(), cache: "no-store" });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "加载失败");
      if (tab === "apps") setApps(json.data?.apps || []);
      if (tab === "files") setFiles(json.data?.files || []);
      if (tab === "reports") setReports(json.data?.reports || []);
      if (tab === "developers") setDevelopers(json.data?.developers || []);
      if (tab === "sections") setSections(json.data?.sections || []);
    } catch (e) {
      setNotice(e instanceof Error ? e.message : "加载失败");
    } finally {
      setLoading(false);
    }
  }, [tab]);

  useEffect(() => {
    void loadView();
  }, [loadView]);

  async function executeBatch() {
    if (!confirmBatch || !selectedIds.length) return;
    const res = await fetch("/api/v1/admin/apps", {
      method: "POST",
      headers: { "Content-Type": "application/json", ...authHeader() },
      body: JSON.stringify({
        op: "batch_review",
        appIds: selectedIds,
        targetStatus: confirmBatch.targetStatus,
        reason: confirmBatch.reason,
      }),
    });
    const json = await res.json();
    setConfirmBatch(null);
    if (!res.ok) {
      setNotice(json.error || "批量操作失败");
      return;
    }
    const results = (json.data?.results || []) as Array<{ ok: boolean }>;
    const okCount = results.filter((r) => r.ok).length;
    setNotice(`批量操作完成：成功 ${okCount}/${results.length} 项`);
    setSelectedIds([]);
    await loadView();
  }

  async function saveMaxFileMb() {
    const mb = Number(maxFileMb);
    if (!Number.isFinite(mb) || mb < 1 || mb > 2048) {
      setNotice("文件上限须为 1 - 2048 MB");
      return;
    }
    const res = await fetch("/api/v1/admin/apps/config", {
      method: "PATCH",
      headers: { "Content-Type": "application/json", ...authHeader() },
      body: JSON.stringify({ max_file_bytes: Math.round(mb * 1024 * 1024) }),
    });
    const json = await res.json();
    if (!res.ok) setNotice(json.error || "更新配置失败");
    else {
      setConfig(json.data?.config || null);
      setNotice(`单文件上限已实时更新为 ${mb} MB`);
    }
  }

  async function toggleFlag(key: string, current: boolean) {
    const res = await fetch("/api/v1/admin/apps/config", {
      method: "PATCH",
      headers: { "Content-Type": "application/json", ...authHeader() },
      body: JSON.stringify({ [key]: !current }),
    });
    const json = await res.json();
    if (!res.ok) setNotice(json.error || "开关切换失败");
    else {
      setConfig(json.data?.config || null);
      setNotice("功能开关已实时更新并记录审计日志");
    }
  }

  return (
    <div style={{ padding: 16 }}>
      <h2 style={{ fontSize: 18, fontWeight: 700, marginBottom: 12 }}>HEIKA APPS 应用管理台</h2>

      <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginBottom: 16 }}>
        {([
          ["apps", "应用与审核"],
          ["files", "文件扫描"],
          ["reports", "举报处理"],
          ["developers", "开发者认证"],
          ["sections", "首页栏目"],
          ["config", "限额与开关"],
        ] as const).map(([key, label]) => (
          <button
            key={key}
            type="button"
            onClick={() => setTab(key)}
            style={{
              padding: "6px 12px",
              borderRadius: 8,
              border: "1px solid var(--line, #ddd)",
              fontWeight: tab === key ? 700 : 400,
            }}
          >
            {label}
          </button>
        ))}
      </div>

      {notice && <div style={{ padding: 10, borderRadius: 8, border: "1px solid var(--line, #ddd)", marginBottom: 12 }}>{notice}</div>}
      {loading && <p style={{ opacity: 0.7 }}>正在加载…</p>}

      {!loading && tab === "apps" && (
        <div>
          {selectedIds.length > 0 && (
            <div style={{ display: "flex", gap: 8, marginBottom: 12, alignItems: "center" }}>
              <span style={{ fontSize: 13 }}>已选 {selectedIds.length} 项：</span>
              <button type="button" onClick={() => setConfirmBatch({ targetStatus: "published", reason: "批量审核上架" })}>批量上架</button>
              <button type="button" onClick={() => setConfirmBatch({ targetStatus: "suspended", reason: "批量紧急下架" })}>批量紧急下架</button>
            </div>
          )}

          {confirmBatch && (
            <div role="dialog" aria-modal="true" style={{ padding: 12, borderRadius: 10, border: "2px solid #d97706", marginBottom: 12 }}>
              <p style={{ fontSize: 13, marginBottom: 8 }}>
                确认对选中的 <b>{selectedIds.length}</b> 个应用执行 <b>{confirmBatch.targetStatus}</b>？此操作将写入审计日志。
              </p>
              <div style={{ display: "flex", gap: 8 }}>
                <button type="button" onClick={() => void executeBatch()}>确认执行</button>
                <button type="button" onClick={() => setConfirmBatch(null)}>取消</button>
              </div>
            </div>
          )}

          <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
            {apps.map((a) => {
              const checked = selectedIds.includes(a.id);
              return (
                <label key={a.id} style={{ display: "flex", gap: 10, alignItems: "center", padding: 10, borderRadius: 8, border: "1px solid var(--line, #e5e5e5)" }}>
                  <input
                    type="checkbox"
                    checked={checked}
                    onChange={() =>
                      setSelectedIds((prev) => (checked ? prev.filter((x) => x !== a.id) : [...prev, a.id]))
                    }
                  />
                  <strong>{a.name}</strong>
                  <span style={{ fontSize: 12, opacity: 0.75 }}>{a.status} / {a.review_status}</span>
                </label>
              );
            })}
          </div>
        </div>
      )}

      {!loading && tab === "files" && (
        <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
          {files.map((f) => (
            <div key={f.id} style={{ padding: 10, borderRadius: 8, border: "1px solid var(--line, #e5e5e5)", fontSize: 13 }}>
              <b>{f.original_filename}</b> · 扫描：{f.scan_status} · 审核：{f.review_status} · 可公开：{f.is_public_ready ? "是" : "否"}
            </div>
          ))}
        </div>
      )}

      {!loading && tab === "reports" && (
        <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
          {reports.map((r) => (
            <div key={r.id} style={{ padding: 10, borderRadius: 8, border: "1px solid var(--line, #e5e5e5)", fontSize: 13 }}>
              原因：<b>{r.reason_code}</b> · 状态：{r.status} {r.details ? `· ${r.details}` : ""}
            </div>
          ))}
        </div>
      )}

      {!loading && tab === "developers" && (
        <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
          {developers.map((d) => (
            <div key={d.id} style={{ padding: 10, borderRadius: 8, border: "1px solid var(--line, #e5e5e5)", fontSize: 13 }}>
              <b>{d.display_name}</b> · 认证：{d.verification_status}
            </div>
          ))}
        </div>
      )}

      {!loading && tab === "sections" && (
        <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
          {sections.map((s) => (
            <div key={s.section_key} style={{ padding: 10, borderRadius: 8, border: "1px solid var(--line, #e5e5e5)", display: "flex", justifyContent: "space-between", fontSize: 13 }}>
              <span><b>{s.title}</b>（{s.section_key}）· 排序 {s.sort_order} · 数量 {s.limit_count}</span>
              <button
                type="button"
                onClick={async () => {
                  await fetch("/api/v1/admin/apps", {
                    method: "POST",
                    headers: { "Content-Type": "application/json", ...authHeader() },
                    body: JSON.stringify({ op: "update_section", sectionKey: s.section_key, enabled: !s.enabled }),
                  });
                  await loadView();
                }}
              >
                {s.enabled ? "已启用（点击停用）" : "已停用（点击启用）"}
              </button>
            </div>
          ))}
        </div>
      )}

      {!loading && tab === "config" && config && (
        <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
          <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
            <label style={{ fontSize: 13 }}>单文件上限（MB）：</label>
            <input value={maxFileMb} onChange={(e) => setMaxFileMb(e.target.value)} style={{ width: 90, padding: 6 }} />
            <button type="button" onClick={() => void saveMaxFileMb()}>保存上限</button>
          </div>
          {([
            ["apps_enabled", "appsEnabled", "应用子平台总开关"],
            ["apps_developer_enabled", "appsDeveloperEnabled", "开发者工作台开关"],
            ["apps_paid_enabled", "appsPaidEnabled", "应用付费分发开关"],
            ["apps_scanner_required", "appsScannerRequired", "强制外部文件安全扫描"],
          ] as const).map(([dbKey, propKey, label]) => {
            const val = Boolean(config[propKey]);
            return (
              <div key={dbKey} style={{ display: "flex", justifyContent: "space-between", padding: 10, borderRadius: 8, border: "1px solid var(--line, #e5e5e5)" }}>
                <span style={{ fontSize: 13 }}>{label}</span>
                <button type="button" onClick={() => void toggleFlag(dbKey, val)}>
                  {val ? "已开启" : "已关闭"}
                </button>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
