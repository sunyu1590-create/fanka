"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import {
  ArrowDown,
  ArrowLeft,
  ArrowUp,
  Camera,
  Copy,
  FlipHorizontal2,
  Grid2x2,
  Heart,
  Lock,
  Maximize2,
  Minimize2,
  Save,
  Sparkles,
  Trash2,
  Unlock,
  Users,
} from "lucide-react";
import { motion } from "motion/react";
import { cloudFetch } from "@/lib/cloud";
import {
  BLIND_BOX_BY_ID,
  FURNITURE_CATEGORIES,
  ROOM_FURNITURE,
  ROOM_PRESETS,
  ROOM_SKINS,
  computeRoomComfort,
  type FurnitureCategory,
} from "@/lib/arcade-catalog";
import { mapRotatedDelta, registerExploreBackHandler } from "./explore-nav";
import ExploreNotice from "./ExploreNotice";
import { CrossFadeImage, SmoothPanel } from "./MotionArcade";
import SafeStickerImg from "./SafeStickerImg";
import SubPageShell from "./SubPageShell";

type PlacedRoomItem = {
  uid: string;
  kind: "furn" | "box";
  id: string;
  x: number;
  y: number;
  scale: number;
  flipX?: boolean;
  locked?: boolean;
  z?: number;
};

type RoomPetInfo = {
  petId: string;
  name: string;
  image: string;
  stageLabel: string;
  outfit: string[];
};

type RoomNote = {
  id: string;
  author_name: string;
  content: string;
  sticker_id: string;
  created_at: string;
};

type VisitData = {
  code: string;
  nickname: string;
  ownedCount: number;
  hugs: number;
  roomLayout: PlacedRoomItem[];
  roomSkin: string;
  comfort: ReturnType<typeof computeRoomComfort>;
  pet: RoomPetInfo | null;
  notes: RoomNote[];
  isSelf: boolean;
};

const DEFAULT_ROOM: PlacedRoomItem[] = [
  { uid: "d-win", kind: "furn", id: "furn-window", x: 52, y: 29, scale: 1.15, z: 1 },
  { uid: "d-rug", kind: "furn", id: "furn-rug", x: 48, y: 78, scale: 1.42, z: 2 },
  { uid: "d-sofa", kind: "furn", id: "furn-sofa", x: 46, y: 63, scale: 1.12, z: 3 },
  { uid: "d-plant", kind: "furn", id: "furn-plant", x: 80, y: 64, scale: 0.96, z: 4 },
];

