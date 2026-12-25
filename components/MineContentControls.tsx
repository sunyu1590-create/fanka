"use client";

import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import Link from "next/link";
import { Check, Eye, Globe, Lock, Pin, Search, Users, X } from "lucide-react";
import { cloudRequest } from "@/lib/cloud";

export type VisibilityLevel = "public" | "mutual" | "custom" | "private";
export type ListVisibilityLevel = "public" | "mutual" | "private";

export type PinnedItem = { type: "post" | "series" | "app"; id: string };

export type ProfileAppCard = {
  id: string;
  slug: string;
  name: string;
  tagline: string;
  iconUrl: string | null;
  coverUrl: string | null;
  versionName?: string | null;
  status?: string;
  pricingType?: string;
  priceCoins?: number;
  isOpenSource?: boolean;
  acquisitionCount?: number;
  ratingAverage?: number;
  pinned?: boolean;
};

export type SavedCollectionCard = {
  id: string;
  title: string;
  description?: string;
  coverUrl: string | null;
  kind: string;
  status?: string;
  publishedCount?: number;
};

type FriendOption = {
  id: string;
  nickname: string;
  avatarUrl: string | null;
  isMutual: boolean;
};

export const VISIBILITY_META: Record<VisibilityLevel, { label: string; short: string }> = {
  public: { label: "所有人可见", short: "公开" },
  mutual: { label: "互关好友可见", short: "互关" },
  custom: { label: "指定部分人可见", short: "指定" },
  private: { label: "仅自己可见", short: "私密" },
};

export const LIST_VISIBILITY_OPTIONS: Array<{ value: ListVisibilityLevel; label: string }> = [
  { value: "public", label: "公开" },
  { value: "mutual", label: "互关" },
  { value: "private", label: "私密" },
];

export function VisibilityPickerModal({
  open,
  title,
  itemType,
  itemId,
  initialVisibility,
  initialUserIds,
  onClose,
  onSaved,
  onNotice,
}: {
  open: boolean;
  title: string;
  itemType: "post" | "series";
  itemId: string;
  initialVisibility: VisibilityLevel;
  initialUserIds: string[];
  onClose: () => void;
  onSaved: (next: VisibilityLevel, userIds: string[]) => void;
  onNotice: (msg: string) => void;
}) {
  const [vis, setVis] = useState<VisibilityLevel>(initialVisibility);
  const [selectedIds, setSelectedIds] = useState<string[]>(initialUserIds);
  const [friends, setFriends] = useState<FriendOption[]>([]);
  const [query, setQuery] = useState("");
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    setVis(initialVisibility);
    setSelectedIds(initialUserIds);
    setQuery("");
  }, [open, initialVisibility, initialUserIds]);

  useEffect(() => {
    if (!open || vis !== "custom") return;
    let alive = true;
    setLoading(true);
    void cloudRequest(`/api/v1/me/friends?q=${encodeURIComponent(query.trim())}`)
      .then((res) => {
        if (!alive) return;
        const items = (res as { items?: FriendOption[] } | null)?.items;
        setFriends(Array.isArray(items) ? items : []);
      })
      .catch(() => {
        if (alive) setFriends([]);
      })
      .finally(() => {
        if (alive) setLoading(false);
      });
    return () => { alive = false; };
  }, [open, vis, query]);

  if (!open || typeof document === "undefined") return null;

  const toggleUser = (uid: string) => {
    setSelectedIds((prev) => (prev.includes(uid) ? prev.filter((id) => id !== uid) : [...prev, uid].slice(0, 100)));
  };

  const handleSave = async () => {
    if (vis === "custom" && selectedIds.length === 0) {
      onNotice("请至少选择 1 位好友");
      return;
    }
    setSaving(true);
    try {
      await cloudRequest("/api/v1/me/content-controls", {
        action: "visibility",
        itemType,
        itemId,
        visibility: vis,
        visibleToUserIds: vis === "custom" ? selectedIds : [],
      }, "PATCH");
      onSaved(vis, vis === "custom" ? selectedIds : []);
      onNotice(`已设为「${VISIBILITY_META[vis].label}」`);
      onClose();
    } catch (e) {
      onNotice(e instanceof Error ? e.message : "保存可见范围失败");
    } finally {
      setSaving(false);
    }
  };

  return createPortal(
    <div
      className="hk-poster-backdrop"
      style={{ zIndex: 9600 }}
      role="dialog"
      aria-modal="true"
      aria-label="设置可见范围"
      onClick={(e) => { if (e.target === e.currentTarget && !saving) onClose(); }}
    >
      <div className="hk-poster-sheet hk-jelly-expand mine-vis-sheet">
        <header className="hk-poster-head">
          <strong style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>可见范围 · {title}</strong>
          <button type="button" className="hk-plain-close" aria-label="关闭" onClick={onClose}><X size={18} /></button>
        </header>
        <div className="mine-vis-options" role="radiogroup" aria-label="选择谁可以看到">
          {([
            ["public", Globe, "所有人可见"],
            ["mutual", Users, "互关好友可见"],
            ["custom", Eye, "指定部分人可见"],
            ["private", Lock, "仅自己可见"],
          ] as const).map(([key, Icon, label]) => (
            <button
              key={key}
              type="button"
              role="radio"
              aria-checked={vis === key}
              className={`mine-vis-option${vis === key ? " is-active" : ""}`}
              onClick={() => setVis(key)}
            >
              <Icon size={16} aria-hidden="true" />
              <span>{label}</span>
              {vis === key && <Check size={15} className="mine-vis-check" aria-hidden="true" />}
            </button>
          ))}
        </div>
        {vis === "custom" && (
          <div className="mine-vis-friends">
            <label className="mine-vis-search">
              <Search size={14} aria-hidden="true" />
              <input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="搜索互关或关注的好友"
                aria-label="搜索好友"
              />
            </label>
            <div className="mine-vis-friend-list">
              {loading ? (
                <p className="mine-vis-empty">正在加载好友列表…</p>
              ) : friends.length ? (
                friends.map((f) => {
                  const picked = selectedIds.includes(f.id);
                  return (
                    <button
                      key={f.id}
                      type="button"
                      className={`mine-vis-friend-row${picked ? " is-selected" : ""}`}
                      onClick={() => toggleUser(f.id)}
                    >
                      <span className="mine-vis-friend-avatar">
                        {f.avatarUrl ? <img src={f.avatarUrl} alt="" /> : f.nickname.slice(0, 1)}
                      </span>
                      <span className="mine-vis-friend-name">
                        <strong>{f.nickname}</strong>
                        {f.isMutual && <small>互关</small>}
                      </span>
                      <span className="mine-vis-friend-check">{picked ? <Check size={14} /> : null}</span>
                    </button>
                  );
                })
              ) : (
                <p className="mine-vis-empty">没有找到好友，互关或关注后可在这里勾选。</p>
              )}
            </div>
            <small className="mine-vis-count">已选 {selectedIds.length} 位好友</small>
          </div>
        )}
        <div className="mine-vis-footer">
          <button type="button" className="soft-button" onClick={onClose} disabled={saving}>取消</button>
          <button type="button" className="primary-button" onClick={() => void handleSave()} disabled={saving}>
            {saving ? "保存中…" : "保存"}
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}

