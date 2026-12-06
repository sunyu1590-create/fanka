"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";

const STEPS = [
  "基础信息",
  "展示素材",
  "分发渠道",
  "商业模式",
  "安全与合规",
  "跨端预览",
  "提交审核",
] as const;

type DevOverview = {
  developer: { id: string; display_name: string; kind: string; verification_status: string } | null;
  apps: Array<{ id: string; slug: string; name: string; status: string; review_status: string; pricing_mode: string }>;
  stats: { downloadAuthorized: number; externalClicks: number; favorites: number };
  limits: { maxFileBytes: number; allowedFileExtensions: string[] };
};

export default function DeveloperWorkbench() {
  const [overview, setOverview] = useState<DevOverview | null>(null);
  const [loading, setLoading] = useState(true);
  const [authRequired, setAuthRequired] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [step, setStep] = useState(0);
  const [dirty, setDirty] = useState(false);
  const [appName, setAppName] = useState("");
  const [subtitle, setSubtitle] = useState("");
  const [description, setDescription] = useState("");
  const [pricingMode, setPricingMode] = useState("free");
  const [isOpenSource, setIsOpenSource] = useState(false);
  const [repoUrl, setRepoUrl] = useState("");
  const [channelType, setChannelType] = useState("web_app");
  const [channelUrl, setChannelUrl] = useState("");
  const [createdAppId, setCreatedAppId] = useState<string | null>(null);

  const authHeader = (): Record<string, string> => {
    const token = typeof window !== "undefined" ? localStorage.getItem("heika_access_token") : null;
    return token ? { Authorization: `Bearer ${token}` } : {};
  };

  const loadOverview = useCallback(async () => {
    setLoading(true);
    setError(null);
    setAuthRequired(false);
    try {
      const res = await fetch("/api/v1/apps/developer/profile", { headers: authHeader(), cache: "no-store" });
      const json = await res.json();
      if (res.status === 401) {
        setAuthRequired(true);
        return;
      }
      if (!res.ok) throw new Error(json.error || "开发者工作台加载失败");
      setOverview(json.data);
    } catch (e) {
      setError(e instanceof Error ? e.message : "加载失败");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadOverview();
  }, [loadOverview]);

  useEffect(() => {
    if (!dirty) return;
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = "";
    };
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => window.removeEventListener("beforeunload", onBeforeUnload);
  }, [dirty]);

  async function saveDraftAndNext() {
    setNotice(null);
    if (!createdAppId && step === 0) {
      if (!appName.trim()) {
        setNotice("请填写应用名称");
        return;
      }
      const res = await fetch("/api/v1/apps", {
        method: "POST",
        headers: { "Content-Type": "application/json", ...authHeader() },
        body: JSON.stringify({
          name: appName,
          subtitle,
          description,
          pricingMode,
          isOpenSource,
          repoUrl: repoUrl.trim() || undefined,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        setNotice(json.error || "创建应用草稿失败");
        return;
      }
      setCreatedAppId(json.data?.app?.id || null);
      setDirty(false);
      setNotice("已保存草稿");
    } else if (createdAppId && step === 2 && channelUrl.trim()) {
      const res = await fetch(`/api/v1/apps/${createdAppId}/channels`, {
        method: "POST",
        headers: { "Content-Type": "application/json", ...authHeader() },
        body: JSON.stringify({
          channelType,
          label: channelType === "web_app" ? "Web 应用" : "外部链接",
          url: channelUrl.trim(),
          os: "web",
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        setNotice(json.error || "渠道校验失败");
        return;
      }
      setNotice("分发渠道已添加（待审）");
    }
    setStep((s) => Math.min(STEPS.length - 1, s + 1));
  }

  async function submitVersionForReview() {
    if (!createdAppId) return;
    const res = await fetch(`/api/v1/apps/${createdAppId}/versions`, {
      method: "POST",
      headers: { "Content-Type": "application/json", ...authHeader() },
      body: JSON.stringify({ versionCode: 1, versionName: "1.0.0", changelog: "首次提交审核", submitForReview: true }),
    });
    const json = await res.json();
    if (!res.ok) {
      setNotice(json.error || "提交审核失败");
      return;
    }
    setDirty(false);
    setNotice("已提交至审核队列");
    await loadOverview();
  }

  if (loading) return <main style={{ maxWidth: 920, margin: "48px auto", padding: "0 16px" }}>正在加载开发者工作台…</main>;
  if (authRequired) {
    return (
      <main style={{ maxWidth: 680, margin: "48px auto", padding: "0 16px" }}>
        <h1 style={{ fontSize: 22, fontWeight: 650, marginBottom: 10 }}>HEIKA APPS 开发者中心</h1>
        <p style={{ marginBottom: 14 }}>请先登录后管理您的应用、版本与渠道。</p>
        <Link href="/?tab=mine" style={{ textDecoration: "underline" }}>前往登录</Link>
      </main>
    );
  }

  return (
    <main style={{ maxWidth: 960, margin: "0 auto", padding: "20px 16px 80px" }}>
      <header style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 20 }}>
        <div>
          <h1 style={{ fontSize: 22, fontWeight: 700 }}>开发者工作台</h1>
          <p style={{ fontSize: 13, opacity: 0.7 }}>
            认证状态：{overview?.developer?.verification_status || "未提交"} · 单文件上限：{Math.round((overview?.limits.maxFileBytes || 104857600) / (1024 * 1024))} MB
          </p>
        </div>
        <Link href="/apps" style={{ fontSize: 13, textDecoration: "underline" }}>返回应用中心</Link>
      </header>

      {error && <p style={{ color: "#d32f2f", marginBottom: 12 }}>{error}</p>}
      {notice && <div style={{ padding: 10, borderRadius: 8, border: "1px solid var(--line, #ddd)", marginBottom: 16 }}>{notice}</div>}

      {overview && (
        <section style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 12, marginBottom: 24 }}>
          <div style={{ padding: 14, borderRadius: 10, border: "1px solid var(--line, #e5e5e5)" }}>
            <div style={{ fontSize: 12, opacity: 0.7 }}>真实下载授权</div>
            <strong style={{ fontSize: 20 }}>{overview.stats.downloadAuthorized}</strong>
          </div>
          <div style={{ padding: 14, borderRadius: 10, border: "1px solid var(--line, #e5e5e5)" }}>
            <div style={{ fontSize: 12, opacity: 0.7 }}>外链点击</div>
            <strong style={{ fontSize: 20 }}>{overview.stats.externalClicks}</strong>
          </div>
          <div style={{ padding: 14, borderRadius: 10, border: "1px solid var(--line, #e5e5e5)" }}>
            <div style={{ fontSize: 12, opacity: 0.7 }}>用户收藏</div>
            <strong style={{ fontSize: 20 }}>{overview.stats.favorites}</strong>
          </div>
        </section>
      )}

      <section style={{ padding: 18, borderRadius: 12, border: "1px solid var(--line, #ddd)", marginBottom: 24 }}>
        <h2 style={{ fontSize: 17, fontWeight: 650, marginBottom: 12 }}>分步发布应用（{STEPS[step]}）</h2>
        <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginBottom: 16 }}>
          {STEPS.map((label, idx) => (
            <button
              key={label}
              type="button"
              onClick={() => setStep(idx)}
              style={{
                padding: "5px 10px",
                borderRadius: 8,
                border: "1px solid var(--line, #ddd)",
                fontWeight: step === idx ? 700 : 400,
                fontSize: 12,
              }}
            >
              {idx + 1}. {label}
            </button>
          ))}
        </div>

        {step === 0 && (
          <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
            <input value={appName} onChange={(e) => { setAppName(e.target.value); setDirty(true); }} placeholder="应用名称（1-80 字）" style={{ padding: 8 }} />
            <input value={subtitle} onChange={(e) => { setSubtitle(e.target.value); setDirty(true); }} placeholder="一句话简介" style={{ padding: 8 }} />
            <textarea value={description} onChange={(e) => { setDescription(e.target.value); setDirty(true); }} placeholder="详细介绍" rows={4} style={{ padding: 8 }} />
            <label style={{ fontSize: 13 }}>
              <input type="checkbox" checked={isOpenSource} onChange={(e) => { setIsOpenSource(e.target.checked); setDirty(true); }} /> 开源项目
            </label>
            {isOpenSource && (
              <input value={repoUrl} onChange={(e) => { setRepoUrl(e.target.value); setDirty(true); }} placeholder="GitHub 仓库 HTTPS 地址" style={{ padding: 8 }} />
            )}
          </div>
        )}

        {step === 1 && <p style={{ fontSize: 13, opacity: 0.78 }}>展示素材支持图标、封面、截图与演示视频（上传将自动进入隔离扫描队列）。</p>}

        {step === 2 && (
          <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
            <div style={{ display: "flex", gap: 8 }}>
              {["web_app", "github_release", "external_download"].map((t) => (
                <button key={t} type="button" onClick={() => setChannelType(t)} style={{ padding: "5px 10px", borderRadius: 8, border: "1px solid var(--line, #ddd)", fontWeight: channelType === t ? 700 : 400 }}>
                  {t}
                </button>
              ))}
            </div>
            <input value={channelUrl} onChange={(e) => { setChannelUrl(e.target.value); setDirty(true); }} placeholder="HTTPS 渠道地址（自动防 SSRF 校验）" style={{ padding: 8 }} />
          </div>
        )}

        {step === 3 && (
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            {["free", "paid_once", "freemium", "external", "donation"].map((m) => (
              <button key={m} type="button" onClick={() => { setPricingMode(m); setDirty(true); }} style={{ padding: "6px 12px", borderRadius: 8, border: "1px solid var(--line, #ddd)", fontWeight: pricingMode === m ? 700 : 400 }}>
                {m}
              </button>
            ))}
          </div>
        )}

        {step === 4 && <p style={{ fontSize: 13, opacity: 0.78 }}>请确认已声明权限用途、隐私政策并拥有该应用及安装包的分发授权。</p>}
        {step === 5 && (
          <div style={{ fontSize: 13 }}>
            <p>预览名称：<b>{appName || "未命名"}</b>（{pricingMode}）</p>
            <p>渠道：{channelUrl || "暂未配置外链渠道"}</p>
          </div>
        )}
        {step === 6 && (
          <div>
            <p style={{ fontSize: 13, marginBottom: 10 }}>确认信息无误后可提交版本至人工与安全审核队列。</p>
            <button type="button" disabled={!createdAppId} onClick={() => void submitVersionForReview()}>
              提交审核
            </button>
          </div>
        )}

        <div style={{ display: "flex", gap: 10, marginTop: 16 }}>
          {step > 0 && <button type="button" onClick={() => setStep((s) => s - 1)}>上一步</button>}
          {step < STEPS.length - 1 && <button type="button" onClick={() => void saveDraftAndNext()}>保存并下一步</button>}
        </div>
      </section>

      <section>
        <h2 style={{ fontSize: 17, fontWeight: 650, marginBottom: 10 }}>我的应用 ({overview?.apps.length || 0})</h2>
        {!overview?.apps.length ? (
          <p style={{ fontSize: 13, opacity: 0.7 }}>尚未创建任何应用。</p>
        ) : (
          <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
            {overview.apps.map((a) => (
              <div key={a.id} style={{ padding: 12, borderRadius: 10, border: "1px solid var(--line, #e5e5e5)", display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                <div>
                  <strong>{a.name}</strong>
                  <span style={{ marginLeft: 10, fontSize: 12, opacity: 0.75 }}>状态：{a.status} · 审核：{a.review_status}</span>
                </div>
                <Link href={`/apps/${encodeURIComponent(a.slug)}`} style={{ fontSize: 13, textDecoration: "underline" }}>查看</Link>
              </div>
            ))}
          </div>
        )}
      </section>
    </main>
  );
}
