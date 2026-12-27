"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Copy, Download, Eraser, Layers, Plus, Redo2, RotateCw, Save, Trash2, Type, Undo2 } from "lucide-react";
import { cloudFetch } from "@/lib/cloud";
import { BADGE_ARTWORK_BY_KEY } from "@/lib/badge-assets";
import {
  BLIND_BOX_BY_ID,
  DECO_STICKERS,
  DECO_STICKERS_V2,
  DIARY_DECO_STICKERS,
  MOOD_STICKERS,
  MOOD_STICKERS_V2,
  SCRAPBOOK_THEMES,
  WEATHER_STICKERS,
} from "@/lib/arcade-catalog";
import { drawPosterQrBadge, isColorLight, loadPosterQrImage, resolveAdaptiveQrPalette } from "@/lib/poster-qr";
import ExploreNotice from "./ExploreNotice";
import { SpringTile } from "./MotionArcade";
import SafeStickerImg from "./SafeStickerImg";
import SubPageShell from "./SubPageShell";

type PlacedItem = {
  uid: string;
  kind: "img" | "text";
  src?: string;
  text?: string;
  label: string;
  x: number;
  y: number;
  scale: number;
  rotate: number;
};

type SavedPage = {
  id: string;
  title: string;
  bg_theme: string;
  payload: { items?: PlacedItem[]; filterMode?: string; shadowAmt?: number };
  updated_at: string;
};

const FILTER_PRESETS = [
  { id: "none", label: "原色", css: "none" },
  { id: "warm", label: "暖胶片", css: "sepia(0.18) saturate(1.12) brightness(1.03)" },
  { id: "soft", label: "柔雾", css: "contrast(0.94) brightness(1.06) saturate(0.92)" },
  { id: "crisp", label: "清透", css: "contrast(1.08) saturate(1.14)" },
] as const;

const INIT_ITEMS: PlacedItem[] = [
  {
    uid: "init-1",
    kind: "img",
    src: BADGE_ARTWORK_BY_KEY.first_flip.src,
    label: "初遇黑卡",
    x: 50,
    y: 42,
    scale: 1.25,
    rotate: -3,
  },
  {
    uid: "init-2",
    kind: "text",
    text: "把喜欢的小东西留在这里",
    label: "手写字",
    x: 50,
    y: 72,
    scale: 1,
    rotate: 0,
  },
];

