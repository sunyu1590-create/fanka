"use client";

import { useCallback, useEffect, useState } from "react";
import { IpApplication, IpCheck, IpClose, IpRefresh, IpShield } from "../apps/IconParkIcons";
import { cloudRequest } from "@/lib/cloud";
import { promptInApp } from "@/lib/in-app-dialog";
import { useCuratedPrefs } from "@/lib/apps-curated-prefs";

type AdminAppsState = {
  pendingRevisions: {
    id: string;
    app_id: string;
    revision_number: number;
    name: string;
    tagline: string;
    description: string;
    submitted_at: string;
    apps?: { slug: string } | null;
    icon_url?: string | null;
    cover_url?: string | null;
    screenshots?: string[];
    privacy_summary?: string;
    channels?: { channel_type: string; label: string; url: string | null; safety_status: string }[];
    previousPublic?: { name: string; tagline: string; description: string; icon_url?: string | null; cover_url?: string | null; screenshots?: string[]; privacy_summary?: string } | null;
  }[];
  apps: { id: string; slug: string; status: string; featured: boolean; pricing_type: string; acquisition_count: number }[];
  sections: { section_key: string; title: string; enabled: boolean; sort_order: number; max_items: number }[];
  settings: { appsEnabled: boolean; maxFileBytes: number };
  quarantinedFiles?: { id: string; app_id: string; file_name: string; size_bytes: number; sha256: string; scan_status: string; scan_summary: string | null; created_at: string }[];
  reports?: { id: string; app_id: string; reason: string; status: string; created_at: string }[];
  developers?: { id: string; slug: string; display_name: string; verified: boolean; status: string }[];
  audits?: { id: string; target_type: string; target_id: string; action: string; reason: string | null; created_at: string }[];
  reviews?: { id: string; app_id: string; rating: number; body: string; status: string; created_at: string; profiles?: { nickname?: string } | null }[];
  diagnostics?: { pendingRevisionCount: number; quarantinedFileCount: number; openReportCount: number };
};

