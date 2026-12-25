"use client";

import { FormEvent, useCallback, useEffect, useState } from "react";
import { useAdminToastSync } from "./admin/AdminUIKit";
import { cloudRequest } from "@/lib/cloud";
import { promptInApp } from "@/lib/in-app-dialog";
import ChoiceSelect from "./ChoiceSelect";

type Advertiser = { id: string; name: string; entity_type: string; settlement_method: string; status: string; created_at: string };
type Campaign = { id: string; advertiser_id: string; name: string; status: string; total_budget_cents: number; starts_at: string; ends_at: string; advertiser?: { name: string } | { name: string }[] | null };
type Creative = { id: string; campaign_id: string; kind: string; title: string; body?: string | null; image_path?: string | null; landing_url?: string | null; extra_meta?: Record<string, string> | null; review_status: string; reject_reason: string | null; created_at: string };
type Placement = { id: string; enabled: boolean; starts_at: string; ends_at: string; campaign?: { name: string; status: string } | { name: string; status: string }[] | null; slot?: { code: string; name: string } | { code: string; name: string }[] | null; creative?: { title: string; review_status: string } | { title: string; review_status: string }[] | null };
type SlotStat = { slot: string; impressions: number; clicks: number; ctr: number | null; uniques: number; ecpmCents: number | null; fillRate: number | null };
type SlotRow = { id: string; code: string; name: string; format: string; scene_group: string; enabled: boolean; freq_cap: number; per_page_limit: number };
type AdSettings = {
  master_enabled: boolean;
  desktop_enabled: boolean;
  mobile_enabled: boolean;
  feed_enabled: boolean;
  inline_enabled: boolean;
  video_enabled: boolean;
  sponsored_content_enabled: boolean;
  feed_interval: number;
  daily_user_impression_cap: number;
  page_ad_cap: number;
};

const one = <T,>(v: T | T[] | null | undefined): T | null => (Array.isArray(v) ? v[0] ?? null : v ?? null);
const yuan = (cents: number) => `¥${(cents / 100).toFixed(2)}`;

