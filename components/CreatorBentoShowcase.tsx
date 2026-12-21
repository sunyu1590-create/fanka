"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { Award, CreditCard, Package, Pencil, Sparkles } from "lucide-react";
import SharePosterSheet from "./SharePosterSheet";
import { cloudRequest } from "@/lib/cloud";

type ShowcaseData = {
  tagline?: string | null;
  pinned_topics?: string[];
  developer_slug?: string | null;
} | null;

type ShowcaseApp = {
  slug: string;
  name: string;
  icon_url?: string | null;
  tagline?: string | null;
};

export default function CreatorBentoShowcase({
  userId,
  nickname,
  avatarUrl,
  postCount,
  collectionCount,
  onNotice,
}: {
  userId: string;
  nickname: string;
  avatarUrl?: string | null;
  postCount: number;
  collectionCount: number;
  onNotice?: (text: string) => void;
}) {
  const [loaded, setLoaded] = useState(false);
  const [isOwner, setIsOwner] = useState(false);
  const [showcase, setShowcase] = useState<ShowcaseData>(null);
  const [apps, setApps] = useState<ShowcaseApp[]>([]);
  const [contributions, setContributions] = useState(0);
  const [editing, setEditing] = useState(false);
  const [taglineInput, setTaglineInput] = useState("");
  const [topicsInput, setTopicsInput] = useState("");
  const [saving, setSaving] = useState(false);
  const [posterOpen, setPosterOpen] = useState(false);

  const load = useCallback(async () => {
    if (!userId) return;
    try {
      const res = (await cloudRequest(`/api/v1/profiles/${encodeURIComponent(userId)}/showcase`)) as {
        isOwner?: boolean;
        showcase?: ShowcaseData;
        acceptedContributions?: number;
        apps?: ShowcaseApp[];
      };
      setIsOwner(Boolean(res.isOwner));
      setShowcase(res.showcase || null);
      setContributions(Number(res.acceptedContributions || 0));
      setApps(Array.isArray(res.apps) ? res.apps : []);
      setTaglineInput(res.showcase?.tagline || "");
      setTopicsInput((res.showcase?.pinned_topics || []).join(", "));
      setLoaded(true);
    } catch {
      setLoaded(true);
    }
  }, [userId]);

  useEffect(() => {
    void load();
  }, [load]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (saving) return;
    setSaving(true);
    try {
      const pinnedTopics = topicsInput
        .split(/[,，\s]+/)
        .map((s) => s.replace(/^#+/, "").trim())
        .filter(Boolean)
        .slice(0, 6);
      const res = (await cloudRequest(
        `/api/v1/profiles/${encodeURIComponent(userId)}/showcase`,
        { tagline: taglineInput.trim(), pinnedTopics },
        "PUT",
      )) as { showcase?: ShowcaseData };
      setShowcase(res.showcase || null);
      setEditing(false);
      onNotice?.("展柜名片已更新");
    } catch (err) {
      onNotice?.(err instanceof Error ? err.message : "保存失败");
    } finally {
      setSaving(false);
    }
  };

  if (!loaded) return null;
  const hasContent =
    Boolean(showcase?.tagline) ||
    Boolean(showcase?.pinned_topics?.length) ||
    apps.length > 0 ||
    contributions > 0;

  if (!hasContent && !isOwner) return null;

  const profileUrl =
    typeof window !== "undefined" ? `${window.location.origin}/u/${userId}` : `https://moonclean.shop/u/${userId}`;

  return (
    <section
      className="hk-bento-showcase"
      aria-label="创作者展柜与数字名片"
      style={{
        display: "grid",
        gap: 10,
        margin: "10px 0 14px",
        padding: 12,
        borderRadius: 14,
        border: "1px solid var(--line, rgba(255,255,255,.1))",
        background: "var(--surface, rgba(255,255,255,.03))",
      }}
    >
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
        <div style={{ display: "inline-flex", alignItems: "center", gap: 6, fontSize: 12.5, opacity: 0.85 }}>
          <Sparkles size={14} />
          <strong>黑卡展柜</strong>
        </div>
        <div style={{ display: "flex", gap: 6 }}>
          <button type="button" className="soft-button" style={{ minHeight: 28, padding: "0 10px", fontSize: 12 }} onClick={() => setPosterOpen(true)}>
            <CreditCard size={13} style={{ marginRight: 4 }} />
            名片海报
          </button>
          {isOwner && (
            <button type="button" className="soft-button" style={{ minHeight: 28, padding: "0 10px", fontSize: 12 }} onClick={() => setEditing((v) => !v)}>
              <Pencil size={13} style={{ marginRight: 4 }} />
              {editing ? "取消" : "编排"}
            </button>
          )}
        </div>
      </div>

      {editing ? (
        <form onSubmit={(e) => void handleSave(e)} style={{ display: "grid", gap: 8 }}>
          <input
            type="text"
            value={taglineInput}
            onChange={(e) => setTaglineInput(e.target.value)}
            placeholder="一句话名片定位（最多 80 字）"
            maxLength={80}
            style={{ padding: "8px 10px", borderRadius: 8, border: "1px solid var(--line)", background: "transparent", color: "var(--ink)", fontSize: 13 }}
          />
          <input
            type="text"
            value={topicsInput}
            onChange={(e) => setTopicsInput(e.target.value)}
            placeholder="常用话题，用空格或逗号分隔（最多 6 个）"
            style={{ padding: "8px 10px", borderRadius: 8, border: "1px solid var(--line)", background: "transparent", color: "var(--ink)", fontSize: 13 }}
          />
          <button type="submit" className="primary-button" disabled={saving}>
            {saving ? "保存中…" : "保存展柜配置"}
          </button>
        </form>
      ) : (
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(150px, 1fr))", gap: 8 }}>
          {showcase?.tagline && (
            <div style={{ gridColumn: "1 / -1", fontSize: 13, opacity: 0.9 }}>{showcase.tagline}</div>
          )}

          {apps.length > 0 && (
            <div style={{ padding: 10, borderRadius: 10, border: "1px solid var(--line)", background: "rgba(255,255,255,.02)", display: "grid", gap: 6 }}>
              <span style={{ fontSize: 11.5, opacity: 0.65, display: "inline-flex", alignItems: "center", gap: 4 }}>
                <Package size={12} /> 已上架应用
              </span>
              {apps.map((app) => (
                <Link key={app.slug} href={`/apps/${encodeURIComponent(app.slug)}`} style={{ fontSize: 12.5, color: "var(--ink)", textDecoration: "none", display: "flex", alignItems: "center", gap: 6 }}>
                  <span>{app.name}</span>
                </Link>
              ))}
            </div>
          )}

          {showcase?.pinned_topics && showcase.pinned_topics.length > 0 && (
            <div style={{ padding: 10, borderRadius: 10, border: "1px solid var(--line)", background: "rgba(255,255,255,.02)", display: "grid", gap: 6 }}>
              <span style={{ fontSize: 11.5, opacity: 0.65 }}>精选话题</span>
              <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
                {showcase.pinned_topics.map((t) => (
                  <Link key={t} href={`/topic/${encodeURIComponent(t)}`} className="apps-review-version" style={{ textDecoration: "none" }}>
                    #{t}
                  </Link>
                ))}
              </div>
            </div>
          )}

          {contributions > 0 && (
            <div style={{ padding: 10, borderRadius: 10, border: "1px solid var(--line)", background: "rgba(255,255,255,.02)", display: "flex", alignItems: "center", gap: 8 }}>
              <Award size={16} style={{ opacity: 0.85 }} />
              <div style={{ fontSize: 12.5 }}>
                <strong>{contributions}</strong> 次社区勘误采纳
              </div>
            </div>
          )}
        </div>
      )}

      <SharePosterSheet
        open={posterOpen}
        defaultTemplate="creator"
        input={{
          kindLabel: "HEIKA · 数字名片",
          title: nickname || "黑卡创作者",
          subtitle: showcase?.tagline || "探索、记录与分享优质数字工具",
          author: `ID ${userId.slice(0, 8).toUpperCase()}`,
          url: profileUrl,
          coverUrl: avatarUrl || undefined,
          tags: showcase?.pinned_topics || [],
          stats: [
            { label: "作品", value: String(postCount) },
            { label: "合集", value: String(collectionCount) },
            { label: "应用", value: String(apps.length) },
            { label: "贡献", value: String(contributions) },
          ],
        }}
        onClose={() => setPosterOpen(false)}
        onNotice={onNotice}
      />
    </section>
  );
}
