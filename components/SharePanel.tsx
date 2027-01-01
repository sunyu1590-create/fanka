"use client";

import { useEffect, useRef, useState } from "react";
import type { CSSProperties, ReactNode } from "react";
import { Check, ChevronRight, Copy, Download, Image as ImageIcon, Link2, Loader2, RefreshCw, Search, Share2, X } from "lucide-react";
import { renderSharePoster } from "@/lib/share-poster";
import type { SharePosterProgress, SharePosterTemplate } from "@/lib/share-poster";
import { cloudFetch } from "@/lib/cloud";

type SharePlatform = "system" | "copy" | "wechat" | "moments" | "x" | "telegram" | "facebook" | "qq";

export type SharePayload = {
  title: string;
  blurb: string;
  excerpt?: string;
  tag?: string;
  date?: string;
  url: string;
  text: string;
  /** 作品封面缩略图，缺省时退化为品牌占位，不请求额外接口 */
  cover?: string;
  /** 作者昵称，用于预览行第二行 */
  author?: string;
  /** 来源标识；商品分享为「黑卡 HEIKA · 商城」 */
  source?: string;
};

type Props = {
  open: boolean;
  payload: SharePayload | null;
  clientId?: string | null;
  /** 站内分享的资源类型与 UUID；缺省时只显示站外渠道 */
  target?: { type: string; id: string } | null;
  surface?: "web" | "android" | "ios";
  onClose: () => void;
  onNotice: (message: string) => void;
};

/**
 * 分享面板：横滑好友单屏架构（拖动指示器 → 紧凑预览 → 横滑好友 → 站外渠道 → 快捷操作）。
 * 面板本身完全实心（不叠 backdrop-filter、不做整体透明度动画），遮罩只压低干扰。
 */
