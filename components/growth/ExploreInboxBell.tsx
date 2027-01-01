"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import Link from "next/link";
import { Bell, BellRing, CheckCheck, ChevronDown, Trash2, X } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { cloudFetch } from "@/lib/cloud";
import { useBodyScrollLock } from "@/lib/useBodyScrollLock";
import {
  getNativeNotificationStatus,
  hasNativeBridge,
  openNativeNotificationSettings,
  requestNativeNotificationPermission,
  subscribeNativeEvent,
} from "@/lib/native-bridge";
import { buildChildHref } from "@/lib/nav-token";
import { registerExploreBackHandler } from "./explore-nav";
import { SlidingSegmentTabs, SmoothPanel } from "./MotionArcade";
import SafeStickerImg from "./SafeStickerImg";

type InboxRow = {
  id: string;
  kind: string;
  title: string;
  body: string;
  icon_path: string;
  href: string;
  is_read: boolean;
  created_at: string;
};

type KindFilter = "all" | "pet" | "bottle" | "friend" | "gacha";

const KIND_FILTERS: Array<{ id: KindFilter; label: string }> = [
  { id: "all", label: "全部" },
  { id: "pet", label: "萌宠" },
  { id: "bottle", label: "漂流瓶" },
  { id: "friend", label: "好友" },
  { id: "gacha", label: "盲盒" },
];

function classifyKind(kind: string): KindFilter {
  if (kind.startsWith("pet")) return "pet";
  if (kind.includes("bottle") || kind.includes("compliment")) return "bottle";
  if (kind.includes("hug") || kind.includes("room") || kind.includes("gift")) return "friend";
  return "gacha";
}

function groupLabel(kindFilter: KindFilter) {
  if (kindFilter === "pet") return "萌宠动态";
  if (kindFilter === "bottle") return "漂流海信件";
  if (kindFilter === "friend") return "好友互动";
  return "扭蛋与成就";
}

