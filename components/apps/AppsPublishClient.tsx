"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { cloudRequest } from "@/lib/cloud";
import ChoiceSelect, { ChoiceMultiSelect } from "../ChoiceSelect";
import { AppImage } from "./AppImage";
import { AppGallery } from "./AppGallery";
import { IosSwitch } from "./IosSwitch";
import {
  IpArrowDown,
  IpArrowLeft,
  IpArrowRight,
  IpArrowUp,
  IpCertified,
  IpCheck,
  IpCheckOne,
  IpCode,
  IpDelete,
  IpEarth,
  IpFileText,
  IpLayers,
  IpPlus,
  IpPreviewClose,
  IpPreviewOpen,
  IpSave,
  IpSparkles,
} from "./IconParkIcons";
import "./apps.css";

type DeveloperInit = {
  developer: { id: string; slug: string; display_name: string; verified: boolean } | null;
  categories?: { id: number; slug: string; name: string }[];
  myStoreProducts?: { id: string; title: string; price_points: number; status: string }[];
  apps?: {
    id: string;
    slug: string;
    status: string;
    category_id?: number | null;
    is_open_source?: boolean;
    license?: string | null;
    pricing_type: string;
    revisions: {
      id: string;
      revision_number: number;
      status: string;
      name: string;
      tagline: string;
      description: string;
      icon_url?: string | null;
      cover_url?: string | null;
      video_url?: string | null;
      screenshots?: string[];
      features?: string[];
      privacy_summary?: string;
      review_note?: string | null;
    }[];
    versions: { id: string; version_name: string }[];
    channels: { id: string; channel_type: string; label: string; url: string | null }[];
    productLinks: { product_id: string }[];
  }[];
};

type DraftPayload = {
  appName: string;
  appTagline: string;
  appCategoryId: string;
  appOpenSource: boolean;
  appLicense: string;
  appIconUrl: string;
  appCoverUrl: string;
  appVideoUrl: string;
  screenshotsText: string;
  appDesc: string;
  featuresText: string;
  channelsList: { channelType: string; label: string; url: string }[];
  appPricing: string;
  storeProductIds: string[];
  versionName: string;
  versionChangelog: string;
  versionMinOs: string;
  versionArchs: string;
  privacySummary: string;
  permissionsText: string;
  updatedAt: string;
};

const DRAFT_KEY = "heika-apps-publish-studio-draft-v3";

const GUIDED_STEPS = [
  { num: "一", title: "作品定位与基础信息" },
  { num: "二", title: "视觉封面与详情呈现" },
  { num: "三", title: "分发方式与版本配置" },
  { num: "四", title: "预览与提交审核" },
];

const CHANNEL_TYPES = [
  { value: "web_app", label: "Web 在线应用" },
  { value: "github", label: "GitHub 仓库" },
  { value: "external_download", label: "官方网站下载" },
  { value: "wechat_miniprogram", label: "微信小程序" },
  { value: "agent_platform", label: "Agent 平台" },
];