export default function SharePanel({ open, payload, clientId, surface = "web", target, onClose, onNotice }: Props) {
  const [copiedKind, setCopiedKind] = useState<"link" | "text" | null>(null);
  const [moreOpen, setMoreOpen] = useState(false);
  const [posterOpen, setPosterOpen] = useState(false);
  const [template, setTemplate] = useState<SharePosterTemplate>("showcase");
  const [posterPreviewUrl, setPosterPreviewUrl] = useState<string | null>(null);
  const [posterBusy, setPosterBusy] = useState(false);
  const [posterProgress, setPosterProgress] = useState<SharePosterProgress | null>(null);
  const posterPreviewUrlRef = useRef<string | null>(null);
  const posterTokenRef = useRef(0);
  const [contacts, setContacts] = useState<ShareContact[]>([]);
  const [contactQuery, setContactQuery] = useState("");
  const [loadingContacts, setLoadingContacts] = useState(false);
  const [selected, setSelected] = useState<string[]>([]);
  const [note, setNote] = useState("");
  const [sending, setSending] = useState(false);
  const [results, setResults] = useState<ShareResult[] | null>(null);
  const contactCacheRef = useRef<Map<string, ShareContact>>(new Map());
  const idempotencyRef = useRef<string>("");
  const closeRef = useRef<HTMLButtonElement | null>(null);
  const copyTimerRef = useRef<number | null>(null);
  // 父级每次渲染都会传入新的闭包/对象；用 ref 固定最新引用，
  // 避免分享面板因父级 toast、选中态等无关更新而重置发送结果。
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => () => {
    if (posterPreviewUrlRef.current) URL.revokeObjectURL(posterPreviewUrlRef.current);
    if (copyTimerRef.current) window.clearTimeout(copyTimerRef.current);
  }, []);

  const targetType = target?.type ?? "";
  const targetId = target?.id ?? "";

  useEffect(() => {
    if (!open) return;
    setCopiedKind(null);
    setMoreOpen(false);
    setPosterOpen(false);
    setContacts([]);
    setContactQuery("");
    setSelected([]);
    setNote("");
    setResults(null);
    setSending(false);
    setPosterBusy(false);
    setPosterProgress(null);
    if (posterPreviewUrlRef.current) {
      URL.revokeObjectURL(posterPreviewUrlRef.current);
      posterPreviewUrlRef.current = null;
    }
    setPosterPreviewUrl(null);
    contactCacheRef.current = new Map();
    idempotencyRef.current = typeof crypto !== "undefined" && crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}`;
    const timer = window.setTimeout(() => closeRef.current?.focus({ preventScroll: true }), 60);
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onCloseRef.current();
    };
    document.addEventListener("keydown", onKey);
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = previousOverflow;
    };
  }, [open, targetType, targetId]);

  // 联系人列表：仅在有站内分享目标时加载；屏蔽与私信权限由服务端判定。
  useEffect(() => {
    if (!open || !targetType || !targetId) return;
    let cancelled = false;
    setLoadingContacts(true);
    const timer = window.setTimeout(async () => {
      try {
        const response = await cloudFetch(`/api/v1/share?view=contacts&q=${encodeURIComponent(contactQuery)}`, { cache: "no-store" });
        const json = response.ok ? await response.json() : null;
        if (!cancelled) {
          const list: ShareContact[] = Array.isArray(json?.data?.items) ? json.data.items : [];
          for (const item of list) contactCacheRef.current.set(item.id, item);
          setContacts(list);
        }
      } catch {
        if (!cancelled) setContacts([]);
      } finally {
        if (!cancelled) setLoadingContacts(false);
      }
    }, contactQuery ? 260 : 0);
    return () => { cancelled = true; window.clearTimeout(timer); };
  }, [open, contactQuery, targetType, targetId]);

  if (!open || !payload) return null;

  const record = (platform: SharePlatform) => {
    if (!clientId) return;
    void fetch(`/api/v1/posts/${encodeURIComponent(clientId)}/share`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ platform, surface }),
      keepalive: true,
    }).catch(() => { /* 分享统计失败不影响分享本身 */ });
  };

  const flashCopied = (kind: "link" | "text") => {
    setCopiedKind(kind);
    if (copyTimerRef.current) window.clearTimeout(copyTimerRef.current);
    copyTimerRef.current = window.setTimeout(() => setCopiedKind(null), 2200);
  };

  const copyValue = async (platform: SharePlatform, value: string, message: string, kind?: "link" | "text") => {
    try {
      await navigator.clipboard.writeText(value);
      if (kind) flashCopied(kind);
      onNotice(message);
      record(platform);
    } catch {
      onNotice("当前浏览器不能访问剪贴板，请长按选择复制");
    }
  };

  const openWindow = (platform: SharePlatform, href: string) => {
    record(platform);
    window.open(href, "_blank", "noopener,noreferrer");
  };

  const systemShare = async () => {
    if (navigator.share) {
      try {
        await navigator.share({ title: `《${payload.title}》`, text: payload.text, url: payload.url });
        record("system");
        onClose();
        return;
      } catch (error) {
        if (error instanceof DOMException && error.name === "AbortError") return;
      }
    }
    await copyValue("system", payload.text, "系统分享不可用，分享文案已复制", "text");
  };

  const toggle = (id: string) => {
    setSelected((current) => current.includes(id) ? current.filter((item) => item !== id) : [...current, id]);
    setResults(null);
  };

  const sendInSite = async (only?: string[]) => {
    if (!target || sending) return;
    const targets = (only ?? selected).map((peerId) => ({ peerId }));
    if (!targets.length) return;
    setSending(true);
    try {
      const response = await cloudFetch("/api/v1/share", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "send",
          resourceType: target.type,
          resourceId: target.id,
          note,
          targets,
          idempotencyKey: idempotencyRef.current,
        }),
      });
      const json = await response.json().catch(() => null);
      if (!response.ok) throw new Error(json?.error || "发送失败");
      const list: ShareResult[] = Array.isArray(json?.data?.results) ? json.data.results : [];
      const okCount = list.filter((item) => item.ok).length;
      if (okCount === list.length && list.length > 0) {
        setSelected([]);
        setResults(null);
        setNote("");
        onNotice(`已发送给 ${okCount} 位联系人`);
        onClose();
      } else {
        setResults((current) => {
          const merged = current ? [...current.filter((item) => !list.some((next) => next.peerId === item.peerId)), ...list] : list;
          return merged.filter((item) => !item.ok);
        });
        onNotice(`成功 ${okCount} 位，失败 ${list.length - okCount} 位，可单独重试`);
      }
    } catch (error) {
      onNotice(error instanceof Error ? error.message : "发送失败");
    } finally {
      setSending(false);
    }
  };

  const clearPosterPreview = () => {
    posterTokenRef.current += 1;
    if (posterPreviewUrlRef.current) {
      URL.revokeObjectURL(posterPreviewUrlRef.current);
      posterPreviewUrlRef.current = null;
    }
    setPosterPreviewUrl(null);
  };

  const triggerPosterDownload = (url: string) => {
    const link = document.createElement("a");
    link.href = url;
    link.download = `heika-share-${template}.png`;
    link.rel = "noopener";
    document.body.appendChild(link);
    link.click();
    link.remove();
    onNotice("已导出高清分享海报，移动端也可长按下方图片保存");
  };

  const exportPoster = async (autoDownload = true) => {
    if (posterBusy) return;
    const token = posterTokenRef.current + 1;
    posterTokenRef.current = token;
    setPosterBusy(true);
    setPosterProgress({ percent: 4, label: "准备导出" });
    try {
      const result = await renderSharePoster({
        title: payload.title,
        blurb: payload.blurb,
        excerpt: payload.excerpt,
        tag: payload.tag,
        date: payload.date,
        url: payload.url,
        author: payload.author,
        source: payload.source,
        cover: payload.cover,
      }, template, (progress) => {
        if (posterTokenRef.current === token) setPosterProgress(progress);
      });
      if (posterTokenRef.current !== token) {
        URL.revokeObjectURL(result.url);
        return;
      }
      if (posterPreviewUrlRef.current) {
        URL.revokeObjectURL(posterPreviewUrlRef.current);
      }
      posterPreviewUrlRef.current = result.url;
      setPosterPreviewUrl(result.url);
      if (autoDownload) triggerPosterDownload(result.url);
    } catch {
      onNotice("海报导出失败，请尝试复制链接");
    } finally {
      if (posterTokenRef.current === token) {
        setPosterBusy(false);
        setPosterProgress(null);
      }
    }
  };

  const sheetHeading = target?.type === "product"
    ? "分享商品"
    : target?.type === "app"
      ? "分享应用"
      : target?.type === "developer"
        ? "分享开发者"
        : "分享作品";

  const quote = encodeURIComponent(`《${payload.title}》 ${payload.blurb}`);
  const encodedUrl = encodeURIComponent(payload.url);

  const platformItems: Array<{
    id: string;
    label: string;
    tint?: string;
    darkBrand?: boolean;
    neutral?: boolean;
    active?: boolean;
    icon: ReactNode;
    onClick: () => void;
  }> = [
    {
      id: "wechat",
      label: "微信",
      tint: "#07C160",
      icon: <WeChatIcon />,
      onClick: () => void copyValue("wechat", payload.text, "分享文案已复制，去微信粘贴给朋友", "text"),
    },
    {
      id: "moments",
      label: "朋友圈",
      tint: "#12B45A",
      icon: <MomentsIcon />,
      onClick: () => void copyValue("moments", payload.text, "分享文案已复制，去朋友圈粘贴发布", "text"),
    },
    {
      id: "qq",
      label: "QQ",
      tint: "#12B7F5",
      icon: <QQIcon />,
      onClick: () => openWindow("qq", `https://connect.qq.com/widget/shareqq/index.html?url=${encodedUrl}&title=${encodeURIComponent(payload.title)}&summary=${encodeURIComponent(payload.blurb)}`),
    },
    {
      id: "telegram",
      label: "Telegram",
      tint: "#229ED9",
      icon: <TelegramIcon />,
      onClick: () => openWindow("telegram", `https://t.me/share/url?url=${encodedUrl}&text=${quote}`),
    },
    {
      id: "x",
      label: "X",
      tint: "#0F1419",
      darkBrand: true,
      icon: <XIcon />,
      onClick: () => openWindow("x", `https://twitter.com/intent/tweet?text=${quote}&url=${encodedUrl}`),
    },
    {
      id: "facebook",
      label: "Facebook",
      tint: "#1877F2",
      icon: <FacebookIcon />,
      onClick: () => openWindow("facebook", `https://www.facebook.com/sharer/sharer.php?u=${encodedUrl}`),
    },
    {
      id: "poster",
      label: "生成海报",
      neutral: true,
      active: posterOpen,
      icon: <ImageIcon size={20} />,
      onClick: () => setPosterOpen((prev) => !prev),
    },
    {
      id: "system",
      label: "系统分享",
      neutral: true,
      icon: <Share2 size={20} />,
      onClick: () => void systemShare(),
    },
  ];

  const failed = (results ?? []).filter((item) => !item.ok);
  const monogram = (payload.source || payload.title || "黑").trim().slice(0, 1) || "黑";

  return (
    <div
      className="share-sheet-backdrop"
      role="presentation"
      onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}
    >
      <section
        className="share-sheet heika-solid-glass"
        role="dialog"
        aria-modal="true"
        aria-labelledby="share-sheet-title"
      >
        <h2 id="share-sheet-title" className="share-sheet-sr-only">{sheetHeading}</h2>
        <span className="share-sheet-handle" aria-hidden="true" />

        {/* 紧凑预览头 */}
        <div className="share-preview-row">
          {payload.cover
            ? <img className="share-preview-thumb" src={payload.cover} alt="" loading="lazy" />
            : <span className="share-preview-thumb share-preview-thumb-empty" aria-hidden="true">{monogram}</span>}
          <div className="share-preview-copy">
            <strong>{payload.title}</strong>
            <div className="share-preview-meta">
              {payload.author && <span>{payload.author}</span>}
              {payload.author && (payload.source || "黑卡 HEIKA") && <i aria-hidden="true">·</i>}
              <small>{payload.source || "黑卡 HEIKA"}</small>
            </div>
          </div>
          <button
            ref={closeRef}
            type="button"
            className="share-sheet-close"
            aria-label="关闭分享面板"
            onClick={onClose}
          >
            <X size={16} />
          </button>
        </div>

        {/* Row 1：最近好友横滑条（无站内 target 时自动省略） */}
        {target && (
          <div className="share-friends-section">
            <div className="share-row-head">
              <div className="share-row-head-left">
                <span className="share-section-label">发给好友</span>
                {selected.length > 0 && (
                  <span className="share-selected-badge">已选 {selected.length}</span>
                )}
              </div>
              <button
                type="button"
                className="share-more-btn"
                aria-expanded={moreOpen}
                onClick={() => {
                  const next = !moreOpen;
                  setMoreOpen(next);
                  if (!next && contactQuery) setContactQuery("");
                }}
              >
                <span>{moreOpen ? "收起" : "更多"}</span>
                {moreOpen ? <X size={13} /> : <ChevronRight size={13} />}
              </button>
            </div>

            {!moreOpen ? (
              loadingContacts && !contacts.length ? (
                <div className="share-friends-strip" aria-busy="true" aria-label="正在加载联系人">
                  {[0, 1, 2, 3, 4].map((idx) => (
                    <span key={idx} className="share-friend-skeleton" aria-hidden="true">
                      <i />
                      <b />
                    </span>
                  ))}
                </div>
              ) : !contacts.length ? (
                <p className="share-friends-empty">去私信认识好友后可快捷分享</p>
              ) : (
                <div className="share-friends-strip" role="listbox" aria-label="接收好友" aria-multiselectable="true">
                  {contacts.map((contact) => {
                    const checked = selected.includes(contact.id);
                    return (
                      <button
                        key={contact.id}
                        type="button"
                        role="option"
                        aria-selected={checked}
                        aria-pressed={checked}
                        className={`share-friend-item${checked ? " is-selected" : ""}`}
                        disabled={!contact.can_message}
                        onClick={() => toggle(contact.id)}
                      >
                        <span className="share-friend-avatar-wrap">
                          <span className="share-friend-avatar">
                            {(contact.nickname || "探").slice(0, 1)}
                            {contact.avatar_url && <img src={contact.avatar_url} alt="" loading="lazy" />}
                          </span>
                          {checked ? (
                            <span className="share-friend-badge is-check" aria-hidden="true">
                              <Check size={10} strokeWidth={2.8} />
                            </span>
                          ) : contact.verified ? (
                            <span className="share-friend-badge is-verified" aria-label="官方认证">
                              <Check size={8} strokeWidth={3} />
                            </span>
                          ) : null}
                        </span>
                        <span className="share-friend-name">{contact.nickname}</span>
                      </button>
                    );
                  })}
                </div>
              )
            ) : (
              <div className="share-friends-expanded">
                <label className="share-friends-search">
                  <Search size={15} aria-hidden="true" />
                  <input
                    value={contactQuery}
                    onChange={(event) => setContactQuery(event.target.value.slice(0, 30))}
                    placeholder="搜索昵称"
                    aria-label="搜索联系人"
                  />
                  {contactQuery && (
                    <button
                      type="button"
                      className="share-friends-search-clear"
                      aria-label="清除搜索"
                      onClick={() => setContactQuery("")}
                    >
                      <X size={14} />
                    </button>
                  )}
                </label>

                {loadingContacts ? (
                  <p className="share-friends-empty">正在加载联系人…</p>
                ) : !contacts.length ? (
                  <p className="share-friends-empty">
                    {contactQuery ? "没有找到匹配的联系人" : "去私信认识好友后可快捷分享"}
                  </p>
                ) : (
                  <div className="share-friends-list" role="listbox" aria-label="全部联系人" aria-multiselectable="true">
                    {contacts.map((contact) => {
                      const checked = selected.includes(contact.id);
                      return (
                        <button
                          key={contact.id}
                          type="button"
                          role="option"
                          aria-selected={checked}
                          aria-pressed={checked}
                          className={`share-friend-row${checked ? " is-selected" : ""}`}
                          disabled={!contact.can_message}
                          onClick={() => toggle(contact.id)}
                        >
                          <span className="share-friend-row-avatar">
                            {(contact.nickname || "探").slice(0, 1)}
                            {contact.avatar_url && <img src={contact.avatar_url} alt="" loading="lazy" />}
                          </span>
                          <span className="share-friend-row-copy">
                            <strong>
                              <span>{contact.nickname}</span>
                              {contact.verified && (
                                <i className="share-verified-dot" aria-label="官方认证">
                                  <Check size={8} strokeWidth={3} />
                                </i>
                              )}
                            </strong>
                            <small>
                              {contact.blocked
                                ? "不可发送（屏蔽关系）"
                                : contact.can_message
                                  ? (contact.conversation_id ? "最近聊过" : "可发送")
                                  : "对方暂不接受私信"}
                            </small>
                          </span>
                          <span className={`share-friend-check${checked ? " is-checked" : ""}`} aria-hidden="true">
                            {checked && <Check size={12} strokeWidth={2.6} />}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            )}

            {/* 选中好友时滑出留言 + 发送条 */}
            {selected.length > 0 && (
              <div className="share-composer-bar">
                <input
                  type="text"
                  className="share-composer-input"
                  value={note}
                  maxLength={200}
                  onChange={(event) => setNote(event.target.value)}
                  placeholder="附一句留言（可选）"
                  aria-label="附加留言"
                />
                <button
                  type="button"
                  className="share-composer-send"
                  disabled={!selected.length || sending}
                  onClick={() => void sendInSite()}
                >
                  {sending && <Loader2 size={13} className="share-spin" aria-hidden="true" />}
                  <span>{sending ? "发送中" : `发送给 ${selected.length} 人`}</span>
                </button>
              </div>
            )}

            {/* 发送失败行内重试胶囊 */}
            {failed.length > 0 && (
              <div className="share-retry-strip" aria-live="polite">
                {failed.map((item) => {
                  const name = contactCacheRef.current.get(item.peerId)?.nickname || item.peerId.slice(0, 6);
                  return (
                    <button
                      key={item.peerId}
                      type="button"
                      className="share-retry-chip"
                      disabled={sending}
                      title={item.error || "发送失败"}
                      onClick={() => void sendInSite([item.peerId])}
                    >
                      ✕ {name} · 重试
                    </button>
                  );
                })}
                {failed.length > 1 && (
                  <button
                    type="button"
                    className="share-retry-chip is-all"
                    disabled={sending}
                    onClick={() => void sendInSite(failed.map((item) => item.peerId))}
                  >
                    <RefreshCw size={11} /> 全部重试
                  </button>
                )}
              </div>
            )}
          </div>
        )}

        {target && <hr className="share-sheet-divider" aria-hidden="true" />}

        {/* Row 2：站外分享渠道横滑行 */}
        <div className="share-platforms-section">
          <span className="share-section-label">分享到</span>
          <div className="share-sheet-grid" role="group" aria-label="分享平台">
            {platformItems.map((item) => (
              <button
                key={item.id}
                type="button"
                className={`share-sheet-item${item.active ? " is-active" : ""}`}
                onClick={item.onClick}
                aria-label={item.neutral ? item.label : `分享到${item.label}`}
                aria-pressed={item.id === "poster" ? posterOpen : undefined}
              >
                <span
                  className={`share-sheet-icon${item.neutral ? " is-neutral" : ""}${item.darkBrand ? " is-dark-brand" : ""}${item.active ? " is-active" : ""}`}
                  style={item.tint ? ({ "--brand": item.tint } as CSSProperties) : undefined}
                >
                  {item.icon}
                </span>
                <span>{item.label}</span>
              </button>
            ))}
          </div>
        </div>

        {/* 按需展开的海报预览面板 */}
        {posterOpen && (
          <div className="share-poster">
            <div className="share-poster-head">
              <div className="share-poster-templates" role="tablist" aria-label="海报模板">
                {(["showcase", "compact", "fusion"] as const).map((tpl) => (
                  <button
                    key={tpl}
                    type="button"
                    role="tab"
                    aria-selected={template === tpl}
                    className={`share-poster-template${template === tpl ? " is-active" : ""}`}
                    disabled={posterBusy}
                    onClick={() => { setTemplate(tpl); clearPosterPreview(); }}
                  >
                    {tpl === "showcase" ? "产品展示型" : tpl === "compact" ? "紧凑交互型" : "内容融合型"}
                  </button>
                ))}
              </div>
              <button
                type="button"
                className="share-poster-close"
                aria-label="收起海报"
                onClick={() => setPosterOpen(false)}
              >
                <X size={14} />
              </button>
            </div>
            <button
              type="button"
              className="share-poster-export"
              disabled={posterBusy}
              aria-busy={posterBusy}
              onClick={() => void exportPoster(false)}
            >
              <ImageIcon size={14} />
              {posterBusy
                ? `正在生成 ${posterProgress?.percent ?? 0}%`
                : posterPreviewUrl
                  ? "重新生成海报"
                  : "生成高清海报"}
            </button>
            {posterBusy && posterProgress && (
              <div className="share-poster-progress" role="status" aria-live="polite">
                <div className="share-poster-progress-head">
                  <span>{posterProgress.label}</span>
                  <span>{posterProgress.percent}%</span>
                </div>
                <div
                  className="share-poster-progress-track"
                  role="progressbar"
                  aria-valuemin={0}
                  aria-valuemax={100}
                  aria-valuenow={posterProgress.percent}
                  aria-label="海报导出进度"
                >
                  <i style={{ width: `${posterProgress.percent}%` }} />
                </div>
              </div>
            )}
            {posterPreviewUrl && (
              <div className="share-poster-preview">
                <img src={posterPreviewUrl} alt="分享海报预览" />
                <small>移动端可长按图片，或点击下方「保存海报」</small>
              </div>
            )}
          </div>
        )}

        {/* Row 3：快捷操作胶囊栏 */}
        <div className="share-sheet-actions">
          <button
            type="button"
            className={`share-sheet-pill${copiedKind === "link" ? " is-highlighted" : ""}`}
            onClick={() => void copyValue("copy", payload.url, "链接已复制", "link")}
          >
            {copiedKind === "link" ? <Check size={14} /> : <Link2 size={14} />}
            <span>{copiedKind === "link" ? "已复制" : "复制链接"}</span>
          </button>
          <button
            type="button"
            className={`share-sheet-pill${copiedKind === "text" ? " is-highlighted" : ""}`}
            onClick={() => void copyValue("copy", payload.text, "分享文案已复制", "text")}
          >
            {copiedKind === "text" ? <Check size={14} /> : <Copy size={14} />}
            <span>{copiedKind === "text" ? "已复制" : "复制文案"}</span>
          </button>
          {posterOpen ? (
            <button
              type="button"
              className="share-sheet-pill is-primary"
              disabled={posterBusy}
              onClick={() => {
                if (posterPreviewUrl) triggerPosterDownload(posterPreviewUrl);
                else void exportPoster(true);
              }}
            >
              {posterBusy ? <Loader2 size={14} className="share-spin" aria-hidden="true" /> : <Download size={14} />}
              <span>{posterBusy ? "生成中…" : "保存海报"}</span>
            </button>
          ) : (
            <button
              type="button"
              className="share-sheet-pill"
              onClick={() => void systemShare()}
            >
              <Share2 size={14} />
              <span>系统分享</span>
            </button>
          )}
        </div>
      </section>
    </div>
  );
}

type ShareContact = {
  id: string;
  nickname: string;
  avatar_url: string | null;
  conversation_id: string | null;
  verified: boolean;
  blocked: boolean;
  can_message: boolean;
};

type ShareResult = { peerId: string; ok: boolean; error?: string };

function WeChatIcon() {
  return (
    <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true" fill="currentColor">
      <path d="M8.691 2.188C3.891 2.188 0 5.476 0 9.53c0 2.212 1.17 4.203 3.002 5.55a.59.59 0 0 1 .213.665l-.39 1.48c-.019.07-.048.141-.048.213 0 .163.13.295.29.295a.326.326 0 0 0 .167-.054l1.903-1.114a.864.864 0 0 1 .717-.098 10.16 10.16 0 0 0 2.837.403c.276 0 .543-.027.811-.05-.857-2.578.157-4.972 1.932-6.446 1.703-1.415 3.882-1.98 5.853-1.838-.576-3.583-4.196-6.348-8.596-6.348zM5.785 5.991c.642 0 1.162.529 1.162 1.18a1.17 1.17 0 0 1-1.162 1.178A1.17 1.17 0 0 1 4.623 7.17c0-.651.52-1.18 1.162-1.18zm5.813 0c.642 0 1.162.529 1.162 1.18a1.17 1.17 0 0 1-1.162 1.178 1.17 1.17 0 0 1-1.162-1.178c0-.651.52-1.18 1.162-1.18zm5.34 2.867c-1.797-.052-3.746.512-5.28 1.786-1.72 1.428-2.687 3.72-1.78 6.22.942 2.453 3.666 4.229 6.884 4.229.826 0 1.622-.12 2.361-.336a.722.722 0 0 1 .598.082l1.584.926a.272.272 0 0 0 .14.047c.134 0 .24-.111.24-.247 0-.06-.023-.12-.038-.177l-.327-1.233a.582.582 0 0 1-.023-.156.49.49 0 0 1 .201-.398C23.024 18.48 24 16.82 24 14.98c0-3.21-2.931-5.837-6.656-6.088V8.89c-.135-.01-.27-.027-.407-.03zm-2.53 3.274c.535 0 .969.44.969.982a.976.976 0 0 1-.969.983.976.976 0 0 1-.969-.983c0-.542.434-.982.97-.982zm4.844 0c.535 0 .969.44.969.982a.976.976 0 0 1-.969.983.976.976 0 0 1-.969-.983c0-.542.434-.982.969-.982z" />
    </svg>
  );
}

function MomentsIcon() {
  return (
    <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round">
      <circle cx="12" cy="12" r="3.4" />
      <path d="M12 2.6v4M12 17.4v4M2.6 12h4M17.4 12h4M5.4 5.4l2.8 2.8M15.8 15.8l2.8 2.8M18.6 5.4l-2.8 2.8M8.2 15.8l-2.8 2.8" />
    </svg>
  );
}

function XIcon() {
  return (
    <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" fill="currentColor">
      <path d="M18.901 1.153h3.68l-8.04 9.19L24 22.846h-7.406l-5.8-7.584-6.638 7.584H.474l8.6-9.83L0 1.154h7.594l5.243 6.932ZM17.61 20.644h2.039L6.486 3.24H4.298Z" />
    </svg>
  );
}

function TelegramIcon() {
  return (
    <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true" fill="currentColor">
      <path d="M11.944 0A12 12 0 0 0 0 12a12 12 0 0 0 12 12 12 12 0 0 0 12-12A12 12 0 0 0 12 0a12 12 0 0 0-.056 0zm4.962 7.224c.1-.002.321.023.465.14a.506.506 0 0 1 .171.325c.016.093.036.306.02.472-.18 1.898-.962 6.502-1.36 8.627-.168.9-.499 1.201-.82 1.23-.696.065-1.225-.46-1.9-.902-1.056-.693-1.653-1.124-2.678-1.8-1.185-.78-.417-1.21.258-1.91.177-.184 3.247-2.977 3.307-3.23.007-.032.014-.15-.056-.212s-.174-.041-.249-.024c-.106.024-1.793 1.14-5.061 3.345-.48.33-.913.49-1.302.48-.428-.008-1.252-.241-1.865-.44-.752-.245-1.349-.374-1.297-.789.027-.216.325-.437.893-.663 3.498-1.524 5.83-2.529 6.998-3.014 3.332-1.386 4.025-1.627 4.476-1.635z" />
    </svg>
  );
}

function FacebookIcon() {
  return (
    <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true" fill="currentColor">
      <path d="M9.101 23.691v-7.98H6.627v-3.667h2.474v-1.58c0-4.085 1.848-5.978 5.858-5.978.401 0 .955.042 1.468.103a8.68 8.68 0 0 1 1.141.195v3.325a8.623 8.623 0 0 0-.653-.036 26.805 26.805 0 0 0-.733-.009c-.707 0-1.259.096-1.675.309a1.686 1.686 0 0 0-.679.622c-.258.42-.374.995-.374 1.752v1.297h3.919l-.386 2.103-.287 1.564h-3.246v8.245C19.396 23.238 24 18.179 24 12.044c0-6.627-5.373-12-12-12s-12 5.373-12 12c0 5.628 3.874 10.35 9.101 11.647Z" />
    </svg>
  );
}

function QQIcon() {
  return (
    <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true" fill="currentColor">
      <path d="M21.395 15.035a40 40 0 0 0-.803-2.264l-1.079-2.695c.001-.032.014-.562.014-.836C19.526 4.632 17.351 0 12 0S4.474 4.632 4.474 9.241c0 .274.013.804.014.836l-1.08 2.695a39 39 0 0 0-.802 2.264c-1.021 3.283-.69 4.643-.438 4.673.54.065 2.103-2.472 2.103-2.472 0 1.469.756 3.387 2.394 4.771-.612.188-1.363.479-1.845.835-.434.32-.379.646-.301.778.343.578 5.883.369 7.482.189 1.6.18 7.14.389 7.483-.189.078-.132.132-.458-.301-.778-.483-.356-1.233-.646-1.846-.836 1.637-1.384 2.393-3.302 2.393-4.771 0 0 1.563 2.537 2.103 2.472.251-.03.581-1.39-.438-4.673" />
    </svg>
  );
}
