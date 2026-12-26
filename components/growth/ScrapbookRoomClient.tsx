"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Download, Layers, Plus, RotateCw, Save, Trash2, Type } from "lucide-react";
import { cloudFetch } from "@/lib/cloud";
import { BADGE_ARTWORK_BY_KEY } from "@/lib/badge-assets";
import {
  BLIND_BOX_BY_ID,
  DECO_STICKERS,
  MOOD_STICKERS,
  SCRAPBOOK_THEMES,
} from "@/lib/arcade-catalog";
import AnimatedNotice from "../AnimatedNotice";
import { SpringTile } from "./MotionArcade";
import SubPageShell from "./SubPageShell";

type PlacedItem = {
  uid: string;
  kind: "img" | "text";
  src?: string;
  text?: string;
  label: string;
  x: number; // percentage 0..100
  y: number; // percentage 0..100
  scale: number; // 0.5..2.2
  rotate: number; // -45..45
};

type SavedPage = {
  id: string;
  title: string;
  bg_theme: string;
  payload: { items?: PlacedItem[] };
  updated_at: string;
};

export default function ScrapbookRoomClient() {
  const [signedIn, setSignedIn] = useState(false);
  const [ownedIds, setOwnedIds] = useState<string[]>([]);
  const [themeId, setThemeId] = useState("linen");
  const [title, setTitle] = useState("今天的手账桌面");
  const [items, setItems] = useState<PlacedItem[]>([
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
  ]);
  const [selectedUid, setSelectedUid] = useState<string | null>("init-1");
  const [trayTab, setTrayTab] = useState<"box" | "badge" | "mood" | "deco">("deco");
  const [noteInput, setNoteInput] = useState("");
  const [savedPages, setSavedPages] = useState<SavedPage[]>([]);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState("");
  const boardRef = useRef<HTMLDivElement>(null);
  const dragRef = useRef<{ uid: string; startX: number; startY: number; origX: number; origY: number } | null>(null);

  const showNotice = useCallback((msg: string) => {
    setNotice(msg);
    window.setTimeout(() => setNotice((c) => (c === msg ? "" : c)), 2500);
  }, []);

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
  const selectedItem = items.find((i) => i.uid === selectedUid) || null;

  const addImageItem = (src: string, label: string) => {
    const uid = `it-${Date.now()}-${Math.floor(Math.random() * 999)}`;
    const x = 30 + Math.random() * 40;
    const y = 26 + Math.random() * 42;
    const next: PlacedItem = { uid, kind: "img", src, label, x, y, scale: 1, rotate: Math.round((Math.random() - 0.5) * 18) };
    setItems((prev) => [...prev, next]);
    setSelectedUid(uid);
  };

  const addTextItem = () => {
    const txt = noteInput.trim().slice(0, 24);
    if (!txt) return showNotice("先写一句话再贴上去");
    const uid = `tx-${Date.now()}`;
    setItems((prev) => [...prev, { uid, kind: "text", text: txt, label: txt, x: 50, y: 65, scale: 1, rotate: 0 }]);
    setSelectedUid(uid);
    setNoteInput("");
  };

  const onPointerDownItem = (e: React.PointerEvent, item: PlacedItem) => {
    e.stopPropagation();
    setSelectedUid(item.uid);
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    dragRef.current = { uid: item.uid, startX: e.clientX, startY: e.clientY, origX: item.x, origY: item.y };
  };

  const onPointerMoveBoard = (e: React.PointerEvent) => {
    if (!dragRef.current || !boardRef.current) return;
    const rect = boardRef.current.getBoundingClientRect();
    const dx = ((e.clientX - dragRef.current.startX) / rect.width) * 100;
    const dy = ((e.clientY - dragRef.current.startY) / rect.height) * 100;
    const uid = dragRef.current.uid;
    const nx = Math.min(92, Math.max(8, dragRef.current.origX + dx));
    const ny = Math.min(92, Math.max(8, dragRef.current.origY + dy));
    setItems((prev) => prev.map((it) => (it.uid === uid ? { ...it, x: nx, y: ny } : it)));
  };

  const onPointerUpBoard = () => {
    dragRef.current = null;
  };

  const updateSelected = (patch: Partial<PlacedItem>) => {
    if (!selectedUid) return;
    setItems((prev) => prev.map((it) => (it.uid === selectedUid ? { ...it, ...patch } : it)));
  };

  const bringForward = () => {
    if (!selectedUid) return;
    setItems((prev) => {
      const target = prev.find((i) => i.uid === selectedUid);
      if (!target) return prev;
      return [...prev.filter((i) => i.uid !== selectedUid), target];
    });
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
          payload: { items },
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

  const exportPng = async () => {
    const W = 1080;
    const H = 1440;
    const canvas = document.createElement("canvas");
    canvas.width = W;
    canvas.height = H;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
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
          ctx.shadowColor = "rgba(0,0,0,0.22)";
          ctx.shadowBlur = 22;
          ctx.shadowOffsetY = 10;
          ctx.drawImage(img, -120, -120, 240, 240);
        }
      } else if (it.text) {
        ctx.font = '600 42px "LXGW WenKai", "Kaiti SC", serif';
        ctx.fillStyle = activeTheme.ink;
        ctx.textAlign = "center";
        ctx.fillText(it.text, 0, 14);
      }
      ctx.restore();
    }

    ctx.fillStyle = activeTheme.ink + "80";
    ctx.font = '400 24px "LXGW WenKai", "Kaiti SC", serif';
    ctx.textAlign = "center";
    ctx.fillText("黑卡 · 桌面手账墙", W / 2, H - 54);

    const a = document.createElement("a");
    a.href = canvas.toDataURL("image/png");
    a.download = `${title || "黑卡手账"}.png`;
    a.click();
    showNotice("已保存 3:4 手账图片");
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
            <input
              type="text"
              value={title}
              maxLength={20}
              onChange={(e) => setTitle(e.target.value)}
              className="sb-title-input"
              aria-label="手账标题"
            />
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
              {items.map((it) => (
                <div
                  key={it.uid}
                  className={`sb-item${selectedUid === it.uid ? " is-selected" : ""}`}
                  style={{
                    left: `${it.x}%`,
                    top: `${it.y}%`,
                    transform: `translate(-50%, -50%) scale(${it.scale}) rotate(${it.rotate}deg)`,
                  }}
                  onPointerDown={(e) => onPointerDownItem(e, it)}
                >
                  {it.kind === "img" && it.src ? (
                    <img src={it.src} alt={it.label} draggable={false} />
                  ) : (
                    <span className="sb-text-sticker" style={{ color: activeTheme.ink }}>{it.text}</span>
                  )}
                </div>
              ))}
            </div>

            {selectedItem && (
              <div className="sb-item-bar">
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
                <button type="button" onClick={bringForward} aria-label="置顶"><Layers size={15} /></button>
                <button type="button" onClick={() => updateSelected({ rotate: selectedItem.rotate + 15 })} aria-label="旋转"><RotateCw size={15} /></button>
                <button
                  type="button"
                  onClick={() => {
                    setItems((prev) => prev.filter((i) => i.uid !== selectedUid));
                    setSelectedUid(null);
                  }}
                  aria-label="删除"
                >
                  <Trash2 size={15} />
                </button>
              </div>
            )}

            <div className="sb-actions">
              <button type="button" className="growth-btn-primary" disabled={saving} onClick={() => void saveToCloud()}>
                <Save size={15} />
                <span>{saving ? "保存中…" : "存进云端作品册"}</span>
              </button>
              <button type="button" className="growth-btn-ghost" onClick={() => void exportPng()}>
                <Download size={15} />
                <span>导出 3:4 图片</span>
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
                  DECO_STICKERS.map((s) => (
                    <button key={s.id} type="button" className="sb-asset-btn" onClick={() => addImageItem(s.image, s.label)}>
                      <img src={s.image} alt={s.label} loading="lazy" />
                      <span>{s.label}</span>
                    </button>
                  ))}
                {trayTab === "mood" &&
                  MOOD_STICKERS.map((s) => (
                    <button key={s.id} type="button" className="sb-asset-btn" onClick={() => addImageItem(s.image, s.label)}>
                      <img src={s.image} alt={s.label} loading="lazy" />
                      <span>{s.label}</span>
                    </button>
                  ))}
                {trayTab === "badge" &&
                  Object.entries(BADGE_ARTWORK_BY_KEY).map(([k, v]) => (
                    <button key={k} type="button" className="sb-asset-btn" onClick={() => addImageItem(v.src, v.tag)}>
                      <img src={v.src} alt={v.tag} loading="lazy" />
                      <span>{v.tag}</span>
                    </button>
                  ))}
                {trayTab === "box" &&
                  (ownedBoxes.length === 0 ? (
                    <p className="sb-empty">还没有已拆开的盲盒，先去扭蛋机摇一颗</p>
                  ) : (
                    ownedBoxes.map((b) => (
                      <button key={b.id} type="button" className="sb-asset-btn" onClick={() => addImageItem(b.image, b.name)}>
                        <img src={b.image} alt={b.name} loading="lazy" />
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
                      setItems([]);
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
      <AnimatedNotice message={notice} />
    </SubPageShell>
  );
}