export default function BlindBoxRoomClient() {
  const [signedIn, setSignedIn] = useState(false);
  const [skinId, setSkinId] = useState("cream");
  const [bgFailed, setBgFailed] = useState<Record<string, boolean>>({});
  const [layout, setLayout] = useState<PlacedRoomItem[]>(DEFAULT_ROOM);
  const [ownedIds, setOwnedIds] = useState<string[]>([]);
  const [showcaseCode, setShowcaseCode] = useState<string | null>(null);
  const [hugs, setHugs] = useState(0);
  const [petInfo, setPetInfo] = useState<RoomPetInfo | null>(null);
  const [notes, setNotes] = useState<RoomNote[]>([]);
  const [selectedUid, setSelectedUid] = useState<string | null>(null);
  const [trayTab, setTrayTab] = useState<"all" | FurnitureCategory | "box">("all");
  const [trayCollapsed, setTrayCollapsed] = useState(false);
  const [snapGrid, setSnapGrid] = useState(false);
  const [gameMode, setGameMode] = useState(false);
  const [cssRotated, setCssRotated] = useState(false);
  const [photoMode, setPhotoMode] = useState(false);
  const [petPos, setPetPos] = useState({ x: 32, y: 74 });
  const [petBubble, setPetBubble] = useState("");
  const [visitCode, setVisitCode] = useState("");
  const [visitNoteInput, setVisitNoteInput] = useState("");
  const [visitData, setVisitData] = useState<VisitData | null>(null);
  const [visitPanelOpen, setVisitPanelOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState("");
  const stageRef = useRef<HTMLDivElement>(null);
  const dragRef = useRef<{ uid: string; sx: number; sy: number; ox: number; oy: number; moved: boolean } | null>(null);

  const showNotice = useCallback((msg: string) => {
    setNotice(msg);
    window.setTimeout(() => setNotice((c) => (c === msg ? "" : c)), 2600);
  }, []);

  useEffect(() => {
    void cloudFetch("/api/v1/arcade/room", { cache: "no-store" })
      .then((r) => r.json())
      .then((json) => {
        const d = json?.data;
        if (!d) return;
        setSignedIn(Boolean(d.signedIn));
        if (d.roomSkin) setSkinId(String(d.roomSkin));
        if (Array.isArray(d.roomLayout) && d.roomLayout.length) setLayout(d.roomLayout as PlacedRoomItem[]);
        if (Array.isArray(d.ownedIds)) setOwnedIds(d.ownedIds as string[]);
        if (d.showcaseCode) setShowcaseCode(String(d.showcaseCode));
        if (d.pet) setPetInfo(d.pet as RoomPetInfo);
        if (Array.isArray(d.notes)) setNotes(d.notes as RoomNote[]);
        setHugs(Number(d.showcaseHugs || 0));
      })
      .catch(() => {});
  }, []);

  // Gentle live pet stroll inside the room
  useEffect(() => {
    const activePet = visitData ? visitData.pet : petInfo;
    if (!activePet) return;
    const t = window.setInterval(() => {
      setPetPos({
        x: 20 + Math.random() * 58,
        y: 66 + Math.random() * 18,
      });
    }, 5200);
    return () => window.clearInterval(t);
  }, [visitData, petInfo]);

  // Intercept Android back / Esc when in landscape game mode
  useEffect(() => {
    if (!gameMode) return;
    return registerExploreBackHandler(() => {
      if (photoMode) {
        setPhotoMode(false);
        return true;
      }
      exitGameMode();
      return true;
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [gameMode, photoMode]);

  const enterGameMode = async () => {
    setGameMode(true);
    setPhotoMode(false);
    const isPortrait = typeof window !== "undefined" && window.innerHeight > window.innerWidth;
    setCssRotated(isPortrait);
    try {
      const docEl = document.documentElement;
      if (docEl.requestFullscreen) await docEl.requestFullscreen().catch(() => {});
      const ori = screen.orientation as unknown as { lock?: (m: string) => Promise<void> };
      if (ori?.lock) {
        await ori.lock("landscape");
        await new Promise((r) => window.setTimeout(r, 120));
      }
    } catch {
      /* fallback to CSS 90deg game stage */
    }
    if (typeof window !== "undefined") {
      setCssRotated(window.innerHeight > window.innerWidth);
    }
  };

  const exitGameMode = () => {
    setGameMode(false);
    setCssRotated(false);
    setPhotoMode(false);
    try {
      if (document.fullscreenElement) void document.exitFullscreen().catch(() => {});
      const ori = screen.orientation as unknown as { unlock?: () => void };
      ori?.unlock?.();
    } catch {
      /* ignore */
    }
  };

  useEffect(() => {
    if (!gameMode) return;
    const onResize = () => {
      setCssRotated(window.innerHeight > window.innerWidth);
    };
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, [gameMode]);

  const skin = ROOM_SKINS.find((s) => s.id === (visitData ? visitData.roomSkin : skinId)) || ROOM_SKINS[0];
  const activeItems = useMemo(
    () => (visitData ? visitData.roomLayout : layout).slice().sort((a, b) => (a.z ?? 0) - (b.z ?? 0)),
    [visitData, layout],
  );
  const comfort = useMemo(
    () => (visitData ? visitData.comfort : computeRoomComfort(layout)),
    [visitData, layout],
  );
  const activePet = visitData ? visitData.pet : petInfo;

  const resolveImage = (it: PlacedRoomItem) => {
    if (it.kind === "furn") return ROOM_FURNITURE.find((f) => f.id === it.id)?.image || "";
    return BLIND_BOX_BY_ID.get(it.id)?.image || "";
  };

  const resolveLabel = (it: PlacedRoomItem) => {
    if (it.kind === "furn") return ROOM_FURNITURE.find((f) => f.id === it.id)?.name || "家具";
    return BLIND_BOX_BY_ID.get(it.id)?.name || "盲盒";
  };

  const addItem = (kind: "furn" | "box", id: string) => {
    if (visitData) return;
    if (layout.length >= 60) return showNotice("小屋最多摆 60 件家具哦");
    const uid = `rm-${Date.now()}-${Math.floor(Math.random() * 999)}`;
    const maxZ = layout.reduce((m, i) => Math.max(m, i.z ?? 0), 0);
    setLayout((prev) => [
      ...prev,
      { uid, kind, id, x: 38 + Math.random() * 24, y: 50 + Math.random() * 24, scale: gameMode ? 0.78 : 0.92, z: maxZ + 1 },
    ]);
    setSelectedUid(uid);
  };

  const applyPreset = (presetId: string) => {
    if (visitData) return;
    const p = ROOM_PRESETS.find((r) => r.id === presetId);
    if (!p) return;
    setSkinId(p.skin);
    setLayout(p.items.map((it, idx) => ({ ...it, uid: `${presetId}-${idx}-${Date.now()}`, z: idx + 1 })));
    setSelectedUid(null);
    showNotice(`已套用「${p.label}」模板`);
  };

  // Bug-free pointer dragging bound directly on each item (supports real landscape & CSS 90° rotation)
  const onItemPointerDown = (e: React.PointerEvent<HTMLDivElement>, it: PlacedRoomItem) => {
    if (visitData || photoMode) return;
    e.stopPropagation();
    e.preventDefault();
    setSelectedUid(it.uid);
    if (it.locked) {
      showNotice("这件已锁定，先点右侧解锁再移动");
      return;
    }
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      /* ignore */
    }
    dragRef.current = { uid: it.uid, sx: e.clientX, sy: e.clientY, ox: it.x, oy: it.y, moved: false };
  };

  const onItemPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragRef.current || !stageRef.current || visitData) return;
    e.stopPropagation();
    e.preventDefault();
    const rect = stageRef.current.getBoundingClientRect();
    const { dxPct, dyPct } = mapRotatedDelta(e.clientX - dragRef.current.sx, e.clientY - dragRef.current.sy, rect, cssRotated);
    let nx = Math.min(94, Math.max(6, dragRef.current.ox + dxPct));
    let ny = Math.min(94, Math.max(10, dragRef.current.oy + dyPct));
    if (snapGrid) {
      nx = Math.round(nx / 4) * 4;
      ny = Math.round(ny / 4) * 4;
    }
    dragRef.current.moved = true;
    const uid = dragRef.current.uid;
    setLayout((prev) => prev.map((it) => (it.uid === uid ? { ...it, x: nx, y: ny } : it)));
  };

  const onItemPointerEnd = (e: React.PointerEvent<HTMLDivElement>) => {
    try {
      if (e.currentTarget.hasPointerCapture(e.pointerId)) e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {
      /* ignore */
    }
    dragRef.current = null;
  };

  const shiftLayer = (uid: string, dir: 1 | -1) => {
    setLayout((prev) => {
      const target = prev.find((i) => i.uid === uid);
      if (!target) return prev;
      return prev.map((i) => (i.uid === uid ? { ...i, z: (i.z ?? 0) + dir * 2 } : i));
    });
  };

  const saveRoom = async () => {
    if (!signedIn) return showNotice("登录后才能把小屋保存到云端哦");
    setSaving(true);
    try {
      const res = await cloudFetch("/api/v1/arcade/room", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "save_room", roomSkin: skinId, roomLayout: layout }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "保存失败");
      showNotice(json.data?.notice || "小屋已保存到云端");
    } catch (err) {
      showNotice(err instanceof Error ? err.message : "保存失败");
    } finally {
      setSaving(false);
    }
  };

  const visitFriend = async () => {
    const code = visitCode.trim().toUpperCase();
    if (!code) return showNotice("先输入好友的 6 位参观口令");
    const res = await cloudFetch(`/api/v1/arcade/room?code=${encodeURIComponent(code)}`, { cache: "no-store" });
    const json = await res.json();
    if (!res.ok) return showNotice(json.error || "没找到这个小屋");
    setVisitData(json.data.visit as VisitData);
    setVisitPanelOpen(false);
  };

  const sendHug = async () => {
    if (!visitData) return;
    if (!signedIn) return showNotice("登录后就能给朋友贴抱抱啦");
    const res = await cloudFetch("/api/v1/arcade/room", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "hug", code: visitData.code }),
    });
    const json = await res.json();
    if (!res.ok) return showNotice(json.error || "贴抱抱失败");
    setVisitData((prev) => (prev ? { ...prev, hugs: Number(json.data.hugs || prev.hugs + 1) } : null));
    showNotice(json.data?.notice || "已贴上暖心抱抱！");
  };

  const leaveVisitNote = async () => {
    if (!visitData || !signedIn) return showNotice("登录后才能贴便利贴");
    const content = visitNoteInput.trim();
    if (content.length < 2) return showNotice("写一句简短的留言吧");
    const res = await cloudFetch("/api/v1/arcade/room", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "leave_note", code: visitData.code, content }),
    });
    const json = await res.json();
    if (!res.ok) return showNotice(json.error || "留言失败");
    setVisitNoteInput("");
    if (json.data?.note) {
      setVisitData((prev) => (prev ? { ...prev, notes: [json.data.note as RoomNote, ...prev.notes] } : null));
    }
    showNotice(json.data?.notice || "便利贴已贴好");
  };

  const selectedItem = layout.find((i) => i.uid === selectedUid) || null;
  const ownedBoxes = ownedIds.map((id) => BLIND_BOX_BY_ID.get(id)).filter((x): x is NonNullable<typeof x> => Boolean(x));
  const trayFurniture = useMemo(
    () => (trayTab === "all" ? ROOM_FURNITURE : trayTab === "box" ? [] : ROOM_FURNITURE.filter((f) => f.category === trayTab)),
    [trayTab],
  );

  const stageEl = (
    <div
      ref={stageRef}
      className={`room-stage${gameMode ? " is-game" : ""}${snapGrid ? " is-grid" : ""}`}
      style={{ background: skin.wall, color: skin.ink }}
      onPointerDown={() => setSelectedUid(null)}
    >
      {skin.bgImage && !bgFailed[skin.id] && (
        <CrossFadeImage
          src={skin.bgImage}
          alt=""
          ariaHidden
          className="room-bg-xfade"
          imgClassName="room-bg-img"
          onError={() => setBgFailed((prev) => ({ ...prev, [skin.id]: true }))}
        />
      )}

      {!photoMode && (
        <div className="room-hud-top">
          <span className="room-comfort-pill">
            <Sparkles size={12} />
            <span>舒适 {comfort.score}</span>
          </span>
          <span className="room-hug-badge is-inline">
            <Heart size={12} />
            <span>{visitData ? visitData.hugs : hugs}</span>
          </span>
        </div>
      )}

      {activeItems.map((it) => {
        const img = resolveImage(it);
        if (!img) return null;
        const isSel = selectedUid === it.uid && !visitData && !photoMode;
        return (
          <div
            key={it.uid}
            className={`room-item-pos${isSel ? " is-selected" : ""}${it.locked ? " is-locked" : ""}${gameMode ? " is-mini" : ""}`}
            style={{ left: `${it.x}%`, top: `${it.y}%`, zIndex: 10 + (it.z ?? 0) }}
            onPointerDown={(e) => onItemPointerDown(e, it)}
            onPointerMove={onItemPointerMove}
            onPointerUp={onItemPointerEnd}
            onPointerCancel={onItemPointerEnd}
          >
            <motion.div
              className="room-item-visual"
              initial={{ scale: it.scale * 0.72, opacity: 0 }}
              animate={{ scale: it.scale, scaleX: it.flipX ? -it.scale : it.scale, opacity: 1 }}
              transition={{ type: "spring", stiffness: 360, damping: 22 }}
            >
              <SafeStickerImg src={img} alt={resolveLabel(it)} draggable={false} />
            </motion.div>
            {it.locked && isSel && <Lock size={11} className="room-item-lock-dot" />}
          </div>
        );
      })}

      {/* Living pet strolling inside the decorated room */}
      {activePet && (
        <motion.button
          type="button"
          className="room-live-pet"
          animate={{ left: `${petPos.x}%`, top: `${petPos.y}%` }}
          transition={{ duration: 2.2, ease: "easeInOut" }}
          onClick={(e) => {
            e.stopPropagation();
            const lines = ["这里好舒服呀～", "新摆的家具我超喜欢！", "蹭蹭你的手心～", "要不要陪我出去旅行？"];
            setPetBubble(lines[Math.floor(Math.random() * lines.length)]);
            window.setTimeout(() => setPetBubble(""), 2600);
          }}
        >
          {petBubble && <span className="room-pet-bubble">{petBubble}</span>}
          <SafeStickerImg src={activePet.image} alt={activePet.name} className={gameMode ? "is-mini" : ""} />
        </motion.button>
      )}
    </div>
  );

  // Fullscreen Landscape Game Mode UI
  if (gameMode) {
    return (
      <div className={`room-game-shell${cssRotated ? " is-css-rotated" : ""}`}>
        {stageEl}

        {!photoMode ? (
          <>
            <div className="rg-left-rail">
              <button type="button" className="rg-icon-btn" onClick={exitGameMode} aria-label="退出横屏">
                <ArrowLeft size={17} />
              </button>
              <button type="button" className={`rg-icon-btn${snapGrid ? " is-active" : ""}`} onClick={() => setSnapGrid((v) => !v)} aria-label="网格吸附">
                <Grid2x2 size={16} />
              </button>
              <button type="button" className="rg-icon-btn" onClick={() => setSkinId(ROOM_SKINS[(ROOM_SKINS.findIndex((s) => s.id === skinId) + 1) % ROOM_SKINS.length].id)} aria-label="切换墙纸">
                <Sparkles size={16} />
              </button>
              <button type="button" className="rg-icon-btn" onClick={() => setPhotoMode(true)} aria-label="拍照纯享">
                <Camera size={16} />
              </button>
              {!visitData && (
                <button type="button" className="rg-icon-btn is-gold" disabled={saving} onClick={() => void saveRoom()} aria-label="保存小屋">
                  <Save size={16} />
                </button>
              )}
            </div>

            {!visitData && selectedItem && (
              <div className="rg-right-inspector">
                <input
                  type="range"
                  min="0.4"
                  max="1.75"
                  step="0.05"
                  value={selectedItem.scale}
                  onChange={(e) => {
                    const v = Number(e.target.value);
                    setLayout((prev) => prev.map((it) => (it.uid === selectedUid ? { ...it, scale: v } : it)));
                  }}
                />
                <button type="button" onClick={() => setLayout((prev) => prev.map((it) => (it.uid === selectedUid ? { ...it, flipX: !it.flipX } : it)))} aria-label="翻转"><FlipHorizontal2 size={15} /></button>
                <button type="button" onClick={() => shiftLayer(selectedItem.uid, 1)} aria-label="上移图层"><ArrowUp size={15} /></button>
                <button type="button" onClick={() => shiftLayer(selectedItem.uid, -1)} aria-label="下移图层"><ArrowDown size={15} /></button>
                <button type="button" onClick={() => setLayout((prev) => prev.map((it) => (it.uid === selectedUid ? { ...it, locked: !it.locked } : it)))} aria-label="锁定">
                  {selectedItem.locked ? <Unlock size={15} /> : <Lock size={15} />}
                </button>
                <button type="button" className="is-danger" onClick={() => { setLayout((prev) => prev.filter((it) => it.uid !== selectedUid)); setSelectedUid(null); }} aria-label="收起"><Trash2 size={15} /></button>
              </div>
            )}

            {!visitData && (
              <div className={`rg-bottom-dock${trayCollapsed ? " is-collapsed" : ""}`}>
                <div className="rg-cat-row">
                  <button type="button" className="rg-collapse-btn" onClick={() => setTrayCollapsed((v) => !v)}>
                    {trayCollapsed ? "展开家具" : "收起"}
                  </button>
                  {FURNITURE_CATEGORIES.map((c) => (
                    <button key={c.id} type="button" className={trayTab === c.id ? "is-active" : ""} onClick={() => { setTrayTab(c.id); setTrayCollapsed(false); }}>
                      {c.label}
                    </button>
                  ))}
                  <button type="button" className={trayTab === "box" ? "is-active" : ""} onClick={() => { setTrayTab("box"); setTrayCollapsed(false); }}>
                    盲盒({ownedBoxes.length})
                  </button>
                </div>
                {!trayCollapsed && (
                  <div className="rg-item-strip">
                    {trayTab === "box"
                      ? ownedBoxes.map((b) => (
                          <button key={b.id} type="button" className="rg-strip-card" onClick={() => addItem("box", b.id)}>
                            <SafeStickerImg src={b.image} alt={b.name} />
                            <span>{b.name}</span>
                          </button>
                        ))
                      : trayFurniture.map((f) => (
                          <button key={f.id} type="button" className="rg-strip-card" onClick={() => addItem("furn", f.id)}>
                            <SafeStickerImg src={f.image} alt={f.name} />
                            <span>{f.name}</span>
                          </button>
                        ))}
                  </div>
                )}
              </div>
            )}
          </>
        ) : (
          <button type="button" className="rg-photo-exit" onClick={() => setPhotoMode(false)}>
            <Minimize2 size={14} />
            <span>退出拍照</span>
          </button>
        )}
        <ExploreNotice message={notice} />
      </div>
    );
  }

  // Portrait & Desktop Standard Layout (Sticky Stage + Compact Tabbed Drawer)
  return (
    <SubPageShell
      title={visitData ? `${visitData.nickname} 的小屋` : "我的盲盒小屋"}
      accent="amber"
      right={
        <div className="room-top-btns">
          <button type="button" className="ex-sub-pill-btn" onClick={() => void enterGameMode()}>
            <Maximize2 size={13} />
            <span>横屏游玩</span>
          </button>
          {visitData ? (
            <button type="button" className="ex-sub-pill-btn" onClick={() => setVisitData(null)}>返回我家</button>
          ) : (
            <button type="button" className="ex-sub-pill-btn" disabled={saving} onClick={() => void saveRoom()}>
              <Save size={13} />
              <span>{saving ? "保存中" : "保存"}</span>
            </button>
          )}
        </div>
      }
    >
      <div className="room-desktop-split">
        <div className="room-sticky-col">
          {stageEl}

          {/* Inline floating controls right below stage — zero scrolling to tweak */}
          {!visitData && selectedItem && (
            <div className="room-inline-bar">
              <label>
                <span>缩放</span>
                <input
                  type="range"
                  min="0.4"
                  max="1.75"
                  step="0.05"
                  value={selectedItem.scale}
                  onChange={(e) => {
                    const v = Number(e.target.value);
                    setLayout((prev) => prev.map((it) => (it.uid === selectedUid ? { ...it, scale: v } : it)));
                  }}
                />
              </label>
              <div className="room-inline-btns">
                <button type="button" onClick={() => setLayout((prev) => prev.map((it) => (it.uid === selectedUid ? { ...it, flipX: !it.flipX } : it)))} title="翻转"><FlipHorizontal2 size={14} /></button>
                <button type="button" onClick={() => shiftLayer(selectedItem.uid, 1)} title="置前"><ArrowUp size={14} /></button>
                <button type="button" onClick={() => shiftLayer(selectedItem.uid, -1)} title="置后"><ArrowDown size={14} /></button>
                <button type="button" onClick={() => setLayout((prev) => prev.map((it) => (it.uid === selectedUid ? { ...it, locked: !it.locked } : it)))} title="锁定">{selectedItem.locked ? <Unlock size={14} /> : <Lock size={14} />}</button>
                <button type="button" className="is-danger" onClick={() => { setLayout((prev) => prev.filter((it) => it.uid !== selectedUid)); setSelectedUid(null); }} title="收起"><Trash2 size={14} /></button>
              </div>
            </div>
          )}

          {comfort.tags.length > 0 && (
            <div className="room-buff-strip">
              <span>宠物加成：</span>
              {comfort.tags.map((tag) => <em key={tag}>{tag}</em>)}
              {!visitData && <Link href="/explore/pet">去照顾萌宠 →</Link>}
            </div>
          )}
        </div>

        <div className="room-controls-col">
          {visitData && !visitData.isSelf && (
            <section className="ps-ctrl-block">
              <div className="room-visit-bar" style={{ marginBottom: 8 }}>
                <span>已集 {visitData.ownedCount} 款 · 舒适度 {visitData.comfort.score}</span>
                <button type="button" className="growth-btn-primary" onClick={() => void sendHug()}>
                  <Heart size={14} />
                  <span>贴抱抱</span>
                </button>
              </div>
              <div className="sb-note-row">
                <input
                  type="text"
                  maxLength={48}
                  value={visitNoteInput}
                  onChange={(e) => setVisitNoteInput(e.target.value)}
                  placeholder="给朋友小屋留一张便利贴"
                  className="ps-custom-input"
                />
                <button type="button" className="growth-btn-ghost" onClick={() => void leaveVisitNote()}>贴上</button>
              </div>
            </section>
          )}

          {!visitData && (
            <>
              <section className="ps-ctrl-block">
                <div className="ps-ctrl-head">
                  <span className="ps-ctrl-label">墙面与模板（{ROOM_FURNITURE.length} 件家具）</span>
                  <button type="button" className={`ps-mini-shuffle${snapGrid ? " is-active" : ""}`} onClick={() => setSnapGrid((v) => !v)}>
                    <Grid2x2 size={12} />
                    <span>{snapGrid ? "吸附开" : "自由摆"}</span>
                  </button>
                </div>
                <div className="room-skin-preset-row">
                  {ROOM_SKINS.map((s) => (
                    <button key={s.id} type="button" className={`sb-theme-btn${skinId === s.id ? " is-active" : ""}`} onClick={() => setSkinId(s.id)}>
                      <i style={{ background: s.wall }} />
                      <span>{s.label}</span>
                    </button>
                  ))}
                </div>
                <div className="room-preset-row">
                  {ROOM_PRESETS.map((pr) => (
                    <button key={pr.id} type="button" className="room-preset-chip" onClick={() => applyPreset(pr.id)}>
                      套用{pr.label}
                    </button>
                  ))}
                </div>
              </section>

              <section className="ps-ctrl-block">
                <div className="room-cat-scroll">
                  {FURNITURE_CATEGORIES.map((c) => (
                    <button key={c.id} type="button" className={trayTab === c.id ? "is-active" : ""} onClick={() => setTrayTab(c.id)}>
                      {c.label}
                    </button>
                  ))}
                  <button type="button" className={trayTab === "box" ? "is-active" : ""} onClick={() => setTrayTab("box")}>
                    盲盒({ownedBoxes.length})
                  </button>
                </div>
                <SmoothPanel panelKey={trayTab} distance={5}>
                <div className="sb-asset-grid is-compact-room">
                  {trayTab === "box"
                    ? ownedBoxes.length === 0
                      ? <p className="sb-empty">还没有拆开的盲盒，去扭蛋机摇一颗就能摆进来</p>
                      : ownedBoxes.map((b) => (
                          <button key={b.id} type="button" className="sb-asset-btn" onClick={() => addItem("box", b.id)}>
                            <SafeStickerImg src={b.image} alt={b.name} />
                            <span>{b.name}</span>
                          </button>
                        ))
                    : trayFurniture.map((f) => (
                        <button key={f.id} type="button" className="sb-asset-btn" onClick={() => addItem("furn", f.id)}>
                          <SafeStickerImg src={f.image} alt={f.name} />
                          <span>{f.name}</span>
                        </button>
                      ))}
                </div>
                </SmoothPanel>
              </section>

              <section className="ps-ctrl-block">
                <button type="button" className="ps-ctrl-head room-accordion-btn" onClick={() => setVisitPanelOpen((v) => !v)}>
                  <span className="ps-ctrl-label">
                    <Users size={13} style={{ display: "inline", verticalAlign: "-2px", marginRight: 5 }} />
                    串门参观 & 便利贴（{notes.length}）
                  </span>
                  <small>{visitPanelOpen ? "收起" : "展开"}</small>
                </button>
                {visitPanelOpen && (
                  <div style={{ display: "flex", flexDirection: "column", gap: 8, marginTop: 8 }}>
                    {showcaseCode && (
                      <div className="room-code-row">
                        <span>我的口令：<strong>{showcaseCode}</strong></span>
                        <button
                          type="button"
                          className="ps-mini-shuffle"
                          onClick={() => {
                            void navigator.clipboard?.writeText(showcaseCode);
                            showNotice("已复制小屋参观口令");
                          }}
                        >
                          <Copy size={12} />
                          <span>复制</span>
                        </button>
                      </div>
                    )}
                    <div className="sb-note-row">
                      <input
                        type="text"
                        maxLength={6}
                        value={visitCode}
                        onChange={(e) => setVisitCode(e.target.value.toUpperCase())}
                        placeholder="输入朋友的 6 位口令"
                        className="ps-custom-input"
                      />
                      <button type="button" className="growth-btn-primary" onClick={() => void visitFriend()}>串门</button>
                    </div>
                    {notes.length > 0 && (
                      <div className="room-notes-list">
                        {notes.slice(0, 6).map((n) => (
                          <div key={n.id} className="room-note-chip">
                            <strong>{n.author_name}</strong>
                            <span>{n.content}</span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </section>
            </>
          )}
        </div>
      </div>

      <ExploreNotice message={notice} />
    </SubPageShell>
  );
}
