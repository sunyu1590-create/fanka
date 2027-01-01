"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { Check, Plus, RefreshCw, Search, Send, Share2, X } from "lucide-react";
import { registerBackLayer } from "@/lib/nav-token";
import { cloudFetch, cloudRequest } from "@/lib/cloud";
import { SUBPAGE_ARTWORK } from "@/lib/badge-assets";
import { STICKER_BY_ID } from "@/lib/arcade-catalog";
import { drawPosterQrBadge, loadPosterQrImage, resolveAdaptiveQrPalette } from "@/lib/poster-qr";
import { useBodyScrollLock } from "@/lib/useBodyScrollLock";
import ExploreNotice from "./ExploreNotice";
import { CandySticker } from "./GrowthSealIcon";
import SafeStickerImg from "./SafeStickerImg";
import SubPageShell from "./SubPageShell";

type ChainEntry = {
  id: string;
  user_id: string;
  content: string;
  created_at: string;
  author?: { nickname?: string; avatar_url?: string } | null;
};

type ChainItem = {
  id: string;
  owner_id: string;
  title: string;
  prompt: string;
  status: string;
  seed?: { id?: string; title?: string; tag?: string; cover_url?: string; images?: string[] } | null;
  owner?: { nickname?: string } | null;
  entries: ChainEntry[];
};

type PickerPost = {
  cloudId?: string;
  id: number | string;
  title: string;
  tag: string;
  image?: string | null;
  cover?: string | null;
};

const NOTE_ROTATIONS = ["-1.1deg", "0.9deg", "-0.6deg", "1.2deg"];