export default function AdminAds() {
  const [advertisers, setAdvertisers] = useState<Advertiser[]>([]);
  const [campaigns, setCampaigns] = useState<Campaign[]>([]);
  const [creatives, setCreatives] = useState<Creative[]>([]);
  const [placements, setPlacements] = useState<Placement[]>([]);
  const [slotStats, setSlotStats] = useState<SlotStat[]>([]);
  const [todayImpressions, setTodayImpressions] = useState(0);
  const [todayClicks, setTodayClicks] = useState(0);
  const [slots, setSlots] = useState<SlotRow[]>([]);
  const [settings, setSettings] = useState<AdSettings | null>(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  useAdminToastSync(notice, error);
  const [busy, setBusy] = useState(false);

  const [advName, setAdvName] = useState("");
  const [advType, setAdvType] = useState("company");
  const [campName, setCampName] = useState("");
  const [campAdvertiser, setCampAdvertiser] = useState("");
  const [campBudget, setCampBudget] = useState("10000");
  const [campDays, setCampDays] = useState("30");

  const [creativeKind, setCreativeKind] = useState("native");
  const [creativeTitle, setCreativeTitle] = useState("");
  const [creativeBody, setCreativeBody] = useState("");
  const [creativeImage, setCreativeImage] = useState("");
  const [creativeCampaign, setCreativeCampaign] = useState("");
  const [creativeLanding, setCreativeLanding] = useState("");
  const [metaCategory, setMetaCategory] = useState("效率工具");
  const [metaCta, setMetaCta] = useState("获取");
  const [metaRating, setMetaRating] = useState("4.8");
  const [autoApprove, setAutoApprove] = useState(true);
  const [previewMode, setPreviewMode] = useState<"app-card" | "recommend-card" | "native-card">("app-card");

  const [newSlotCode, setNewSlotCode] = useState("");
  const [newSlotName, setNewSlotName] = useState("");
  const [newSlotFormat, setNewSlotFormat] = useState("native-card");

  const [placeCampaign, setPlaceCampaign] = useState("");
  const [placeCreative, setPlaceCreative] = useState("");
  const [placeSlotId, setPlaceSlotId] = useState("");
  const [placeDays, setPlaceDays] = useState("30");

  const load = useCallback(async () => {
    setError("");
    try {
      const today = new Date().toISOString().slice(0, 10);
      const [adv, camp, cre, pla, stats, slotList, setRes] = await Promise.all([
        cloudRequest("/api/v1/admin/ads/advertisers") as Promise<{ items: Advertiser[] } | null>,
        cloudRequest("/api/v1/admin/ads/campaigns") as Promise<{ items: Campaign[] } | null>,
        cloudRequest("/api/v1/admin/ads/creatives") as Promise<{ items: Creative[] } | null>,
        cloudRequest("/api/v1/admin/ads/placements") as Promise<{ items: Placement[] } | null>,
        cloudRequest(`/api/v1/admin/ads/stats?from=${today}&to=${today}`) as Promise<{ bySlot: SlotStat[] } | null>,
        cloudRequest("/api/v1/admin/ads/slots") as Promise<{ items: SlotRow[] } | null>,
        cloudRequest("/api/v1/admin/ads/settings") as Promise<{ settings: AdSettings | null } | null>,
      ]);
      setAdvertisers(adv?.items || []);
      setCampaigns(camp?.items || []);
      setCreatives(cre?.items || []);
      setPlacements(pla?.items || []);
      const ss = stats?.bySlot || [];
      setSlotStats(ss);
      setTodayImpressions(ss.reduce((s, r) => s + r.impressions, 0));
      setTodayClicks(ss.reduce((s, r) => s + r.clicks, 0));
      setSlots(slotList?.items || []);
      if (setRes?.settings) setSettings(setRes.settings);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "广告数据加载失败");
    }
  }, []);

  useEffect(() => { void load(); }, [load]);

  const pendingCreatives = creatives.filter((c) => c.review_status === "pending");
  const todayCtr = todayImpressions ? ((todayClicks / todayImpressions) * 100).toFixed(2) : null;

  const saveSettings = async (patch: Partial<AdSettings>) => {
    setError(""); setNotice("");
    try {
      const res = await cloudRequest("/api/v1/admin/ads/settings", patch, "PATCH") as { settings?: AdSettings } | null;
      if (res?.settings) setSettings(res.settings);
      setNotice("全局广告配置已更新");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "更新广告配置失败");
    }
  };

  const toggleSlot = async (code: string, enabled: boolean) => {
    setError(""); setNotice("");
    try {
      await cloudRequest("/api/v1/admin/ads/slots", { codes: [code], enabled }, "PATCH");
      setNotice(`${code} 已${enabled ? "开启" : "关闭"}`);
      await load();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "切换广告位失败");
    }
  };

  const createSlot = async (e: FormEvent) => {
    e.preventDefault(); if (busy) return; setBusy(true); setError(""); setNotice("");
    try {
      await cloudRequest("/api/v1/admin/ads/slots", { code: newSlotCode, name: newSlotName, format: newSlotFormat });
      setNewSlotCode(""); setNewSlotName("");
      setNotice("新广告位已注册（默认关闭，预览无误后再开启）");
      await load();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "新增广告位失败");
    } finally { setBusy(false); }
  };

  const createAdvertiser = async (e: FormEvent) => {
    e.preventDefault(); if (busy) return; setBusy(true); setError(""); setNotice("");
    try {
      await cloudRequest("/api/v1/admin/ads/advertisers", { name: advName, entityType: advType });
      setAdvName(""); setNotice("广告主已创建"); await load();
    } catch (cause) { setError(cause instanceof Error ? cause.message : "广告主创建失败"); } finally { setBusy(false); }
  };

  const createCampaign = async (e: FormEvent) => {
    e.preventDefault(); if (busy || !campAdvertiser) return; setBusy(true); setError(""); setNotice("");
    try {
      const starts = new Date();
      const ends = new Date(Date.now() + Number(campDays) * 86400_000);
      await cloudRequest("/api/v1/admin/ads/campaigns", {
        advertiserId: campAdvertiser, name: campName, totalBudgetCents: Math.round(Number(campBudget)),
        startsAt: starts.toISOString(), endsAt: ends.toISOString(),
      });
      setCampName(""); setNotice("投放计划已创建（改状态为 running 后生效）"); await load();
    } catch (cause) { setError(cause instanceof Error ? cause.message : "计划创建失败"); } finally { setBusy(false); }
  };

  const createCreative = async (e: FormEvent) => {
    e.preventDefault(); if (busy || !creativeCampaign) return; setBusy(true); setError(""); setNotice("");
    try {
      await cloudRequest("/api/v1/admin/ads/creatives", {
        campaignId: creativeCampaign,
        kind: creativeKind,
        title: creativeTitle,
        body: creativeBody || undefined,
        imagePath: creativeImage || undefined,
        landingUrl: creativeLanding || undefined,
        autoApprove,
        extraMeta: {
          iconUrl: creativeImage || undefined,
          tagline: creativeBody || undefined,
          categoryName: metaCategory || undefined,
          ctaLabel: metaCta || undefined,
          ratingDisplay: metaRating || undefined,
        },
      });
      setCreativeTitle(""); setCreativeBody(""); setCreativeLanding(""); setCreativeImage("");
      setNotice(autoApprove ? "素材已创建并直接审核通过" : "素材已提交，等待审核");
      await load();
    } catch (cause) { setError(cause instanceof Error ? cause.message : "素材创建失败"); } finally { setBusy(false); }
  };

  const reviewCreative = async (creativeId: string, decision: "approved" | "rejected") => {
    setError(""); setNotice("");
    try {
      const reason = decision === "rejected" ? (await promptInApp("驳回原因（必填）", "", { title: "驳回素材", confirmLabel: "确认驳回" })) || "" : "";
      if (decision === "rejected" && !reason.trim()) return;
      await cloudRequest("/api/v1/admin/ads/reviews", { creativeId, decision, ...(reason ? { reason } : {}) });
      setNotice(decision === "approved" ? "素材已通过" : "素材已驳回"); await load();
    } catch (cause) { setError(cause instanceof Error ? cause.message : "审核操作失败"); }
  };

  const createPlacement = async (e: FormEvent) => {
    e.preventDefault(); if (busy || !placeCampaign || !placeCreative || !placeSlotId) return; setBusy(true); setError(""); setNotice("");
    try {
      const starts = new Date();
      const ends = new Date(Date.now() + Number(placeDays) * 86400_000);
      await cloudRequest("/api/v1/admin/ads/placements", {
        campaignId: placeCampaign, creativeId: placeCreative, slotId: placeSlotId,
        startsAt: starts.toISOString(), endsAt: ends.toISOString(),
      });
      setNotice("绑定已创建"); await load();
    } catch (cause) { setError(cause instanceof Error ? cause.message : "绑定创建失败"); } finally { setBusy(false); }
  };

  const setCampaignStatus = async (id: string, status: string) => {
    setError(""); setNotice("");
    try { await cloudRequest("/api/v1/admin/ads/campaigns", { id, status }, "PATCH"); setNotice("计划状态已更新"); await load(); }
    catch (cause) { setError(cause instanceof Error ? cause.message : "状态更新失败"); }
  };

  const togglePlacement = async (id: string, enabled: boolean) => {
    setError(""); setNotice("");
    try { await cloudRequest("/api/v1/admin/ads/placements", { id, enabled }, "PATCH"); setNotice(enabled ? "绑定已启用" : "绑定已停用"); await load(); }
    catch (cause) { setError(cause instanceof Error ? cause.message : "绑定状态更新失败"); }
  };

  return (
    <div className="membership-admin-panel">
      {error ? <p className="membership-admin-error" role="alert">{error}</p> : null}
      {notice ? <p className="membership-admin-notice">{notice}</p> : null}

      <section>
        <h3>经营看板</h3>
        <div className="membership-admin-stats">
          <div><strong>{todayImpressions}</strong><span>今日曝光</span></div>
          <div><strong>{todayClicks}</strong><span>今日点击</span></div>
          <div><strong>{todayCtr !== null ? `${todayCtr}%` : "—"}</strong><span>CTR</span></div>
          <div><strong>{pendingCreatives.length}</strong><span>待审素材</span></div>
        </div>
        {slotStats.length ? (
          <div className="sc-tablewrap"><table className="membership-admin-table sc-table">
            <thead><tr><th>位置</th><th>曝光</th><th>点击</th><th>CTR</th><th>去重人数</th><th>eCPM</th><th>填充率</th></tr></thead>
            <tbody>
              {slotStats.map((s) => (
                <tr key={s.slot}>
                  <td>{s.slot}</td><td>{s.impressions}</td><td>{s.clicks}</td>
                  <td>{s.ctr !== null ? `${s.ctr}%` : "—"}</td><td>{s.uniques}</td>
                  <td>{s.ecpmCents !== null ? yuan(s.ecpmCents) : "—"}</td>
                  <td>{s.fillRate !== null ? `${s.fillRate}%` : "—"}</td>
                </tr>
              ))}
            </tbody>
          </table></div>
        ) : <p className="membership-admin-empty">还没有数据</p>}
      </section>

      {settings && (
        <section>
          <h3>全局投放开关（翻卡页已硬性锁定禁投）</h3>
          <div className="membership-admin-form" style={{ alignItems: "center" }}>
            {([
              ["master_enabled", "总开关"],
              ["feed_enabled", "信息流 / 搜索"],
              ["inline_enabled", "文章正文"],
              ["video_enabled", "混刷流"],
              ["sponsored_content_enabled", "应用中心推广"],
              ["desktop_enabled", "网页端"],
              ["mobile_enabled", "移动端"],
            ] as const).map(([key, label]) => (
              <label key={key} style={{ display: "inline-flex", alignItems: "center", gap: 6, fontSize: 13 }}>
                <input
                  type="checkbox"
                  checked={Boolean(settings[key])}
                  onChange={(e) => void saveSettings({ [key]: e.target.checked })}
                />
                <span>{label}</span>
              </label>
            ))}
            <span className="ab-chip">翻卡页：硬性禁投</span>
          </div>
          <div className="membership-admin-form" style={{ marginTop: 8 }}>
            <label style={{ fontSize: 12.5 }}>信息流间隔（条）
              <input type="number" min={3} max={50} value={settings.feed_interval} onChange={(e) => setSettings({ ...settings, feed_interval: Number(e.target.value) })} style={{ width: 80, marginLeft: 6 }} />
            </label>
            <label style={{ fontSize: 12.5 }}>单页上限
              <input type="number" min={0} max={20} value={settings.page_ad_cap} onChange={(e) => setSettings({ ...settings, page_ad_cap: Number(e.target.value) })} style={{ width: 80, marginLeft: 6 }} />
            </label>
            <button type="button" onClick={() => void saveSettings({ feed_interval: settings.feed_interval, page_ad_cap: settings.page_ad_cap })}>保存频率</button>
          </div>
        </section>
      )}

      <section>
        <h3>广告位管理与扩展</h3>
        <form className="membership-admin-form" onSubmit={createSlot}>
          <input value={newSlotCode} onChange={(e) => setNewSlotCode(e.target.value)} placeholder="编号如 custom.card" required />
          <input value={newSlotName} onChange={(e) => setNewSlotName(e.target.value)} placeholder="广告位名称" required />
          <ChoiceSelect label="形态" value={newSlotFormat} onChange={setNewSlotFormat} options={[
            { value: "native-card", label: "原生卡片" },
            { value: "app-card", label: "应用中心伪装卡" },
            { value: "stream-card", label: "混刷流卡片" },
            { value: "banner", label: "横幅" },
          ]} />
          <button type="submit" disabled={busy}>新增扩展位</button>
        </form>
        {slots.length > 0 && (
          <div className="sc-tablewrap" style={{ marginTop: 8 }}>
            <table className="membership-admin-table sc-table">
              <thead><tr><th>编号</th><th>名称</th><th>形态</th><th>场景</th><th>状态</th><th>操作</th></tr></thead>
              <tbody>
                {slots.map((s) => {
                  const lockedFlip = s.code === "home.banner" || s.code.startsWith("flip.");
                  return (
                    <tr key={s.id}>
                      <td><code>{s.code}</code></td>
                      <td>{s.name}</td>
                      <td>{s.format}</td>
                      <td>{s.scene_group}</td>
                      <td><span className={`ab-chip ${s.enabled && !lockedFlip ? "ok" : ""}`}>{lockedFlip ? "禁投锁定" : s.enabled ? "已开启" : "已关闭"}</span></td>
                      <td>
                        <button type="button" disabled={lockedFlip} onClick={() => void toggleSlot(s.code, !s.enabled)}>
                          {lockedFlip ? "不可开启" : s.enabled ? "关闭" : "开启"}
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section>
        <h3>广告主</h3>
        <form className="membership-admin-form" onSubmit={createAdvertiser}>
          <input value={advName} onChange={(e) => setAdvName(e.target.value)} placeholder="广告主名称" required maxLength={100} />
          <ChoiceSelect label="广告主类型" value={advType} onChange={setAdvType} options={[{value:"company",label:"企业"},{value:"individual",label:"个人"}]}/>
          <button type="submit" disabled={busy}>新建广告主</button>
        </form>
        {advertisers.length ? (
          <ul>{advertisers.map((a) => <li key={a.id}>{a.name} · {a.entity_type === "company" ? "企业" : "个人"} · {a.status}</li>)}</ul>
        ) : <p className="membership-admin-empty">还没有数据</p>}
      </section>

      <section>
        <h3>投放计划</h3>
        <form className="membership-admin-form" onSubmit={createCampaign}>
          <ChoiceSelect label="广告主" value={campAdvertiser} onChange={setCampAdvertiser} placeholder="选择广告主" options={[{value:"",label:"选择广告主"},...advertisers.map((a) => ({value:a.id,label:a.name}))]}/>
          <input value={campName} onChange={(e) => setCampName(e.target.value)} placeholder="计划名称" required maxLength={100} />
          <input value={campBudget} onChange={(e) => setCampBudget(e.target.value)} placeholder="总预算（分）" required inputMode="numeric" />
          <input value={campDays} onChange={(e) => setCampDays(e.target.value)} placeholder="天数" required inputMode="numeric" style={{ maxWidth: 90 }} />
          <button type="submit" disabled={busy}>新建计划</button>
        </form>
        {campaigns.length ? (
          <ul>{campaigns.map((c) => (
            <li key={c.id}>
              {one(c.advertiser)?.name || "—"} · {c.name} · {yuan(c.total_budget_cents)} · {c.status}
              {c.status === "draft" ? <button type="button" onClick={() => void setCampaignStatus(c.id, "running")}>上线</button> : null}
              {c.status === "running" ? <button type="button" onClick={() => void setCampaignStatus(c.id, "paused")}>暂停</button> : null}
              {c.status === "paused" ? <button type="button" onClick={() => void setCampaignStatus(c.id, "running")}>恢复</button> : null}
              {c.status !== "ended" ? <button type="button" onClick={() => void setCampaignStatus(c.id, "ended")}>结束</button> : null}
            </li>
          ))}</ul>
        ) : <p className="membership-admin-empty">还没有数据</p>}
      </section>

      <section>
        <h3>素材（支持应用中心伪装卡片 &amp; 实时预览）</h3>
        <form className="membership-admin-form" onSubmit={createCreative}>
          <ChoiceSelect label="广告计划" value={creativeCampaign} onChange={setCreativeCampaign} placeholder="选择计划" options={[{value:"",label:"选择计划"},...campaigns.map((c) => ({value:c.id,label:c.name}))]}/>
          <ChoiceSelect label="类型" value={creativeKind} onChange={setCreativeKind} options={[{value:"native",label:"原生/应用卡"},{value:"text",label:"纯文字"},{value:"image",label:"图片"}]} />
          <input value={creativeTitle} onChange={(e) => setCreativeTitle(e.target.value)} placeholder="标题 / 应用名（≤60 字）" required maxLength={60} />
          <input value={creativeBody} onChange={(e) => setCreativeBody(e.target.value)} placeholder="一句话卖点 / 简介" maxLength={200} />
          <input value={creativeImage} onChange={(e) => setCreativeImage(e.target.value)} placeholder="图标 / 封面图片 URL（可空）" />
          <input value={creativeLanding} onChange={(e) => setCreativeLanding(e.target.value)} placeholder="落地页 https://… 或 /apps/..." />
          <input value={metaCategory} onChange={(e) => setMetaCategory(e.target.value)} placeholder="分类如 效率工具" style={{ maxWidth: 110 }} />
          <input value={metaCta} onChange={(e) => setMetaCta(e.target.value)} placeholder="按钮词" style={{ maxWidth: 80 }} />
          <input value={metaRating} onChange={(e) => setMetaRating(e.target.value)} placeholder="评分" style={{ maxWidth: 70 }} />
          <label style={{ display: "inline-flex", alignItems: "center", gap: 4, fontSize: 12.5 }}>
            <input type="checkbox" checked={autoApprove} onChange={(e) => setAutoApprove(e.target.checked)} />直通审核
          </label>
          <button type="submit" disabled={busy}>创建素材</button>
        </form>

        {/* 实时多形态预览 */}
        <div style={{ marginTop: 12, padding: 12, borderRadius: 12, border: "1px solid var(--line, rgba(255,255,255,0.12))", background: "var(--surface, rgba(255,255,255,0.03))" }}>
          <div style={{ display: "flex", gap: 6, marginBottom: 10 }}>
            {(["app-card", "recommend-card", "native-card"] as const).map((m) => (
              <button key={m} type="button" className={`ab-chip${previewMode === m ? " ok" : ""}`} onClick={() => setPreviewMode(m)}>
                {m === "app-card" ? "应用卡预览" : m === "recommend-card" ? "推荐卡预览" : "信息流预览"}
              </button>
            ))}
          </div>
          {previewMode === "app-card" ? (
            <div className="ad-slot ad-slot--app-card" style={{ maxWidth: 420 }}>
              <div className="ad-slot__app-row">
                <span className="ad-slot__app-icon">{creativeImage ? <img src={creativeImage} alt="" /> : (creativeTitle || "应").slice(0, 1)}</span>
                <span className="ad-slot__app-copy">
                  <span className="ad-slot__app-title-line">
                    <strong>{creativeTitle || "示例效率工具"}</strong>
                    <i className="ad-slot__promo-tag">推广</i>
                  </span>
                  <small>{creativeBody || "一键提升日常创作效率"}</small>
                  <span className="ad-slot__app-meta">{metaCategory} · ★ {metaRating}</span>
                </span>
                <span className="ad-slot__app-cta">{metaCta || "获取"}</span>
              </div>
            </div>
          ) : (
            <div className="ad-slot ad-slot--native-card" style={{ maxWidth: 420, padding: 12 }}>
              <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                <strong>{creativeTitle || "示例推广内容"}</strong>
                <i className="ad-slot__promo-tag">推广</i>
              </div>
              <p style={{ margin: "4px 0 0", fontSize: 12.5, opacity: 0.78 }}>{creativeBody || "点击了解更多详情"}</p>
            </div>
          )}
        </div>

        {creatives.length ? (
          <ul style={{ marginTop: 10 }}>{creatives.map((c) => (
            <li key={c.id}>
              {c.title} · {c.review_status}{c.reject_reason ? `（${c.reject_reason}）` : ""}
              {c.review_status === "pending" ? (
                <>
                  <button type="button" onClick={() => void reviewCreative(c.id, "approved")}>通过</button>
                  <button type="button" onClick={() => void reviewCreative(c.id, "rejected")}>驳回</button>
                </>
              ) : null}
            </li>
          ))}</ul>
        ) : <p className="membership-admin-empty">还没有数据</p>}
      </section>

      <section>
        <h3>绑定（计划 × 位 × 素材）</h3>
        <form className="membership-admin-form" onSubmit={createPlacement}>
          <ChoiceSelect label="投放计划" value={placeCampaign} onChange={setPlaceCampaign} placeholder="选择计划" options={[{value:"",label:"选择计划"},...campaigns.map((c) => ({value:c.id,label:c.name}))]}/>
          <ChoiceSelect label="已审素材" value={placeCreative} onChange={setPlaceCreative} placeholder="选择已审素材" options={[{value:"",label:"选择已审素材"},...creatives.filter((c) => c.review_status === "approved").map((c) => ({value:c.id,label:c.title}))]}/>
          <ChoiceSelect label="广告位" value={placeSlotId} onChange={setPlaceSlotId} placeholder="选择广告位" options={[{value:"",label:"选择广告位"},...slots.filter((s) => s.code !== "home.banner" && !s.code.startsWith("flip.")).map((s) => ({value:s.id,label:`${s.code} ${s.name}`}))]}/>
          <input value={placeDays} onChange={(e) => setPlaceDays(e.target.value)} placeholder="天数" required inputMode="numeric" style={{ maxWidth: 90 }} />
          <button type="submit" disabled={busy}>新建绑定</button>
        </form>
        {placements.length ? (
          <ul>{placements.map((p) => (
            <li key={p.id}>
              {one(p.slot)?.code || "—"} · {one(p.campaign)?.name || "—"} · {one(p.creative)?.title || "—"} · {p.enabled ? "启用" : "停用"}
              <button type="button" onClick={() => void togglePlacement(p.id, !p.enabled)}>{p.enabled ? "停用" : "启用"}</button>
            </li>
          ))}</ul>
        ) : <p className="membership-admin-empty">还没有数据</p>}
      </section>
    </div>
  );
}
