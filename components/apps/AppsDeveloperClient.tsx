"use client";

import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { LogIn, Plus, RefreshCw, RotateCcw, Upload, UserPlus, Users } from "lucide-react";
import { cloudRequest } from "@/lib/cloud";
import AppsShell from "./AppsShell";
import ChoiceSelect, { ChoiceMultiSelect } from "../ChoiceSelect";
import { confirmInApp } from "@/lib/in-app-dialog";

type DeveloperData = {
  developer: { id: string; slug: string; display_name: string; bio: string; website_url: string | null; verified: boolean } | null;
  role?: "owner" | "maintainer" | "viewer" | null;
  categories?: { id: number; slug: string; name: string }[];
  members?: { user_id: string; role: string; created_at: string }[];
  myStoreProducts: { id: string; title: string; price_points: number; status: string }[];
  storeEarnings: { status: string; available_cents: number; pending_cents: number; total_earned_cents: number } | null;
  apps: {
    id: string;
    slug: string;
    status: string;
    category_id?: number | null;
    is_open_source?: boolean;
    license?: string | null;
    pricing_type: string;
    view_count: number;
    acquisition_count: number;
    revisions: { id: string; revision_number: number; status: string; name: string; tagline: string; description: string; icon_url?: string | null; cover_url?: string | null; video_url?: string | null; screenshots?: string[]; features?: string[]; privacy_summary?: string; review_note: string | null }[];
    versions: { id: string; version_name: string; version_code: number; status?: string; is_latest?: boolean }[];
    channels: { id: string; channel_type: string; label: string; url: string | null }[];
    productLinks: { product_id: string; entitlement_key: string }[];
    files?: { id: string; file_name: string; size_bytes: number; sha256: string; scan_status: string; recalled: boolean }[];
  }[];
  stats: { totalApps: number; totalViews: number; totalAcquisitions: number; storageUsedBytes?: number; storageQuotaBytes?: number };
};

const STEPS = [
  "1. 基础资料",
  "2. 展示资料",
  "3. 分发渠道",
  "4. 版本兼容",
  "5. 商城权益",
  "6. 合规隐私",
  "7. 预览提交",
];

const DRAFT_KEY = "heika-apps-publisher-draft-v1";

