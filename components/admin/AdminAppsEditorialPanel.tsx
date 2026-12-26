"use client";

import { useEffect, useState } from "react";
import type {
  AppEditorialConfig,
  AppEditorialMetrics,
  AppEditorialStoryConfig,
  AppHotPushRecord,
  StoryInsertSlot,
} from "@/lib/apps-editorial-config";
import { cloudRequest } from "@/lib/cloud";

type AppOption = {
  id: string;
  slug: string;
  name?: string;
  status: string;
  acquisition_count: number;
  featured: boolean;
};

type Props = {
  apps: AppOption[];
  initialConfig: AppEditorialConfig;
  metrics: AppEditorialMetrics;
  pushHistory: AppHotPushRecord[];
  onSaved: () => Promise<void> | void;
  onNotice: (msg: string) => void;
  onError: (msg: string) => void;
};

const SLOT_LABELS: Record<StoryInsertSlot, string> = {
  common: "常用应用后",
  trending: "热门排行后",
  latest: "最新发布后",
};

export default function AdminAppsEditorialPanel({
  apps,
  initialConfig,
  metrics,
  pushHistory,
  onSaved,
  onNotice,
  onError,
}: Props) {
  const [form, setForm] = useState<AppEditorialConfig>(initialConfig);
  const [saving, setSaving] = useState(false);
  const [pushBusy, setPushBusy] = useState(false);
  const [manualSlug, setManualSlug] = useState("");
  const [manualTitle, setManualTitle] = useState("");
  const [manualBody, setManualBody] = useState("");
  const [manualAudience, setManualAudience] = useState<"all" | "category_subscribers">(initialConfig.hotPush.audience);
  const [bypassCooldown, setBypassCooldown] = useState(false);
  const [suppressedDraft, setSuppressedDraft] = useState(initialConfig.algo.suppressedSlugs.join(", "));
  const [pinPickByKey, setPinPickByKey] = useState<Record<string, string>>({});

  useEffect(() => {
    setForm(initialConfig);
    setSuppressedDraft(initialConfig.algo.suppressedSlugs.join(", "));
    setManualAudience(initialConfig.hotPush.audience);
  }, [initialConfig]);

  const publishedApps = apps.filter((a) => a.status === "published");

  const updateStory = (idx: number, patch: Partial<AppEditorialStoryConfig>) => {
    setForm((prev) => ({
      ...prev,
      stories: prev.stories.map((s, i) => (i === idx ? { ...s, ...patch } : s)),
    }));
  };

  const handleSave = async () => {
    setSaving(true);
    onError("");
    try {
      const nextPayload: AppEditorialConfig = {
        ...form,
        algo: {
          ...form.algo,
          suppressedSlugs: suppressedDraft
            .split(/[\s,，;；]+/)
            .map((x) => x.trim().toLowerCase())
            .filter(Boolean),
        },
      };
      await cloudRequest("/api/v1/admin/apps", { action: "save_editorial_config", config: nextPayload }, "PATCH");
      onNotice("已保存专题大卡、推荐算法与推送策略（首页缓存已刷新）");
      await onSaved();
    } catch (e) {
      onError(e instanceof Error ? e.message : "保存失败");
    } finally {
      setSaving(false);
    }
  };

  const handleManualPush = async () => {
    setPushBusy(true);
    onError("");
    try {
      const res = (await cloudRequest(
        "/api/v1/admin/apps",
        {
          action: "push_hot_app",
          appSlug: manualSlug || undefined,
          title: manualTitle || undefined,
          body: manualBody || undefined,
          audience: manualAudience,
          bypassCooldown,
        },
        "PATCH",
      )) as { pushed?: boolean; reason?: string; record?: AppHotPushRecord } | null;
      if (!res?.pushed) {
        onError(res?.reason || "未触发推送");
      } else {
        onNotice(`已推送《${res.record?.appName}》至统一通知中心（覆盖 ${res.record?.recipients || 0} 人）`);
        setManualTitle("");
        setManualBody("");
        await onSaved();
      }
    } catch (e) {
      onError(e instanceof Error ? e.message : "推送失败");
    } finally {
      setPushBusy(false);
    }
  };

  const handleAutoPush = async () => {
    setPushBusy(true);
    onError("");
    try {
      const res = (await cloudRequest("/api/v1/admin/apps", { action: "run_auto_hot_push" }, "PATCH")) as {
        pushed?: boolean;
        reason?: string;
        record?: AppHotPushRecord;
      } | null;
      if (!res?.pushed) {
        onNotice(res?.reason || "暂无符合自动推送条件的新热门应用");
      } else {
        onNotice(`自动推送成功：《${res.record?.appName}》（覆盖 ${res.record?.recipients || 0} 人）`);
        await onSaved();
      }
    } catch (e) {
      onError(e instanceof Error ? e.message : "自动检测失败");
    } finally {
      setPushBusy(false);
    }
  };

  const weeklyMetric = metrics.stories.weekly_picks || { impressions: 0, clicks: 0, acquires: 0, ctr: 0, convRate: 0 };
  const indieMetric = metrics.stories.indie_spotlight || { impressions: 0, clicks: 0, acquires: 0, ctr: 0, convRate: 0 };

  return (
    <div style={{ display: "grid", gap: 14 }}>
      {/* 效果看板：3 个核心 KPI */}
      <div className="admin-users-stats">
        <div className="admin-users-stat-card">
          <strong>{weeklyMetric.ctr}% / {indieMetric.ctr}%</strong>
          <span>专题大卡点击率（模块1 / 模块2）</span>
        </div>
        <div className="admin-users-stat-card">
          <strong>{weeklyMetric.convRate}% / {indieMetric.convRate}%</strong>
          <span>专题获取转化率（点击→获取）</span>
        </div>
        <div className="admin-users-stat-card">
          <strong>{metrics.push.openRate}%</strong>
          <span>通知推送打开率（共 {metrics.push.sentCount} 次）</span>
        </div>
      </div>

      {/* 两个 iOS Today 风格专题大卡模块控制 */}
      <section className="admin-user-detail-section" style={{ display: "grid", gap: 14 }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
          <div>
            <h3 style={{ margin: 0 }}>首页专题大卡（2 个智能穿插模块）</h3>
            <small style={{ color: "var(--muted)" }}>
              替代旧版第二个横滑条。支持指定置顶应用、改标题封面、定时上下线和选择插入位置。
            </small>
          </div>
          <button type="button" className="primary-button" disabled={saving} onClick={() => void handleSave()}>
            {saving ? "保存中…" : "保存全部配置"}
          </button>
        </div>

        <div style={{ display: "grid", gap: 12, gridTemplateColumns: "repeat(auto-fit, minmax(300px, 1fr))" }}>
          {form.stories.map((story, idx) => {
            const m = metrics.stories[story.key] || { impressions: 0, clicks: 0, acquires: 0, ctr: 0, convRate: 0 };
            const pick = pinPickByKey[story.key] || "";
            return (
              <div
                key={story.key}
                style={{
                  display: "grid",
                  gap: 10,
                  padding: 14,
                  borderRadius: 14,
                  border: "1px solid var(--line)",
                  background: "var(--surface-2, rgba(255,255,255,0.02))",
                }}
              >
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
                  <strong>模块 {idx + 1} · {story.key}</strong>
                  <label style={{ display: "inline-flex", alignItems: "center", gap: 6, fontSize: 12, cursor: "pointer" }}>
                    <input
                      type="checkbox"
                      checked={story.enabled}
                      onChange={(e) => updateStory(idx, { enabled: e.target.checked })}
                    />
                    <span>启用展示</span>
                  </label>
                </div>

                <div style={{ fontSize: 11.5, color: "var(--muted)" }}>
                  曝光 {m.impressions} · 点击 {m.clicks}（{m.ctr}%） · 获取 {m.acquires}
                </div>

                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
                  <label style={{ display: "grid", gap: 4, fontSize: 12 }}>
                    <span>角标文案</span>
                    <input className="apps-input" value={story.kicker} onChange={(e) => updateStory(idx, { kicker: e.target.value })} />
                  </label>
                  <label style={{ display: "grid", gap: 4, fontSize: 12 }}>
                    <span>穿插位置</span>
                    <select
                      className="apps-input"
                      value={story.insertAfter}
                      onChange={(e) => updateStory(idx, { insertAfter: e.target.value as StoryInsertSlot })}
                    >
                      {(Object.keys(SLOT_LABELS) as StoryInsertSlot[]).map((slot) => (
                        <option key={slot} value={slot}>{SLOT_LABELS[slot]}</option>
                      ))}
                    </select>
                  </label>
                </div>

                <label style={{ display: "grid", gap: 4, fontSize: 12 }}>
                  <span>主标题</span>
                  <input className="apps-input" value={story.title} onChange={(e) => updateStory(idx, { title: e.target.value })} />
                </label>
                <label style={{ display: "grid", gap: 4, fontSize: 12 }}>
                  <span>副标题</span>
                  <input className="apps-input" value={story.subtitle} onChange={(e) => updateStory(idx, { subtitle: e.target.value })} />
                </label>

                <div style={{ display: "grid", gridTemplateColumns: "1fr 100px 80px", gap: 8 }}>
                  <label style={{ display: "grid", gap: 4, fontSize: 12 }}>
                    <span>自定义封面 URL（留空自动取图）</span>
                    <input className="apps-input" value={story.coverUrl} onChange={(e) => updateStory(idx, { coverUrl: e.target.value })} placeholder="https://..." />
                  </label>
                  <label style={{ display: "grid", gap: 4, fontSize: 12 }}>
                    <span>主题色</span>
                    <input type="color" value={story.accent} onChange={(e) => updateStory(idx, { accent: e.target.value })} style={{ width: "100%", height: 34, borderRadius: 8 }} />
                  </label>
                  <label style={{ display: "grid", gap: 4, fontSize: 12 }}>
                    <span>上限</span>
                    <input type="number" min={2} max={20} className="apps-input" value={story.maxItems} onChange={(e) => updateStory(idx, { maxItems: Number(e.target.value) || 8 })} />
                  </label>
                </div>

                <label style={{ display: "grid", gap: 4, fontSize: 12 }}>
                  <span>置顶应用 Slugs（逗号分隔，优先排在最前）</span>
                  <input
                    className="apps-input"
                    value={story.pinnedSlugs.join(", ")}
                    onChange={(e) =>
                      updateStory(idx, {
                        pinnedSlugs: e.target.value.split(/[\s,，]+/).map((s) => s.trim()).filter(Boolean),
                      })
                    }
                    placeholder="如 sonner, swiper"
                  />
                </label>
                <div style={{ display: "flex", gap: 6, alignItems: "center" }}>
                  <select
                    className="apps-input"
                    style={{ flex: 1, minWidth: 0 }}
                    value={pick}
                    onChange={(e) => setPinPickByKey((prev) => ({ ...prev, [story.key]: e.target.value }))}
                  >
                    <option value="">从已上架应用快速追加…</option>
                    {publishedApps.slice(0, 120).map((a) => (
                      <option key={a.id} value={a.slug}>
                        {a.name || a.slug}（{a.acquisition_count} 获取）
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    className="soft-button"
                    disabled={!pick}
                    onClick={() => {
                      if (!pick) return;
                      if (!story.pinnedSlugs.includes(pick)) {
                        updateStory(idx, { pinnedSlugs: [...story.pinnedSlugs, pick] });
                      }
                      setPinPickByKey((prev) => ({ ...prev, [story.key]: "" }));
                    }}
                  >
                    加入
                  </button>
                </div>

                <label style={{ display: "inline-flex", alignItems: "center", gap: 6, fontSize: 12, cursor: "pointer" }}>
                  <input
                    type="checkbox"
                    checked={story.autoMode}
                    onChange={(e) => updateStory(idx, { autoMode: e.target.checked })}
                  />
                  <span>未满上限时由智能算法自动补齐</span>
                </label>
              </div>
            );
          })}
        </div>
      </section>

      {/* 智能推荐算法权重 */}
      <section className="admin-user-detail-section" style={{ display: "grid", gap: 10 }}>
        <h3 style={{ margin: 0 }}>智能推荐算法权重</h3>
        <div style={{ display: "grid", gap: 10, gridTemplateColumns: "repeat(auto-fit, minmax(150px, 1fr))" }}>
          <label style={{ display: "grid", gap: 4, fontSize: 12 }}>
            <span>获取增速权重</span>
            <input type="number" step="0.1" min={0} max={10} className="apps-input" value={form.algo.weightVelocity} onChange={(e) => setForm((p) => ({ ...p, algo: { ...p.algo, weightVelocity: Number(e.target.value) } }))} />
          </label>
          <label style={{ display: "grid", gap: 4, fontSize: 12 }}>
            <span>评分口碑权重</span>
            <input type="number" step="0.1" min={0} max={10} className="apps-input" value={form.algo.weightRating} onChange={(e) => setForm((p) => ({ ...p, algo: { ...p.algo, weightRating: Number(e.target.value) } }))} />
          </label>
          <label style={{ display: "grid", gap: 4, fontSize: 12 }}>
            <span>新鲜度权重</span>
            <input type="number" step="0.1" min={0} max={10} className="apps-input" value={form.algo.weightFreshness} onChange={(e) => setForm((p) => ({ ...p, algo: { ...p.algo, weightFreshness: Number(e.target.value) } }))} />
          </label>
          <label style={{ display: "grid", gap: 4, fontSize: 12 }}>
            <span>编辑加权</span>
            <input type="number" step="0.1" min={0} max={10} className="apps-input" value={form.algo.weightFeatured} onChange={(e) => setForm((p) => ({ ...p, algo: { ...p.algo, weightFeatured: Number(e.target.value) } }))} />
          </label>
          <label style={{ display: "grid", gap: 4, fontSize: 12 }}>
            <span>已获取降权 (0-1)</span>
            <input type="number" step="0.05" min={0} max={1} className="apps-input" value={form.algo.acquiredPenalty} onChange={(e) => setForm((p) => ({ ...p, algo: { ...p.algo, acquiredPenalty: Number(e.target.value) } }))} />
          </label>
        </div>
        <label style={{ display: "grid", gap: 4, fontSize: 12 }}>
          <span>首页屏蔽应用 Slugs（逗号分隔，不会出现在首页推荐与专题大卡）</span>
          <input className="apps-input" value={suppressedDraft} onChange={(e) => setSuppressedDraft(e.target.value)} placeholder="留空表示不屏蔽" />
        </label>
        <label style={{ display: "inline-flex", alignItems: "center", gap: 6, fontSize: 12, cursor: "pointer" }}>
          <input
            type="checkbox"
            checked={form.algo.dedupAcrossModules}
            onChange={(e) => setForm((p) => ({ ...p, algo: { ...p.algo, dedupAcrossModules: e.target.checked } }))}
          />
          <span>开启跨模块自动去重（避免同一款应用霸占顶部精选、榜单和两张专题大卡）</span>
        </label>
      </section>

      {/* 热门应用智能推送到统一通知中心 */}
      <section className="admin-user-detail-section" style={{ display: "grid", gap: 12 }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 8 }}>
          <div>
            <h3 style={{ margin: 0 }}>热门应用智能推送（接入统一通知中心）</h3>
            <small style={{ color: "var(--muted)" }}>默认 7 天冷却去重，仅推安全核验通过的已上架应用</small>
          </div>
          <label style={{ display: "inline-flex", alignItems: "center", gap: 6, fontSize: 12, cursor: "pointer" }}>
            <input
              type="checkbox"
              checked={form.hotPush.enabled}
              onChange={(e) => setForm((p) => ({ ...p, hotPush: { ...p.hotPush, enabled: e.target.checked } }))}
            />
            <span>启用自动热度推送策略</span>
          </label>
        </div>

        <div style={{ display: "grid", gap: 8, gridTemplateColumns: "repeat(auto-fit, minmax(150px, 1fr))" }}>
          <label style={{ display: "grid", gap: 4, fontSize: 12 }}>
            <span>触发获取量阈值</span>
            <input type="number" min={1} className="apps-input" value={form.hotPush.minAcquisitions} onChange={(e) => setForm((p) => ({ ...p, hotPush: { ...p.hotPush, minAcquisitions: Number(e.target.value) || 5 } }))} />
          </label>
          <label style={{ display: "grid", gap: 4, fontSize: 12 }}>
            <span>最低评分要求</span>
            <input type="number" step="0.1" min={0} max={5} className="apps-input" value={form.hotPush.minRating} onChange={(e) => setForm((p) => ({ ...p, hotPush: { ...p.hotPush, minRating: Number(e.target.value) } }))} />
          </label>
          <label style={{ display: "grid", gap: 4, fontSize: 12 }}>
            <span>冷却天数（防刷屏）</span>
            <input type="number" min={1} max={90} className="apps-input" value={form.hotPush.cooldownDays} onChange={(e) => setForm((p) => ({ ...p, hotPush: { ...p.hotPush, cooldownDays: Number(e.target.value) || 7 } }))} />
          </label>
          <label style={{ display: "grid", gap: 4, fontSize: 12 }}>
            <span>默认受众范围</span>
            <select
              className="apps-input"
              value={form.hotPush.audience}
              onChange={(e) => setForm((p) => ({ ...p, hotPush: { ...p.hotPush, audience: e.target.value as "all" | "category_subscribers" } }))}
            >
              <option value="all">全员通知中心</option>
              <option value="category_subscribers">仅该分类订阅/获取用户</option>
            </select>
          </label>
        </div>

        <div style={{ display: "grid", gap: 8, paddingTop: 10, borderTop: "1px solid var(--line)" }}>
          <strong style={{ fontSize: 13 }}>手动立即推送 / 试跑自动检测</strong>
          <div style={{ display: "grid", gap: 8, gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))" }}>
            <select className="apps-input" value={manualSlug} onChange={(e) => setManualSlug(e.target.value)}>
              <option value="">自动挑选最热安全应用</option>
              {publishedApps.slice(0, 120).map((a) => (
                <option key={a.id} value={a.slug}>{a.name || a.slug}（{a.acquisition_count} 获取）</option>
              ))}
            </select>
            <select className="apps-input" value={manualAudience} onChange={(e) => setManualAudience(e.target.value as "all" | "category_subscribers")}>
              <option value="all">全员通知中心</option>
              <option value="category_subscribers">仅该分类订阅/获取用户</option>
            </select>
            <input className="apps-input" value={manualTitle} onChange={(e) => setManualTitle(e.target.value)} placeholder="自定义标题（可选）" />
          </div>
          <input className="apps-input" value={manualBody} onChange={(e) => setManualBody(e.target.value)} placeholder="自定义推送文案（留空自动生成）" />
          <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
            <label style={{ display: "inline-flex", alignItems: "center", gap: 5, fontSize: 12, cursor: "pointer" }}>
              <input type="checkbox" checked={bypassCooldown} onChange={(e) => setBypassCooldown(e.target.checked)} />
              <span>忽略冷却期强制推送</span>
            </label>
            <button type="button" className="primary-button" disabled={pushBusy} onClick={() => void handleManualPush()}>
              {pushBusy ? "发送中…" : "立即推送至统一通知"}
            </button>
            <button type="button" className="soft-button" disabled={pushBusy} onClick={() => void handleAutoPush()}>
              执行一次自动热度检测
            </button>
          </div>
        </div>

        {pushHistory.length > 0 && (
          <div style={{ display: "grid", gap: 6, paddingTop: 10, borderTop: "1px solid var(--line)" }}>
            <strong style={{ fontSize: 12.5 }}>最近推送记录</strong>
            {pushHistory.slice(0, 8).map((rec) => (
              <div key={rec.pushId} style={{ display: "flex", justifyContent: "space-between", gap: 10, flexWrap: "wrap", fontSize: 12, color: "var(--muted)" }}>
                <span>
                  <strong style={{ color: "var(--fg, #fff)" }}>{rec.appName}</strong> · {rec.title}（{rec.mode === "auto" ? "自动" : "手动"} · {rec.audience === "all" ? "全员" : "精准"}）
                </span>
                <span>
                  覆盖 {rec.recipients} · 打开 {rec.opens}（{rec.recipients > 0 ? ((rec.opens / rec.recipients) * 100).toFixed(1) : "0.0"}%）· {new Date(rec.pushedAt).toLocaleString("zh-CN")}
                </span>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