export default function AppsPublishClient() {
  const searchParams = useSearchParams();
  const suffix = searchParams?.get("app") === "1" ? "?app=1" : "";
  const queryAppId = searchParams?.get("appId") || "";

  const [loading, setLoading] = useState(true);
  const [devData, setDevData] = useState<DeveloperInit | null>(null);
  const [phase, setPhase] = useState<"intro" | "editor" | "done">(queryAppId ? "editor" : "intro");
  const [step, setStep] = useState(0);
  const [previewOpen, setPreviewOpen] = useState(false);
  const [draftState, setDraftState] = useState<"idle" | "saved" | "saving">("idle");
  const [savedDraftMeta, setSavedDraftMeta] = useState<{ name: string; updatedAt: string } | null>(null);

  const [editingAppId, setEditingAppId] = useState<string | null>(queryAppId || null);
  const [appName, setAppName] = useState("");
  const [appTagline, setAppTagline] = useState("");
  const [appCategoryId, setAppCategoryId] = useState("");
  const [appOpenSource, setAppOpenSource] = useState(false);
  const [appLicense, setAppLicense] = useState("");
  const [appIconUrl, setAppIconUrl] = useState("");
  const [appCoverUrl, setAppCoverUrl] = useState("");
  const [appVideoUrl, setAppVideoUrl] = useState("");
  const [screenshotsText, setScreenshotsText] = useState("");
  const [newShotInput, setNewShotInput] = useState("");
  const [appDesc, setAppDesc] = useState("");
  const [featuresText, setFeaturesText] = useState("");
  const [channelsList, setChannelsList] = useState<{ channelType: string; label: string; url: string }[]>([
    { channelType: "web_app", label: "Web 在线体验", url: "" },
  ]);
  const [appPricing, setAppPricing] = useState("free");
  const [storeProductIds, setStoreProductIds] = useState<string[]>([]);
  const [versionName, setVersionName] = useState("1.0.0");
  const [versionChangelog, setVersionChangelog] = useState("");
  const [versionMinOs, setVersionMinOs] = useState("");
  const [versionArchs, setVersionArchs] = useState("Web / 跨平台");
  const [privacySummary, setPrivacySummary] = useState("");
  const [permissionsText, setPermissionsText] = useState("");

  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState("");
  const [errorMsg, setErrorMsg] = useState("");
  const [rejectionNote, setRejectionNote] = useState("");
  const [submittedInfo, setSubmittedInfo] = useState<{
    name: string;
    tagline: string;
    iconUrl: string | null;
    coverUrl: string | null;
    isOpenSource: boolean;
    categoryName: string;
  } | null>(null);

  const readLocalDraft = useCallback((): DraftPayload | null => {
    if (typeof window === "undefined") return null;
    try {
      const raw = JSON.parse(localStorage.getItem(DRAFT_KEY) || "null") as DraftPayload | null;
      if (raw && typeof raw === "object" && (raw.appName || raw.appTagline || raw.appDesc)) {
        return raw;
      }
    } catch { /* ignore */ }
    return null;
  }, []);

  const applyDraft = useCallback((d: DraftPayload) => {
    setAppName(d.appName || "");
    setAppTagline(d.appTagline || "");
    setAppCategoryId(d.appCategoryId || "");
    setAppOpenSource(Boolean(d.appOpenSource));
    setAppLicense(d.appLicense || "");
    setAppIconUrl(d.appIconUrl || "");
    setAppCoverUrl(d.appCoverUrl || "");
    setAppVideoUrl(d.appVideoUrl || "");
    setScreenshotsText(d.screenshotsText || "");
    setAppDesc(d.appDesc || "");
    setFeaturesText(d.featuresText || "");
    setChannelsList(
      Array.isArray(d.channelsList) && d.channelsList.length
        ? d.channelsList
        : [{ channelType: "web_app", label: "Web 在线体验", url: "" }],
    );
    setAppPricing(d.appPricing || "free");
    setStoreProductIds(Array.isArray(d.storeProductIds) ? d.storeProductIds : []);
    setVersionName(d.versionName || "1.0.0");
    setVersionChangelog(d.versionChangelog || "");
    setVersionMinOs(d.versionMinOs || "");
    setVersionArchs(d.versionArchs || "Web / 跨平台");
    setPrivacySummary(d.privacySummary || "");
    setPermissionsText(d.permissionsText || "");
  }, []);

  useEffect(() => {
    let active = true;
    const local = readLocalDraft();
    if (local) {
      setSavedDraftMeta({
        name: local.appName || "未命名草稿",
        updatedAt: local.updatedAt || "",
      });
    }
    (async () => {
      setLoading(true);
      try {
        const res = (await cloudRequest("/api/v1/apps/developer")) as DeveloperInit | null;
        if (!active) return;
        setDevData(res);
        if (queryAppId && res?.apps) {
          const target = res.apps.find((a) => a.id === queryAppId);
          if (target) {
            const latestRev = target.revisions[0];
            setEditingAppId(target.id);
            setAppName(latestRev?.name || "");
            setAppTagline(latestRev?.tagline || "");
            setAppDesc(latestRev?.description || "");
            setAppCategoryId(target.category_id ? String(target.category_id) : "");
            setAppOpenSource(Boolean(target.is_open_source));
            setAppLicense(target.license || "");
            setAppPricing(target.pricing_type || "free");
            setAppIconUrl(latestRev?.icon_url || "");
            setAppCoverUrl(latestRev?.cover_url || "");
            setAppVideoUrl(latestRev?.video_url || "");
            setScreenshotsText((latestRev?.screenshots || []).join("\n"));
            setFeaturesText((latestRev?.features || []).join("\n"));
            setPrivacySummary(latestRev?.privacy_summary || "");
            setRejectionNote(latestRev?.status === "rejected" && latestRev.review_note ? latestRev.review_note : "");
            setStoreProductIds(target.productLinks.map((l) => l.product_id));
            setVersionName(target.versions[0]?.version_name || "1.0.0");
            const editableChannels = target.channels.filter((c) => c.channel_type !== "heika_hosted" && c.url);
            setChannelsList(
              editableChannels.length
                ? editableChannels.map((c) => ({
                    channelType: c.channel_type,
                    label: c.label || c.channel_type,
                    url: c.url || "",
                  }))
                : [{ channelType: "web_app", label: "Web 在线体验", url: "" }],
            );
            setPhase("editor");
          }
        }
      } catch (e) {
        if (active) setErrorMsg(e instanceof Error ? e.message : "请先登录并完成开发者注册");
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => { active = false; };
  }, [queryAppId, readLocalDraft]);

  useEffect(() => {
    if (phase !== "editor") return;
    if (!appName && !appTagline && !appDesc) return;
    setDraftState("saving");
    const timer = window.setTimeout(() => {
      try {
        const payload: DraftPayload = {
          appName, appTagline, appCategoryId, appOpenSource, appLicense,
          appIconUrl, appCoverUrl, appVideoUrl, screenshotsText, appDesc,
          featuresText, channelsList, appPricing, storeProductIds, versionName,
          versionChangelog, versionMinOs, versionArchs, privacySummary, permissionsText,
          updatedAt: new Date().toLocaleTimeString("zh-CN", { hour: "2-digit", minute: "2-digit" }),
        };
        localStorage.setItem(editingAppId ? `${DRAFT_KEY}:${editingAppId}` : DRAFT_KEY, JSON.stringify(payload));
        setDraftState("saved");
      } catch {
        setDraftState("idle");
      }
    }, 450);
    return () => window.clearTimeout(timer);
  }, [
    phase, editingAppId, appName, appTagline, appCategoryId, appOpenSource, appLicense,
    appIconUrl, appCoverUrl, appVideoUrl, screenshotsText, appDesc, featuresText,
    channelsList, appPricing, storeProductIds, versionName, versionChangelog,
    versionMinOs, versionArchs, privacySummary, permissionsText,
  ]);

  const categoryName = useMemo(() => {
    const found = devData?.categories?.find((c) => String(c.id) === appCategoryId);
    return found?.name || "独立应用";
  }, [devData?.categories, appCategoryId]);

  const screenshotsList = useMemo(
    () => screenshotsText.split(/\r?\n/).map((s) => s.trim()).filter(Boolean).slice(0, 8),
    [screenshotsText],
  );
  const featuresList = useMemo(
    () => featuresText.split(/\r?\n/).map((s) => s.trim()).filter(Boolean).slice(0, 12),
    [featuresText],
  );
  const validChannels = useMemo(
    () => channelsList.filter((c) => c.url.trim()),
    [channelsList],
  );

  const updateScreenshots = (next: string[]) => {
    setScreenshotsText(next.slice(0, 8).join("\n"));
  };

  const addScreenshot = () => {
    const url = newShotInput.trim();
    if (!url) return;
    if (!/^https?:\/\//i.test(url)) {
      setErrorMsg("截图链接必须以 http:// 或 https:// 开头");
      return;
    }
    setErrorMsg("");
    if (screenshotsList.includes(url)) {
      setNewShotInput("");
      return;
    }
    updateScreenshots([...screenshotsList, url]);
    setNewShotInput("");
  };

  const moveScreenshot = (idx: number, dir: -1 | 1) => {
    const target = idx + dir;
    if (target < 0 || target >= screenshotsList.length) return;
    const copy = [...screenshotsList];
    const [item] = copy.splice(idx, 1);
    copy.splice(target, 0, item);
    updateScreenshots(copy);
  };

  const promoteScreenshotToCover = (idx: number) => {
    const url = screenshotsList[idx];
    if (!url) return;
    setAppCoverUrl(url);
    setFeedback("已设为封面图");
  };

  const removeScreenshot = (idx: number) => {
    updateScreenshots(screenshotsList.filter((_, i) => i !== idx));
  };

  const startBlank = () => {
    setEditingAppId(null);
    setAppName("");
    setAppTagline("");
    setAppCategoryId("");
    setAppOpenSource(false);
    setAppLicense("");
    setAppIconUrl("");
    setAppCoverUrl("");
    setAppVideoUrl("");
    setScreenshotsText("");
    setNewShotInput("");
    setAppDesc("");
    setFeaturesText("");
    setChannelsList([{ channelType: "web_app", label: "Web 在线体验", url: "" }]);
    setAppPricing("free");
    setStoreProductIds([]);
    setVersionName("1.0.0");
    setVersionChangelog("");
    setVersionMinOs("");
    setVersionArchs("Web / 跨平台");
    setPrivacySummary("");
    setPermissionsText("");
    setStep(0);
    setPhase("editor");
  };

  const resumeDraft = () => {
    const local = readLocalDraft();
    if (local) applyDraft(local);
    setStep(0);
    setPhase("editor");
  };

  const handleSave = async (submitForReview: boolean) => {
    if (busy) return;
    if (!appName.trim()) {
      setStep(0);
      setFeedback("请先填写应用名称");
      return;
    }
    setBusy(true);
    setFeedback("");
    setErrorMsg("");
    try {
      const channels = validChannels.map((c) => ({
        channelType: c.channelType,
        label: c.label.trim() || c.channelType,
        url: c.url.trim(),
      }));
      const saved = (await cloudRequest("/api/v1/apps/developer", {
        action: "save_app",
        appId: editingAppId,
        name: appName.trim(),
        tagline: appTagline.trim(),
        description: appDesc.trim(),
        categoryId: appCategoryId ? Number(appCategoryId) : null,
        iconUrl: appIconUrl.trim() || null,
        coverUrl: appCoverUrl.trim() || null,
        videoUrl: appVideoUrl.trim() || null,
        screenshots: screenshotsList,
        features: featuresList,
        pricingType: appPricing,
        storeProductId: storeProductIds[0] || null,
        isOpenSource: appOpenSource,
        license: appLicense.trim() || null,
        privacySummary: privacySummary.trim(),
        permissionsSummary: permissionsText.split(/\r?\n/).map((s) => s.trim()).filter(Boolean).slice(0, 12),
        submitForReview,
        channels,
      })) as { appId?: string } | null;

      const subWarnings: string[] = [];
      if (saved?.appId && versionName.trim()) {
        try {
          await cloudRequest("/api/v1/apps/developer", {
            action: "add_version",
            appId: saved.appId,
            versionName: versionName.trim(),
            changelog: versionChangelog.trim(),
            minOs: versionMinOs.trim() || null,
            architectures: versionArchs.split(/[,，/]/).map((s) => s.trim()).filter(Boolean).slice(0, 8),
          });
        } catch (ve) {
          subWarnings.push(`版本写入失败：${ve instanceof Error ? ve.message : "请重试"}`);
        }
      }
      if (saved?.appId && appPricing !== "free") {
        try {
          await cloudRequest("/api/v1/apps/developer", {
            action: "link_products",
            appId: saved.appId,
            productIds: storeProductIds,
          });
        } catch (pe) {
          subWarnings.push(`商城商品关联失败：${pe instanceof Error ? pe.message : "请重试"}`);
        }
      }
      if (subWarnings.length) {
        setErrorMsg(subWarnings.join("；"));
      }

      if (!editingAppId) {
        try { localStorage.removeItem(DRAFT_KEY); } catch { /* ignore */ }
      }
      if (submitForReview) {
        setSubmittedInfo({
          name: appName.trim(),
          tagline: appTagline.trim() || "独立应用",
          iconUrl: appIconUrl.trim() || null,
          coverUrl: appCoverUrl.trim() || null,
          isOpenSource: appOpenSource,
          categoryName,
        });
        setPhase("done");
      } else {
        setEditingAppId(saved?.appId || editingAppId);
        setDraftState("saved");
        setFeedback("草稿已保存");
      }
    } catch (e) {
      setErrorMsg(e instanceof Error ? e.message : "保存失败");
    } finally {
      setBusy(false);
    }
  };

  const renderCardPreview = () => (
    <div style={{ display: "grid", gap: 12 }}>
      <AppGallery
        appName={appName.trim() || "未命名应用"}
        tagline={appTagline.trim() || "一句话亮点"}
        coverUrl={appCoverUrl.trim() || null}
        screenshots={screenshotsList}
        features={featuresList}
      />
      <div className="apps-card featured-hairline" style={{ pointerEvents: "none" }}>
        <div style={{ display: "flex", gap: 11, alignItems: "center" }}>
          <AppImage src={appIconUrl.trim() || null} alt={appName || "图标"} squircle fallbackSize={20} style={{ width: 46, height: 46, objectFit: "cover" }} />
          <div style={{ minWidth: 0, flex: 1 }}>
            <strong style={{ display: "block", fontSize: 15, fontWeight: 600 }}>{appName.trim() || "未命名应用"}</strong>
            <span style={{ fontSize: 12, color: "var(--apps-ink-2)", display: "inline-flex", alignItems: "center", gap: 4 }}>
              {devData?.developer?.display_name || "独立开发者"}
              {devData?.developer?.verified && <IpCertified size={13} color="var(--apps-gold)" />}
            </span>
          </div>
          <span className="apps-get-pill">{appPricing === "paid" ? "黑卡币" : "获取"}</span>
        </div>
        <p style={{ margin: 0, fontSize: 12.5, color: "var(--apps-ink-2)", lineHeight: 1.5 }}>
          {appTagline.trim() || "一句话亮点"}
        </p>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", paddingTop: 7, borderTop: "1px solid var(--apps-line)", fontSize: 11.5, color: "var(--apps-ink-3)", fontVariantNumeric: "tabular-nums" }}>
          <span style={{ display: "inline-flex", alignItems: "center", gap: 8 }}>
            <span>{categoryName}</span>
            {appOpenSource && (
              <span style={{ display: "inline-flex", alignItems: "center", gap: 3, color: "var(--apps-jade)" }}>
                <IpCode size={12} /> 开源
              </span>
            )}
            {validChannels.some((c) => c.channelType === "web_app") && (
              <span style={{ display: "inline-flex", alignItems: "center", gap: 3 }}>
                <IpEarth size={12} /> Web
              </span>
            )}
          </span>
          <span>v{versionName || "1.0.0"}</span>
        </div>
      </div>
    </div>
  );

  return (
    <div className="apps-publish-shell">
      <header className="apps-publish-header">
        <div className="apps-publish-header-inner">
          <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
            <Link href={`/apps/developer${suffix}`} className="apps-btn-ghost" style={{ padding: "6px 10px", fontSize: 12.5 }}>
              <IpArrowLeft size={14} /> 返回
            </Link>
            <div style={{ display: "grid", gap: 1 }}>
              <strong style={{ fontSize: 14.5, fontWeight: 600 }}>
                {editingAppId ? "编辑修订" : "发布应用"}
              </strong>
              {draftState !== "idle" && (
                <span style={{ fontSize: 11, color: "var(--apps-ink-3)" }}>
                  {draftState === "saving" ? "保存中…" : "草稿已自动保存"}
                </span>
              )}
            </div>
          </div>
          {phase === "editor" && (
            <button
              type="button"
              className="apps-btn-ghost"
              style={{ fontSize: 12.5, padding: "6px 11px" }}
              onClick={() => setPreviewOpen((v) => !v)}
            >
              {previewOpen ? <IpPreviewClose size={14} /> : <IpPreviewOpen size={14} />}
              <span>{previewOpen ? "收起预览" : "预览"}</span>
            </button>
          )}
        </div>
      </header>

      <main className="apps-publish-body">
        {loading ? (
          <div className="apps-panel" style={{ padding: 28, textAlign: "center", color: "var(--apps-ink-3)", fontSize: 13 }}>
            加载中…
          </div>
        ) : !devData?.developer ? (
          <div className="apps-empty-compact">
            <div className="apps-empty-icon"><IpSparkles size={20} /></div>
            <h3>请先入驻开发者</h3>
            <Link href={`/apps/developer${suffix}`} className="apps-btn-primary">
              前往工作台
            </Link>
          </div>
        ) : phase === "intro" ? (
          <div style={{ display: "grid", gap: 16, paddingTop: 8 }}>
            <h1 className="apps-masthead-title">选择创作方式</h1>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(240px, 1fr))", gap: 10 }}>
              <button type="button" className="apps-card" style={{ textAlign: "left", cursor: "pointer" }} onClick={startBlank}>
                <div className="apps-empty-icon"><IpPlus size={18} /></div>
                <strong style={{ fontSize: 15 }}>新建空白应用</strong>
                <span style={{ fontSize: 12.5, color: "var(--apps-ink-2)" }}>按四步完成定位、多图与分发配置</span>
              </button>

              {savedDraftMeta && (
                <button type="button" className="apps-card featured-hairline" style={{ textAlign: "left", cursor: "pointer" }} onClick={resumeDraft}>
                  <div className="apps-empty-icon"><IpFileText size={18} /></div>
                  <strong style={{ fontSize: 15 }}>继续草稿：{savedDraftMeta.name}</strong>
                  <span style={{ fontSize: 12.5, color: "var(--apps-ink-2)" }}>
                    {savedDraftMeta.updatedAt ? `上次保存 ${savedDraftMeta.updatedAt}` : "恢复本地暂存进度"}
                  </span>
                </button>
              )}
            </div>

            {devData.apps && devData.apps.length > 0 && (
              <section className="apps-panel">
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                  <strong style={{ fontSize: 14 }}>修订已有应用</strong>
                  <span style={{ fontSize: 12, color: "var(--apps-ink-3)", fontVariantNumeric: "tabular-nums" }}>{devData.apps.length}</span>
                </div>
                <div style={{ display: "grid", gap: 8 }}>
                  {devData.apps.slice(0, 5).map((item) => {
                    const rev = item.revisions[0];
                    return (
                      <Link
                        key={item.id}
                        href={`/apps/developer/publish?appId=${encodeURIComponent(item.id)}${suffix ? "&app=1" : ""}`}
                        className="apps-toggle-row"
                        style={{ textDecoration: "none", color: "inherit" }}
                      >
                        <div>
                          <strong style={{ fontSize: 13.5 }}>{rev?.name || item.slug}</strong>
                          <span style={{ display: "block", fontSize: 11.5, color: "var(--apps-ink-3)", fontVariantNumeric: "tabular-nums" }}>
                            {item.status} · 修订 #{rev?.revision_number || 1}
                          </span>
                        </div>
                        <IpArrowRight size={14} color="var(--apps-ink-2)" />
                      </Link>
                    );
                  })}
                </div>
              </section>
            )}
          </div>
        ) : phase === "done" && submittedInfo ? (
          <div style={{ display: "grid", gap: 16, paddingTop: 10, maxWidth: 540, margin: "0 auto", width: "100%" }}>
            <div className="apps-panel" style={{ padding: 22, textAlign: "center", justifyItems: "center" }}>
              <div className="apps-empty-icon" style={{ borderColor: "var(--apps-gold-line)", color: "var(--apps-gold)" }}>
                <IpCheckOne size={22} />
              </div>
              <span className="apps-badge-gold">已进入审核</span>
              <h1 style={{ margin: "4px 0 0", fontSize: 20, fontWeight: 600 }}>作品已提交审核</h1>
            </div>

            {renderCardPreview()}

            <div style={{ display: "flex", gap: 10, justifyContent: "center", flexWrap: "wrap" }}>
              <Link href={`/apps/developer${suffix}`} className="apps-btn-primary">查看审核状态</Link>
              <button type="button" className="apps-btn-ghost" onClick={() => { setPhase("editor"); setStep(0); }}>继续完善</button>
              <Link href={`/apps${suffix}`} className="apps-btn-ghost">返回应用中心</Link>
            </div>
          </div>
        ) : (
          <>
            <nav className="apps-publish-steps" aria-label="发布步骤">
              {GUIDED_STEPS.map((s, idx) => (
                <button
                  key={s.num}
                  type="button"
                  className={`apps-publish-step${step === idx ? " active" : step > idx ? " done" : ""}`}
                  onClick={() => setStep(idx)}
                >
                  <span style={{ display: "flex", alignItems: "center", justifyContent: "space-between", fontSize: 11, opacity: 0.85 }}>
                    <span>第{s.num}步</span>
                    {step > idx && <IpCheck size={12} color="var(--apps-gold)" />}
                  </span>
                  <strong style={{ fontSize: 12.5, fontWeight: 600 }}>{s.title}</strong>
                </button>
              ))}
            </nav>

            {rejectionNote && <div className="apps-notice-bar error" role="alert">上次审核驳回原因：{rejectionNote}</div>}
            {errorMsg && <div className="apps-notice-bar error" role="alert">{errorMsg}</div>}
            {feedback && <div className="apps-notice-bar" role="status">{feedback}</div>}

            {previewOpen && (
              <section className="apps-panel" aria-label="实时预览">
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                  <strong style={{ fontSize: 13.5 }}>多图与卡片预览</strong>
                  <span className="apps-badge-gold">实时</span>
                </div>
                {renderCardPreview()}
              </section>
            )}

            <section className="apps-panel" style={{ padding: 18, gap: 14 }}>
              <h2 style={{ margin: 0, fontSize: 16.5, fontWeight: 600, paddingBottom: 10, borderBottom: "1px solid var(--apps-line)" }}>
                {GUIDED_STEPS[step].title}
              </h2>

              {step === 0 && (
                <div style={{ display: "grid", gap: 12 }}>
                  <div className="apps-field">
                    <label className="apps-label" htmlFor="pub-name">应用名称 *</label>
                    <input id="pub-name" className="apps-input" value={appName} onChange={(e) => setAppName(e.target.value)} placeholder="输入应用名称" />
                  </div>
                  <div className="apps-field">
                    <label className="apps-label" htmlFor="pub-tagline">一句话亮点</label>
                    <input id="pub-tagline" className="apps-input" value={appTagline} onChange={(e) => setAppTagline(e.target.value)} placeholder="简明说明核心价值" />
                  </div>
                  <div className="apps-field">
                    <span className="apps-label">所属分类</span>
                    <ChoiceSelect
                      label="所属分类"
                      value={appCategoryId}
                      onChange={setAppCategoryId}
                      options={[
                        { value: "", label: "暂不指定" },
                        ...(devData.categories || []).map((c) => ({ value: String(c.id), label: c.name })),
                      ]}
                    />
                  </div>
                  <div className="apps-toggle-row">
                    <strong style={{ fontSize: 13.5, fontWeight: 500 }}>开源项目</strong>
                    <IosSwitch checked={appOpenSource} onChange={setAppOpenSource} ariaLabel="开源项目" />
                  </div>
                  {appOpenSource && (
                    <div className="apps-field">
                      <label className="apps-label" htmlFor="pub-license">开源协议</label>
                      <input id="pub-license" className="apps-input" value={appLicense} onChange={(e) => setAppLicense(e.target.value)} placeholder="MIT / Apache-2.0 / GPL-3.0" />
                    </div>
                  )}
                </div>
              )}

              {step === 1 && (
                <div style={{ display: "grid", gap: 12 }}>
                  <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))", gap: 10 }}>
                    <div className="apps-field">
                      <label className="apps-label" htmlFor="pub-icon">应用图标 URL</label>
                      <input id="pub-icon" className="apps-input" value={appIconUrl} onChange={(e) => setAppIconUrl(e.target.value)} placeholder="https://..." />
                    </div>
                    <div className="apps-field">
                      <label className="apps-label" htmlFor="pub-cover">封面图 URL</label>
                      <input id="pub-cover" className="apps-input" value={appCoverUrl} onChange={(e) => setAppCoverUrl(e.target.value)} placeholder="https://..." />
                    </div>
                  </div>

                  <div className="apps-field">
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                      <label className="apps-label" htmlFor="pub-shot-add">多图展示管理（最多 8 张）</label>
                      <span style={{ fontSize: 11.5, color: "var(--apps-ink-3)", fontVariantNumeric: "tabular-nums" }}>
                        {screenshotsList.length} / 8
                      </span>
                    </div>
                    <div style={{ display: "flex", gap: 8 }}>
                      <input
                        id="pub-shot-add"
                        className="apps-input"
                        style={{ flex: 1 }}
                        value={newShotInput}
                        onChange={(e) => setNewShotInput(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === "Enter") {
                            e.preventDefault();
                            addScreenshot();
                          }
                        }}
                        placeholder="粘贴截图 URL 后点击添加"
                      />
                      <button
                        type="button"
                        className="apps-btn-ghost"
                        disabled={!newShotInput.trim() || screenshotsList.length >= 8}
                        onClick={addScreenshot}
                      >
                        <IpPlus size={14} /> 添加
                      </button>
                    </div>

                    {screenshotsList.length > 0 && (
                      <div style={{ display: "grid", gap: 6, marginTop: 4 }}>
                        {screenshotsList.map((url, idx) => (
                          <div key={`${url}-${idx}`} className="apps-toggle-row" style={{ padding: "8px 10px" }}>
                            <div style={{ display: "flex", alignItems: "center", gap: 8, minWidth: 0, flex: 1 }}>
                              <img src={url} alt="" style={{ width: 32, height: 22, objectFit: "cover", borderRadius: 5, background: "var(--apps-surface-2)", flexShrink: 0 }} onError={(e) => { e.currentTarget.style.display = "none"; }} />
                              <span className="apps-badge-gold" style={{ fontVariantNumeric: "tabular-nums" }}>#{idx + 1}</span>
                              <span style={{ fontSize: 12, color: "var(--apps-ink-2)", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                                {url}
                              </span>
                            </div>
                            <div style={{ display: "flex", alignItems: "center", gap: 4, flexShrink: 0 }}>
                              <button type="button" className="apps-btn-ghost" style={{ fontSize: 11, padding: "3px 7px" }} onClick={() => promoteScreenshotToCover(idx)}>
                                设为封面
                              </button>
                              <button type="button" className="apps-icon-btn" style={{ width: 28, height: 28 }} disabled={idx === 0} onClick={() => moveScreenshot(idx, -1)} aria-label="上移">
                                <IpArrowUp size={12} />
                              </button>
                              <button type="button" className="apps-icon-btn" style={{ width: 28, height: 28 }} disabled={idx === screenshotsList.length - 1} onClick={() => moveScreenshot(idx, 1)} aria-label="下移">
                                <IpArrowDown size={12} />
                              </button>
                              <button type="button" className="apps-icon-btn" style={{ width: 28, height: 28 }} onClick={() => removeScreenshot(idx)} aria-label="删除截图">
                                <IpDelete size={12} />
                              </button>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  <div className="apps-field">
                    <label className="apps-label" htmlFor="pub-desc">核心功能说明与使用场景</label>
                    <textarea id="pub-desc" className="apps-textarea" rows={5} value={appDesc} onChange={(e) => setAppDesc(e.target.value)} placeholder="介绍核心工作流与适用场景" />
                  </div>
                  <div className="apps-field">
                    <label className="apps-label" htmlFor="pub-features">亮点清单（每行一条）</label>
                    <textarea id="pub-features" className="apps-textarea" rows={3} value={featuresText} onChange={(e) => setFeaturesText(e.target.value)} placeholder={"本地优先\n一键导出 Markdown"} />
                  </div>
                </div>
              )}

              {step === 2 && (
                <div style={{ display: "grid", gap: 14 }}>
                  <div style={{ display: "grid", gap: 8 }}>
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                      <span className="apps-label">访问与分发渠道</span>
                      <button
                        type="button"
                        className="apps-btn-ghost"
                        style={{ fontSize: 12, padding: "4px 10px" }}
                        onClick={() => setChannelsList((prev) => [...prev, { channelType: "github", label: "GitHub", url: "" }])}
                      >
                        <IpPlus size={13} /> 新增渠道
                      </button>
                    </div>
                    {channelsList.map((ch, idx) => (
                      <div key={idx} className="apps-channel-edit-grid">
                        <ChoiceSelect
                          label="渠道类型"
                          value={ch.channelType}
                          onChange={(val) => setChannelsList((prev) => prev.map((x, i) => (i === idx ? { ...x, channelType: val } : x)))}
                          options={CHANNEL_TYPES}
                        />
                        <input className="apps-input" value={ch.label} onChange={(e) => setChannelsList((prev) => prev.map((x, i) => (i === idx ? { ...x, label: e.target.value } : x)))} placeholder="标签" />
                        <input className="apps-input" value={ch.url} onChange={(e) => setChannelsList((prev) => prev.map((x, i) => (i === idx ? { ...x, url: e.target.value } : x)))} placeholder="https://..." />
                        {channelsList.length > 1 && (
                          <button type="button" className="apps-icon-btn" aria-label="删除渠道" onClick={() => setChannelsList((prev) => prev.filter((_, i) => i !== idx))}>
                            <IpDelete size={14} />
                          </button>
                        )}
                      </div>
                    ))}
                  </div>

                  <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(170px, 1fr))", gap: 10 }}>
                    <div className="apps-field">
                      <label className="apps-label" htmlFor="pub-ver">版本号</label>
                      <input id="pub-ver" className="apps-input" value={versionName} onChange={(e) => setVersionName(e.target.value)} placeholder="1.0.0" />
                    </div>
                    <div className="apps-field">
                      <label className="apps-label" htmlFor="pub-archs">支持平台</label>
                      <input id="pub-archs" className="apps-input" value={versionArchs} onChange={(e) => setVersionArchs(e.target.value)} placeholder="Web / macOS / Android" />
                    </div>
                    <div className="apps-field">
                      <label className="apps-label" htmlFor="pub-minos">最低系统</label>
                      <input id="pub-minos" className="apps-input" value={versionMinOs} onChange={(e) => setVersionMinOs(e.target.value)} placeholder="可选" />
                    </div>
                  </div>

                  <div className="apps-field">
                    <span className="apps-label">定价模式</span>
                    <ChoiceSelect
                      label="定价模式"
                      value={appPricing}
                      onChange={setAppPricing}
                      options={[
                        { value: "free", label: "免费获取" },
                        { value: "freemium", label: "免费 + 商城权益" },
                        { value: "paid", label: "付费解锁（黑卡币）" },
                      ]}
                    />
                  </div>

                  {appPricing !== "free" && (devData.myStoreProducts || []).length > 0 && (
                    <div className="apps-field">
                      <span className="apps-label">关联商城商品</span>
                      <ChoiceMultiSelect
                        label="关联商品"
                        values={storeProductIds}
                        onChange={setStoreProductIds}
                        options={(devData.myStoreProducts || []).map((p) => ({
                          value: p.id,
                          label: `${p.title} (${p.price_points} 黑卡币)`,
                        }))}
                      />
                    </div>
                  )}

                  <div className="apps-field">
                    <label className="apps-label" htmlFor="pub-changelog">更新日志</label>
                    <textarea id="pub-changelog" className="apps-textarea" rows={2} value={versionChangelog} onChange={(e) => setVersionChangelog(e.target.value)} placeholder="本版本更新说明" />
                  </div>

                  <div className="apps-field">
                    <label className="apps-label" htmlFor="pub-privacy">隐私说明</label>
                    <textarea id="pub-privacy" className="apps-textarea" rows={2} value={privacySummary} onChange={(e) => setPrivacySummary(e.target.value)} placeholder="数据存储与隐私策略" />
                  </div>
                </div>
              )}

              {step === 3 && (
                <div style={{ display: "grid", gap: 14 }}>
                  {renderCardPreview()}
                  <div className="apps-panel" style={{ background: "var(--apps-surface-2)" }}>
                    <div style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 13.5, fontWeight: 600 }}>
                      <IpLayers size={14} /> 核对信息
                    </div>
                    <div style={{ display: "grid", gap: 6, fontSize: 12.5, color: "var(--apps-ink-2)", fontVariantNumeric: "tabular-nums" }}>
                      <div>名称：{appName.trim() || "未填写"} · {categoryName}</div>
                      <div>开源：{appOpenSource ? appLicense.trim() || "开源" : "闭源分发"}</div>
                      <div>资源：截图 {screenshotsList.length} 张 · 渠道 {validChannels.length} 个 · v{versionName || "1.0.0"}</div>
                      <div style={{ display: "flex", gap: 6, flexWrap: "wrap", paddingTop: 4 }}>
                        <span className={appName.trim() ? "apps-badge-jade" : "apps-tag-pill"}>{appName.trim() ? "名称已填" : "待填名称"}</span>
                        <span className={appCoverUrl.trim() || screenshotsList.length ? "apps-badge-jade" : "apps-tag-pill"}>{appCoverUrl.trim() || screenshotsList.length ? "视觉素材就绪" : "建议补充封面/截图"}</span>
                        <span className={validChannels.length ? "apps-badge-jade" : "apps-tag-pill"}>{validChannels.length ? "渠道有效" : "待配置渠道"}</span>
                      </div>
                    </div>
                  </div>
                </div>
              )}
            </section>
          </>
        )}
      </main>

      {phase === "editor" && devData?.developer && (
        <footer className="apps-publish-footer">
          <div className="apps-publish-footer-inner">
            <div style={{ display: "flex", gap: 8 }}>
              <button type="button" className="apps-btn-ghost" disabled={step <= 0} onClick={() => setStep((s) => Math.max(0, s - 1))}>上一步</button>
              {step < GUIDED_STEPS.length - 1 && (
                <button type="button" className="apps-btn-ghost" onClick={() => setStep((s) => Math.min(GUIDED_STEPS.length - 1, s + 1))}>下一步</button>
              )}
            </div>
            <div style={{ display: "flex", gap: 8 }}>
              <button type="button" className="apps-btn-ghost" disabled={busy || !appName.trim()} onClick={() => void handleSave(false)}>
                <IpSave size={14} /> 存草稿
              </button>
              <button type="button" className="apps-btn-primary" disabled={busy || !appName.trim()} onClick={() => void handleSave(true)}>
                提交审核
              </button>
            </div>
          </div>
        </footer>
      )}
    </div>
  );
}