export default function AppsDeveloperClient() {
  const searchParams = useSearchParams();
  const suffix = searchParams?.get("app") === "1" ? "?app=1" : "";

  const [data, setData] = useState<DeveloperData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);

  const [devName, setDevName] = useState("");
  const [devBio, setDevBio] = useState("");
  const [devSite, setDevSite] = useState("");
  const [devAvatar, setDevAvatar] = useState("");
  const [devEmail, setDevEmail] = useState("");
  const [editingDevProfile, setEditingDevProfile] = useState(false);
  const [permissionsText, setPermissionsText] = useState("");
  const [memberSearch, setMemberSearch] = useState("");
  const [memberCandidates, setMemberCandidates] = useState<{ id: string; nickname: string }[]>([]);

  const [step, setStep] = useState(0);
  const [editingAppId, setEditingAppId] = useState<string | null>(null);
  const [appName, setAppName] = useState("");
  const [appTagline, setAppTagline] = useState("");
  const [appDesc, setAppDesc] = useState("");
  const [appIconUrl, setAppIconUrl] = useState("");
  const [appCoverUrl, setAppCoverUrl] = useState("");
  const [appPricing, setAppPricing] = useState("free");
  const [storeProductIds, setStoreProductIds] = useState<string[]>([]);
  const [uploadProgress, setUploadProgress] = useState<number | null>(null);
  const uploadXhrRef = useRef<XMLHttpRequest | null>(null);
  const [memberUserId, setMemberUserId] = useState("");
  const [memberRole, setMemberRole] = useState("maintainer");
  const [appCategoryId, setAppCategoryId] = useState("");
  const [appOpenSource, setAppOpenSource] = useState(false);
  const [appLicense, setAppLicense] = useState("");
  const [appVideoUrl, setAppVideoUrl] = useState("");
  const [screenshotsText, setScreenshotsText] = useState("");
  const [featuresText, setFeaturesText] = useState("");
  const [channelsList, setChannelsList] = useState<{ channelType: string; label: string; url: string }[]>([
    { channelType: "web_app", label: "Web 在线体验", url: "" },
  ]);
  const [versionName, setVersionName] = useState("1.0.0");
  const [versionChangelog, setVersionChangelog] = useState("");
  const [versionMinOs, setVersionMinOs] = useState("");
  const [versionArchs, setVersionArchs] = useState("Web / 跨平台");
  const [privacySummary, setPrivacySummary] = useState("");

  // 自动恢复本地草稿
  useEffect(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(DRAFT_KEY) || "null");
      if (saved && typeof saved === "object" && saved.appName) {
        setAppName(saved.appName || "");
        setAppTagline(saved.appTagline || "");
        setAppDesc(saved.appDesc || "");
        setPrivacySummary(saved.privacySummary || "");
      }
    } catch { /* ignore */ }
  }, []);

  useEffect(() => {
    if (!appName && !appDesc) return;
    const t = window.setTimeout(() => {
      try {
        localStorage.setItem(DRAFT_KEY, JSON.stringify({ appName, appTagline, appDesc, privacySummary }));
      } catch { /* ignore */ }
    }, 500);
    return () => window.clearTimeout(t);
  }, [appName, appTagline, appDesc, privacySummary]);

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const res = await cloudRequest("/api/v1/apps/developer") as DeveloperData | null;
      if (!res) throw new Error("请先登录访问开发者工作台");
      setData(res);
      if (res.developer) {
        setDevName(res.developer.display_name);
        setDevBio(res.developer.bio || "");
        setDevSite(res.developer.website_url || "");
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : "加载失败");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const registerDev = async (e: FormEvent) => {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      await cloudRequest("/api/v1/apps/developer", {
        action: "register_developer",
        displayName: devName.trim(),
        bio: devBio.trim(),
        websiteUrl: devSite.trim() || null,
        avatarUrl: devAvatar.trim() || null,
        contactEmail: devEmail.trim() || null,
      });
      setNotice("开发者资料已保存");
      setEditingDevProfile(false);
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : "保存失败");
    } finally {
      setBusy(false);
    }
  };

  const saveApp = async (submitForReview: boolean) => {
    if (busy || !appName.trim()) return;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const channels = channelsList
        .filter((c) => c.url.trim())
        .map((c) => ({ channelType: c.channelType, label: c.label.trim() || c.channelType, url: c.url.trim() }));
      const screenshots = screenshotsText.split(/\r?\n/).map((s) => s.trim()).filter(Boolean).slice(0, 8);
      const features = featuresText.split(/\r?\n/).map((s) => s.trim()).filter(Boolean).slice(0, 12);
      const saved = await cloudRequest("/api/v1/apps/developer", {
        action: "save_app",
        appId: editingAppId,
        name: appName.trim(),
        tagline: appTagline.trim(),
        description: appDesc.trim(),
        categoryId: appCategoryId ? Number(appCategoryId) : null,
        iconUrl: appIconUrl.trim() || null,
        coverUrl: appCoverUrl.trim() || null,
        videoUrl: appVideoUrl.trim() || null,
        screenshots,
        features,
        pricingType: appPricing,
        storeProductId: storeProductIds[0] || null,
        isOpenSource: appOpenSource,
        license: appLicense.trim() || null,
        privacySummary: privacySummary.trim(),
        permissionsSummary: permissionsText.split(/\r?\n/).map((s) => s.trim()).filter(Boolean).slice(0, 12),
        submitForReview,
        channels,
      }) as { appId?: string } | null;

      if (saved?.appId && versionName.trim()) {
        await cloudRequest("/api/v1/apps/developer", {
          action: "add_version",
          appId: saved.appId,
          versionName: versionName.trim(),
          versionCode: 1,
          changelog: versionChangelog.trim(),
          minOs: versionMinOs.trim() || null,
          architectures: versionArchs.split(/[,，/]/).map((s) => s.trim()).filter(Boolean).slice(0, 8),
        }).catch(() => undefined);
      }
      if (saved?.appId && appPricing !== "free") {
        await cloudRequest("/api/v1/apps/developer", {
          action: "link_products",
          appId: saved.appId,
          productIds: storeProductIds,
        }).catch(() => undefined);
      }

      try { localStorage.removeItem(DRAFT_KEY); } catch { /* ignore */ }
      setNotice(submitForReview ? "已提交审核；已有公开版本在审核期间保持可见" : "应用草稿已保存");
      setEditingAppId(null);
      setAppName("");
      setAppTagline("");
      setAppDesc("");
      setChannelsList([{ channelType: "web_app", label: "Web 在线体验", url: "" }]);
      setStep(0);
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : "保存失败");
    } finally {
      setBusy(false);
    }
  };

  const uploadPackage = async (appId: string, file: File) => {
    setBusy(true);
    setError("");
    setNotice("");
    setUploadProgress(0);
    try {
      const form = new FormData();
      form.append("appId", appId);
      form.append("file", file);
      const token = typeof window !== "undefined" ? localStorage.getItem("heika-access-token") : null;
      const json = await new Promise<{ data?: { file?: { fileName: string; sha256: string; scanStatus?: string } }; error?: string }>((resolve, reject) => {
        const xhr = new XMLHttpRequest();
        uploadXhrRef.current = xhr;
        xhr.open("POST", "/api/v1/apps/upload");
        if (token) xhr.setRequestHeader("Authorization", `Bearer ${token}`);
        xhr.upload.onprogress = (ev) => {
          if (ev.lengthComputable) setUploadProgress(Math.round((ev.loaded / ev.total) * 100));
        };
        xhr.onload = () => {
          try {
            const parsed = JSON.parse(xhr.responseText || "{}");
            if (xhr.status >= 200 && xhr.status < 300) resolve(parsed);
            else reject(new Error(parsed.error || "安装包上传失败"));
          } catch {
            reject(new Error("安装包上传响应解析失败"));
          }
        };
        xhr.onerror = () => reject(new Error("网络异常，安装包上传失败"));
        xhr.onabort = () => reject(new Error("已取消上传"));
        xhr.send(form);
      });
      const f = json.data?.file;
      setNotice(
        `已上传：${f?.fileName || file.name} (SHA-256: ${(f?.sha256 || "").slice(0, 12)}… · 状态：${f?.scanStatus === "clean" ? "扫描安全" : "待管理员核验放行"})`,
      );
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : "安装包上传失败");
    } finally {
      setBusy(false);
      uploadXhrRef.current = null;
      setUploadProgress(null);
    }
  };

  const toggleAppStatus = async (appId: string, currentStatus: string) => {
    setBusy(true);
    setError("");
    try {
      await cloudRequest("/api/v1/apps/developer", { action: "toggle_app_status", appId });
      setNotice(currentStatus === "published" ? "已暂时下架（草稿态）" : "已重新上架");
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : "切换状态失败");
    } finally {
      setBusy(false);
    }
  };

  const searchMemberByNickname = async () => {
    if (!memberSearch.trim()) return;
    try {
      const res = await cloudRequest(`/api/v1/apps/developer?view=search_users&q=${encodeURIComponent(memberSearch.trim())}`) as { items?: { id: string; nickname: string }[] } | null;
      setMemberCandidates(res?.items || []);
    } catch {
      setMemberCandidates([]);
    }
  };

  const deleteApp = async (appId: string, name: string) => {
    const ok = await confirmInApp(`确认移除应用「${name}」？移除后前台将不再可见。`, { title: "移除应用", danger: true });
    if (!ok) return;
    setBusy(true);
    setError("");
    try {
      await cloudRequest("/api/v1/apps/developer", { action: "delete_app", appId });
      setNotice(`已移除应用「${name}」`);
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : "移除失败");
    } finally {
      setBusy(false);
    }
  };

  const withdrawRevision = async (revisionId: string) => {
    const ok = await confirmInApp("确认撤回该待审核修订？撤回后将恢复为草稿，不影响已公开版本。", { title: "撤回待审修订" });
    if (!ok) return;
    setBusy(true);
    setError("");
    try {
      await cloudRequest("/api/v1/apps/developer", { action: "withdraw_revision", revisionId });
      setNotice("已撤回待审核修订");
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : "撤回失败");
    } finally {
      setBusy(false);
    }
  };

  const recallVersion = async (versionId: string, verName: string) => {
    const ok = await confirmInApp(`确认撤回版本 v${verName}？撤回后关联安装包将停止下载。`, { title: "撤回版本", danger: true });
    if (!ok) return;
    setBusy(true);
    setError("");
    try {
      await cloudRequest("/api/v1/apps/developer", { action: "recall_version", versionId });
      setNotice(`已撤回版本 v${verName}`);
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : "撤回失败");
    } finally {
      setBusy(false);
    }
  };

  const addMember = async (e: FormEvent) => {
    e.preventDefault();
    if (busy || !memberUserId.trim()) return;
    setBusy(true);
    setError("");
    try {
      await cloudRequest("/api/v1/apps/developer", { action: "add_member", userId: memberUserId.trim(), role: memberRole });
      setMemberUserId("");
      setNotice("已添加团队成员");
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : "添加成员失败");
    } finally {
      setBusy(false);
    }
  };

  const revokeMember = async (userId: string) => {
    const ok = await confirmInApp("确认移除该团队成员？", { title: "移除成员", danger: true });
    if (!ok) return;
    setBusy(true);
    setError("");
    try {
      await cloudRequest("/api/v1/apps/developer", { action: "revoke_member", userId });
      setNotice("已移除团队成员");
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : "移除失败");
    } finally {
      setBusy(false);
    }
  };

  return (
    <AppsShell>
      <div style={{ display: "grid", gap: 18 }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
          <h1 style={{ margin: 0, fontSize: 18 }}>开发者工作台</h1>
          <button type="button" className="apps-btn-ghost" onClick={() => void load()} disabled={loading}>
            <RefreshCw size={14} /> 刷新
          </button>
        </div>

        {error && <p className="apps-notice-bar error" role="alert">{error}</p>}
        {notice && <p className="apps-notice-bar" role="status">{notice}</p>}
        {uploadProgress !== null && (
          <div style={{ padding: "8px 12px", borderRadius: 10, border: "1px solid var(--line)", background: "var(--surface)", fontSize: 12 }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 4 }}>
              <span>正在上传安装包… <strong>{uploadProgress}%</strong></span>
              <button type="button" className="apps-btn-ghost" style={{ fontSize: 11, padding: "2px 8px" }} onClick={() => uploadXhrRef.current?.abort()}>取消上传</button>
            </div>
            <div style={{ height: 6, borderRadius: 999, background: "color-mix(in srgb, var(--ink) 12%, transparent)", overflow: "hidden" }}>
              <div style={{ width: `${uploadProgress}%`, height: "100%", background: "var(--action, var(--brand-accent))", transition: "width 120ms linear" }} />
            </div>
          </div>
        )}

        {!loading && !data ? (
          <div className="apps-empty-compact">
            <p style={{ margin: 0, color: "var(--muted)", fontSize: 14 }}>{error || "请先登录访问 HEIKA APPS 开发者工作台"}</p>
            <Link href="/" className="apps-btn-primary" style={{ textDecoration: "none" }}>
              <LogIn size={14} /> 前往黑卡登录
            </Link>
          </div>
        ) : loading || !data ? (
          <div className="apps-skeleton-grid">
            {[0, 1, 2].map((i) => <div key={i} className="apps-skeleton-card" />)}
          </div>
        ) : !data.developer ? (
          <form className="apps-panel" onSubmit={(e) => void registerDev(e)}>
            <h3>开通 HEIKA APPS 开发者资料</h3>
            <input className="apps-input" required minLength={2} maxLength={60} value={devName} onChange={(e) => setDevName(e.target.value)} placeholder="开发者或团队名称" />
            <textarea className="apps-textarea" rows={3} value={devBio} onChange={(e) => setDevBio(e.target.value)} placeholder="一句话介绍你的开发方向" />
            <input className="apps-input" type="url" value={devSite} onChange={(e) => setDevSite(e.target.value)} placeholder="官网或 GitHub 主页（可选）" />
            <button type="submit" className="apps-btn-primary" disabled={busy}>立即开通</button>
          </form>
        ) : (
          <>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
              <span style={{ fontSize: 13, color: "var(--muted)" }}>
                当前团队：<strong>{data.developer.display_name}</strong> ({data.role || "owner"})
              </span>
              {data.role === "owner" && (
                <button type="button" className="apps-btn-ghost" style={{ fontSize: 12 }} onClick={() => setEditingDevProfile((v) => !v)}>
                  {editingDevProfile ? "收起资料编辑" : "编辑开发者资料"}
                </button>
              )}
            </div>
            {editingDevProfile && data.role === "owner" && (
              <form className="apps-panel" onSubmit={(e) => void registerDev(e)}>
                <h3>更新开发者资料</h3>
                <input className="apps-input" required minLength={2} maxLength={60} value={devName} onChange={(e) => setDevName(e.target.value)} placeholder="开发者或团队名称" />
                <textarea className="apps-textarea" rows={2} value={devBio} onChange={(e) => setDevBio(e.target.value)} placeholder="一句话介绍你的开发方向" />
                <input className="apps-input" type="url" value={devSite} onChange={(e) => setDevSite(e.target.value)} placeholder="官网或 GitHub 主页（可选）" />
                <input className="apps-input" type="url" value={devAvatar} onChange={(e) => setDevAvatar(e.target.value)} placeholder="开发者头像 URL（HTTPS，可选）" />
                <input className="apps-input" type="email" value={devEmail} onChange={(e) => setDevEmail(e.target.value)} placeholder="支持联系邮箱（仅后台可见，可选）" />
                <button type="submit" className="apps-btn-primary" disabled={busy}>保存开发者资料</button>
              </form>
            )}
            <div className="apps-stat-strip">
              <div className="apps-stat-item"><strong>{data.stats.totalApps}</strong><span>应用数</span></div>
              <div className="apps-stat-item"><strong>{data.stats.totalViews}</strong><span>总浏览</span></div>
              <div className="apps-stat-item"><strong>{data.stats.totalAcquisitions}</strong><span>总获取</span></div>
              <div className="apps-stat-item">
                <strong>{data.storeEarnings ? `${Math.floor((data.storeEarnings.total_earned_cents || 0) / 100)} 黑卡币` : "—"}</strong>
                <span>商城累计收益（只读）</span>
              </div>
              <div className="apps-stat-item">
                <strong>{((data.stats.storageUsedBytes || 0) / (1024 * 1024)).toFixed(1)} MB</strong>
                <span>已用托管空间 / 2048 MB</span>
                <div className="apps-quota-track" style={{ marginTop: 6 }}>
                  <div className="apps-quota-fill" style={{ width: `${Math.min(100, Math.round(((data.stats.storageUsedBytes || 0) / (data.stats.storageQuotaBytes || 2147483648)) * 100))}%` }} />
                </div>
              </div>
            </div>

            <section className="apps-panel">
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
                <h3 style={{ margin: 0 }}><Plus size={14} /> {editingAppId ? "更新应用修订" : "七步应用发布编辑器"}</h3>
                {editingAppId && (
                  <button type="button" className="apps-btn-ghost" style={{ fontSize: 11 }} onClick={() => { setEditingAppId(null); setAppName(""); setAppTagline(""); setAppDesc(""); setStep(0); }}>
                    退出编辑 / 新建应用
                  </button>
                )}
              </div>
              <div style={{ display: "flex", gap: 6, overflowX: "auto", paddingBottom: 4 }}>
                {STEPS.map((label, idx) => (
                  <button
                    key={label}
                    type="button"
                    className={`apps-pill${step === idx ? " active" : ""}`}
                    style={{ fontSize: 12, whiteSpace: "nowrap" }}
                    onClick={() => setStep(idx)}
                  >
                    {label}
                  </button>
                ))}
              </div>

              {step === 0 && (
                <div style={{ display: "grid", gap: 8 }}>
                  <input className="apps-input" value={appName} onChange={(e) => setAppName(e.target.value)} placeholder="应用名称（1–80 字）" maxLength={80} />
                  <input className="apps-input" value={appTagline} onChange={(e) => setAppTagline(e.target.value)} placeholder="一句话亮点（最多 140 字）" maxLength={140} />
                  {data.categories && data.categories.length > 0 && (
                    <ChoiceSelect
                      label="应用分类"
                      value={appCategoryId}
                      onChange={setAppCategoryId}
                      options={[
                        { value: "", label: "请选择分类" },
                        ...data.categories.map((c) => ({ value: String(c.id), label: c.name })),
                      ]}
                    />
                  )}
                  <label style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 13 }}>
                    <input type="checkbox" checked={appOpenSource} onChange={(e) => setAppOpenSource(e.target.checked)} />
                    开源项目
                  </label>
                  {appOpenSource && (
                    <input className="apps-input" value={appLicense} onChange={(e) => setAppLicense(e.target.value)} placeholder="开源协议（如 MIT、Apache-2.0）" maxLength={60} />
                  )}
                </div>
              )}

              {step === 1 && (
                <div style={{ display: "grid", gap: 8 }}>
                  <input className="apps-input" type="url" value={appIconUrl} onChange={(e) => setAppIconUrl(e.target.value)} placeholder="应用图标 URL（HTTPS，可选）" />
                  <input className="apps-input" type="url" value={appCoverUrl} onChange={(e) => setAppCoverUrl(e.target.value)} placeholder="封面图 URL（HTTPS，可选）" />
                  <input className="apps-input" type="url" value={appVideoUrl} onChange={(e) => setAppVideoUrl(e.target.value)} placeholder="演示视频 URL（HTTPS，可选）" />
                  <textarea className="apps-textarea" rows={3} value={screenshotsText} onChange={(e) => setScreenshotsText(e.target.value)} placeholder="应用截图 URL（每行一个 HTTPS 链接，最多 8 张）" />
                  <textarea className="apps-textarea" rows={3} value={featuresText} onChange={(e) => setFeaturesText(e.target.value)} placeholder="核心功能亮点（每行一条，最多 12 条）" />
                  <textarea className="apps-textarea" rows={5} value={appDesc} onChange={(e) => setAppDesc(e.target.value)} placeholder="详细介绍、功能特点与使用说明（支持 Markdown）" />
                </div>
              )}

              {step === 2 && (
                <div style={{ display: "grid", gap: 10 }}>
                  {channelsList.map((ch, idx) => (
                    <div key={idx} style={{ display: "grid", gap: 6, padding: 10, borderRadius: 10, border: "1px solid var(--line)" }}>
                      <ChoiceSelect
                        label={`分发渠道 #${idx + 1}`}
                        value={ch.channelType}
                        onChange={(val) => setChannelsList((prev) => prev.map((item, i) => (i === idx ? { ...item, channelType: val } : item)))}
                        options={[
                          { value: "web_app", label: "Web 应用" },
                          { value: "github", label: "GitHub Releases" },
                          { value: "external_download", label: "官方外链" },
                          { value: "wechat_miniprogram", label: "微信小程序" },
                          { value: "agent_platform", label: "Agent 平台" },
                          { value: "third_party_store", label: "第三方商店" },
                        ]}
                      />
                      <input
                        value={ch.label}
                        onChange={(e) => setChannelsList((prev) => prev.map((item, i) => (i === idx ? { ...item, label: e.target.value } : item)))}
                        placeholder="渠道按钮文案"
                      />
                      <input
                        type="url"
                        value={ch.url}
                        onChange={(e) => setChannelsList((prev) => prev.map((item, i) => (i === idx ? { ...item, url: e.target.value } : item)))}
                        placeholder="渠道链接（HTTPS）"
                      />
                      {channelsList.length > 1 && (
                        <button type="button" className="apps-btn-ghost" style={{ fontSize: 11, justifySelf: "start" }} onClick={() => setChannelsList((prev) => prev.filter((_, i) => i !== idx))}>
                          移除此渠道
                        </button>
                      )}
                    </div>
                  ))}
                  {channelsList.length < 6 && (
                    <button
                      type="button"
                      className="apps-btn-ghost"
                      style={{ fontSize: 12, justifySelf: "start" }}
                      onClick={() => setChannelsList((prev) => [...prev, { channelType: "github", label: "GitHub Releases", url: "" }])}
                    >
                      <Plus size={12} /> 添加更多分发渠道
                    </button>
                  )}
                </div>
              )}

              {step === 3 && (
                <div style={{ display: "grid", gap: 8 }}>
                  <input className="apps-input" value={versionName} onChange={(e) => setVersionName(e.target.value)} placeholder="版本号（如 1.0.0）" />
                  <input className="apps-input" value={versionMinOs} onChange={(e) => setVersionMinOs(e.target.value)} placeholder="最低系统要求（如 Android 10+ / macOS 13+，可选）" />
                  <input className="apps-input" value={versionArchs} onChange={(e) => setVersionArchs(e.target.value)} placeholder="支持平台/架构（逗号分隔，如 Web, arm64, x86_64）" />
                  <textarea className="apps-textarea" rows={3} value={versionChangelog} onChange={(e) => setVersionChangelog(e.target.value)} placeholder="本版本更新日志（可选）" />
                  <small style={{ color: "var(--muted)" }}>创建草稿后可在下方应用列表上传 ≤100MB 的托管安装包（自动校验魔数与 SHA-256）。</small>
                </div>
              )}

              {step === 4 && (
                <div style={{ display: "grid", gap: 8 }}>
                  <ChoiceSelect
                    label="商业模式"
                    value={appPricing}
                    onChange={setAppPricing}
                    options={[
                      { value: "free", label: "免费" },
                      { value: "freemium", label: "免费 + 商城增值权益" },
                      { value: "paid", label: "商城付费获取（1 元 = 1 黑卡币）" },
                    ]}
                  />
                  {appPricing !== "free" && (
                    <ChoiceMultiSelect
                      label="关联已有商城商品（支持多商品权益）"
                      values={storeProductIds}
                      onChange={setStoreProductIds}
                      placeholder="选择一个或多个您名下的商城商品"
                      options={data.myStoreProducts.map((p) => ({
                        value: p.id,
                        label: `${p.title} (${p.price_points} 黑卡币 · ${p.status})`,
                      }))}
                    />
                  )}
                </div>
              )}

              {step === 5 && (
                <div style={{ display: "grid", gap: 8 }}>
                  <textarea className="apps-textarea" rows={3} value={privacySummary} onChange={(e) => setPrivacySummary(e.target.value)} placeholder="隐私政策说明" />
                  <textarea className="apps-textarea" rows={3} value={permissionsText} onChange={(e) => setPermissionsText(e.target.value)} placeholder="所需权限清单（每行一条，如：访问剪贴板、本地文件读写）" />
                </div>
              )}

              {step === 6 && (
                <div className="apps-card" style={{ pointerEvents: "none" }}>
                  <div style={{ display: "flex", gap: 12, alignItems: "center" }}>
                    {appIconUrl ? <img src={appIconUrl} alt="图标预览" style={{ width: 48, height: 48, borderRadius: 12, objectFit: "cover" }} /> : null}
                    <div>
                      <strong style={{ display: "block", fontSize: 15 }}>{appName || "（请先返回第 1 步填写应用名称）"}</strong>
                      <small style={{ color: "var(--muted)" }}>{appTagline || "一句话亮点预览"}</small>
                    </div>
                  </div>
                  <small style={{ color: "var(--muted)" }}>模式：{appPricing} · 渠道数：{channelsList.filter((c) => c.url.trim()).length} · 版本：v{versionName}</small>
                </div>
              )}

              <div style={{ display: "flex", gap: 8, flexWrap: "wrap", justifyContent: "space-between" }}>
                <div style={{ display: "flex", gap: 6 }}>
                  <button type="button" className="apps-btn-ghost" disabled={step <= 0} onClick={() => setStep((s) => Math.max(0, s - 1))}>上一步</button>
                  <button type="button" className="apps-btn-ghost" disabled={step >= STEPS.length - 1} onClick={() => setStep((s) => Math.min(STEPS.length - 1, s + 1))}>下一步</button>
                </div>
                <div style={{ display: "flex", gap: 8 }}>
                  <button type="button" className="apps-btn-ghost" disabled={busy || !appName.trim()} onClick={() => void saveApp(false)}>保存草稿</button>
                  <button type="button" className="apps-btn-primary" disabled={busy || !appName.trim()} onClick={() => void saveApp(true)}>提交审核</button>
                </div>
              </div>
            </section>

            <section className="apps-panel">
              <h3>我的应用（{data.apps.length}）</h3>
              {data.apps.map((a) => {
                const latestRev = a.revisions[0];
                return (
                  <div key={a.id} style={{ borderTop: "1px solid var(--line)", paddingTop: 10, display: "grid", gap: 6 }}>
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                      <div>
                        <strong>{latestRev?.name || a.slug}</strong>
                        <small style={{ display: "block", color: "var(--muted)", fontSize: 12 }}>
                          状态：{a.status} · 修订 #{latestRev?.revision_number || 1} ({latestRev?.status || "draft"}) · 获取 {a.acquisition_count}
                        </small>
                        {latestRev?.review_note && <small style={{ color: "var(--apps-danger)", fontSize: 12 }}>审核意见：{latestRev.review_note}</small>}
                      </div>
                      <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                        <Link href={`/apps/${encodeURIComponent(a.slug)}${suffix}`} className="apps-btn-ghost" style={{ textDecoration: "none", fontSize: 12 }}>查看</Link>
                        {latestRev?.status === "pending_review" && data.role !== "viewer" && (
                          <button type="button" className="apps-btn-ghost" style={{ fontSize: 12 }} disabled={busy} onClick={() => void withdrawRevision(latestRev.id)}>
                            撤回审核
                          </button>
                        )}
                        {a.status !== "suspended" && (
                          <button
                            type="button"
                            className="apps-btn-ghost"
                            style={{ fontSize: 12 }}
                            onClick={() => {
                              setEditingAppId(a.id);
                              setAppName(latestRev?.name || "");
                              setAppTagline(latestRev?.tagline || "");
                              setAppDesc(latestRev?.description || "");
                              setAppCategoryId(a.category_id ? String(a.category_id) : "");
                              setAppOpenSource(Boolean(a.is_open_source));
                              setAppLicense(a.license || "");
                              setAppPricing(a.pricing_type || "free");
                              setAppIconUrl(latestRev?.icon_url || "");
                              setAppCoverUrl(latestRev?.cover_url || "");
                              setAppVideoUrl(latestRev?.video_url || "");
                              setScreenshotsText((latestRev?.screenshots || []).join("\n"));
                              setFeaturesText((latestRev?.features || []).join("\n"));
                              setPrivacySummary(latestRev?.privacy_summary || "");
                              setStoreProductIds(a.productLinks.map((l) => l.product_id));
                              const editableChannels = a.channels.filter((c) => c.channel_type !== "heika_hosted" && c.url);
                              setChannelsList(
                                editableChannels.length
                                  ? editableChannels.map((c) => ({ channelType: c.channel_type, label: c.label || c.channel_type, url: c.url || "" }))
                                  : [{ channelType: "web_app", label: "Web 在线体验", url: "" }],
                              );
                              setStep(0);
                            }}
                          >
                            编辑修订
                          </button>
                        )}
                        {(a.status === "published" || a.status === "draft") && data.role !== "viewer" && (
                          <button type="button" className="apps-btn-ghost" style={{ fontSize: 12 }} disabled={busy} onClick={() => void toggleAppStatus(a.id, a.status)}>
                            {a.status === "published" ? "暂停上架" : "重新上架"}
                          </button>
                        )}
                        {data.role === "owner" && (
                          <button type="button" className="apps-btn-ghost" style={{ fontSize: 12, color: "var(--apps-danger)" }} disabled={busy} onClick={() => void deleteApp(a.id, latestRev?.name || a.slug)}>
                            移除
                          </button>
                        )}
                        <label className="apps-btn-ghost" style={{ fontSize: 12, cursor: "pointer", display: "inline-flex", alignItems: "center", gap: 4 }}>
                          <Upload size={12} /> 上传包(≤100MB)
                          <input
                            type="file"
                            style={{ display: "none" }}
                            onChange={(e) => {
                              const file = e.target.files?.[0];
                              if (file) void uploadPackage(a.id, file);
                              e.currentTarget.value = "";
                            }}
                          />
                        </label>
                      </div>
                    </div>
                    {a.files && a.files.length > 0 && (
                      <div style={{ display: "flex", gap: 6, flexWrap: "wrap", alignItems: "center", fontSize: 11, color: "var(--muted)" }}>
                        <span>托管包：</span>
                        {a.files.slice(0, 3).map((f) => (
                          <span key={f.id} className="apps-tag-pill">
                            {f.file_name} · {f.recalled ? "已召回" : f.scan_status === "clean" ? "已放行" : f.scan_status === "infected" ? "已拦截" : "待核验"} ({f.sha256.slice(0, 8)})
                          </span>
                        ))}
                      </div>
                    )}
                    {a.versions.length > 0 && (
                      <div style={{ display: "flex", gap: 6, flexWrap: "wrap", alignItems: "center", fontSize: 12 }}>
                        <span style={{ color: "var(--muted)" }}>版本：</span>
                        {a.versions.slice(0, 4).map((v) => (
                          <span key={v.id} style={{ display: "inline-flex", alignItems: "center", gap: 4, padding: "2px 8px", borderRadius: 999, border: "1px solid var(--line)" }}>
                            v{v.version_name}{v.status === "recalled" ? "（已撤回）" : ""}
                            {v.status !== "recalled" && (
                              <button
                                type="button"
                                onClick={() => void recallVersion(v.id, v.version_name)}
                                disabled={busy}
                                style={{ border: "none", background: "transparent", color: "var(--apps-danger)", cursor: "pointer", padding: 0, display: "inline-flex" }}
                                aria-label={`撤回版本 v${v.version_name}`}
                              >
                                <RotateCcw size={11} />
                              </button>
                            )}
                          </span>
                        ))}
                      </div>
                    )}
                  </div>
                );
              })}
            </section>

            <section className="apps-panel">
              <h3><Users size={14} /> 开发者团队成员（{data.members?.length || 1}）</h3>
              <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginBottom: 6 }}>
                <input className="apps-input" value={memberSearch} onChange={(e) => setMemberSearch(e.target.value)} placeholder="按昵称搜索站内用户…" style={{ flex: 1, minWidth: 160 }} />
                <button type="button" className="apps-btn-ghost" onClick={() => void searchMemberByNickname()}>搜昵称</button>
              </div>
              {memberCandidates.length > 0 && (
                <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginBottom: 6 }}>
                  {memberCandidates.map((u) => (
                    <button key={u.id} type="button" className="apps-filter-chip" onClick={() => { setMemberUserId(u.id); setMemberCandidates([]); }}>
                      选择：{u.nickname}
                    </button>
                  ))}
                </div>
              )}
              <form onSubmit={(e) => void addMember(e)} style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
                <input
                  value={memberUserId}
                  onChange={(e) => setMemberUserId(e.target.value)}
                  placeholder="输入成员用户 UUID"
                  style={{ flex: 1, minWidth: 200 }}
                />
                <ChoiceSelect
                  label="团队角色"
                  value={memberRole}
                  onChange={setMemberRole}
                  options={[
                    { value: "maintainer", label: "维护者 (maintainer)" },
                    { value: "viewer", label: "只读 (viewer)" },
                  ]}
                />
                <button type="submit" className="apps-btn-ghost" disabled={busy || !memberUserId.trim()}>
                  <UserPlus size={13} /> 添加成员
                </button>
              </form>
              {data.members && data.members.length > 0 && (
                <div style={{ display: "grid", gap: 6, marginTop: 8 }}>
                  {data.members.map((m) => (
                    <div key={m.user_id} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", fontSize: 12, borderTop: "1px solid var(--line)", paddingTop: 6 }}>
                      <span>{m.user_id.slice(0, 8)}… · <strong>{m.role}</strong></span>
                      {m.role !== "owner" && (
                        <button type="button" className="apps-btn-ghost" style={{ fontSize: 11 }} disabled={busy} onClick={() => void revokeMember(m.user_id)}>
                          移除
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </section>
          </>
        )}
      </div>
    </AppsShell>
  );
}