export default function ExploreInboxBell({ unreadHint = 0 }: { unreadHint?: number }) {
  const [mounted, setMounted] = useState(false);
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState<InboxRow[]>([]);
  const [unread, setUnread] = useState(unreadHint);
  const [syncEnabled, setSyncEnabled] = useState(true);
  const [filter, setFilter] = useState<KindFilter>("all");
  const [expandedGroups, setExpandedGroups] = useState<Record<string, boolean>>({});
  const [nativeNotifOff, setNativeNotifOff] = useState(false);
  const [loading, setLoading] = useState(false);

  useBodyScrollLock(open);

  useEffect(() => {
    setMounted(true);
  }, []);

  useEffect(() => {
    setUnread((prev) => Math.max(prev, unreadHint));
  }, [unreadHint]);

  const loadInbox = useCallback(async () => {
    setLoading(true);
    try {
      const json = await cloudFetch("/api/v1/arcade/social?view=inbox", { cache: "no-store" }).then((r) => r.json());
      if (json?.data) {
        setItems(Array.isArray(json.data.items) ? (json.data.items as InboxRow[]) : []);
        setUnread(Number(json.data.unreadCount || 0));
        if (typeof json.data.syncSysNotify === "boolean") setSyncEnabled(json.data.syncSysNotify);
      }
    } catch {
      /* ignore */
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!hasNativeBridge()) return;
    void getNativeNotificationStatus().then((st) => {
      if (st && !st.enabled) setNativeNotifOff(true);
    });
    return subscribeNativeEvent("notifications.changed", (payload) => {
      const enabled = Boolean(payload?.enabled ?? payload?.granted);
      setNativeNotifOff(!enabled);
    });
  }, []);

  useEffect(() => {
    if (!open) return;
    return registerExploreBackHandler(() => {
      setOpen(false);
      return true;
    });
  }, [open]);

  const openModal = () => {
    setOpen(true);
    void loadInbox();
  };

  const markAllRead = async () => {
    await cloudFetch("/api/v1/arcade/social", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "mark_read" }),
    }).catch(() => {});
    setItems((prev) => prev.map((it) => ({ ...it, is_read: true })));
    setUnread(0);
  };

  const clearRead = async () => {
    await cloudFetch("/api/v1/arcade/social", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "clear_read" }),
    }).catch(() => {});
    setItems((prev) => prev.filter((it) => !it.is_read));
  };

  const toggleSync = async () => {
    const next = !syncEnabled;
    setSyncEnabled(next);
    await cloudFetch("/api/v1/arcade/social", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "toggle_sync_notify", enabled: next }),
    }).catch(() => {});
  };

  const askNativePermission = async () => {
    const res = await requestNativeNotificationPermission();
    if (res?.enabled) {
      setNativeNotifOff(false);
      return;
    }
    await openNativeNotificationSettings();
  };

  // Group items by date + category so bursts fold neatly into expandable rows
  const groups = useMemo(() => {
    const visible = filter === "all" ? items : items.filter((i) => classifyKind(i.kind) === filter);
    const map = new Map<string, { key: string; day: string; cat: KindFilter; rows: InboxRow[]; unreadCount: number }>();
    for (const row of visible) {
      const day = row.created_at.slice(0, 10);
      const cat = classifyKind(row.kind);
      const key = `${day}:${cat}`;
      const existing = map.get(key);
      if (existing) {
        existing.rows.push(row);
        if (!row.is_read) existing.unreadCount += 1;
      } else {
        map.set(key, { key, day, cat, rows: [row], unreadCount: row.is_read ? 0 : 1 });
      }
    }
    return [...map.values()];
  }, [items, filter]);

  const modal = (
    <AnimatePresence>
      {open && (
        <motion.div
          className="ea-inbox-backdrop"
          style={{ overscrollBehavior: "contain" }}
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          onClick={() => setOpen(false)}
        >
          <motion.div
            className="ea-inbox-sheet"
            initial={{ opacity: 0, y: 36, scale: 0.97 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 24, scale: 0.98 }}
            transition={{ type: "spring", stiffness: 360, damping: 30 }}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="ea-inbox-head">
              <div className="ea-inbox-title">
                <SafeStickerImg src="/images/explore/props/prop-bell.webp" alt="" className="ea-inbox-icon" />
                <strong>乐园信箱</strong>
              </div>
              <div className="ea-inbox-actions">
                {items.some((i) => !i.is_read) && (
                  <button type="button" className="ea-inbox-readall" onClick={() => void markAllRead()}>
                    <CheckCheck size={13} />
                    <span>全部已读</span>
                  </button>
                )}
                {items.some((i) => i.is_read) && (
                  <button type="button" className="ea-inbox-close" onClick={() => void clearRead()} aria-label="清理已读">
                    <Trash2 size={14} />
                  </button>
                )}
                <button type="button" className="ea-inbox-close" onClick={() => setOpen(false)} aria-label="关闭">
                  <X size={16} />
                </button>
              </div>
            </div>

            <div className="ea-inbox-meta-bar">
              <SlidingSegmentTabs
                items={KIND_FILTERS}
                activeId={filter}
                onChange={setFilter}
                layoutId="inbox-filter-pill"
                className="ea-inbox-filters"
                ariaLabel="信箱分类"
              />
              <button
                type="button"
                className={`ea-inbox-sync-toggle${syncEnabled ? " is-on" : ""}`}
                onClick={() => void toggleSync()}
              >
                <BellRing size={12} />
                <span>{syncEnabled ? "已同步主站" : "仅留乐园"}</span>
              </button>
            </div>

            {nativeNotifOff && (
              <button type="button" className="ea-inbox-native-tip" onClick={() => void askNativePermission()}>
                <Bell size={14} />
                <span>手机系统通知未开启，点此开启以便接收回信与明信片</span>
              </button>
            )}

            <div className="ea-inbox-body">
              <SmoothPanel panelKey={loading ? "loading" : `${filter}-${groups.length}`} distance={6}>
              {loading ? (
                <p className="ea-inbox-empty">正在拆信封…</p>
              ) : groups.length === 0 ? (
                <div className="ea-inbox-empty-box">
                  <SafeStickerImg src="/images/explore/props/prop-letter.webp" alt="" className="ea-inbox-empty-img" />
                  <p>信箱暂时空空的。宠物明信片、漂流瓶回信和好友抱抱都会折好送来这里。</p>
                </div>
              ) : (
                groups.map((grp) => {
                  const collapsible = grp.rows.length > 1;
                  const isExpanded = !collapsible || Boolean(expandedGroups[grp.key]);
                  if (!isExpanded) {
                    const latest = grp.rows[0];
                    return (
                      <button
                        key={grp.key}
                        type="button"
                        className={`ea-inbox-group-fold${grp.unreadCount > 0 ? " is-unread" : ""}`}
                        onClick={() => setExpandedGroups((prev) => ({ ...prev, [grp.key]: true }))}
                      >
                        <SafeStickerImg src={latest.icon_path} alt="" className="ea-inbox-row-img" />
                        <div className="ea-inbox-row-copy">
                          <strong>{groupLabel(grp.cat)} · {grp.rows.length} 条{grp.unreadCount > 0 ? `（${grp.unreadCount} 未读）` : ""}</strong>
                          <p>{latest.title}：{latest.body}</p>
                          <small>{grp.day} · 点击展开全部</small>
                        </div>
                        <ChevronDown size={16} className="ea-inbox-fold-chev" />
                      </button>
                    );
                  }
                  return (
                    <div key={grp.key} className="ea-inbox-group-open">
                      {collapsible && (
                        <button
                          type="button"
                          className="ea-inbox-group-head"
                          onClick={() => setExpandedGroups((prev) => ({ ...prev, [grp.key]: false }))}
                        >
                          <span>{grp.day} · {groupLabel(grp.cat)}（{grp.rows.length}）</span>
                          <span>收起</span>
                        </button>
                      )}
                      {grp.rows.map((it) => (
                        <Link
                          key={it.id}
                          href={
                            it.href &&
                            (it.href.startsWith("/explore") ||
                              it.href.startsWith("/atlas") ||
                              it.href.startsWith("/creator"))
                              ? buildChildHref(it.href, "/?mine=explore")
                              : it.href || "/?mine=explore"
                          }
                          className={`ea-inbox-row${it.is_read ? "" : " is-unread"}`}
                          onClick={() => setOpen(false)}
                        >
                          <SafeStickerImg src={it.icon_path} alt="" className="ea-inbox-row-img" />
                          <div className="ea-inbox-row-copy">
                            <strong>{it.title}</strong>
                            <p>{it.body}</p>
                            <small>{it.created_at.slice(0, 10)}</small>
                          </div>
                        </Link>
                      ))}
                    </div>
                  );
                })
              )}
              </SmoothPanel>
            </div>

            <div
              style={{
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                gap: 10,
                paddingTop: 10,
                marginTop: 6,
                borderTop: "1px solid rgba(255,255,255,0.1)",
              }}
            >
              <span style={{ fontSize: 11.5, opacity: 0.7, lineHeight: 1.4 }}>
                {syncEnabled
                  ? "重要乐园动态已自动同步至主消息中心"
                  : "当前仅在乐园信箱保留记录"}
              </span>
              <Link
                href="/?tab=messages"
                onClick={() => setOpen(false)}
                style={{
                  flex: "0 0 auto",
                  display: "inline-flex",
                  alignItems: "center",
                  gap: 4,
                  padding: "6px 12px",
                  borderRadius: 999,
                  fontSize: 12,
                  fontWeight: 600,
                  color: "#19150d",
                  background: "#ffe08a",
                  textDecoration: "none",
                }}
              >
                前往主消息中心
              </Link>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );

  return (
    <>
      <button
        type="button"
        className="ea-inbox-btn"
        onClick={openModal}
        aria-label="乐园信箱通知"
      >
        <Bell size={15} />
        {unread > 0 && <span className="ea-inbox-dot">{unread > 9 ? "9+" : unread}</span>}
      </button>
      {mounted && typeof document !== "undefined" ? createPortal(modal, document.body) : null}
    </>
  );
}
