"use client";

import { useEffect, useRef, useState } from "react";
import type { CSSProperties, ReactNode } from "react";
import { Check, Download, Link2, Share2, X } from "lucide-react";
import { buildQrMatrix } from "@/lib/qr";
import { cloudFetch } from "@/lib/cloud";

type SharePlatform = "system" | "copy" | "wechat" | "moments" | "x" | "telegram" | "facebook" | "qq";

export type SharePayload = {
  title: string;
  blurb: string;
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
 * 分享面板：拖动指示器 → 标题 → 关闭 → 作品预览 → 渠道 → 系统分享与复制。
 * 面板本身完全实心（不叠 backdrop-filter、不做整体透明度动画），遮罩只压低干扰。
 */
export default function SharePanel({ open, payload, clientId, surface = "web", target, onClose, onNotice }: Props) {
  const [copied, setCopied] = useState(false);
  const [tab, setTab] = useState<"site" | "external">("site");
  const [template, setTemplate] = useState<"showcase" | "compact" | "fusion">("showcase");
  const [posterPreviewUrl, setPosterPreviewUrl] = useState<string | null>(null);
  const [contacts, setContacts] = useState<ShareContact[]>([]);
  const [contactQuery, setContactQuery] = useState("");
  const [loadingContacts, setLoadingContacts] = useState(false);
  const [selected, setSelected] = useState<string[]>([]);
  const [note, setNote] = useState("");
  const [sending, setSending] = useState(false);
  const [results, setResults] = useState<ShareResult[] | null>(null);
  const idempotencyRef = useRef<string>("");
  const closeRef = useRef<HTMLButtonElement | null>(null);
  // 父级每次渲染都会传入新的闭包/对象；用 ref 固定最新引用，
  // 避免分享面板因父级 toast、选中态等无关更新而重置发送结果。
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  const targetType = target?.type ?? "";
  const targetId = target?.id ?? "";

  useEffect(() => {
    if (!open) return;
    setCopied(false);
    setTab(target ? "site" : "external");
    setContacts([]);
    setContactQuery("");
    setSelected([]);
    setNote("");
    setResults(null);
    setSending(false);
    setPosterPreviewUrl(null);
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

  // 联系人列表：只展示可发送对象；屏蔽与私信权限由服务端判定。
  useEffect(() => {
    if (!open || tab !== "site" || !target) return;
    let cancelled = false;
    setLoadingContacts(true);
    const timer = window.setTimeout(async () => {
      try {
        const response = await cloudFetch(`/api/v1/share?view=contacts&q=${encodeURIComponent(contactQuery)}`, { cache: "no-store" });
        const json = response.ok ? await response.json() : null;
        if (!cancelled) setContacts(Array.isArray(json?.data?.items) ? json.data.items : []);
      } catch {
        if (!cancelled) setContacts([]);
      } finally {
        if (!cancelled) setLoadingContacts(false);
      }
    }, contactQuery ? 260 : 0);
    return () => { cancelled = true; window.clearTimeout(timer); };
  }, [open, tab, contactQuery, target]);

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

  const copy = async (platform: SharePlatform, message: string) => {
    try {
      await navigator.clipboard.writeText(payload.text);
      setCopied(true);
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
    await copy("system", "系统分享不可用，分享文案已复制");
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
      setResults((current) => {
        const merged = current ? [...current.filter((item) => !list.some((next) => next.peerId === item.peerId)), ...list] : list;
        return merged;
      });
      const okCount = list.filter((item) => item.ok).length;
      if (okCount === list.length) {
        setSelected([]);
        onNotice(`已发送给 ${okCount} 位联系人`);
      } else {
        onNotice(`成功 ${okCount} 位，失败 ${list.length - okCount} 位，可单独重试`);
      }
    } catch (error) {
      onNotice(error instanceof Error ? error.message : "发送失败");
    } finally {
      setSending(false);
    setPosterPreviewUrl(null);
    }
  };

  const quote = encodeURIComponent(`《${payload.title}》 ${payload.blurb}`);
  const encodedUrl = encodeURIComponent(payload.url);
  const items: Array<{ id: SharePlatform; label: string; tint: string; icon: ReactNode; onClick: () => void }> = [
    {
      id: "wechat", label: "微信", tint: "#07C160",
      icon: <WeChatIcon />,
      onClick: () => void copy("wechat", "分享文案已复制，去微信粘贴给朋友"),
    },
    {
      id: "moments", label: "朋友圈", tint: "#12B45A",
      icon: <MomentsIcon />,
      onClick: () => void copy("moments", "分享文案已复制，去朋友圈粘贴发布"),
    },
    {
      id: "x", label: "X", tint: "#0F1419",
      icon: <XIcon />,
      onClick: () => openWindow("x", `https://twitter.com/intent/tweet?text=${quote}&url=${encodedUrl}`),
    },
    {
      id: "telegram", label: "Telegram", tint: "#229ED9",
      icon: <TelegramIcon />,
      onClick: () => openWindow("telegram", `https://t.me/share/url?url=${encodedUrl}&text=${quote}`),
    },
    {
      id: "facebook", label: "Facebook", tint: "#1877F2",
      icon: <FacebookIcon />,
      onClick: () => openWindow("facebook", `https://www.facebook.com/sharer/sharer.php?u=${encodedUrl}`),
    },
    {
      id: "qq", label: "QQ", tint: "#12B7F5",
      icon: <QQIcon />,
      onClick: () => openWindow("qq", `https://connect.qq.com/widget/shareqq/index.html?url=${encodedUrl}&title=${encodeURIComponent(payload.title)}&summary=${encodeURIComponent(payload.blurb)}`),
    },
  ];

  const failed = (results ?? []).filter((item) => !item.ok);
  const contactById = new Map(contacts.map((item) => [item.id, item]));

  return (
    <div className="share-sheet-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}>
      <section
        className="share-sheet heika-solid-glass"
        role="dialog"
        aria-modal="true"
        aria-labelledby="share-sheet-title"
      >
        <span className="share-sheet-handle" aria-hidden="true" />
        <header className="share-sheet-head">
          <div>
            <h2 id="share-sheet-title">{target?.type === "product" ? "分享商品" : target?.type === "app" ? "分享应用" : target?.type === "developer" ? "分享开发者" : "分享作品"}</h2>
            <p>{tab === "site" ? "直接发给黑卡里的朋友，保留原页面与阅读位置。" : "选择一个去处，文案与链接会一起带过去。"}</p>
          </div>
          <button ref={closeRef} type="button" className="share-sheet-close" aria-label="关闭分享面板" onClick={onClose}><X size={18} /></button>
        </header>

        {target && (
          <div className="share-tabs" role="tablist" aria-label="分享方式">
            <button type="button" role="tab" aria-selected={tab === "site"} onClick={() => setTab("site")}>发给黑卡好友</button>
            <button type="button" role="tab" aria-selected={tab === "external"} onClick={() => setTab("external")}>分享到站外</button>
          </div>
        )}

        <div className="share-preview-row">
          {payload.cover
            ? <img className="share-preview-thumb" src={payload.cover} alt="" loading="lazy" />
            : <span className="share-preview-thumb share-preview-thumb-empty" aria-hidden="true">黑</span>}
          <span className="share-preview-copy">
            <strong>{payload.title}</strong>
            <span>{payload.author ? `${payload.author} · ` : ""}{payload.blurb}</span>
            <small>{payload.source || "黑卡 HEIKA · 内容社区"}</small>
          </span>
        </div>

        {tab === "site" && target ? (
          <div className="share-site">
            <label className="share-search">
              <span aria-hidden="true">🔍</span>
              <input
                value={contactQuery}
                onChange={(event) => setContactQuery(event.target.value.slice(0, 30))}
                placeholder="搜索昵称或从最近会话选择"
                aria-label="搜索联系人"
              />
            </label>

            <div className="share-contacts" role="listbox" aria-label="接收对象" aria-multiselectable="true">
              {loadingContacts && <div className="share-empty">正在加载联系人…</div>}
              {!loadingContacts && !contacts.length && (
                <div className="share-empty">{contactQuery ? "没有找到匹配的联系人" : "还没有可发送的联系人，先去私信里聊两句"}</div>
              )}
              {!loadingContacts && contacts.map((contact) => {
                const checked = selected.includes(contact.id);
                return (
                  <button
                    key={contact.id}
                    type="button"
                    role="option"
                    aria-selected={checked}
                    aria-pressed={checked}
                    className="share-contact"
                    disabled={!contact.can_message}
                    onClick={() => toggle(contact.id)}
                  >
                    <span className="share-contact-avatar">
                      {(contact.nickname || "探").slice(0, 1)}
                      {contact.avatar_url && <img src={contact.avatar_url} alt="" loading="lazy" />}
                    </span>
                    <span className="share-contact-copy">
                      <strong>{contact.nickname}{contact.verified ? " · 官方认证" : ""}</strong>
                      <span>{contact.blocked ? "不可发送（屏蔽关系）" : contact.can_message ? (contact.conversation_id ? "最近聊过" : "可发送") : "对方暂不接受私信"}</span>
                    </span>
                    {checked && <Check size={16} />}
                  </button>
                );
              })}
            </div>

            <textarea
              className="share-note"
              value={note}
              maxLength={200}
              onChange={(event) => setNote(event.target.value)}
              placeholder="附一句留言（可选）"
              aria-label="附加留言"
            />

            <div className="share-actions-row">
              <span className="share-count">已选 {selected.length} 人{selected.length > 0 ? ` · ${selected.map((id) => contactById.get(id)?.nickname || "好友").slice(0, 3).join("、")}${selected.length > 3 ? " 等" : ""}` : ""}</span>
              <button type="button" className="share-send" disabled={!selected.length || sending} onClick={() => void sendInSite()}>
                {sending ? "发送中…" : `发送${selected.length ? `给 ${selected.length} 人` : ""}`}
              </button>
            </div>

            {results && results.length > 0 && (
              <div className="share-results" aria-live="polite">
                {results.map((item) => (
                  <div key={item.peerId} className="share-result" data-ok={item.ok}>
                    <span>{item.ok ? "✓" : "✕"} {contactById.get(item.peerId)?.nickname || item.peerId.slice(0, 8)}</span>
                    <span>{item.ok ? "已送达" : item.error || "发送失败"}</span>
                    {!item.ok && <button type="button" onClick={() => void sendInSite([item.peerId])}>重试</button>}
                  </div>
                ))}
                {failed.length > 1 && <button type="button" className="sc-btn" onClick={() => void sendInSite(failed.map((item) => item.peerId))}>重试全部失败项</button>}
              </div>
            )}
          </div>
        ) : (
          <>
                        {payload && (
              <div style={{ padding: 12, borderRadius: 12, border: "1px solid var(--line)", background: "var(--surface)", display: "grid", gap: 10, marginBottom: 12 }}>
                <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                  {(["showcase", "compact", "fusion"] as const).map((tpl) => (
                    <button
                      key={tpl}
                      type="button"
                      className={template === tpl ? "primary-button" : "soft-button"}
                      style={{ fontSize: 11, padding: "4px 10px" }}
                      onClick={() => { setTemplate(tpl); setPosterPreviewUrl(null); }}
                    >
                      {tpl === "showcase" ? "产品展示型" : tpl === "compact" ? "紧凑交互型" : "内容融合型"}
                    </button>
                  ))}
                </div>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12 }}>
                  <div style={{ minWidth: 0, flex: 1 }}>
                    <strong style={{ fontSize: 13, display: "block" }}>{payload.title}</strong>
                    <small style={{ color: "var(--muted)", fontSize: 11, display: "block" }}>
                      {template === "showcase" ? (payload.source || "HEIKA APPS") : template === "compact" ? "紧凑卡片 · 一键直达" : "精选内容 + 应用联动"}
                    </small>
                  </div>
                  {(() => {
                    const qr = buildQrMatrix(payload.url);
                    const n = qr.length;
                    return (
                      <svg width="72" height="72" viewBox={`-4 -4 ${n + 8} ${n + 8}`} aria-label="分享二维码" style={{ flexShrink: 0, background: "#fff", borderRadius: 6 }}>
                        <rect x={-4} y={-4} width={n + 8} height={n + 8} fill="#fff" />
                        {qr.flatMap((row, y) =>
                          row.map((on, x) => (on ? <rect key={`${x}-${y}`} x={x} y={y} width={1} height={1} fill="#111" /> : null)),
                        )}
                      </svg>
                    );
                  })()}
                </div>
                <button
                  type="button"
                  className="soft-button"
                  style={{ fontSize: 12 }}
                  onClick={async () => {
                    try {
                      if (document.fonts?.ready) await document.fonts.ready;
                      const canvas = document.createElement("canvas");
                      canvas.width = 720;
                      canvas.height = 960;
                      const ctx = canvas.getContext("2d");
                      if (!ctx) return;
                      const isCompact = template === "compact";
                      const isFusion = template === "fusion";
                      ctx.fillStyle = isCompact ? "#f7f5f0" : isFusion ? "#18161a" : "#111316";
                      ctx.fillRect(0, 0, 720, 960);
                      if (isFusion) {
                        ctx.fillStyle = "#25202a";
                        ctx.fillRect(36, 36, 648, 620);
                      } else if (isCompact) {
                        ctx.strokeStyle = "#dedad0";
                        ctx.lineWidth = 2;
                        ctx.strokeRect(32, 32, 656, 896);
                      }
                      if (payload.cover) {
                        try {
                          const img = await new Promise<HTMLImageElement>((resolve, reject) => {
                            const el = new Image();
                            el.crossOrigin = "anonymous";
                            el.onload = () => resolve(el);
                            el.onerror = () => reject(new Error("img"));
                            el.src = payload.cover!;
                          });
                          if (isCompact) ctx.drawImage(img, 56, 72, 132, 132);
                          else ctx.drawImage(img, 48, 56, 624, 360);
                        } catch { /* CORS fallback keeps clean typography poster */ }
                      }
                      const textY = isCompact ? 260 : payload.cover ? 476 : 160;
                      ctx.fillStyle = isCompact ? "#171717" : "#f4f1ea";
                      ctx.font = "bold 36px sans-serif";
                      const drawWrapped = (text: string, x: number, y: number, maxW: number, lh: number, maxLines: number) => {
                        let line = "";
                        let lineCount = 0;
                        for (const ch of text) {
                          const test = line + ch;
                          if (ctx.measureText(test).width > maxW && line) {
                            ctx.fillText(line, x, y + lineCount * lh);
                            line = ch;
                            lineCount += 1;
                            if (lineCount >= maxLines) return;
                          } else {
                            line = test;
                          }
                        }
                        if (line && lineCount < maxLines) ctx.fillText(line, x, y + lineCount * lh);
                      };
                      drawWrapped(payload.title, 48, textY, 624, 44, 2);
                      ctx.fillStyle = isCompact ? "#57534e" : "#a39e93";
                      ctx.font = "22px sans-serif";
                      drawWrapped(payload.blurb || "", 48, textY + 92, 624, 32, 3);
                      if (payload.author) ctx.fillText(`BY ${payload.author.slice(0, 24)}`, 48, textY + 96);
                      ctx.fillStyle = isCompact ? "#78716c" : "#8b867b";
                      ctx.font = "20px sans-serif";
                      ctx.fillText(
                        isCompact ? "紧凑卡片 · 扫码直达" : isFusion ? "精选内容 + 应用联动" : (payload.source || "HEIKA APPS"),
                        48,
                        860,
                      );
                      const qr = buildQrMatrix(payload.url);
                      const quiet = 4;
                      const box = 180;
                      const cell = Math.floor(box / (qr.length + quiet * 2));
                      const actualBox = cell * (qr.length + quiet * 2);
                      const ox = 720 - 48 - actualBox;
                      const oy = 960 - 48 - actualBox;
                      ctx.fillStyle = "#ffffff";
                      if (typeof ctx.roundRect === "function") {
                        ctx.beginPath();
                        ctx.roundRect(ox - 6, oy - 6, actualBox + 12, actualBox + 12, 16);
                        ctx.fill();
                      } else {
                        ctx.fillRect(ox - 6, oy - 6, actualBox + 12, actualBox + 12);
                      }
                      ctx.fillStyle = "#111111";
                      qr.forEach((r, y) => r.forEach((on, x) => {
                        if (on) ctx.fillRect(ox + (x + quiet) * cell, oy + (y + quiet) * cell, cell, cell);
                      }));
                      ctx.fillStyle = isCompact ? "#78716c" : "#8b867b";
                      ctx.font = "18px sans-serif";
                      ctx.fillText("长按或扫码打开 HEIKA APPS", 48, 896);
                      const dataUrl = canvas.toDataURL("image/png");
                      setPosterPreviewUrl(dataUrl);
                      const a = document.createElement("a");
                      a.href = dataUrl;
                      a.download = `heika-share-${template}.png`;
                      a.click();
                      onNotice("已导出高清分享海报（移动端亦可长按下方预览图保存）");
                    } catch {
                      onNotice("海报导出失败，请尝试复制链接");
                    }
                  }}
                >
                  <Download size={13} /> 保存高清海报
                </button>
                {posterPreviewUrl && (
                  <div style={{ display: "grid", gap: 6, justifyItems: "center", paddingTop: 6 }}>
                    <img src={posterPreviewUrl} alt="分享海报预览" style={{ width: "100%", maxWidth: 220, borderRadius: 10, border: "1px solid var(--line)" }} />
                    <small style={{ color: "var(--muted)", fontSize: 11 }}>微信 / APP 内可长按图片保存到相册</small>
                  </div>
                )}
              </div>
            )}

                <div className="share-sheet-grid" role="group" aria-label="分享平台">
              {items.map((item) => (
                <button key={item.id} type="button" className="share-sheet-item" onClick={item.onClick} aria-label={`分享到${item.label}`}>
                  <span className="share-sheet-icon" style={{ "--brand": item.tint } as CSSProperties}>{item.icon}</span>
                  <span>{item.label}</span>
                </button>
              ))}
            </div>

            <div className="share-sheet-actions">
              <button type="button" className="share-sheet-secondary" onClick={() => void systemShare()}>
                <Share2 size={16} /> 系统分享
              </button>
              <button type="button" className="share-sheet-secondary" onClick={() => void copy("copy", "分享文案已复制")}>
                {copied ? <Check size={16} /> : <Link2 size={16} />} {copied ? "已复制" : "复制文案与链接"}
              </button>
            </div>
          </>
        )}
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
    <svg viewBox="0 0 24 24" width="21" height="21" aria-hidden="true" fill="currentColor">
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
