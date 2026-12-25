"use client";

import { useCallback, useEffect, useState } from "react";
import { Megaphone } from "./admin/AdminIcons";
import { cloudRequest } from "@/lib/cloud";
import { userMessage } from "@/lib/user-message";
import { ANNOUNCEMENT_CATEGORIES, ANNOUNCEMENT_CATEGORY_LABELS, announcementCategory, type AnnouncementCategory } from "@/lib/announcement";
import { AdminTopbarActions } from "./admin/AdminUIKit";

type Announcement = { title: string; body: string; active: boolean; category: AnnouncementCategory; audience: AnnouncementAudience; version: number; updated_at?: string };

const ANNOUNCEMENT_AUDIENCES = ["all", "logged_in", "guest"] as const;
type AnnouncementAudience = (typeof ANNOUNCEMENT_AUDIENCES)[number];
const ANNOUNCEMENT_AUDIENCE_LABELS: Record<AnnouncementAudience, string> = {
  all: "全域用户",
  logged_in: "仅登录",
  guest: "仅访客",
};

const EMPTY: Announcement = { title: "", body: "", active: false, category: "official", audience: "all", version: 0 };

export default function AnnouncementAdmin({ onNotice }: { onNotice: (text: string) => void }) {
  const [form, setForm] = useState<Announcement>(EMPTY);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = (await cloudRequest("/api/v1/admin/announcement")) as Announcement | null;
      if (data) {
        setForm({
          title: data.title || "",
          body: data.body || "",
          active: Boolean(data.active),
          category: announcementCategory(data.category),
          audience: (ANNOUNCEMENT_AUDIENCES as readonly string[]).includes(String(data.audience)) ? (data.audience as AnnouncementAudience) : "all",
          version: data.version || 0,
          updated_at: data.updated_at,
        });
      }
    } catch (err) {
      setError(userMessage(err, "公告读取失败"));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const save = useCallback(async () => {
    if (!form.title.trim() || !form.body.trim()) {
      onNotice("公告标题和内容都要填写");
      return;
    }
    setSaving(true);
    try {
      const data = (await cloudRequest("/api/v1/admin/announcement", {
        title: form.title,
        body: form.body,
        active: form.active,
        category: form.category,
        audience: form.audience,
      })) as Announcement | null;
      if (data) setForm((current) => ({ ...current, ...data }));
      onNotice(form.active ? "公告已发布，用户下次打开时会看到" : "公告已关闭，不再弹出");
    } catch (err) {
      onNotice(userMessage(err, "公告保存失败"));
    } finally {
      setSaving(false);
    }
  }, [form, onNotice]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "s") {
        e.preventDefault();
        if (!saving && !loading) void save();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [save, saving, loading]);

  return (
    <div className="ap-split-form">
      {/* 右上角动作槽：保存始终位于顶栏右上角，绝不与手机底栏重叠 */}
      <AdminTopbarActions>
        <button type="button" className="ap-btn ap-btn--primary" onClick={() => void save()} disabled={saving || loading}>
          {saving ? "保存中…" : "保存"}
        </button>
      </AdminTopbarActions>

      <div className="ap-form-col">
        <section className="ap-panel ap-panel--pad">
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12 }}>
            <div style={{ display: "flex", alignItems: "center", gap: 10, minWidth: 0 }}>
              <span className="ap-hub-tile__icon" aria-hidden="true">
                <Megaphone size={15} style={{ color: form.active ? "var(--ap-ok-text)" : "var(--ap-ink-3)" }} />
              </span>
              <div style={{ minWidth: 0 }}>
                <div style={{ fontSize: 13, fontWeight: 550, color: "var(--ap-ink)" }}>
                  {form.active ? "打开时弹窗提示已开启" : "已关闭 · 不打扰用户"}
                </div>
                <div className="ap-mono" style={{ fontSize: 11, color: "var(--ap-ink-3)" }}>
                  {form.version ? `v${form.version} · 保存后版本号自动递增` : "尚未发布"}
                </div>
              </div>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={form.active}
              aria-label="打开时弹窗提示"
              className={`ap-toggle${form.active ? " is-on" : ""}`}
              onClick={() => setForm((current) => ({ ...current, active: !current.active }))}
            />
          </div>
        </section>

        <section className="ap-panel ap-panel--pad">
          <div className="ap-field">
            <div className="ap-field-head"><span>公告类型</span></div>
            <div role="group" aria-label="公告类型" className="ap-chip-wrap">
              {ANNOUNCEMENT_CATEGORIES.map((category) => (
                <button
                  key={category}
                  type="button"
                  className={`ap-pill-opt${form.category === category ? " is-active" : ""}`}
                  aria-pressed={form.category === category}
                  onClick={() => setForm((current) => ({ ...current, category }))}
                >
                  {ANNOUNCEMENT_CATEGORY_LABELS[category]}
                </button>
              ))}
            </div>
          </div>

          <div className="ap-field">
            <div className="ap-field-head">
              <span>弹窗受众</span>
              <small>{form.audience === "all" ? "所有访客与登录用户" : form.audience === "logged_in" ? "仅已登录用户" : "仅未登录访客"}</small>
            </div>
            <div role="group" aria-label="弹窗受众" className="ap-seg-3">
              {ANNOUNCEMENT_AUDIENCES.map((audience) => (
                <button
                  key={audience}
                  type="button"
                  className={form.audience === audience ? "is-active" : ""}
                  aria-pressed={form.audience === audience}
                  onClick={() => setForm((current) => ({ ...current, audience }))}
                >
                  {ANNOUNCEMENT_AUDIENCE_LABELS[audience]}
                </button>
              ))}
            </div>
          </div>
        </section>

        <section className="ap-panel ap-panel--pad">
          <label className="ap-field">
            <div className="ap-field-head">
              <span>公告标题</span>
              <small>{form.title.length}/40</small>
            </div>
            <input
              value={form.title}
              maxLength={40}
              onChange={(event) => setForm((current) => ({ ...current, title: event.target.value }))}
              placeholder="例如：黑卡 2.4 版本更新"
            />
          </label>

          <label className="ap-field">
            <div className="ap-field-head">
              <span>公告内容</span>
              <small>{form.body.length}/600</small>
            </div>
            <textarea
              value={form.body}
              maxLength={600}
              rows={6}
              onChange={(event) => setForm((current) => ({ ...current, body: event.target.value }))}
              placeholder="写清楚这次要告诉用户的事，支持换行。"
            />
          </label>
        </section>

        {error ? <div className="ap-chip is-bad" style={{ alignSelf: "flex-start" }}>{error}</div> : null}
        <p className="ap-hint">保存按钮位于页面右上角<span className="ap-desktop-only">，电脑端也可按 ⌘S / Ctrl+S 快速保存</span>；仅当版本号变化时用户端才会再次弹出。</p>
      </div>

      {/* 实时预览 */}
      <aside className="ap-panel ap-panel--pad ap-preview-sticky" aria-label="弹窗效果实时预览">
        <div className="ap-panel__head">
          <h2 className="ap-panel__title">用户端实时预览</h2>
          <span className={`ap-chip ${form.active ? "is-ok" : ""}`}>{form.active ? "开启中" : "已关闭"}</span>
        </div>
        <div className="ap-preview-stage">
          <div className="ap-preview-modal">
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
              <span className="ap-chip">{ANNOUNCEMENT_CATEGORY_LABELS[form.category]}</span>
              <span className="ap-mono" style={{ fontSize: 10.5, color: "var(--ap-ink-3)" }}>{ANNOUNCEMENT_AUDIENCE_LABELS[form.audience]}</span>
            </div>
            <h3>{form.title.trim() || "公告标题预览"}</h3>
            <p>{form.body.trim() || "在这里实时查看用户打开黑卡时看到的公告正文与排版效果。"}</p>
            <div className="ap-preview-cta">我知道了</div>
          </div>
        </div>
      </aside>
    </div>
  );
}
