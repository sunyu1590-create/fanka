"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { Bell, CheckCheck, X } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { cloudFetch } from "@/lib/cloud";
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

export default function ExploreInboxBell({ unreadHint = 0 }: { unreadHint?: number }) {
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState<InboxRow[]>([]);
  const [unread, setUnread] = useState(unreadHint);
  const [loading, setLoading] = useState(false);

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
      }
    } catch {
      /* ignore */
    } finally {
      setLoading(false);
    }
  }, []);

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

      <AnimatePresence>
        {open && (
          <motion.div
            className="ea-inbox-backdrop"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={() => setOpen(false)}
          >
            <motion.div
              className="ea-inbox-sheet"
              initial={{ opacity: 0, y: 28, scale: 0.96 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 18, scale: 0.98 }}
              transition={{ type: "spring", stiffness: 360, damping: 28 }}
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
                      <CheckCheck size={14} />
                      <span>全部已读</span>
                    </button>
                  )}
                  <button type="button" className="ea-inbox-close" onClick={() => setOpen(false)} aria-label="关闭">
                    <X size={16} />
                  </button>
                </div>
              </div>

              <div className="ea-inbox-body">
                {loading ? (
                  <p className="ea-inbox-empty">正在拆信封…</p>
                ) : items.length === 0 ? (
                  <div className="ea-inbox-empty-box">
                    <SafeStickerImg src="/images/explore/props/prop-letter.webp" alt="" className="ea-inbox-empty-img" />
                    <p>信箱暂时空空的。宠物旅行归来、漂流瓶回信、好友抱抱都会第一时间送来这里！</p>
                  </div>
                ) : (
                  items.map((it) => (
                    <Link
                      key={it.id}
                      href={it.href || "/?mine=explore"}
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
                  ))
                )}
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </>
  );
}