export function ProfileAppGrid({
  apps,
  pinnedIds,
  canManage = false,
  onTogglePin,
}: {
  apps: ProfileAppCard[];
  pinnedIds?: Set<string>;
  canManage?: boolean;
  onTogglePin?: (app: ProfileAppCard, isPinned: boolean) => void;
}) {
  if (!apps.length) return null;
  return (
    <div className="mine-app-grid">
      {apps.map((app) => {
        const isPinned = Boolean(app.pinned || pinnedIds?.has(app.id));
        return (
          <article key={app.id} className="mine-app-card">
            <Link href={`/apps/${encodeURIComponent(app.slug)}`} className="mine-app-card-main">
              <span className="mine-app-icon">
                {app.iconUrl ? <img src={app.iconUrl} alt="" loading="lazy" decoding="async" /> : app.name.slice(0, 1)}
              </span>
              <span className="mine-app-copy">
                <span className="mine-app-title-row">
                  <strong>{app.name}</strong>
                  {isPinned && <i className="mine-pin-badge"><Pin size={10} />置顶</i>}
                  {app.status && app.status !== "published" && <i className="mine-status-chip">{app.status === "pending_review" ? "审核中" : "草稿"}</i>}
                </span>
                <small>{app.tagline || (app.isOpenSource ? "开源应用" : "黑卡应用")}</small>
                <span className="mine-app-meta">
                  {app.versionName ? `v${app.versionName}` : app.isOpenSource ? "开源" : "应用"}
                  {(app.acquisitionCount || 0) > 0 ? ` · ${app.acquisitionCount} 获取` : ""}
                  {(app.ratingAverage || 0) > 0 ? ` · ${app.ratingAverage!.toFixed(1)}★` : ""}
                </span>
              </span>
            </Link>
            {canManage && onTogglePin && (
              <button
                type="button"
                className={`mine-app-pin-btn${isPinned ? " is-pinned" : ""}`}
                onClick={() => onTogglePin(app, isPinned)}
                aria-label={isPinned ? `取消置顶 ${app.name}` : `置顶 ${app.name}`}
                title={isPinned ? "取消置顶" : "置顶"}
              >
                <Pin size={14} />
              </button>
            )}
          </article>
        );
      })}
    </div>
  );
}
