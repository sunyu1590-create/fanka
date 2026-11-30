"use client";

import { FormEvent, useCallback, useEffect, useState } from "react";
import { cloudRequest } from "@/lib/cloud";
import { promptInApp } from "@/lib/in-app-dialog";

type Advertiser = { id: string; name: string; entity_type: string; settlement_method: string; status: string; created_at: string };
type Campaign = { id: string; advertiser_id: string; name: string; status: string; total_budget_cents: number; starts_at: string; ends_at: string; advertiser?: { name: string } | { name: string }[] | null };
type Creative = { id: string; campaign_id: string; kind: string; title: string; review_status: string; reject_reason: string | null; created_at: string };
type Placement = { id: string; enabled: boolean; starts_at: string; ends_at: string; campaign?: { name: string; status: string } | { name: string; status: string }[] | null; slot?: { code: string; name: string } | { code: string; name: string }[] | null; creative?: { title: string; review_status: string } | { title: string; review_status: string }[] | null };
type SlotStat = { slot: string; impressions: number; clicks: number; ctr: number | null; uniques: number; ecpmCents: number | null; fillRate: number | null };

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
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);

  const [advName, setAdvName] = useState("");
  const [advType, setAdvType] = useState("company");
  const [campName, setCampName] = useState("");
  const [campAdvertiser, setCampAdvertiser] = useState("");
  const [campBudget, setCampBudget] = useState("10000");
  const [campDays, setCampDays] = useState("7");
  const [creativeTitle, setCreativeTitle] = useState("");
  const [creativeBody, setCreativeBody] = useState("");
  const [creativeCampaign, setCreativeCampaign] = useState("");
  const [creativeLanding, setCreativeLanding] = useState("");
  const [placeCampaign, setPlaceCampaign] = useState("");
  const [placeCreative, setPlaceCreative] = useState("");
  const [placeSlotId, setPlaceSlotId] = useState("");
  const [placeDays, setPlaceDays] = useState("7");
  const [slots, setSlots] = useState<{ id: string; code: string; name: string }[]>([]);

  const load = useCallback(async () => {
    setError("");
    try {
      const today = new Date().toISOString().slice(0, 10);
      const [adv, camp, cre, pla, stats, slotList] = await Promise.all([
        cloudRequest("/api/v1/admin/ads/advertisers") as Promise<{ items: Advertiser[] } | null>,
        cloudRequest("/api/v1/admin/ads/campaigns") as Promise<{ items: Campaign[] } | null>,
        cloudRequest("/api/v1/admin/ads/creatives") as Promise<{ items: Creative[] } | null>,
        cloudRequest("/api/v1/admin/ads/placements") as Promise<{ items: Placement[] } | null>,
        cloudRequest(`/api/v1/admin/ads/stats?from=${today}&to=${today}`) as Promise<{ bySlot: SlotStat[] } | null>,
        cloudRequest("/api/v1/admin/ads/slots") as Promise<{ items: { id: string; code: string; name: string }[] } | null>,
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
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "广告数据加载失败");
    }
  }, []);

  useEffect(() => { void load(); }, [load]);

  const pendingCreatives = creatives.filter((c) => c.review_status === "pending");
  const todayCtr = todayImpressions ? ((todayClicks / todayImpressions) * 100).toFixed(2) : null;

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
      setCampName(""); setNotice("投放计划已创建（draft），改状态为 running 后生效"); await load();
    } catch (cause) { setError(cause instanceof Error ? cause.message : "计划创建失败"); } finally { setBusy(false); }
  };

  const createCreative = async (e: FormEvent) => {
    e.preventDefault(); if (busy || !creativeCampaign) return; setBusy(true); setError(""); setNotice("");
    try {
      await cloudRequest("/api/v1/admin/ads/creatives", {
        campaignId: creativeCampaign, kind: "text", title: creativeTitle,
        body: creativeBody || undefined, landingUrl: creativeLanding || undefined,
      });
      setCreativeTitle(""); setCreativeBody(""); setCreativeLanding(""); setNotice("素材已提交，等待审核"); await load();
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
          <table className="membership-admin-table">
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
          </table>
        ) : <p className="membership-admin-empty">还没有数据</p>}
      </section>

      <section>
        <h3>广告主</h3>
        <form className="membership-admin-form" onSubmit={createAdvertiser}>
          <input value={advName} onChange={(e) => setAdvName(e.target.value)} placeholder="广告主名称" required maxLength={100} />
          <select value={advType} onChange={(e) => setAdvType(e.target.value)}>
            <option value="company">企业</option>
            <option value="individual">个人</option>
          </select>
          <button type="submit" disabled={busy}>新建广告主</button>
        </form>
        {advertisers.length ? (
          <ul>{advertisers.map((a) => <li key={a.id}>{a.name} · {a.entity_type === "company" ? "企业" : "个人"} · {a.status}</li>)}</ul>
        ) : <p className="membership-admin-empty">还没有数据</p>}
      </section>

      <section>
        <h3>投放计划</h3>
        <form className="membership-admin-form" onSubmit={createCampaign}>
          <select value={campAdvertiser} onChange={(e) => setCampAdvertiser(e.target.value)} required>
            <option value="">选择广告主</option>
            {advertisers.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
          </select>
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
        <h3>素材</h3>
        <form className="membership-admin-form" onSubmit={createCreative}>
          <select value={creativeCampaign} onChange={(e) => setCreativeCampaign(e.target.value)} required>
            <option value="">选择计划</option>
            {campaigns.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
          <input value={creativeTitle} onChange={(e) => setCreativeTitle(e.target.value)} placeholder="素材标题（≤60 字）" required maxLength={60} />
          <input value={creativeBody} onChange={(e) => setCreativeBody(e.target.value)} placeholder="正文（≤200 字，可空）" maxLength={200} />
          <input value={creativeLanding} onChange={(e) => setCreativeLanding(e.target.value)} placeholder="落地页 https://…（可空）" />
          <button type="submit" disabled={busy}>提交送审</button>
        </form>
        {creatives.length ? (
          <ul>{creatives.map((c) => (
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
          <select value={placeCampaign} onChange={(e) => setPlaceCampaign(e.target.value)} required>
            <option value="">选择计划</option>
            {campaigns.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
          <select value={placeCreative} onChange={(e) => setPlaceCreative(e.target.value)} required>
            <option value="">选择已审素材</option>
            {creatives.filter((c) => c.review_status === "approved").map((c) => <option key={c.id} value={c.id}>{c.title}</option>)}
          </select>
          <select value={placeSlotId} onChange={(e) => setPlaceSlotId(e.target.value)} required>
            <option value="">选择广告位</option>
            {slots.map((s) => <option key={s.id} value={s.id}>{s.code} {s.name}</option>)}
          </select>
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