export default function ChainRoomClient() {
  const [signedIn, setSignedIn] = useState<boolean | null>(null);
  const [userId, setUserId] = useState<string | null>(null);
  const [items, setItems] = useState<ChainItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);

  const [createOpen, setCreateOpen] = useState(false);
  const [replyChain, setReplyChain] = useState<ChainItem | null>(null);
  const [replyText, setReplyText] = useState("");

  const [pickerPosts, setPickerPosts] = useState<PickerPost[]>([]);
  const [pickerQuery, setPickerQuery] = useState("");
  const [selectedPost, setSelectedPost] = useState<PickerPost | null>(null);
  const [title, setTitle] = useState("");
  const [prompt, setPrompt] = useState("");
  const [firstEntry, setFirstEntry] = useState("");
  const [sortMode, setSortMode] = useState<"latest" | "hot" | "mine">("latest");
  const [notice, setNotice] = useState("");
  useBodyScrollLock(Boolean(createOpen || replyChain));

  useEffect(() => {
    if (!createOpen && !replyChain) return;
    return registerBackLayer(() => {
      if (replyChain) {
        setReplyChain(null);
        return true;
      }
      if (createOpen) {
        setCreateOpen(false);
        return true;
      }
      return false;
    });
  }, [createOpen, replyChain]);

  const exportChainImage = async (item: ChainItem) => {
    const W = 1080;
    const rowH = 190;
    const H = Math.max(960, 420 + item.entries.length * rowH + 180);
    const canvas = document.createElement("canvas");
    canvas.width = W;
    canvas.height = H;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.fillStyle = "#F5F0E6";
    ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = "#2A241E";
    ctx.font = '700 46px "LXGW WenKai", serif';
    ctx.fillText(item.title, 78, 128);
    ctx.fillStyle = "#6C5E50";
    ctx.font = '400 28px "LXGW WenKai", serif';
    ctx.fillText(`“${item.prompt.slice(0, 32)}”`, 78, 186);

    let y = 260;
    item.entries.forEach((e, idx) => {
      ctx.fillStyle = "#FFFDF8";
      ctx.beginPath();
      ctx.roundRect(78, y, W - 156, 160, 22);
      ctx.fill();
      ctx.fillStyle = "#C24A32";
      ctx.font = '700 24px "LXGW WenKai", serif';
      ctx.fillText(`${String(idx + 1).padStart(2, "0")} · ${e.author?.nickname || "探索者"}`, 112, y + 48);
      ctx.fillStyle = "#2E2720";
      ctx.font = '400 26px "LXGW WenKai", serif';
      ctx.fillText(e.content.slice(0, 28), 112, y + 102);
      y += rowH;
    });

    ctx.fillStyle = "#7D6F61";
    ctx.font = '500 24px "LXGW WenKai", serif';
    ctx.fillText("黑卡 · 撕纸故事墙", 78, H - 72);
    const qrSize = 84;
    const qrX = W - 166;
    const qrY = H - 154;
    const palette = resolveAdaptiveQrPalette(ctx, qrX, qrY, qrSize, true, {
      lightBgInk: "#2A241E",
      darkBgInk: "#F5F0E6",
    });
    const qrImg = await loadPosterQrImage({
      darkColor: palette.fg,
      lightColor: "#00000000",
      transparent: true,
      margin: 2,
      errorCorrectionLevel: "Q",
    });
    if (qrImg) {
      drawPosterQrBadge(ctx, qrImg, {
        x: qrX,
        y: qrY,
        size: qrSize,
        borderless: true,
        halo: palette.needsSoftHalo,
        haloColor: palette.haloColor,
        textColor: "#5E5347",
        label: "",
      });
    }
    const a = document.createElement("a");
    a.href = canvas.toDataURL("image/png");
    a.download = `heika-story-${item.id.slice(0, 6)}.png`;
    a.click();
    showNotice("已导出带二维码的故事杂志长图");
  };

  const visibleItems = items
    .filter((it) => (sortMode === "mine" ? userId && (it.owner_id === userId || it.entries.some((e) => e.user_id === userId)) : true))
    .slice()
    .sort((a, b) => (sortMode === "hot" ? b.entries.length - a.entries.length : 0));

  const showNotice = useCallback((msg: string) => {
    setNotice(msg);
    window.setTimeout(() => setNotice((c) => (c === msg ? "" : c)), 2600);
  }, []);

  const loadChains = useCallback(async () => {
    setLoading(true);
    try {
      const meRes = await cloudFetch("/api/v1/me", { cache: "no-store" });
      if (meRes.status === 401) {
        setSignedIn(false);
        setUserId(null);
        setItems([]);
        return;
      }
      const meJson = await meRes.json();
      const uid = meJson.data?.profile?.id || meJson.data?.user?.id || meJson.data?.id || null;
      if (!uid) {
        setSignedIn(false);
        setUserId(null);
        setItems([]);
        return;
      }
      setSignedIn(true);
      setUserId(String(uid));
      const res = await cloudRequest("/api/v1/exploration-chains") as { items: ChainItem[] };
      setItems(res.items || []);
    } catch {
      setSignedIn(false);
      setItems([]);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadChains();
  }, [loadChains]);

  useEffect(() => {
    if (!createOpen) return;
    let alive = true;
    const qs = pickerQuery.trim() ? `&q=${encodeURIComponent(pickerQuery.trim())}` : "";
    void cloudFetch(`/api/v1/posts?limit=18${qs}`, { cache: "no-store" })
      .then((res) => res.json())
      .then((json) => {
        if (!alive) return;
        const rows = (json.data?.items || json.items || []) as PickerPost[];
        setPickerPosts(rows.filter((p) => p.cloudId));
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [createOpen, pickerQuery]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedPost?.cloudId) return showNotice("先选一张起始卡片吧");
    if (title.trim().length < 4 || prompt.trim().length < 8 || firstEntry.trim().length < 8) {
      return showNotice("标题至少 4 字，引子和第一段各至少 8 字");
    }
    setBusy(true);
    try {
      await cloudRequest("/api/v1/exploration-chains", {
        action: "create",
        postId: selectedPost.cloudId,
        title: title.trim(),
        prompt: prompt.trim(),
        content: firstEntry.trim(),
      });
      setCreateOpen(false);
      setSelectedPost(null);
      setTitle("");
      setPrompt("");
      setFirstEntry("");
      showNotice("故事墙已贴上你的新开篇！");
      await loadChains();
    } catch (err) {
      showNotice(err instanceof Error ? err.message : "发布失败");
    } finally {
      setBusy(false);
    }
  };

  const handleReply = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!replyChain) return;
    if (replyText.trim().length < 8) return showNotice("续写至少需要 8 个字哦");
    setBusy(true);
    try {
      await cloudRequest("/api/v1/exploration-chains", {
        action: "contribute",
        chainId: replyChain.id,
        content: replyText.trim(),
      });
      setReplyChain(null);
      setReplyText("");
      showNotice("你的便利贴已贴到故事墙！");
      await loadChains();
    } catch (err) {
      showNotice(err instanceof Error ? err.message : "续写失败");
    } finally {
      setBusy(false);
    }
  };

  const shareChain = async (item: ChainItem) => {
    const url = `${window.location.origin}/explore/chain?chain=${item.id}`;
    try {
      if (navigator.share) {
        await navigator.share({ title: item.title, text: item.prompt, url });
      } else {
        await navigator.clipboard.writeText(url);
        showNotice("接龙链接已复制");
      }
    } catch {
      /* user canceled */
    }
  };

  return (
    <SubPageShell
      kicker="故事接龙"
      title="撕纸故事墙"
      accent="amber"
      right={
        <button type="button" className="ex-sub-pill-btn" onClick={() => void loadChains()} disabled={loading}>
          <RefreshCw size={14} />
          <span>刷新</span>
        </button>
      }
    >
      <section className="chain-hero">
        <img src={SUBPAGE_ARTWORK.chainHero} alt="" aria-hidden="true" className="chain-hero-bg" />
        <div className="chain-hero-scrim" aria-hidden="true" />
        <div className="chain-hero-body">
          <div className="chain-hero-kicker">
            <CandySticker name="megaphone" size={34} />
            <span>共写手账墙</span>
          </div>
          <h1>撕纸故事墙<span className="ex-amber-dot">.</span></h1>
          <p>挑一张卡片开篇，大家用便利贴一段段接下去，拼成一本只属于黑卡的小书。</p>
          {signedIn && (
            <button
              type="button"
              className="growth-btn-primary"
              onClick={() => setCreateOpen(true)}
            >
              <Plus size={16} />
              <span>发起一个新故事</span>
            </button>
          )}
        </div>
      </section>

      {signedIn === false && (
        <div className="ex-sub-login-banner">
          <CandySticker name="cloud" size={46} />
          <div>
            <strong>登录后一起逛故事墙、贴便利贴</strong>
            <small>每人可以在同一个故事里续写一次。</small>
          </div>
          <Link href="/?auth=login" className="growth-btn-primary">去登录</Link>
        </div>
      )}

      {loading ? (
        <div className="ex-sub-loading">正在展开故事墙…</div>
      ) : items.length > 0 ? (
        <>
        <div className="gacha-filter-strip" style={{ marginBottom: 12 }}>
          {([["latest", "最新开篇"], ["hot", "最多接龙"], ["mine", "我参与过"]] as const).map(([k, label]) => (
            <button key={k} type="button" className={sortMode === k ? "is-active" : ""} onClick={() => setSortMode(k)}>{label}</button>
          ))}
        </div>
        <div className="chain-wall">
          {visibleItems.map((item) => {
            const ownEntry = userId ? item.entries.some((e) => e.user_id === userId) : false;
            const isOwner = userId ? item.owner_id === userId : false;
            const seedImg = item.seed?.cover_url || item.seed?.images?.[0] || null;
            return (
              <article className="chain-story-card" key={item.id}>
                <header className="chain-story-head">
                  <div className="chain-story-tags">
                    <span className="chain-tag-pill">#{item.seed?.tag || "故事"}</span>
                    <span className={`chain-status-pill${item.status === "closed" ? " is-closed" : ""}`}>
                      {item.status === "closed" ? "已收官" : "接续中"}
                    </span>
                  </div>
                  <button
                    type="button"
                    className="chain-icon-btn"
                    aria-label="分享接龙"
                    onClick={() => void shareChain(item)}
                  >
                    <Share2 size={15} />
                  </button>
                </header>

                {seedImg && (
                  <div className="chain-polaroid">
                    <img src={seedImg} alt="" loading="lazy" decoding="async" />
                    <small>{item.owner?.nickname || "探索者"} 发起</small>
                  </div>
                )}

                <h2>{item.title}</h2>
                <p className="chain-prompt">“{item.prompt}”</p>

                <div className="chain-notes-stack">
                  {item.entries.map((entry, idx) => (
                    <div
                      key={entry.id}
                      className="chain-note-card"
                      style={{ transform: `rotate(${NOTE_ROTATIONS[idx % NOTE_ROTATIONS.length]})` }}
                    >
                      <span className="chain-note-tape" aria-hidden="true" />
                      <div className="chain-note-meta">
                        <b>{String(idx + 1).padStart(2, "0")}</b>
                        <span>{entry.author?.nickname || "探索者"}</span>
                      </div>
                      <p>{entry.content}</p>
                    </div>
                  ))}
                </div>

                <div className="chain-stamp-row">
                  {["mood-hug", "mood-flower", "mood-highfive", "mood-idea"].map((sid) => {
                    const meta = STICKER_BY_ID.get(sid);
                    if (!meta) return null;
                    return (
                      <button
                        key={sid}
                        type="button"
                        className="chain-stamp-btn"
                        onClick={() => {
                          if (!signedIn) return showNotice("登录后就能盖上 3D 回应贴纸");
                          void cloudFetch("/api/v1/arcade/bottles", {
                            method: "POST",
                            headers: { "Content-Type": "application/json" },
                            body: JSON.stringify({ action: "react", targetType: "chain", targetId: item.id, stickerId: sid }),
                          }).then(() => showNotice(`已贴上「${meta.label}」`)).catch(() => {});
                        }}
                      >
                        <SafeStickerImg src={meta.image} alt={meta.label} />
                        <span>{meta.label}</span>
                      </button>
                    );
                  })}
                </div>
                <footer className="chain-story-foot">
                  <button type="button" className="chain-export-mini" onClick={() => void exportChainImage(item)}>导出长图</button>
                  {item.status === "active" && signedIn && !ownEntry && !isOwner ? (
                    <button
                      type="button"
                      className="chain-reply-trigger"
                      onClick={() => {
                        setReplyChain(item);
                        setReplyText("");
                      }}
                    >
                      <Send size={14} />
                      <span>我也接一段</span>
                    </button>
                  ) : (
                    <span className="chain-foot-hint">
                      {ownEntry ? "你已在这个故事贴过便利贴" : `${item.entries.length} 段正在拼贴`}
                    </span>
                  )}
                </footer>
              </article>
            );
          })}
        </div>
        </>
      ) : (
        signedIn && (
          <div className="ex-sub-empty">
            <CandySticker name="cloud" size={92} />
            <strong>墙上还空荡荡的</strong>
            <p>不如先挑一张你喜欢的卡片，贴上第一张故事便利贴吧。</p>
            <button type="button" className="growth-btn-primary" onClick={() => setCreateOpen(true)}>
              <Plus size={15} />
              <span>开篇第一则</span>
            </button>
          </div>
        )
      )}

      {createOpen && (
        <div
          className="growth-modal-backdrop is-open"
          role="presentation"
          onClick={(e) => {
            if (e.target === e.currentTarget) setCreateOpen(false);
          }}
        >
          <form className="chain-drawer-modal" onSubmit={(e) => void handleCreate(e)}>
            <header className="chain-drawer-head">
              <h2>发起新故事</h2>
              <button type="button" className="growth-modal-close" onClick={() => setCreateOpen(false)}>
                <X size={18} />
              </button>
            </header>

            <label className="chain-field-label">
              <span>1. 选择起始卡片</span>
              <div className="chain-picker-search">
                <Search size={14} />
                <input
                  value={pickerQuery}
                  onChange={(e) => setPickerQuery(e.target.value)}
                  placeholder="搜索已发布卡片标题…"
                />
              </div>
              <div className="chain-picker-grid">
                {pickerPosts.slice(0, 9).map((p) => {
                  const active = selectedPost?.cloudId === p.cloudId;
                  return (
                    <button
                      key={p.cloudId}
                      type="button"
                      className={`chain-picker-chip${active ? " is-selected" : ""}`}
                      onClick={() => {
                        setSelectedPost(p);
                        if (!title.trim()) setTitle(p.title.slice(0, 24));
                      }}
                    >
                      <strong>{p.title}</strong>
                      <small>#{p.tag}</small>
                      {active && <Check size={13} />}
                    </button>
                  );
                })}
              </div>
            </label>

            <label className="chain-field-label">
              <span>2. 故事标题</span>
              <input maxLength={100} value={title} onChange={(e) => setTitle(e.target.value)} placeholder="给这个故事起个讨喜的名字" />
            </label>

            <label className="chain-field-label">
              <span>3. 接龙引子</span>
              <input maxLength={220} value={prompt} onChange={(e) => setPrompt(e.target.value)} placeholder="比如：如果这一刻继续下去会发生什么？" />
            </label>

            <label className="chain-field-label">
              <span>4. 第一段开篇</span>
              <textarea maxLength={600} rows={3} value={firstEntry} onChange={(e) => setFirstEntry(e.target.value)} placeholder="留一个悬念给下一位探索者吧…" />
            </label>

            <button type="submit" className="growth-btn-primary chain-submit-btn" disabled={busy || !selectedPost}>
              {busy ? "正在贴上故事墙…" : "发布故事并邀请续写"}
            </button>
          </form>
        </div>
      )}

      {replyChain && (
        <div
          className="growth-modal-backdrop is-open"
          role="presentation"
          onClick={(e) => {
            if (e.target === e.currentTarget) setReplyChain(null);
          }}
        >
          <form className="chain-drawer-modal" onSubmit={(e) => void handleReply(e)}>
            <header className="chain-drawer-head">
              <h2>接着写 · {replyChain.title}</h2>
              <button type="button" className="growth-modal-close" onClick={() => setReplyChain(null)}>
                <X size={18} />
              </button>
            </header>
            <p className="chain-drawer-quote">“{replyChain.prompt}”</p>
            <textarea
              autoFocus
              maxLength={600}
              rows={4}
              value={replyText}
              onChange={(e) => setReplyText(e.target.value)}
              placeholder="写下你的下一段便利贴（至少 8 个字）…"
              className="chain-reply-textarea"
            />
            <button type="submit" className="growth-btn-primary chain-submit-btn" disabled={busy || replyText.trim().length < 8}>
              {busy ? "正在贴上…" : "贴到故事墙"}
            </button>
          </form>
        </div>
      )}

      <ExploreNotice message={notice} />
    </SubPageShell>
  );
}