export default function ScrapbookRoomClient() {
  const [signedIn, setSignedIn] = useState(false);
  const [ownedIds, setOwnedIds] = useState<string[]>([]);
  const [themeId, setThemeId] = useState("linen");
  const [title, setTitle] = useState("今天的手账桌面");
  const [items, setItems] = useState<PlacedItem[]>(INIT_ITEMS);
  const [past, setPast] = useState<PlacedItem[][]>([]);
  const [future, setFuture] = useState<PlacedItem[][]>([]);
  const [selectedUid, setSelectedUid] = useState<string | null>("init-1");
  const [trayTab, setTrayTab] = useState<"box" | "badge" | "mood" | "deco">("deco");
  const [noteInput, setNoteInput] = useState("");
  const [filterMode, setFilterMode] = useState<string>("none");
  const [shadowAmt, setShadowAmt] = useState<number>(18);
  const [snapX, setSnapX] = useState(false);
  const [snapY, setSnapY] = useState(false);
  const [savedPages, setSavedPages] = useState<SavedPage[]>([]);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState("");
  const boardRef = useRef<HTMLDivElement>(null);
  const dragRef = useRef<{ uid: string; startX: number; startY: number; origX: number; origY: number; snapSnapshot: PlacedItem[] } | null>(null);

  const showNotice = useCallback((msg: string) => {
    setNotice(msg);
    window.setTimeout(() => setNotice((c) => (c === msg ? "" : c)), 2500);
  }, []);

  const commitItems = useCallback((next: PlacedItem[]) => {
    setPast((p) => [...p.slice(-19), items]);
    setFuture([]);
    setItems(next);
  }, [items]);

  const undo = () => {
    if (!past.length) return;
    const prev = past[past.length - 1];
    setPast((p) => p.slice(0, -1));
    setFuture((f) => [items, ...f.slice(0, 19)]);
    setItems(prev);
  };

  const redo = () => {
    if (!future.length) return;
    const nxt = future[0];
    setFuture((f) => f.slice(1));
    setPast((p) => [...p.slice(-19), items]);
    setItems(nxt);
  };

  const loadData = useCallback(async () => {
    const [pJson, jJson] = await Promise.all([
      cloudFetch("/api/v1/arcade/profile", { cache: "no-store" }).then((r) => r.json()).catch(() => null),
      cloudFetch("/api/v1/arcade/journal?kind=scrapbook", { cache: "no-store" }).then((r) => r.json()).catch(() => null),
    ]);
    if (pJson?.data) {
      setSignedIn(Boolean(pJson.data.signedIn));
      const ids = Array.isArray(pJson.data.profile?.owned_ids) ? pJson.data.profile.owned_ids : [];
      if (ids.length) setOwnedIds(ids);
      else {
        try {
          const local = JSON.parse(localStorage.getItem("heika_gacha_collection_v1") || "{}");
          if (Array.isArray(local.ownedIds)) setOwnedIds(local.ownedIds);
        } catch {
          /* ignore */
        }
      }
    }
    if (jJson?.data?.pages) setSavedPages(jJson.data.pages as SavedPage[]);
  }, []);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const activeTheme = SCRAPBOOK_THEMES.find((t) => t.id === themeId) || SCRAPBOOK_THEMES[1];
  const activeFilter = FILTER_PRESETS.find((f) => f.id === filterMode) || FILTER_PRESETS[0];
  const selectedItem = items.find((i) => i.uid === selectedUid) || null;

  const addImageItem = (src: string, label: string) => {
    const uid = `it-${Date.now()}-${Math.floor(Math.random() * 999)}`;
    const x = 30 + Math.random() * 40;
    const y = 26 + Math.random() * 42;
    commitItems([...items, { uid, kind: "img", src, label, x, y, scale: 1, rotate: Math.round((Math.random() - 0.5) * 14) }]);
    setSelectedUid(uid);
  };

  const addTextItem = () => {
    const txt = noteInput.trim().slice(0, 24);
    if (!txt) return showNotice("先写一句话再贴上去");
    const uid = `tx-${Date.now()}`;
    commitItems([...items, { uid, kind: "text", text: txt, label: txt, x: 50, y: 65, scale: 1, rotate: 0 }]);
    setSelectedUid(uid);
    setNoteInput("");
  };

  const onPointerDownItem = (e: React.PointerEvent, item: PlacedItem) => {
    e.stopPropagation();
    setSelectedUid(item.uid);
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    dragRef.current = { uid: item.uid, startX: e.clientX, startY: e.clientY, origX: item.x, origY: item.y, snapSnapshot: items };
  };

  const onPointerMoveBoard = (e: React.PointerEvent) => {
    if (!dragRef.current || !boardRef.current) return;
    const rect = boardRef.current.getBoundingClientRect();
    const dx = ((e.clientX - dragRef.current.startX) / rect.width) * 100;
    const dy = ((e.clientY - dragRef.current.startY) / rect.height) * 100;
    let nx = Math.min(92, Math.max(8, dragRef.current.origX + dx));
    let ny = Math.min(92, Math.max(8, dragRef.current.origY + dy));
    // Snap-to-center guides
    const nearX = Math.abs(nx - 50) < 2.2;
    const nearY = Math.abs(ny - 50) < 2.2;
    if (nearX) nx = 50;
    if (nearY) ny = 50;
    setSnapX(nearX);
    setSnapY(nearY);
    const uid = dragRef.current.uid;
    setItems((prev) => prev.map((it) => (it.uid === uid ? { ...it, x: nx, y: ny } : it)));
  };

  const onPointerUpBoard = () => {
    if (dragRef.current) {
      setPast((p) => [...p.slice(-19), dragRef.current!.snapSnapshot]);
      setFuture([]);
    }
    dragRef.current = null;
    setSnapX(false);
    setSnapY(false);
  };

  const updateSelected = (patch: Partial<PlacedItem>) => {
    if (!selectedUid) return;
    setItems((prev) => prev.map((it) => (it.uid === selectedUid ? { ...it, ...patch } : it)));
  };

  const bringForward = () => {
    if (!selectedUid) return;
    const target = items.find((i) => i.uid === selectedUid);
    if (!target) return;
    commitItems([...items.filter((i) => i.uid !== selectedUid), target]);
  };

  const saveToCloud = async () => {
    if (!signedIn) return showNotice("登录后才能保存到云端手账册");
    setSaving(true);
    try {
      const res = await cloudFetch("/api/v1/arcade/journal", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id: editingId,
          kind: "scrapbook",
          title: title.trim() || "我的手账桌面",
          bgTheme: themeId,
          payload: { items, filterMode, shadowAmt },
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "保存失败");
      if (json.data?.page?.id) setEditingId(String(json.data.page.id));
      showNotice(json.data?.notice || "已收进我的作品册");
      await loadData();
    } catch (err) {
      showNotice(err instanceof Error ? err.message : "保存失败");
    } finally {
      setSaving(false);
    }
  };

  const renderCanvas = async (): Promise<HTMLCanvasElement | null> => {
    const W = 1080;
    const H = 1440;
    const canvas = document.createElement("canvas");
    canvas.width = W;
    canvas.height = H;
    const ctx = canvas.getContext("2d");
    if (!ctx) return null;
    ctx.fillStyle = activeTheme.bg;
    ctx.fillRect(0, 0, W, H);
    ctx.strokeStyle = activeTheme.ink + "24";
    ctx.lineWidth = 2;
    for (let x = 40; x < W; x += 64) {
      ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, H); ctx.stroke();
    }
    for (let y = 40; y < H; y += 64) {
      ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(W, y); ctx.stroke();
    }
    ctx.fillStyle = activeTheme.ink;
    ctx.font = '700 44px "LXGW WenKai", "Kaiti SC", serif';
    ctx.textAlign = "center";
    ctx.fillText(title, W / 2, 108);

    const loadImg = (src: string) =>
      new Promise<HTMLImageElement | null>((resolve) => {
        const img = new Image();
        img.crossOrigin = "anonymous";
        img.onload = () => resolve(img);
        img.onerror = () => resolve(null);
        img.src = src;
      });

    for (const it of items) {
      const cx = (it.x / 100) * W;
      const cy = (it.y / 100) * H;
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate((it.rotate * Math.PI) / 180);
      ctx.scale(it.scale, it.scale);
      if (it.kind === "img" && it.src) {
        const img = await loadImg(it.src);
        if (img) {
          ctx.filter = activeFilter.css;
          ctx.shadowColor = "rgba(0,0,0,0.24)";
          ctx.shadowBlur = shadowAmt * 1.1;
          ctx.shadowOffsetY = Math.round(shadowAmt * 0.45);
          ctx.drawImage(img, -120, -120, 240, 240);
          ctx.filter = "none";
        }
      } else if (it.text) {
        ctx.font = '600 42px "LXGW WenKai", "Kaiti SC", serif';
        ctx.fillStyle = activeTheme.ink;
        ctx.textAlign = "center";
        ctx.fillText(it.text, 0, 14);
      }
      ctx.restore();
    }

    ctx.fillStyle = activeTheme.ink + "99";
    ctx.font = '500 24px "LXGW WenKai", "Kaiti SC", serif';
    ctx.textAlign = "left";
    ctx.fillText("黑卡 · 桌面手账墙", 72, H - 72);
    const qrSize = 86;
    const qrX = W - 166;
    const qrY = H - 158;
    const bgIsLight = isColorLight(activeTheme.bg, true);
    const palette = resolveAdaptiveQrPalette(ctx, qrX, qrY, qrSize, bgIsLight, {
      lightBgInk: bgIsLight ? activeTheme.ink : "#181B24",
      darkBgInk: !bgIsLight ? activeTheme.ink : "#F5F2EB",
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
        textColor: activeTheme.ink + "CC",
        label: "",
      });
    }
    return canvas;
  };

  const exportPng = async () => {
    const canvas = await renderCanvas();
    if (!canvas) return;
    const a = document.createElement("a");
    a.href = canvas.toDataURL("image/png");
    a.download = `${title || "黑卡手账"}.png`;
    a.click();
    showNotice("已保存手账图片");
  };

  const copyPng = async () => {
    const canvas = await renderCanvas();
    if (!canvas || typeof ClipboardItem === "undefined" || !navigator.clipboard?.write) {
      return showNotice("当前浏览器暂不支持复制图片，请直接保存");
    }
    try {
      const blob = await new Promise<Blob | null>((res) => canvas.toBlob(res, "image/png"));
      if (!blob) throw new Error("fail");
      await navigator.clipboard.write([new ClipboardItem({ "image/png": blob })]);
      showNotice("已复制高清手账图到剪贴板");
    } catch {
      showNotice("复制失败，请点「导出图片」保存");
    }
  };

  const ownedBoxes = ownedIds.map((id) => BLIND_BOX_BY_ID.get(id)).filter((x): x is NonNullable<typeof x> => Boolean(x));

  return (
    <SubPageShell
      title="桌面手账墙"
      accent="amber"
      right={
        <button type="button" className="ex-sub-pill-btn" onClick={() => void exportPng()}>
          <Download size={14} />
          <span>存图</span>
        </button>
      }
    >
      <SpringTile index={0}>
        <div className="sb-layout">
          <div className="sb-board-col">
            <div className="sb-top-tools">
              <input
                type="text"
                value={title}
                maxLength={20}
                onChange={(e) => setTitle(e.target.value)}
                className="sb-title-input"
                aria-label="手账标题"
              />
              <div className="sb-undo-group">
                <button type="button" onClick={undo} disabled={!past.length} aria-label="撤销"><Undo2 size={14} /></button>
                <button type="button" onClick={redo} disabled={!future.length} aria-label="重做"><Redo2 size={14} /></button>
                <button
                  type="button"
                  onClick={() => {
                    if (!items.length) return;
                    commitItems([]);
                    setSelectedUid(null);
                  }}
                  aria-label="清空"
                >
                  <Eraser size={14} />
                </button>
              </div>
            </div>

            <div
              ref={boardRef}
              className="sb-board"
              style={{
                backgroundColor: activeTheme.bg,
                backgroundImage: activeTheme.pattern,
                backgroundSize: activeTheme.id === "grid" || activeTheme.id === "linen" ? "24px 24px" : "22px 22px",
                color: activeTheme.ink,
              }}
              onPointerMove={onPointerMoveBoard}
              onPointerUp={onPointerUpBoard}
              onPointerDown={() => setSelectedUid(null)}
            >
              {snapX && <span className="sb-guide is-x" aria-hidden="true" />}
              {snapY && <span className="sb-guide is-y" aria-hidden="true" />}
              {items.map((it) => (
                <div
                  key={it.uid}
                  className={`sb-item${selectedUid === it.uid ? " is-selected" : ""}`}
                  style={{
                    left: `${it.x}%`,
                    top: `${it.y}%`,
                    transform: `translate(-50%, -50%) scale(${it.scale}) rotate(${it.rotate}deg)`,
                    filter: it.kind === "img"
                      ? `${activeFilter.css === "none" ? "" : activeFilter.css + " "}drop-shadow(0 ${Math.round(shadowAmt * 0.4)}px ${shadowAmt}px rgba(0,0,0,0.24))`
                      : "none",
                  }}
                  onPointerDown={(e) => onPointerDownItem(e, it)}
                >
                  {it.kind === "img" && it.src ? (
                    <SafeStickerImg src={it.src} alt={it.label} draggable={false} />
                  ) : (
                    <span className="sb-text-sticker" style={{ color: activeTheme.ink }}>{it.text}</span>
                  )}
                </div>
              ))}
            </div>

            {/* Clean 2-row studio dock (replaces awkward wrapping icon row!) */}
            {selectedItem && (
              <div className="sb-dock-panel">
                <div className="sb-dock-sliders">
                  <label>
                    <span>大小</span>
                    <input
                      type="range"
                      min="0.5"
                      max="2"
                      step="0.05"
                      value={selectedItem.scale}
                      onChange={(e) => updateSelected({ scale: Number(e.target.value) })}
                    />
                  </label>
                  <label>
                    <span>角度</span>
                    <input
                      type="range"
                      min="-45"
                      max="45"
                      step="1"
                      value={selectedItem.rotate}
                      onChange={(e) => updateSelected({ rotate: Number(e.target.value) })}
                    />
                  </label>
                </div>
                <div className="sb-dock-actions">
                  <button type="button" className="sb-dock-btn" onClick={bringForward}>
                    <Layers size={14} />
                    <span>置顶</span>
                  </button>
                  <button
                    type="button"
                    className="sb-dock-btn"
                    onClick={() => updateSelected({ rotate: Math.min(45, selectedItem.rotate + 15) })}
                  >
                    <RotateCw size={14} />
                    <span>转 15°</span>
                  </button>
                  <button
                    type="button"
                    className="sb-dock-btn is-danger"
                    onClick={() => {
                      commitItems(items.filter((i) => i.uid !== selectedUid));
                      setSelectedUid(null);
                    }}
                  >
                    <Trash2 size={14} />
                    <span>删除</span>
                  </button>
                </div>
              </div>
            )}

            <div className="sb-actions is-three">
              <button type="button" className="growth-btn-primary" disabled={saving} onClick={() => void saveToCloud()}>
                <Save size={15} />
                <span>{saving ? "保存中…" : "存进云端"}</span>
              </button>
              <button type="button" className="growth-btn-ghost" onClick={() => void exportPng()}>
                <Download size={15} />
                <span>导出图片</span>
              </button>
              <button type="button" className="growth-btn-ghost" onClick={() => void copyPng()}>
                <Copy size={15} />
                <span>复制图片</span>
              </button>
            </div>
          </div>

          <div className="sb-tray-col">
            <section className="ps-ctrl-block">
              <div className="ps-ctrl-label">底板材质</div>
              <div className="sb-theme-row">
                {SCRAPBOOK_THEMES.map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    className={`sb-theme-btn${themeId === t.id ? " is-active" : ""}`}
                    onClick={() => setThemeId(t.id)}
                  >
                    <i style={{ background: t.bg }} />
                    <span>{t.label}</span>
                  </button>
                ))}
              </div>
            </section>

            <section className="ps-ctrl-block">
              <div className="ps-ctrl-label">画面氛围与阴影</div>
              <div className="sb-filter-row">
                {FILTER_PRESETS.map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    className={`sb-filter-btn${filterMode === f.id ? " is-active" : ""}`}
                    onClick={() => setFilterMode(f.id)}
                  >
                    {f.label}
                  </button>
                ))}
              </div>
              <label className="sb-shadow-slider">
                <span>阴影立体感</span>
                <input
                  type="range"
                  min="0"
                  max="32"
                  step="2"
                  value={shadowAmt}
                  onChange={(e) => setShadowAmt(Number(e.target.value))}
                />
              </label>
            </section>

            <section className="ps-ctrl-block">
              <div className="ps-ctrl-label">贴一句手写字</div>
              <div className="sb-note-row">
                <input
                  type="text"
                  maxLength={24}
                  value={noteInput}
                  onChange={(e) => setNoteInput(e.target.value)}
                  placeholder="写下今天的一句心情"
                  className="ps-custom-input"
                />
                <button type="button" className="growth-btn-primary" onClick={addTextItem}>
                  <Type size={14} />
                  <span>贴上</span>
                </button>
              </div>
            </section>

            <section className="ps-ctrl-block">
              <div className="sb-tabs">
                {([
                  ["deco", "手账贴片"],
                  ["mood", "心情贴纸"],
                  ["badge", "成就印章"],
                  ["box", `我的盲盒(${ownedBoxes.length})`],
                ] as const).map(([k, label]) => (
                  <button key={k} type="button" className={trayTab === k ? "is-active" : ""} onClick={() => setTrayTab(k)}>
                    {label}
                  </button>
                ))}
              </div>

              <div className="sb-asset-grid">
                {trayTab === "deco" &&
                  [...DECO_STICKERS, ...DECO_STICKERS_V2, ...DIARY_DECO_STICKERS].map((s) => (
                    <button key={s.id} type="button" className="sb-asset-btn" onClick={() => addImageItem(s.image, s.label)}>
                      <SafeStickerImg src={s.image} alt={s.label} />
                      <span>{s.label}</span>
                    </button>
                  ))}
                {trayTab === "mood" &&
                  [...MOOD_STICKERS, ...MOOD_STICKERS_V2, ...WEATHER_STICKERS].map((s) => (
                    <button key={s.id} type="button" className="sb-asset-btn" onClick={() => addImageItem(s.image, s.label)}>
                      <SafeStickerImg src={s.image} alt={s.label} />
                      <span>{s.label}</span>
                    </button>
                  ))}
                {trayTab === "badge" &&
                  Object.entries(BADGE_ARTWORK_BY_KEY).map(([k, v]) => (
                    <button key={k} type="button" className="sb-asset-btn" onClick={() => addImageItem(v.src, v.tag)}>
                      <SafeStickerImg src={v.src} alt={v.tag} />
                      <span>{v.tag}</span>
                    </button>
                  ))}
                {trayTab === "box" &&
                  (ownedBoxes.length === 0 ? (
                    <p className="sb-empty">还没有已拆开的盲盒，先去扭蛋机摇一颗</p>
                  ) : (
                    ownedBoxes.map((b) => (
                      <button key={b.id} type="button" className="sb-asset-btn" onClick={() => addImageItem(b.image, b.name)}>
                        <SafeStickerImg src={b.image} alt={b.name} />
                        <span>{b.name}</span>
                      </button>
                    ))
                  ))}
              </div>
            </section>

            {savedPages.length > 0 && (
              <section className="ps-ctrl-block">
                <div className="ps-ctrl-head">
                  <span className="ps-ctrl-label">云端手账册</span>
                  <button
                    type="button"
                    className="ps-mini-shuffle"
                    onClick={() => {
                      setEditingId(null);
                      setTitle("新的手账桌面");
                      commitItems([]);
                    }}
                  >
                    <Plus size={12} />
                    <span>新建</span>
                  </button>
                </div>
                <div className="sb-saved-list">
                  {savedPages.map((pg) => (
                    <button
                      key={pg.id}
                      type="button"
                      className="sb-saved-row"
                      onClick={() => {
                        setEditingId(pg.id);
                        setTitle(pg.title);
                        setThemeId(pg.bg_theme || "linen");
                        setFilterMode(pg.payload?.filterMode || "none");
                        setShadowAmt(Number(pg.payload?.shadowAmt ?? 18));
                        setItems(Array.isArray(pg.payload?.items) ? pg.payload.items : []);
                      }}
                    >
                      <strong>{pg.title}</strong>
                      <small>{pg.updated_at.slice(0, 10)}</small>
                    </button>
                  ))}
                </div>
              </section>
            )}
          </div>
        </div>
      </SpringTile>
      <ExploreNotice message={notice} />
    </SubPageShell>
  );
}