export default function AdminAppsCenter() {
  const { prefs: curatedPrefs } = useCuratedPrefs();
  const [data, setData] = useState<AdminAppsState | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const [maxMb, setMaxMb] = useState("100");
  const [appSearch, setAppSearch] = useState("");
  const [appStatusFilter, setAppStatusFilter] = useState("all");

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const res = await cloudRequest("/api/v1/admin/apps") as AdminAppsState | null;
      if (!res) throw new Error("应用中心管理数据加载失败");
      setData(res);
      setMaxMb(String(Math.round((res.settings?.maxFileBytes || 104857600) / (1024 * 1024))));
    } catch (e) {
      setError(e instanceof Error ? e.message : "加载失败");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const act = async (payload: Record<string, unknown>, msg: string) => {
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await cloudRequest("/api/v1/admin/apps", payload, "PATCH");
      setNotice(msg);
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : "操作失败");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="admin-users-wb">
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
        <h2 style={{ margin: 0, fontSize: 16, display: "flex", alignItems: "center", gap: 6 }}>
          <IpApplication size={16} /> 应用分发管理
        </h2>
        <button type="button" className="soft-button" onClick={() => void load()} disabled={loading}>
          <IpRefresh size={14} /> 刷新
        </button>
      </div>

      {error && <p className="moderation-feedback error" role="alert">{error}</p>}
      {notice && <p className="moderation-feedback" role="status">{notice}</p>}

      {loading || !data ? (
        <p className="moderation-empty">正在加载应用管理数据…</p>
      ) : (
        <>
          {data.diagnostics && (
            <div className="admin-users-stats">
              <div className="admin-users-stat-card"><strong>{data.diagnostics.pendingRevisionCount}</strong><span>待审修订</span></div>
              <div className="admin-users-stat-card"><strong>{data.diagnostics.quarantinedFileCount}</strong><span>待核验安装包</span></div>
              <div className="admin-users-stat-card"><strong>{data.diagnostics.openReportCount}</strong><span>待处理举报</span></div>
            </div>
          )}
          <section className="admin-user-detail-section">
            <h3>全局开关与上传上限</h3>
            <div style={{ display: "flex", gap: 10, flexWrap: "wrap", alignItems: "center" }}>
              <button
                type="button"
                className="soft-button"
                disabled={busy}
                onClick={() => void act({ action: "update_settings", appsEnabled: !data.settings.appsEnabled }, "已更新应用中心开关")}
              >
                {data.settings.appsEnabled ? "当前已开启（点击关闭）" : "当前已关闭（点击开启）"}
              </button>
              <input type="number" min={1} max={2048} value={maxMb} onChange={(e) => setMaxMb(e.target.value)} style={{ width: 90 }} aria-label="单文件上限 MB" />
              <button
                type="button"
                className="primary-button"
                disabled={busy}
                onClick={() => void act({ action: "update_settings", maxFileMb: Number(maxMb) }, `已更新单文件上限为 ${maxMb} MB`)}
              >
                保存上限 (MB)
              </button>
            </div>
          </section>

          <section className="admin-user-detail-section">
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
              <h3 style={{ margin: 0 }}>待审核修订队列（{data.pendingRevisions.length}）</h3>
              <span style={{ fontSize: 11.5, color: "var(--muted)", border: "1px solid var(--line)", padding: "2px 8px", borderRadius: 7 }}>
                审核精选预览：{curatedPrefs.audit.enableCuratedPreview ? "已开启" : "已关闭（默认客观审核）"}{curatedPrefs.audit.showCuratedBadgeOverlay ? " · 叠加精选标识" : ""}
              </span>
            </div>
            {data.pendingRevisions.length ? data.pendingRevisions.map((rev) => (
              <div key={rev.id} style={{ display: "grid", gap: 8, borderTop: "1px solid var(--line)", paddingTop: 10 }}>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
                  <div>
                    <strong>{rev.name}</strong> <small style={{ color: "var(--muted)" }}>({rev.apps?.slug}) · 修订 #{rev.revision_number}</small>
                    <div style={{ fontSize: 12, color: "var(--muted)" }}>{rev.tagline}</div>
                    {curatedPrefs.audit.showCuratedBadgeOverlay && (
                      <span style={{ display: "inline-block", marginTop: 4, fontSize: 11, color: "var(--apps-gold, #C9A86A)", border: "1px solid rgba(197,166,101,0.38)", borderRadius: 10, padding: "1px 7px" }}>
                        精选位预览辅助
                      </span>
                    )}
                  </div>
                  <div style={{ display: "flex", gap: 6 }}>
                    <button type="button" className="primary-button" disabled={busy} onClick={() => void act({ action: "approve_revision", revisionId: rev.id, note: "审核通过" }, "已原子切换公开版本")}>
                      <IpCheck size={13} /> 通过
                    </button>
                    <button
                      type="button"
                      className="soft-button"
                      disabled={busy}
                      onClick={async () => {
                        const reason = await promptInApp("请输入驳回原因（至少 3 个字）", "", { title: "驳回应用修订" });
                        if (reason && reason.trim().length >= 3) {
                          void act({ action: "reject_revision", revisionId: rev.id, reason: reason.trim() }, "已驳回该修订（不影响原公开版本）");
                        }
                      }}
                    >
                      <IpClose size={13} /> 驳回
                    </button>
                    <button
                      type="button"
                      className="soft-button"
                      disabled={busy}
                      onClick={async () => {
                        const reason = await promptInApp("请输入需修改的建议（至少 3 字）", "", { title: "退回修改" });
                        if (reason && reason.trim().length >= 3) {
                          void act({ action: "request_changes", revisionId: rev.id, reason: reason.trim() }, "已退回开发者修改");
                        }
                      }}
                    >
                      退回修改
                    </button>
                  </div>
                </div>
                {curatedPrefs.audit.enableCuratedPreview && (rev.cover_url || rev.icon_url) && (
                  <div style={{ display: "flex", alignItems: "center", gap: 10, padding: 8, borderRadius: 9, border: "1px solid rgba(197,166,101,0.3)", background: "rgba(255,255,255,0.02)", fontSize: 12 }}>
                    {rev.cover_url && <img src={rev.cover_url} alt="精选封面预览" style={{ width: 96, height: 54, objectFit: "cover", borderRadius: 7 }} />}
                    <div>
                      <strong>精选播放预览（由设置中心控制）</strong>
                      <div style={{ color: "var(--muted)", fontSize: 11.5 }}>{rev.name} · {rev.tagline || "无简介"}</div>
                    </div>
                  </div>
                )}
                {rev.channels && rev.channels.length > 0 && (
                  <div style={{ fontSize: 12, color: "var(--muted)", display: "grid", gap: 3 }}>
                    <strong>关联分发渠道：</strong>
                    {rev.channels.map((ch, idx) => (
                      <div key={idx}>• [{ch.channel_type}] {ch.label} {ch.url ? `→ ${ch.url}` : "(黑卡托管文件)"}</div>
                    ))}
                  </div>
                )}
                {rev.previousPublic && (
                  <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8, fontSize: 12, padding: 8, borderRadius: 11, background: "color-mix(in srgb, var(--ink) 4%, var(--surface))" }}>
                    <div>
                      <strong>当前公开版本</strong>
                      <div>名称：{rev.previousPublic.name}</div>
                      <div>简介：{rev.previousPublic.tagline}</div>
                      <div>正文：{(rev.previousPublic.description || "").slice(0, 100)}</div>
                      <div>截图：{rev.previousPublic.screenshots?.length || 0} 张 · 隐私：{(rev.previousPublic.privacy_summary || "无").slice(0, 40)}</div>
                    </div>
                    <div>
                      <strong>待审新修订</strong>
                      <div>名称：{rev.name}</div>
                      <div>简介：{rev.tagline}</div>
                      <div>正文：{(rev.description || "").slice(0, 100)}</div>
                      <div>截图：{rev.screenshots?.length || 0} 张 · 隐私：{(rev.privacy_summary || "无").slice(0, 40)}</div>
                      {rev.screenshots && rev.screenshots.length > 0 && (
                        <div style={{ display: "flex", gap: 4, flexWrap: "wrap", marginTop: 4 }}>
                          {rev.screenshots.slice(0, 4).map((u) => <img key={u} src={u} alt="待审截图" style={{ width: 54, height: 36, objectFit: "cover", borderRadius: 7 }} />)}
                        </div>
                      )}
                    </div>
                  </div>
                )}
              </div>
            )) : <small style={{ color: "var(--muted)" }}>暂无待审核应用修订</small>}
          </section>

          <section className="admin-user-detail-section">
            <h3>待人工安全放行安装包（{data.quarantinedFiles?.length || 0}）</h3>
            {data.quarantinedFiles && data.quarantinedFiles.length > 0 ? data.quarantinedFiles.map((f) => (
              <div key={f.id} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10, flexWrap: "wrap", borderTop: "1px solid var(--line)", paddingTop: 8, fontSize: 13 }}>
                <div style={{ minWidth: 0, flex: 1 }}>
                  <strong>{f.file_name}</strong> <small style={{ color: "var(--muted)" }}>({(f.size_bytes / (1024 * 1024)).toFixed(2)} MB · {f.scan_status})</small>
                  <div style={{ fontSize: 11, color: "var(--muted)", wordBreak: "break-all" }}>SHA-256: {f.sha256}</div>
                  {f.scan_summary && <div style={{ fontSize: 12, color: "var(--muted)" }}>{f.scan_summary}</div>}
                </div>
                <button
                  type="button"
                  className="primary-button"
                  disabled={busy}
                  onClick={async () => {
                    const note = await promptInApp("请输入安全核验备注（可选）", "人工核验通过", { title: "放行托管安装包" });
                    if (note !== null) {
                      void act({ action: "approve_file_scan", fileId: f.id, reason: note.trim() || "人工核验通过" }, `已放行安装包 ${f.file_name}`);
                    }
                  }}
                >
                  <IpCheck size={13} /> 标记安全并放行
                </button>
                <button
                  type="button"
                  className="admin-user-delete"
                  disabled={busy}
                  onClick={async () => {
                    const reason = await promptInApp("请输入拒绝/召回原因（至少 2 字）", "安全核验未通过", { title: "拒绝并召回安装包", danger: true });
                    if (reason && reason.trim().length >= 2) {
                      void act({ action: "reject_file_scan", fileId: f.id, reason: reason.trim() }, `已标记恶意并召回 ${f.file_name}`);
                    }
                  }}
                >
                  <IpClose size={13} /> 拒绝召回
                </button>
              </div>
            )) : <small style={{ color: "var(--muted)" }}>当前无待放行的隔离安装包</small>}
          </section>

          <section className="admin-user-detail-section">
            <h3>首页栏目配置</h3>
            {data.sections.map((sec) => (
              <div key={sec.section_key} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", fontSize: 13, borderTop: "1px solid var(--line)", paddingTop: 6 }}>
                <span><strong>{sec.title}</strong> ({sec.section_key}) · 上限 {sec.max_items}</span>
                <button
                  type="button"
                  className="soft-button"
                  disabled={busy}
                  onClick={() => void act({ action: "update_section", sectionKey: sec.section_key, enabled: !sec.enabled }, `已${sec.enabled ? "停用" : "启用"}栏目「${sec.title}」`)}
                >
                  {sec.enabled ? "已启用" : "已停用"}
                </button>
              </div>
            ))}
          </section>

          <section className="admin-user-detail-section">
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
              <h3 style={{ margin: 0 }}>已登记应用（{data.apps.length}）</h3>
              <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                <input value={appSearch} onChange={(e) => setAppSearch(e.target.value)} placeholder="按 slug 筛选…" style={{ width: 150, fontSize: 12 }} />
                {(["all", "published", "pending_review", "draft", "suspended"] as const).map((st) => (
                  <button key={st} type="button" className={appStatusFilter === st ? "primary-button" : "soft-button"} style={{ fontSize: 11, padding: "3px 8px" }} onClick={() => setAppStatusFilter(st)}>
                    {st === "all" ? "全部" : st}
                  </button>
                ))}
              </div>
            </div>
            {data.apps.filter((a) => (appStatusFilter === "all" || a.status === appStatusFilter) && (!appSearch.trim() || a.slug.toLowerCase().includes(appSearch.trim().toLowerCase()))).map((a) => (
              <div key={a.id} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, flexWrap: "wrap", fontSize: 13, borderTop: "1px solid var(--line)", paddingTop: 6 }}>
                <span><strong>{a.slug}</strong> · {a.status}{a.featured ? " · ★精选" : ""} · 获取 {a.acquisition_count}</span>
                <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                  {a.status === "published" && (
                    <button
                      type="button"
                      className="soft-button"
                      disabled={busy}
                      onClick={() => void act({ action: "toggle_featured", appId: a.id, featured: !a.featured }, a.featured ? `已取消 ${a.slug} 精选推荐` : `已设 ${a.slug} 为精选推荐`)}
                    >
                      {a.featured ? "取消精选" : "设为精选"}
                    </button>
                  )}
                  {a.status === "published" && (
                    <button
                      type="button"
                      className="admin-user-delete"
                      disabled={busy}
                      onClick={async () => {
                        const reason = await promptInApp("请输入紧急下架原因（至少 3 个字）", "", { title: "紧急下架应用", danger: true });
                        if (reason && reason.trim().length >= 3) {
                          void act({ action: "takedown_app", appId: a.id, reason: reason.trim() }, `已紧急下架 ${a.slug}`);
                        }
                      }}
                    >
                      <IpShield size={12} /> 紧急下架
                    </button>
                  )}
                  {a.status === "suspended" && (
                    <button
                      type="button"
                      className="primary-button"
                      disabled={busy}
                      onClick={async () => {
                        const reason = await promptInApp("请输入恢复上架原因", "整改复核通过", { title: "恢复应用上架" });
                        if (reason && reason.trim().length >= 2) {
                          void act({ action: "restore_app", appId: a.id, reason: reason.trim() }, `已恢复 ${a.slug}`);
                        }
                      }}
                    >
                      恢复上架
                    </button>
                  )}
                </div>
              </div>
            ))}
          </section>

          <section className="admin-user-detail-section">
            <h3>待处理应用举报（{data.reports?.length || 0}）</h3>
            {data.reports && data.reports.length > 0 ? data.reports.map((r) => (
              <div key={r.id} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, flexWrap: "wrap", fontSize: 13, borderTop: "1px solid var(--line)", paddingTop: 6 }}>
                <span><strong>{r.reason}</strong> <small style={{ color: "var(--muted)" }}>· {new Date(r.created_at).toLocaleString("zh-CN")}</small></span>
                <div style={{ display: "flex", gap: 6 }}>
                  <button type="button" className="primary-button" disabled={busy} onClick={() => void act({ action: "resolve_report", reportId: r.id, resolution: "resolved", note: "核实处理" }, "已标记举报为已处理")}>处理完成</button>
                  <button type="button" className="soft-button" disabled={busy} onClick={() => void act({ action: "resolve_report", reportId: r.id, resolution: "dismissed", note: "未发现违规" }, "已驳回该举报")}>驳回</button>
                </div>
              </div>
            )) : <small style={{ color: "var(--muted)" }}>暂无待处理应用举报</small>}
          </section>

          <section className="admin-user-detail-section">
            <h3>开发者认证管理（{data.developers?.length || 0}）</h3>
            {data.developers && data.developers.length > 0 ? data.developers.map((d) => (
              <div key={d.id} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", fontSize: 13, borderTop: "1px solid var(--line)", paddingTop: 6 }}>
                <span><strong>{d.display_name}</strong> ({d.slug}) · {d.verified ? "已认证" : "未认证"}</span>
                <div style={{ display: "flex", gap: 6 }}>
                  <button
                    type="button"
                    className="soft-button"
                    disabled={busy}
                    onClick={() => void act({ action: "verify_developer", developerId: d.id, verified: !d.verified }, d.verified ? `已取消 ${d.display_name} 认证` : `已认证开发者 ${d.display_name}`)}
                  >
                    {d.verified ? "取消认证" : "授予认证"}
                  </button>
                  <button
                    type="button"
                    className={d.status === "suspended" ? "primary-button" : "admin-user-delete"}
                    disabled={busy}
                    onClick={() => void act({ action: "toggle_developer_status", developerId: d.id, status: d.status === "suspended" ? "active" : "suspended" }, d.status === "suspended" ? `已解封 ${d.display_name}` : `已封禁 ${d.display_name}`)}
                  >
                    {d.status === "suspended" ? "解封" : "封禁"}
                  </button>
                </div>
              </div>
            )) : <small style={{ color: "var(--muted)" }}>暂无已入驻开发者</small>}
          </section>

          <section className="admin-user-detail-section">
            <h3>应用评价审核（{data.reviews?.length || 0}）</h3>
            {data.reviews && data.reviews.length > 0 ? data.reviews.slice(0, 15).map((rv) => (
              <div key={rv.id} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, flexWrap: "wrap", fontSize: 12, borderTop: "1px solid var(--line)", paddingTop: 6 }}>
                <span><strong>{rv.profiles?.nickname || "用户"}</strong> · {"★".repeat(rv.rating)} · {rv.body.slice(0, 80)} <small style={{ color: "var(--muted)" }}>({rv.status})</small></span>
                <button
                  type="button"
                  className="soft-button"
                  style={{ fontSize: 11 }}
                  disabled={busy}
                  onClick={() => void act({ action: "moderate_review", reviewId: rv.id, status: rv.status === "visible" ? "hidden" : "visible" }, rv.status === "visible" ? "已隐藏该评价" : "已恢复该评价")}
                >
                  {rv.status === "visible" ? "隐藏" : "恢复"}
                </button>
              </div>
            )) : <small style={{ color: "var(--muted)" }}>暂无用户评价</small>}
          </section>

          <section className="admin-user-detail-section">
            <h3>最近审计日志（{data.audits?.length || 0}）</h3>
            {data.audits && data.audits.length > 0 ? data.audits.slice(0, 15).map((ev) => (
              <div key={ev.id} style={{ fontSize: 12, color: "var(--muted)", borderTop: "1px solid var(--line)", paddingTop: 5 }}>
                <strong>{ev.action}</strong> · {ev.target_type} ({ev.target_id.slice(0, 8)}…) {ev.reason ? `· ${ev.reason}` : ""} · {new Date(ev.created_at).toLocaleString("zh-CN")}
              </div>
            )) : <small style={{ color: "var(--muted)" }}>暂无审计日志</small>}
          </section>
        </>
      )}
    </div>
  );
}
