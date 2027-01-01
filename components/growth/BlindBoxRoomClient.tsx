"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import {
  ArrowDown,
  ArrowDownToLine,
  ArrowLeft,
  ArrowUp,
  ArrowUpToLine,
  Camera,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Copy,
  CopyPlus,
  FlipHorizontal2,
  Grid2x2,
  Heart,
  Layers,
  Lock,
  Maximize2,
  Minimize2,
  Minus,
  MoreHorizontal,
  Palette,
  Pencil,
  Plus,
  Redo2,
  Save,
  Settings2,
  Sparkles,
  SunMedium,
  Trash2,
  Undo2,
  Unlock,
  Users,
  X,
} from "lucide-react";
import { cloudFetch } from "@/lib/cloud";
import {
  BLIND_BOX_BY_ID,
  FURNITURE_CATEGORIES,
  ROOM_FURNITURE,
  ROOM_PRESETS,
  ROOM_SKINS,
  computeRoomComfort,
  getRoomItemBaseWidthPct,
  type FurnitureCategory,
  type RoomFurnitureItem,
} from "@/lib/arcade-catalog";
import { buildChildHref, registerBackLayer } from "@/lib/nav-token";
import { mapRotatedDelta } from "./explore-nav";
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

type PetPos = { x: number; y: number };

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
  petPos: PetPos | null;
  roomSkin: string;
  comfort: ReturnType<typeof computeRoomComfort>;
  pet: RoomPetInfo | null;
  notes: RoomNote[];
  isSelf: boolean;
};

const ICON_SW = 1.75;

const DEFAULT_ROOM: PlacedRoomItem[] = [
  { uid: "d-win", kind: "furn", id: "furn-window", x: 52, y: 34, scale: 1.05, z: 0 },
  { uid: "d-rug", kind: "furn", id: "furn-rug", x: 48, y: 84, scale: 1.04, z: 0 },
  { uid: "d-sofa", kind: "furn", id: "furn-sofa", x: 46, y: 72, scale: 1.06, z: 0 },
  { uid: "d-table", kind: "furn", id: "furn-tea-table", x: 49, y: 84, scale: 0.92, z: 0 },
  { uid: "d-plant", kind: "furn", id: "furn-plant", x: 80, y: 72, scale: 1.0, z: 0 },
];

const DEFAULT_PET_POS: PetPos = { x: 28, y: 83 };

const FURN_MAP = new Map<string, RoomFurnitureItem>(ROOM_FURNITURE.map((f) => [f.id, f]));

function clamp(v: number, min: number, max: number) {
  return Math.min(max, Math.max(min, v));
}

function getPointerDist(a: { x: number; y: number }, b: { x: number; y: number }) {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

type RoomSlotSave = {
  name: string;
  skinId: string;
  layout: PlacedRoomItem[];
  savedAt: string;
};

type AmbientMode = "auto" | "morning" | "noon" | "sunset" | "night";

const ROOM_SLOTS_KEY = "heika_room_slots_v1";
const AMBIENT_KEY = "heika_room_ambient_v1";
const AMBIENT_OPTIONS: Array<{ id: AmbientMode; label: string }> = [
  { id: "auto", label: "自动" },
  { id: "morning", label: "晨曦" },
  { id: "noon", label: "正午" },
  { id: "sunset", label: "晚霞" },
  { id: "night", label: "暖夜" },
];

const SKIN_LIGHTING: Record<string, { sx: number; sy: number; ao: number; glowBase: number }> = {
  cream: { sx: 6, sy: 3, ao: 0.36, glowBase: 0 },
  mint: { sx: 5, sy: 2, ao: 0.34, glowBase: 0 },
  peach: { sx: -6, sy: 3, ao: 0.35, glowBase: 0.14 },
  night: { sx: 0, sy: 2, ao: 0.56, glowBase: 0.88 },
};

function resolveEffectiveAmbient(mode: AmbientMode, skinId: string): Exclude<AmbientMode, "auto"> {
  if (mode !== "auto") return mode;
  if (skinId === "night") return "night";
  if (skinId === "peach") return "sunset";
  const h = new Date().getHours();
  if (h >= 6 && h < 10) return "morning";
  if (h >= 10 && h < 16) return "noon";
  if (h >= 16 && h < 20) return "sunset";
  return "night";
}

function getRoomItemGroup(it: PlacedRoomItem): "rug" | "wall" | "ground" {
  const meta = it.kind === "furn" ? FURN_MAP.get(it.id) : null;
  if (meta?.isRug) return "rug";
  if (meta?.slot === "wall") return "wall";
  return "ground";
}

function isLightEmitter(it: PlacedRoomItem): boolean {
  if (it.kind !== "furn") return false;
  const meta = FURN_MAP.get(it.id);
  if (!meta) return false;
  return meta.category === "light" || /lamp|candle|fairy/i.test(it.id);
}

function sortByLayerOrder(list: PlacedRoomItem[]): PlacedRoomItem[] {
  return [...list].sort((a, b) => (a.z ?? 0) - (b.z ?? 0) || a.y - b.y);
}

const COMFORT_TIERS = [
  { min: 0, label: "初建小窝", next: 40 },
  { min: 40, label: "温馨一角", next: 90 },
  { min: 90, label: "雅致客厅", next: 160 },
  { min: 160, label: "藏家展厅", next: 240 },
  { min: 240, label: "灵感庄园", next: 240 },
];

const PET_ZONE_LINES: Record<"nap" | "cuddle" | "play", string[]> = {
  nap: ["软乎乎的，就在这里打盹啦～", "呼噜呼噜，好暖和呀…", "小窝真舒服，睡一小会儿～"],
  cuddle: ["蹭一蹭～这里超治愈！", "窝在这里陪你发呆～", "软软的，心情变超好！"],
  play: ["嘿咻！发现好玩的地方啦！", "晃呀晃～再来陪我玩呀！", "蹦蹦跳跳，开心满格！"],
};

export default function BlindBoxRoomClient() {
  const [signedIn, setSignedIn] = useState(false);
  const [skinId, setSkinId] = useState("cream");
  const [bgFailed, setBgFailed] = useState<Record<string, boolean>>({});
  const [layout, setLayout] = useState<PlacedRoomItem[]>(DEFAULT_ROOM);
  const [history, setHistory] = useState<PlacedRoomItem[][]>([]);
  const [future, setFuture] = useState<PlacedRoomItem[][]>([]);
  const [ownedIds, setOwnedIds] = useState<string[]>([]);
  const [showcaseCode, setShowcaseCode] = useState<string | null>(null);
  const [hugs, setHugs] = useState(0);
  const [petInfo, setPetInfo] = useState<RoomPetInfo | null>(null);
  const [notes, setNotes] = useState<RoomNote[]>([]);
  const [selectedUid, setSelectedUid] = useState<string | null>(null);
  const [itemMenuOpen, setItemMenuOpen] = useState(false);
  const [moreMenuOpen, setMoreMenuOpen] = useState(false);
  const [ambientMode, setAmbientMode] = useState<AmbientMode>("auto");
  const [snapGuides, setSnapGuides] = useState<{ v: number | null; h: number | null }>({ v: null, h: null });
  const [roomSlots, setRoomSlots] = useState<Array<RoomSlotSave | null>>([null, null, null, null]);
  const [editMode, setEditMode] = useState(false);
  const [trayTab, setTrayTab] = useState<"all" | FurnitureCategory | "box">("all");
  const [trayCollapsed, setTrayCollapsed] = useState(true);
  const [snapGrid, setSnapGrid] = useState(false);
  const [gameMode, setGameMode] = useState(false);
  const [cssRotated, setCssRotated] = useState(false);
  const [photoMode, setPhotoMode] = useState(false);
  const previewHandledRef = useRef(false);

  // Viewport zoom / pan (when pinching/wheeling without an item selected)
  const [viewZoom, setViewZoom] = useState(1);
  const [viewPan, setViewPan] = useState({ x: 0, y: 0 });

  // Living pet position, drag state, mood feedback
  const [petPos, setPetPos] = useState<PetPos>(DEFAULT_PET_POS);
  const [petDragging, setPetDragging] = useState(false);
  const [petBounceKey, setPetBounceKey] = useState(0);
  const [petBubble, setPetBubble] = useState("");
  const [petMoodBoost, setPetMoodBoost] = useState<string | null>(null);
  const [hoveredZoneUid, setHoveredZoneUid] = useState<string | null>(null);
  const [draggingUid, setDraggingUid] = useState<string | null>(null);

  // Visit / Guestbook state
  const [visitCode, setVisitCode] = useState("");
  const [visitNoteInput, setVisitNoteInput] = useState("");
  const [visitData, setVisitData] = useState<VisitData | null>(null);
  const [visitPanelOpen, setVisitPanelOpen] = useState(false);
  const [presetPanelOpen, setPresetPanelOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState("");

  const stageRef = useRef<HTMLDivElement>(null);
  const frameRef = useRef<HTMLDivElement>(null);
  const layoutRef = useRef(layout);
  const petPosRef = useRef(petPos);
  const skinIdRef = useRef(skinId);
  const viewZoomRef = useRef(viewZoom);
  const viewPanRef = useRef(viewPan);
  const selectedUidRef = useRef(selectedUid);
  const bubbleTimerRef = useRef<number | null>(null);
  const boostTimerRef = useRef<number | null>(null);
  const petSaveTimerRef = useRef<number | null>(null);
  const lastTapRef = useRef(0);

  // Unified Map<pointerId, { x, y }> gesture state machine
  const pointersRef = useRef<Map<number, { x: number; y: number }>>(new Map());
  const gestureRef = useRef<
    | { type: "none" }
    | { type: "drag-item"; pointerId: number; uid: string; sx: number; sy: number; ox: number; oy: number; isWall: boolean; moved: boolean; snapshot: PlacedRoomItem[] }
    | { type: "drag-pet"; pointerId: number; sx: number; sy: number; ox: number; oy: number; moved: boolean }
    | { type: "pan-view"; pointerId: number; sx: number; sy: number; ox: number; oy: number }
    | { type: "pinch-item"; uid: string; startDist: number; startScale: number; snapshot: PlacedRoomItem[] }
    | { type: "pinch-view"; startDist: number; startZoom: number }
  >({ type: "none" });

  useEffect(() => { layoutRef.current = layout; }, [layout]);
  useEffect(() => { petPosRef.current = petPos; }, [petPos]);
  useEffect(() => { skinIdRef.current = skinId; }, [skinId]);
  useEffect(() => { viewZoomRef.current = viewZoom; }, [viewZoom]);
  useEffect(() => { viewPanRef.current = viewPan; }, [viewPan]);
  useEffect(() => { selectedUidRef.current = selectedUid; }, [selectedUid]);

  const showNotice = useCallback((msg: string) => {
    setNotice(msg);
    window.setTimeout(() => setNotice((c) => (c === msg ? "" : c)), 2500);
  }, []);

  const showPetBubble = useCallback((text: string, duration = 2800) => {
    setPetBubble(text);
    if (bubbleTimerRef.current) window.clearTimeout(bubbleTimerRef.current);
    bubbleTimerRef.current = window.setTimeout(() => setPetBubble(""), duration);
  }, []);

  const pushHistory = useCallback((snapshot: PlacedRoomItem[]) => {
    setHistory((prev) => [...prev.slice(-29), snapshot]);
    setFuture([]);
  }, []);

  const undo = useCallback(() => {
    setHistory((prev) => {
      if (prev.length === 0) return prev;
      const last = prev[prev.length - 1];
      setFuture((f) => [...f.slice(-29), layoutRef.current]);
      setLayout(last);
      setSelectedUid(null);
      return prev.slice(0, -1);
    });
  }, []);

  const redo = useCallback(() => {
    setFuture((prev) => {
      if (prev.length === 0) return prev;
      const next = prev[prev.length - 1];
      setHistory((h) => [...h.slice(-29), layoutRef.current]);
      setLayout(next);
      setSelectedUid(null);
      return prev.slice(0, -1);
    });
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
        if (d.petPos && typeof d.petPos.x === "number" && typeof d.petPos.y === "number") {
          setPetPos({ x: d.petPos.x, y: d.petPos.y });
        }
        if (Array.isArray(d.ownedIds)) setOwnedIds(d.ownedIds as string[]);
        if (d.showcaseCode) setShowcaseCode(String(d.showcaseCode));
        if (d.pet) setPetInfo(d.pet as RoomPetInfo);
        if (Array.isArray(d.notes)) setNotes(d.notes as RoomNote[]);
        setHugs(Number(d.showcaseHugs || 0));
      })
      .catch(() => {});
  }, []);

  const skin = useMemo(
    () => ROOM_SKINS.find((s) => s.id === (visitData ? visitData.roomSkin : skinId)) || ROOM_SKINS[0],
    [visitData, skinId],
  );
  useEffect(() => {
    try {
      const savedAmbient = localStorage.getItem(AMBIENT_KEY) as AmbientMode | null;
      if (savedAmbient && ["auto", "morning", "noon", "sunset", "night"].includes(savedAmbient)) {
        setAmbientMode(savedAmbient);
      }
      const rawSlots = localStorage.getItem(ROOM_SLOTS_KEY);
      if (rawSlots) {
        const parsed = JSON.parse(rawSlots);
        if (Array.isArray(parsed) && parsed.length === 4) {
          setRoomSlots(parsed as Array<RoomSlotSave | null>);
        }
      }
    } catch {
      /* ignore */
    }
  }, []);

  // Support `?previewItem=<id>` jump from Gacha ("放进小屋看看")
  useEffect(() => {
    if (previewHandledRef.current || typeof window === "undefined") return;
    const params = new URLSearchParams(window.location.search);
    const previewId = params.get("previewItem");
    if (!previewId) return;
    previewHandledRef.current = true;
    const isFurn = FURN_MAP.has(previewId);
    const isBox = BLIND_BOX_BY_ID.has(previewId);
    if (!isFurn && !isBox) return;
    setEditMode(true);
    setTrayCollapsed(false);
    setLayout((prev) => {
      const exists = prev.find((i) => i.id === previewId);
      if (exists) {
        setSelectedUid(exists.uid);
        return prev;
      }
      const meta = isFurn ? FURN_MAP.get(previewId) : null;
      const uid = `pv-${Date.now()}`;
      const defaultY = meta?.slot === "wall" ? 34 : meta?.isRug ? 91 : 78;
      setSelectedUid(uid);
      return [...prev, { uid, kind: isFurn ? "furn" : "box", id: previewId, x: 50, y: defaultY, scale: 1.0, z: 0 }];
    });
    const label = isFurn ? FURN_MAP.get(previewId)?.name : BLIND_BOX_BY_ID.get(previewId)?.name;
    showNotice(`已放入「${label || "摆件"}」预览，拖动调整位置后记得保存`);
  }, [showNotice]);

  useEffect(() => {
    if (!selectedUid) setItemMenuOpen(false);
  }, [selectedUid]);

  const setAmbient = useCallback((next: AmbientMode) => {
    setAmbientMode(next);
    try { localStorage.setItem(AMBIENT_KEY, next); } catch { /* ignore */ }
  }, []);

  const saveToSlot = (idx: number) => {
    const names = ["默认方案", "午后茶角", "深夜书房", "灵感备用"];
    const next = [...roomSlots];
    next[idx] = {
      name: next[idx]?.name || names[idx] || `方案 ${idx + 1}`,
      skinId,
      layout: layoutRef.current,
      savedAt: new Date().toLocaleDateString("zh-CN", { month: "2-digit", day: "2-digit" }),
    };
    setRoomSlots(next);
    try { localStorage.setItem(ROOM_SLOTS_KEY, JSON.stringify(next)); } catch { /* ignore */ }
    showNotice(`已存入方案「${next[idx]!.name}」`);
  };

  const loadFromSlot = (idx: number) => {
    const slot = roomSlots[idx];
    if (!slot) return;
    pushHistory(layoutRef.current);
    setSkinId(slot.skinId);
    setLayout(slot.layout.map((it) => ({ ...it })));
    setSelectedUid(null);
    showNotice(`已切换到「${slot.name}」`);
  };

  const activePet = visitData ? visitData.pet : petInfo;
  const activeItems = useMemo(() => (visitData ? visitData.roomLayout : layout), [visitData, layout]);
  const comfort = useMemo(
    () => (visitData ? visitData.comfort : computeRoomComfort(layout)),
    [visitData, layout],
  );

  // Subtle ambient stroll ONLY in view mode and NOT dragging pet
  useEffect(() => {
    if (!activePet || editMode || petDragging) return;
    const floorTop = Math.max(skin.floorLinePct + 6, 72);
    const floorBot = 95;
    const t = window.setInterval(() => {
      setPetPos((prev) => {
        const stepX = (Math.random() - 0.5) * 18;
        const stepY = (Math.random() - 0.5) * 8;
        return {
          x: clamp(prev.x + stepX, 16, 84),
          y: clamp(prev.y + stepY, floorTop, floorBot),
        };
      });
    }, 6800);
    return () => window.clearInterval(t);
  }, [activePet, editMode, petDragging, skin.floorLinePct]);

  // Lock body scroll in fullscreen landscape game mode
  useEffect(() => {
    if (!gameMode) return;
    const prevOverflow = document.body.style.overflow;
    const prevOverscroll = document.body.style.overscrollBehavior;
    document.body.style.overflow = "hidden";
    document.body.style.overscrollBehavior = "none";
    return () => {
      document.body.style.overflow = prevOverflow;
      document.body.style.overscrollBehavior = prevOverscroll;
    };
  }, [gameMode]);

  const exitGameMode = useCallback(() => {
    setGameMode(false);
    setCssRotated(false);
    setPhotoMode(false);
    setViewZoom(1);
    setViewPan({ x: 0, y: 0 });
    try {
      if (document.fullscreenElement) void document.exitFullscreen().catch(() => {});
      const ori = screen.orientation as unknown as { unlock?: () => void };
      ori?.unlock?.();
    } catch {
      /* ignore */
    }
  }, []);

  const enterGameMode = useCallback(async () => {
    setGameMode(true);
    setPhotoMode(false);
    setViewZoom(1);
    setViewPan({ x: 0, y: 0 });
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
  }, []);

  useEffect(() => {
    if (!gameMode) return;
    const onResize = () => setCssRotated(window.innerHeight > window.innerWidth);
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, [gameMode]);

  // Android back handler (unwinds overlays/menus/landscape/edit mode/visit in LIFO order)
  useEffect(() => {
    if (
      !gameMode &&
      !photoMode &&
      !moreMenuOpen &&
      !itemMenuOpen &&
      !selectedUid &&
      !presetPanelOpen &&
      !visitPanelOpen &&
      !editMode &&
      !visitData
    ) {
      return;
    }
    return registerBackLayer(() => {
      if (photoMode) {
        setPhotoMode(false);
        return true;
      }
      if (moreMenuOpen) {
        setMoreMenuOpen(false);
        return true;
      }
      if (itemMenuOpen) {
        setItemMenuOpen(false);
        return true;
      }
      if (selectedUidRef.current) {
        setSelectedUid(null);
        return true;
      }
      if (presetPanelOpen) {
        setPresetPanelOpen(false);
        return true;
      }
      if (visitPanelOpen) {
        setVisitPanelOpen(false);
        return true;
      }
      if (gameMode) {
        exitGameMode();
        return true;
      }
      if (editMode) {
        setEditMode(false);
        setTrayCollapsed(true);
        return true;
      }
      if (visitData) {
        setVisitData(null);
        return true;
      }
      return false;
    });
  }, [
    gameMode,
    photoMode,
    moreMenuOpen,
    itemMenuOpen,
    selectedUid,
    presetPanelOpen,
    visitPanelOpen,
    editMode,
    visitData,
    exitGameMode,
  ]);

  // Keyboard nudging: arrows 0.5% (Shift 2%), R flip, Delete/Backspace remove, Escape clear
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName?.toLowerCase();
      if (tag === "input" || tag === "textarea" || tag === "select") return;

      if (e.key === "Escape") {
        if (photoMode) setPhotoMode(false);
        else if (selectedUidRef.current) setSelectedUid(null);
        else if (editMode) {
          setEditMode(false);
          setTrayCollapsed(true);
        } else if (gameMode) exitGameMode();
        return;
      }

      if (visitData || !editMode) return;
      const uid = selectedUidRef.current;
      if (!uid) return;
      const target = layoutRef.current.find((i) => i.uid === uid);
      if (!target) return;

      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "z") {
        e.preventDefault();
        if (e.shiftKey) redo();
        else undo();
        return;
      }

      if (e.key === "Delete" || e.key === "Backspace") {
        e.preventDefault();
        pushHistory(layoutRef.current);
        setLayout((prev) => prev.filter((it) => it.uid !== uid));
        setSelectedUid(null);
        return;
      }

      if (e.key.toLowerCase() === "r") {
        e.preventDefault();
        pushHistory(layoutRef.current);
        setLayout((prev) => prev.map((it) => (it.uid === uid ? { ...it, flipX: !it.flipX } : it)));
        return;
      }

      const step = e.shiftKey ? 2 : 0.5;
      let dx = 0;
      let dy = 0;
      if (e.key === "ArrowLeft") dx = -step;
      else if (e.key === "ArrowRight") dx = step;
      else if (e.key === "ArrowUp") dy = -step;
      else if (e.key === "ArrowDown") dy = step;
      if (dx === 0 && dy === 0) return;

      e.preventDefault();
      if (target.locked) return showNotice("这件已锁定，先解锁再微调");
      const meta = target.kind === "furn" ? FURN_MAP.get(target.id) : null;
      const isWall = meta?.slot === "wall";
      pushHistory(layoutRef.current);
      setLayout((prev) =>
        prev.map((it) =>
          it.uid === uid
            ? {
                ...it,
                x: clamp(it.x + dx, 6, 94),
                y: isWall ? clamp(it.y + dy, 12, skin.floorLinePct - 6) : clamp(it.y + dy, skin.floorLinePct - 2, 97),
              }
            : it,
        ),
      );
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [editMode, gameMode, photoMode, visitData, skin.floorLinePct, pushHistory, undo, redo, exitGameMode, showNotice]);

  // Persist pet position gently when user drops pet in view mode
  const persistRoom = useCallback(
    async (nextLayout: PlacedRoomItem[], nextPetPos: PetPos, silent = false) => {
      if (!signedIn) {
        if (!silent) showNotice("登录后才能把小屋保存到云端哦");
        return;
      }
      if (!silent) setSaving(true);
      try {
        const res = await cloudFetch("/api/v1/arcade/room", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            action: "save_room",
            roomSkin: skinIdRef.current,
            roomLayout: nextLayout,
            petPos: nextPetPos,
          }),
        });
        const json = await res.json();
        if (!res.ok) throw new Error(json.error || "保存失败");
        if (!silent) showNotice(json.data?.notice || "盲盒小屋已保存到云端");
      } catch (err) {
        if (!silent) showNotice(err instanceof Error ? err.message : "保存失败");
      } finally {
        if (!silent) setSaving(false);
      }
    },
    [signedIn, showNotice],
  );

  const schedulePetSave = useCallback(
    (pos: PetPos) => {
      if (!signedIn || visitData) return;
      if (petSaveTimerRef.current) window.clearTimeout(petSaveTimerRef.current);
      petSaveTimerRef.current = window.setTimeout(() => {
        void persistRoom(layoutRef.current, pos, true);
      }, 900);
    },
    [signedIn, visitData, persistRoom],
  );

  const resolveImage = (it: PlacedRoomItem) => {
    if (it.kind === "furn") return FURN_MAP.get(it.id)?.image || "";
    return BLIND_BOX_BY_ID.get(it.id)?.image || "";
  };

  const resolveLabel = (it: PlacedRoomItem) => {
    if (it.kind === "furn") return FURN_MAP.get(it.id)?.name || "家具";
    return BLIND_BOX_BY_ID.get(it.id)?.name || "盲盒";
  };

  const addItem = (kind: "furn" | "box", id: string) => {
    if (visitData) return;
    if (layout.length >= 59) return showNotice("小屋最多摆 59 件家具哦");
    const meta = kind === "furn" ? FURN_MAP.get(id) : null;
    const isWall = meta?.slot === "wall";
    const isRug = Boolean(meta?.isRug);
    const uid = `rm-${Date.now()}-${Math.floor(Math.random() * 999)}`;
    pushHistory(layoutRef.current);
    const defaultY = isWall
      ? Math.round(clamp(skin.floorLinePct * 0.48, 22, 46))
      : isRug
        ? 92
        : Math.round(clamp(skin.floorLinePct + 12 + (Math.random() - 0.5) * 10, skin.floorLinePct + 4, 94));
    const defaultX = Math.round(42 + Math.random() * 16);
    setLayout((prev) => [...prev, { uid, kind, id, x: defaultX, y: defaultY, scale: 1.0, z: 0 }]);
    setSelectedUid(uid);
  };

  const applyPreset = (presetId: string) => {
    if (visitData) return;
    const p = ROOM_PRESETS.find((r) => r.id === presetId);
    if (!p) return;
    pushHistory(layoutRef.current);
    setSkinId(p.skin);
    setLayout(p.items.map((it, idx) => ({ ...it, uid: `${presetId}-${idx}-${Date.now()}`, z: 0 })));
    setSelectedUid(null);
    setPresetPanelOpen(false);
    showNotice(`已套用「${p.label}」模板`);
  };

  const shiftLayer = (uid: string, action: "up" | "down" | "front" | "back") => {
    const target = layoutRef.current.find((i) => i.uid === uid);
    if (!target) return;
    const grp = getRoomItemGroup(target);
    const ordered = sortByLayerOrder(layoutRef.current.filter((i) => getRoomItemGroup(i) === grp));
    const idx = ordered.findIndex((i) => i.uid === uid);
    if (idx < 0 || ordered.length <= 1) {
      showNotice("同层只有这一件物品");
      return;
    }
    let nextIdx = idx;
    if (action === "up") nextIdx = Math.min(ordered.length - 1, idx + 1);
    else if (action === "down") nextIdx = Math.max(0, idx - 1);
    else if (action === "front") nextIdx = ordered.length - 1;
    else if (action === "back") nextIdx = 0;

    if (nextIdx === idx) {
      showNotice(action === "up" || action === "front" ? "已在同层最前方" : "已在同层最后方");
      return;
    }
    const [moved] = ordered.splice(idx, 1);
    ordered.splice(nextIdx, 0, moved);
    const rankMap = new Map<string, number>();
    ordered.forEach((it, i) => rankMap.set(it.uid, (i + 1) * 10));

    pushHistory(layoutRef.current);
    setLayout((prev) => prev.map((it) => (rankMap.has(it.uid) ? { ...it, z: rankMap.get(it.uid)! } : it)));
    showNotice(
      action === "front" ? "已置顶" : action === "back" ? "已置底" : action === "up" ? "已上移一层" : "已下移一层",
    );
  };

  const duplicateItem = (uid: string) => {
    const src = layoutRef.current.find((i) => i.uid === uid);
    if (!src) return;
    if (layoutRef.current.length >= 59) return showNotice("小屋最多摆 59 件家具哦");
    const newUid = `rm-${Date.now()}-${Math.floor(Math.random() * 999)}`;
    pushHistory(layoutRef.current);
    setLayout((prev) => [
      ...prev,
      {
        ...src,
        uid: newUid,
        x: clamp(src.x + 5, 6, 94),
        y: clamp(src.y + (getRoomItemGroup(src) === "wall" ? 3 : 2), 12, 97),
        locked: false,
        z: (src.z ?? 0) + 10,
      },
    ]);
    setSelectedUid(newUid);
    setItemMenuOpen(false);
    showNotice("已复制一份");
  };

  const storeUnlocked = () => {
    const lockedOnly = layoutRef.current.filter((i) => i.locked);
    if (lockedOnly.length === layoutRef.current.length) {
      return showNotice("没有可收起的未锁定物品");
    }
    pushHistory(layoutRef.current);
    setLayout(lockedOnly);
    setSelectedUid(null);
    setItemMenuOpen(false);
    setMoreMenuOpen(false);
    showNotice(`已收起未锁定物品（保留 ${lockedOnly.length} 件锁定项）`);
  };

  const nudgeScale = (uid: string, delta: number) => {
    pushHistory(layoutRef.current);
    setLayout((prev) =>
      prev.map((i) => (i.uid === uid ? { ...i, scale: clamp(Math.round((i.scale + delta) * 100) / 100, 0.45, 1.85) } : i)),
    );
  };

  const resetScale = (uid: string) => {
    pushHistory(layoutRef.current);
    setLayout((prev) => prev.map((i) => (i.uid === uid ? { ...i, scale: 1.0 } : i)));
  };

  // Detect nearest interactive furniture zone for pet drag-and-drop cuddling/napping
  const findNearestPetZone = useCallback((pos: PetPos, items: PlacedRoomItem[]) => {
    let best: { item: PlacedRoomItem; meta: RoomFurnitureItem; dist: number } | null = null;
    for (const it of items) {
      if (it.kind !== "furn") continue;
      const meta = FURN_MAP.get(it.id);
      if (!meta?.petZone) continue;
      const halfW = (meta.baseWidthPct * it.scale) / 2;
      const dx = Math.abs(pos.x - it.x);
      const dy = Math.abs(pos.y - it.y);
      const hitY = meta.isRug ? 9 : 11;
      if (dx <= Math.max(8, halfW + 4) && dy <= hitY) {
        const dist = Math.hypot(dx, dy);
        if (!best || dist < best.dist) best = { item: it, meta, dist };
      }
    }
    return best;
  }, []);

  // Unified pointer handlers on the stage (pinch-to-zoom + pan + drag)
  const beginPinchIfTwo = () => {
    if (pointersRef.current.size !== 2) return false;
    const pts = Array.from(pointersRef.current.values());
    const dist = Math.max(12, getPointerDist(pts[0], pts[1]));
    const uid = selectedUidRef.current;
    if (editMode && !visitData && uid) {
      const target = layoutRef.current.find((i) => i.uid === uid);
      if (target && !target.locked) {
        gestureRef.current = {
          type: "pinch-item",
          uid,
          startDist: dist,
          startScale: target.scale,
          snapshot: layoutRef.current,
        };
        setDraggingUid(null);
        setPetDragging(false);
        return true;
      }
    }
    gestureRef.current = {
      type: "pinch-view",
      startDist: dist,
      startZoom: viewZoomRef.current,
    };
    setDraggingUid(null);
    setPetDragging(false);
    return true;
  };

  const clampPan = (px: number, py: number, z: number) => {
    if (z <= 1.01) return { x: 0, y: 0 };
    const maxPx = ((z - 1) / (2 * z)) * 100;
    return { x: clamp(px, -maxPx, maxPx), y: clamp(py, -maxPx, maxPx) };
  };

  const onStagePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (photoMode) return;
    pointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    try { e.currentTarget.setPointerCapture(e.pointerId); } catch { /* ignore */ }

    if (beginPinchIfTwo()) return;

    // Double-tap empty stage resets viewport zoom
    const now = Date.now();
    if (now - lastTapRef.current < 280 && viewZoomRef.current > 1.02) {
      setViewZoom(1);
      setViewPan({ x: 0, y: 0 });
      lastTapRef.current = 0;
      return;
    }
    lastTapRef.current = now;

    // Clear selection on empty stage tap
    setSelectedUid(null);

    if (viewZoomRef.current > 1.02) {
      gestureRef.current = {
        type: "pan-view",
        pointerId: e.pointerId,
        sx: e.clientX,
        sy: e.clientY,
        ox: viewPanRef.current.x,
        oy: viewPanRef.current.y,
      };
    }
  };

  const onItemPointerDown = (e: React.PointerEvent<HTMLDivElement>, it: PlacedRoomItem) => {
    if (visitData || photoMode || !editMode) return;
    e.stopPropagation();
    pointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    try { stageRef.current?.setPointerCapture(e.pointerId); } catch { /* ignore */ }

    if (pointersRef.current.size === 2) {
      setSelectedUid(it.uid);
      beginPinchIfTwo();
      return;
    }

    setSelectedUid(it.uid);
    if (it.locked) {
      showNotice("这件已锁定，先点解锁图标再移动");
      return;
    }
    const meta = it.kind === "furn" ? FURN_MAP.get(it.id) : null;
    gestureRef.current = {
      type: "drag-item",
      pointerId: e.pointerId,
      uid: it.uid,
      sx: e.clientX,
      sy: e.clientY,
      ox: it.x,
      oy: it.y,
      isWall: meta?.slot === "wall",
      moved: false,
      snapshot: layoutRef.current,
    };
    setDraggingUid(it.uid);
  };

  const onPetPointerDown = (e: React.PointerEvent<HTMLButtonElement>) => {
    if (photoMode || !activePet) return;
    e.stopPropagation();
    pointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    try { stageRef.current?.setPointerCapture(e.pointerId); } catch { /* ignore */ }

    if (pointersRef.current.size === 2) {
      beginPinchIfTwo();
      return;
    }

    setSelectedUid(null);
    setPetDragging(true);
    gestureRef.current = {
      type: "drag-pet",
      pointerId: e.pointerId,
      sx: e.clientX,
      sy: e.clientY,
      ox: petPosRef.current.x,
      oy: petPosRef.current.y,
      moved: false,
    };
  };

  const onStagePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!pointersRef.current.has(e.pointerId) || !stageRef.current) return;
    pointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    const g = gestureRef.current;
    const rect = stageRef.current.getBoundingClientRect();

    if (g.type === "pinch-item" && pointersRef.current.size >= 2) {
      const pts = Array.from(pointersRef.current.values());
      const ratio = getPointerDist(pts[0], pts[1]) / g.startDist;
      const nextScale = clamp(Math.round(g.startScale * ratio * 100) / 100, 0.45, 1.85);
      setLayout((prev) => prev.map((it) => (it.uid === g.uid ? { ...it, scale: nextScale } : it)));
      return;
    }

    if (g.type === "pinch-view" && pointersRef.current.size >= 2) {
      const pts = Array.from(pointersRef.current.values());
      const ratio = getPointerDist(pts[0], pts[1]) / g.startDist;
      const nextZ = clamp(Math.round(g.startZoom * ratio * 100) / 100, 1, 1.8);
      setViewZoom(nextZ);
      setViewPan((p) => clampPan(p.x, p.y, nextZ));
      return;
    }

    if (g.type === "drag-item" && g.pointerId === e.pointerId) {
      const raw = mapRotatedDelta(e.clientX - g.sx, e.clientY - g.sy, rect, cssRotated);
      const z = viewZoomRef.current;
      let nx = clamp(g.ox + raw.dxPct / z, 6, 94);
      let ny = g.isWall
        ? clamp(g.oy + raw.dyPct / z, 12, skin.floorLinePct - 4)
        : clamp(g.oy + raw.dyPct / z, skin.floorLinePct - 2, 98);
      if (snapGrid) {
        nx = Math.round(nx / 4) * 4;
        ny = Math.round(ny / 4) * 4;
        setSnapGuides({ v: null, h: null });
      } else {
        let gv: number | null = null;
        let gh: number | null = null;
        if (Math.abs(nx - 50) <= 1.5) {
          nx = 50;
          gv = 50;
        }
        for (const other of layoutRef.current) {
          if (other.uid === g.uid) continue;
          if (gv === null && Math.abs(nx - other.x) <= 1.3) {
            nx = other.x;
            gv = other.x;
          }
          if (gh === null && Math.abs(ny - other.y) <= 1.3) {
            ny = other.y;
            gh = other.y;
          }
        }
        setSnapGuides({ v: gv, h: gh });
      }
      g.moved = true;
      setLayout((prev) => prev.map((it) => (it.uid === g.uid ? { ...it, x: nx, y: ny } : it)));
      return;
    }

    if (g.type === "drag-pet" && g.pointerId === e.pointerId) {
      const raw = mapRotatedDelta(e.clientX - g.sx, e.clientY - g.sy, rect, cssRotated);
      const z = viewZoomRef.current;
      const movedPx = Math.hypot(e.clientX - g.sx, e.clientY - g.sy);
      if (movedPx > 4) g.moved = true;
      const nextPos = {
        x: clamp(g.ox + raw.dxPct / z, 8, 92),
        y: clamp(g.oy + raw.dyPct / z, skin.floorLinePct + 2, 97),
      };
      setPetPos(nextPos);
      const near = findNearestPetZone(nextPos, activeItems);
      setHoveredZoneUid(near ? near.item.uid : null);
      return;
    }

    if (g.type === "pan-view" && g.pointerId === e.pointerId) {
      const raw = mapRotatedDelta(e.clientX - g.sx, e.clientY - g.sy, rect, cssRotated);
      const z = viewZoomRef.current;
      setViewPan(clampPan(g.ox + raw.dxPct / z, g.oy + raw.dyPct / z, z));
    }
  };

  const onStagePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    pointersRef.current.delete(e.pointerId);
    const g = gestureRef.current;

    if (g.type === "drag-item" && g.pointerId === e.pointerId) {
      if (g.moved) pushHistory(g.snapshot);
      setDraggingUid(null);
      setSnapGuides({ v: null, h: null });
      gestureRef.current = { type: "none" };
    } else if (g.type === "pinch-item" && pointersRef.current.size < 2) {
      pushHistory(g.snapshot);
      gestureRef.current = { type: "none" };
    } else if (g.type === "pinch-view" && pointersRef.current.size < 2) {
      gestureRef.current = { type: "none" };
    } else if (g.type === "pan-view" && g.pointerId === e.pointerId) {
      gestureRef.current = { type: "none" };
    } else if (g.type === "drag-pet" && g.pointerId === e.pointerId) {
      setPetDragging(false);
      setHoveredZoneUid(null);
      setPetBounceKey((k) => k + 1);
      gestureRef.current = { type: "none" };

      if (!g.moved) {
        const lines = ["这里好舒服呀～", "蹭蹭你的手心～", "今天心情超好呢！", "要不要陪我出去旅行？"];
        showPetBubble(lines[Math.floor(Math.random() * lines.length)]);
      } else {
        const near = findNearestPetZone(petPosRef.current, activeItems);
        if (near && near.meta.petZone) {
          const lines = PET_ZONE_LINES[near.meta.petZone];
          const picked = lines[Math.floor(Math.random() * lines.length)];
          showPetBubble(`${near.meta.name}：${picked}`, 3200);
          setPetMoodBoost(near.meta.petZone === "nap" ? "打盹 +5" : near.meta.petZone === "play" ? "玩耍 +5" : "开心 +5");
          if (boostTimerRef.current) window.clearTimeout(boostTimerRef.current);
          boostTimerRef.current = window.setTimeout(() => setPetMoodBoost(null), 2100);
          try { navigator.vibrate?.(18); } catch { /* ignore */ }
        }
        schedulePetSave(petPosRef.current);
      }
    }
  };

  // Mouse wheel: scale selected item in edit mode, else zoom viewport
  const onStageWheel = (e: React.WheelEvent<HTMLDivElement>) => {
    if (photoMode) return;
    e.preventDefault();
    const delta = -Math.sign(e.deltaY);
    if (editMode && !visitData && selectedUidRef.current) {
      const uid = selectedUidRef.current;
      const target = layoutRef.current.find((i) => i.uid === uid);
      if (target && !target.locked) {
        setLayout((prev) =>
          prev.map((it) => (it.uid === uid ? { ...it, scale: clamp(Math.round((it.scale + delta * 0.06) * 100) / 100, 0.45, 1.85) } : it)),
        );
      }
      return;
    }
    const nextZ = clamp(Math.round((viewZoomRef.current + delta * 0.1) * 100) / 100, 1, 1.8);
    setViewZoom(nextZ);
    setViewPan((p) => clampPan(p.x, p.y, nextZ));
  };

  // Social visit handlers
  const visitFriend = async () => {
    const code = visitCode.trim().toUpperCase();
    if (!code) return showNotice("先输入好友的 6 位参观口令");
    const res = await cloudFetch(`/api/v1/arcade/room?code=${encodeURIComponent(code)}`, { cache: "no-store" });
    const json = await res.json();
    if (!res.ok) return showNotice(json.error || "没找到这个小屋");
    const vd = json.data.visit as VisitData;
    setVisitData(vd);
    if (vd.petPos) setPetPos(vd.petPos);
    setEditMode(false);
    setSelectedUid(null);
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

  // Build properly depth-ordered render list:
  // Layer 0: Rugs (always bottom) -> Layer 1: Wall items -> Layer 2: Floor/Deco items + Live Pet (sorted by Y ascending)
  const renderLayers = useMemo(() => {
    const rugs: PlacedRoomItem[] = [];
    const walls: PlacedRoomItem[] = [];
    const ground: PlacedRoomItem[] = [];
    for (const it of activeItems) {
      const meta = it.kind === "furn" ? FURN_MAP.get(it.id) : null;
      if (meta?.isRug) rugs.push(it);
      else if (meta?.slot === "wall") walls.push(it);
      else ground.push(it);
    }
    rugs.sort((a, b) => (a.z ?? 0) - (b.z ?? 0) || a.y - b.y);
    walls.sort((a, b) => (a.z ?? 0) - (b.z ?? 0) || a.y - b.y);
    ground.sort((a, b) => (a.z ?? 0) - (b.z ?? 0) || a.y - b.y);
    return { rugs, walls, ground };
  }, [activeItems]);

  const effectiveAmbient = useMemo(
    () => resolveEffectiveAmbient(ambientMode, skin.id),
    [ambientMode, skin.id],
  );

  const stageLightingVars = useMemo(() => {
    const base = SKIN_LIGHTING[skin.id] || SKIN_LIGHTING.cream;
    let sx = base.sx;
    let sy = base.sy;
    let ao = base.ao;
    let wash = "transparent";
    let blend: React.CSSProperties["mixBlendMode"] = "normal";
    let rim = "none";
    let lampGlow = base.glowBase;

    if (effectiveAmbient === "morning") {
      sx = 7; sy = 3; ao = 0.36;
      wash = "linear-gradient(125deg, rgba(255, 240, 210, 0.16) 0%, transparent 55%, rgba(185, 212, 242, 0.08) 100%)";
      rim = "drop-shadow(-1px -0.5px 0px rgba(255,244,218,0.28))";
      lampGlow = Math.max(lampGlow, 0.1);
    } else if (effectiveAmbient === "noon") {
      sx = 0; sy = 2; ao = 0.32;
      wash = "transparent";
      rim = "none";
      lampGlow = Math.max(lampGlow, 0);
    } else if (effectiveAmbient === "sunset") {
      sx = -8; sy = 4; ao = 0.44;
      wash = "linear-gradient(235deg, rgba(255, 166, 98, 0.24) 0%, rgba(212, 128, 124, 0.10) 52%, rgba(44, 28, 52, 0.16) 100%)";
      blend = "multiply";
      rim = "drop-shadow(1.5px -0.5px 0px rgba(255,205,150,0.34))";
      lampGlow = Math.max(lampGlow, 0.52);
    } else if (effectiveAmbient === "night") {
      sx = 0; sy = 3; ao = 0.58;
      wash = "radial-gradient(circle at 50% 42%, rgba(30, 36, 62, 0.28) 0%, rgba(10, 12, 24, 0.56) 100%)";
      rim = "drop-shadow(0px -0.5px 0px rgba(226,204,158,0.24))";
      lampGlow = Math.max(lampGlow, 0.92);
    }

    return {
      ["--rm-shadow-x" as string]: `${sx}px`,
      ["--rm-shadow-y" as string]: `${sy}px`,
      ["--rm-ao-opacity" as string]: String(ao),
      ["--rm-ambient-wash" as string]: wash,
      ["--rm-ambient-blend" as string]: blend,
      ["--rm-rim-filter" as string]: rim,
      ["--rm-lamp-glow-opacity" as string]: String(lampGlow),
    } as React.CSSProperties;
  }, [skin.id, effectiveAmbient]);

  const comfortTier = useMemo(() => {
    let cur = COMFORT_TIERS[0];
    for (const t of COMFORT_TIERS) {
      if (comfort.score >= t.min) cur = t;
    }
    const span = Math.max(1, cur.next - cur.min);
    const pct = cur.next === cur.min ? 100 : Math.min(100, Math.round(((comfort.score - cur.min) / span) * 100));
    return { ...cur, pct };
  }, [comfort.score]);

  const selectedItem = !visitData && editMode ? layout.find((i) => i.uid === selectedUid) || null : null;
  const ownedBoxes = ownedIds.map((id) => BLIND_BOX_BY_ID.get(id)).filter((x): x is NonNullable<typeof x> => Boolean(x));
  const trayFurniture = useMemo(
    () => (trayTab === "all" ? ROOM_FURNITURE : trayTab === "box" ? [] : ROOM_FURNITURE.filter((f) => f.category === trayTab)),
    [trayTab],
  );

  const cycleSkin = () => {
    const idx = ROOM_SKINS.findIndex((s) => s.id === skinId);
    setSkinId(ROOM_SKINS[(idx + 1) % ROOM_SKINS.length].id);
  };

  const renderFurnitureNode = (it: PlacedRoomItem, layerKind: "rug" | "wall" | "ground", idx: number) => {
    const img = resolveImage(it);
    if (!img) return null;
    const meta = it.kind === "furn" ? FURN_MAP.get(it.id) : null;
    const isWall = layerKind === "wall";
    const isRug = layerKind === "rug";
    const isSel = selectedUid === it.uid && !visitData && !photoMode && editMode;
    const isDragging = draggingUid === it.uid;
    const isZoneHover = hoveredZoneUid === it.uid && petDragging;
    const baseW = getRoomItemBaseWidthPct(it.kind, it.id);

    // Pure rank-based z-index so "上移一层 / 下移一层 / 置顶 / 置底" ALWAYS changes order visibly!
    const zIndex = isRug
      ? 2 + idx
      : isWall
        ? 40 + idx
        : 100 + idx * 2 + (isDragging ? 2000 : 0);

    const hasLampGlow = isLightEmitter(it);

    return (
      <div
        key={it.uid}
        className={`room-item-pos${isWall ? " is-wall" : ""}${isRug ? " is-rug" : ""}${isSel ? " is-selected" : ""}${it.locked ? " is-locked" : ""}${isDragging ? " is-dragging" : ""}${isZoneHover ? " is-zone-hover" : ""}${!editMode || visitData ? " is-view-only" : ""}`}
        style={{
          left: `${it.x}%`,
          top: `${it.y}%`,
          width: `${baseW}%`,
          zIndex: isSel ? zIndex + 50 : zIndex,
        }}
        onPointerDown={(e) => onItemPointerDown(e, it)}
      >
        {hasLampGlow && <span className="room-item-lamp-glow" aria-hidden="true" />}
        {/* Procedural grounded contact shadow ellipse (skewed by skin light direction) */}
        {!isWall && !isRug && (
          <span
            className={`room-contact-shadow${isDragging ? " is-lifted" : ""}`}
            aria-hidden="true"
            style={{ transform: `translateX(-50%) scale(${it.scale})` }}
          />
        )}
        {/* Uniform scale wrapper (NEVER mixed with scaleX!) */}
        <div
          className="room-item-scale"
          style={{
            transform: `scale(${isDragging ? it.scale * 1.05 : it.scale})${isDragging ? " translateY(-3%)" : ""}`,
            transformOrigin: isWall ? "50% 50%" : "50% 100%",
          }}
        >
          {/* Separate horizontal mirror wrapper */}
          <div
            className="room-item-flip"
            style={{ transform: it.flipX ? "scaleX(-1)" : "none" }}
          >
            <SafeStickerImg src={img} alt={resolveLabel(it)} draggable={false} />
          </div>
        </div>
        {isSel && !isDragging && (
          <div
            className={`room-sel-corners${it.y < 24 ? " is-below" : ""}`}
            onPointerDown={(e) => e.stopPropagation()}
          >
            <button
              type="button"
              className={`room-sel-fab${itemMenuOpen ? " is-active" : ""}`}
              onClick={() => setItemMenuOpen((v) => !v)}
              aria-label="打开物品设置"
            >
              <Settings2 size={12} strokeWidth={ICON_SW} />
              <span>设置</span>
            </button>
            <button
              type="button"
              className="room-sel-fab is-icon"
              onClick={() => {
                setSelectedUid(null);
                setItemMenuOpen(false);
              }}
              aria-label="完成选择"
            >
              <Check size={12} strokeWidth={ICON_SW} />
            </button>
          </div>
        )}
        {it.locked && isSel && (
          <span className="room-item-lock-dot" aria-label="已锁定">
            <Lock size={11} strokeWidth={ICON_SW} />
          </span>
        )}
        {meta?.petZone && isZoneHover && (
          <span className="room-zone-hint">松手互动</span>
        )}
      </div>
    );
  };

  // Pet participates in the exact same depth layer rank as ground furniture
  const petZIndex = petDragging
    ? 3500
    : 100 + renderLayers.ground.filter((g) => g.y <= petPos.y).length * 2 + 1;

  const stageEl = (
    <div
      ref={frameRef}
      className={`room-stage-frame${gameMode ? " is-game" : ""}`}
      style={{ background: skin.backdrop }}
    >
      <div
        ref={stageRef}
        className={`room-stage${snapGrid && editMode ? " is-grid" : ""}${viewZoom > 1.02 ? " is-zoomed" : ""}`}
        style={{ background: skin.wall, color: skin.ink, ...stageLightingVars }}
        onPointerDown={onStagePointerDown}
        onPointerMove={onStagePointerMove}
        onPointerUp={onStagePointerUp}
        onPointerCancel={onStagePointerUp}
        onWheel={onStageWheel}
      >
        <div
          className="room-world-transform"
          style={{
            transform: `scale(${viewZoom}) translate(${viewPan.x}%, ${viewPan.y}%)`,
          }}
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

          {/* Layer 0: Rugs */}
          {renderLayers.rugs.map((it, idx) => renderFurnitureNode(it, "rug", idx))}

          {/* Layer 1: Walls */}
          {renderLayers.walls.map((it, idx) => renderFurnitureNode(it, "wall", idx))}

          {/* Layer 2: Ground / Deco furniture sorted by Y */}
          {renderLayers.ground.map((it, idx) => renderFurnitureNode(it, "ground", idx))}

          {/* Living draggable pet participating in Y-axis depth order */}
          {activePet && (
            <button
              key={`pet-node`}
              type="button"
              className={`room-live-pet${petDragging ? " is-dragging" : ""}${editMode ? " is-muted-pet" : ""}`}
              style={{
                left: `${petPos.x}%`,
                top: `${petPos.y}%`,
                zIndex: petZIndex,
              }}
              onPointerDown={onPetPointerDown}
              aria-label={`拖拽${activePet.name}`}
            >
              <span className={`room-contact-shadow is-pet${petDragging ? " is-lifted" : ""}`} aria-hidden="true" />
              {petMoodBoost && (
                <span className="room-pet-boost" key={`boost-${petBounceKey}`}>
                  <Heart size={10} strokeWidth={2} fill="currentColor" /> {petMoodBoost}
                </span>
              )}
              {petBubble && <span className="room-pet-bubble">{petBubble}</span>}
              <span
                className={`room-live-pet-body${petDragging ? " is-wiggle" : ""}`}
                key={`body-${petBounceKey}`}
              >
                <SafeStickerImg src={activePet.image} alt={activePet.name} draggable={false} />
              </span>
            </button>
          )}

          {/* Dynamic atmospheric ambient lighting wash */}
          <span className="room-ambient-wash" aria-hidden="true" />

          {/* Live alignment guides while dragging */}
          {snapGuides.v !== null && (
            <span className="room-snap-guide is-v" style={{ left: `${snapGuides.v}%` }} aria-hidden="true" />
          )}
          {snapGuides.h !== null && (
            <span className="room-snap-guide is-h" style={{ top: `${snapGuides.h}%` }} aria-hidden="true" />
          )}
        </div>
      </div>

      {/* Subtle zoom reset badge only when zoomed in */}
      {!photoMode && viewZoom > 1.03 && (
        <button
          type="button"
          className="rg-zoom-reset"
          onClick={() => { setViewZoom(1); setViewPan({ x: 0, y: 0 }); }}
        >
          {Math.round(viewZoom * 100)}% 复原
        </button>
      )}
    </div>
  );

  // Floating HUD overlays shared cleanly by both fullscreen landscape mode AND inline stage mode
  const hudOverlay = !photoMode ? (
    editMode && !visitData ? (
      <>
        {/* Ultra-thin floating edit top bar (never clips Save on portrait phones) */}
        <div className="rg-edit-topbar">
          <div className="rg-capsule">
            <button
              type="button"
              className="rg-pill-btn"
              onClick={() => {
                setEditMode(false);
                setSelectedUid(null);
                setItemMenuOpen(false);
                setMoreMenuOpen(false);
                setTrayCollapsed(true);
              }}
              aria-label="完成装修"
            >
              <Check size={15} strokeWidth={ICON_SW} />
              <span>完成</span>
            </button>
            <button
              type="button"
              className={`rg-hud-btn rg-hide-narrow${snapGrid ? " is-active" : ""}`}
              onClick={() => setSnapGrid((v) => !v)}
              aria-label="网格吸附"
              title="网格吸附"
            >
              <Grid2x2 size={15} strokeWidth={ICON_SW} />
            </button>
            <button
              type="button"
              className="rg-hud-btn"
              disabled={history.length === 0}
              onClick={undo}
              aria-label="撤销"
              title="撤销"
            >
              <Undo2 size={15} strokeWidth={ICON_SW} />
            </button>
            <button
              type="button"
              className="rg-hud-btn rg-hide-narrow"
              disabled={future.length === 0}
              onClick={redo}
              aria-label="重做"
              title="重做"
            >
              <Redo2 size={15} strokeWidth={ICON_SW} />
            </button>
          </div>

          <div className="rg-capsule">
            <button
              type="button"
              className="rg-hud-btn rg-hide-narrow"
              onClick={cycleSkin}
              aria-label="切换墙纸"
              title={`墙纸：${skin.label}`}
            >
              <Palette size={15} strokeWidth={ICON_SW} />
            </button>
            <button
              type="button"
              className="rg-hud-btn rg-hide-narrow"
              onClick={() => {
                const idx = AMBIENT_OPTIONS.findIndex((o) => o.id === ambientMode);
                const next = AMBIENT_OPTIONS[(idx + 1) % AMBIENT_OPTIONS.length];
                setAmbient(next.id);
                showNotice(`光影氛围：${next.label}`);
              }}
              aria-label="切换光影"
              title={`光影：${AMBIENT_OPTIONS.find((o) => o.id === ambientMode)?.label || "自动"}`}
            >
              <SunMedium size={15} strokeWidth={ICON_SW} />
            </button>
            <button
              type="button"
              className="rg-hud-btn rg-hide-narrow"
              onClick={() => setPhotoMode(true)}
              aria-label="拍照"
              title="拍照模式"
            >
              <Camera size={15} strokeWidth={ICON_SW} />
            </button>
            {gameMode ? (
              <button type="button" className="rg-hud-btn rg-hide-narrow" onClick={exitGameMode} aria-label="退出全屏">
                <Minimize2 size={15} strokeWidth={ICON_SW} />
              </button>
            ) : (
              <button type="button" className="rg-hud-btn rg-hide-narrow" onClick={() => void enterGameMode()} aria-label="全屏横屏">
                <Maximize2 size={15} strokeWidth={ICON_SW} />
              </button>
            )}
            <div className="rg-more-wrap rg-show-narrow">
              <button
                type="button"
                className={`rg-hud-btn${moreMenuOpen ? " is-active" : ""}`}
                onClick={() => setMoreMenuOpen((v) => !v)}
                aria-label="更多操作"
              >
                <MoreHorizontal size={16} strokeWidth={ICON_SW} />
              </button>
              {moreMenuOpen && (
                <div className="rg-more-menu" role="menu">
                  <button type="button" disabled={future.length === 0} onClick={() => { redo(); setMoreMenuOpen(false); }}>
                    <Redo2 size={14} strokeWidth={ICON_SW} /> 重做
                  </button>
                  <button type="button" className={snapGrid ? "is-active" : ""} onClick={() => { setSnapGrid((v) => !v); setMoreMenuOpen(false); }}>
                    <Grid2x2 size={14} strokeWidth={ICON_SW} /> {snapGrid ? "关闭网格" : "开启网格"}
                  </button>
                  <button type="button" onClick={() => { cycleSkin(); setMoreMenuOpen(false); }}>
                    <Palette size={14} strokeWidth={ICON_SW} /> 墙纸 · {skin.label}
                  </button>
                  <button type="button" onClick={() => {
                    const idx = AMBIENT_OPTIONS.findIndex((o) => o.id === ambientMode);
                    const next = AMBIENT_OPTIONS[(idx + 1) % AMBIENT_OPTIONS.length];
                    setAmbient(next.id);
                    showNotice(`光影氛围：${next.label}`);
                    setMoreMenuOpen(false);
                  }}>
                    <SunMedium size={14} strokeWidth={ICON_SW} /> 光影 · {AMBIENT_OPTIONS.find((o) => o.id === ambientMode)?.label}
                  </button>
                  <button type="button" onClick={() => { setPhotoMode(true); setMoreMenuOpen(false); }}>
                    <Camera size={14} strokeWidth={ICON_SW} /> 拍照模式
                  </button>
                  <button type="button" onClick={() => { setMoreMenuOpen(false); void enterGameMode(); }}>
                    <Maximize2 size={14} strokeWidth={ICON_SW} /> 横屏装修
                  </button>
                  <button type="button" className="is-danger" onClick={storeUnlocked}>
                    <Trash2 size={14} strokeWidth={ICON_SW} /> 收起未锁定项
                  </button>
                </div>
              )}
            </div>
            <button
              type="button"
              className="rg-pill-btn is-gold"
              disabled={saving}
              onClick={() => void persistRoom(layout, petPos)}
              aria-label="保存小屋"
            >
              <Save size={14} strokeWidth={ICON_SW} />
              <span>{saving ? "保存中" : "保存"}</span>
            </button>
          </div>
        </div>

        {/* Stage-2 Compact Item Settings Popover — opens ONLY after tapping "设置" on selected item */}
        {selectedItem && itemMenuOpen && (
          <div className="rg-item-popover" role="dialog" aria-label="家具设置">
            <div className="rg-item-popover-head">
              <strong>{resolveLabel(selectedItem)}</strong>
              <span>{getRoomItemGroup(selectedItem) === "rug" ? "地毯层" : getRoomItemGroup(selectedItem) === "wall" ? "墙饰层" : "地面层"}</span>
              <button type="button" className="rg-pop-close" onClick={() => setItemMenuOpen(false)} aria-label="收起设置">
                <X size={13} strokeWidth={ICON_SW} />
              </button>
            </div>
            <div className="rg-pop-row">
              <button type="button" className="rg-pop-btn" onClick={() => shiftLayer(selectedItem.uid, "back")}>
                <ArrowDownToLine size={13} strokeWidth={ICON_SW} /> 置底
              </button>
              <button type="button" className="rg-pop-btn" onClick={() => shiftLayer(selectedItem.uid, "down")}>
                <ArrowDown size={13} strokeWidth={ICON_SW} /> 下移
              </button>
              <button type="button" className="rg-pop-btn" onClick={() => shiftLayer(selectedItem.uid, "up")}>
                <ArrowUp size={13} strokeWidth={ICON_SW} /> 上移
              </button>
              <button type="button" className="rg-pop-btn" onClick={() => shiftLayer(selectedItem.uid, "front")}>
                <ArrowUpToLine size={13} strokeWidth={ICON_SW} /> 置顶
              </button>
            </div>
            <div className="rg-pop-row is-scale">
              <button type="button" className="rg-pop-btn" onClick={() => nudgeScale(selectedItem.uid, -0.1)}>
                <Minus size={13} strokeWidth={ICON_SW} /> 缩小
              </button>
              <button type="button" className="rg-pop-btn rm-scale-readout" onClick={() => resetScale(selectedItem.uid)} title="点按重置为 100%">
                {Math.round(selectedItem.scale * 100)}%
              </button>
              <button type="button" className="rg-pop-btn" onClick={() => nudgeScale(selectedItem.uid, 0.1)}>
                <Plus size={13} strokeWidth={ICON_SW} /> 放大
              </button>
            </div>
            <div className="rg-pop-row">
              <button
                type="button"
                className="rg-pop-btn"
                onClick={() => {
                  pushHistory(layoutRef.current);
                  setLayout((prev) => prev.map((it) => (it.uid === selectedUid ? { ...it, flipX: !it.flipX } : it)));
                }}
              >
                <FlipHorizontal2 size={13} strokeWidth={ICON_SW} /> 翻转
              </button>
              <button type="button" className="rg-pop-btn" onClick={() => duplicateItem(selectedItem.uid)}>
                <CopyPlus size={13} strokeWidth={ICON_SW} /> 复制
              </button>
              <button
                type="button"
                className={`rg-pop-btn${selectedItem.locked ? " is-active" : ""}`}
                onClick={() => {
                  pushHistory(layoutRef.current);
                  setLayout((prev) => prev.map((it) => (it.uid === selectedUid ? { ...it, locked: !it.locked } : it)));
                }}
              >
                {selectedItem.locked ? <Unlock size={13} strokeWidth={ICON_SW} /> : <Lock size={13} strokeWidth={ICON_SW} />}
                {selectedItem.locked ? "解锁" : "锁定"}
              </button>
              <button
                type="button"
                className="rg-pop-btn is-danger"
                onClick={() => {
                  pushHistory(layoutRef.current);
                  setLayout((prev) => prev.filter((it) => it.uid !== selectedUid));
                  setSelectedUid(null);
                  setItemMenuOpen(false);
                }}
              >
                <Trash2 size={13} strokeWidth={ICON_SW} /> 移除
              </button>
            </div>
          </div>
        )}

        {/* Landscape Game Mode: RIGHT-SIDE collapsible vertical dock; Portrait/Desktop: compact bottom tray */}
        {gameMode ? (
          <div className={`rg-right-dock${trayCollapsed ? " is-collapsed" : ""}`}>
            {trayCollapsed ? (
              <button
                type="button"
                className="rg-right-trigger"
                onClick={() => setTrayCollapsed(false)}
                aria-label="展开家具栏"
              >
                <ChevronLeft size={14} strokeWidth={ICON_SW} />
                <span>家具与盲盒</span>
              </button>
            ) : (
              <>
                <div className="rg-right-dock-head">
                  <span>家具库</span>
                  <button
                    type="button"
                    className="rg-pop-close"
                    onClick={() => setTrayCollapsed(true)}
                    aria-label="收起家具栏"
                  >
                    <ChevronRight size={14} strokeWidth={ICON_SW} />
                  </button>
                </div>
                <div className="rg-right-dock-body">
                  <div className="rg-side-cats">
                    {FURNITURE_CATEGORIES.map((c) => (
                      <button
                        key={c.id}
                        type="button"
                        className={trayTab === c.id ? "is-active" : ""}
                        onClick={() => setTrayTab(c.id)}
                      >
                        {c.label}
                      </button>
                    ))}
                    <button
                      type="button"
                      className={trayTab === "box" ? "is-active" : ""}
                      onClick={() => setTrayTab("box")}
                    >
                      盲盒({ownedBoxes.length})
                    </button>
                  </div>
                  <div className="rg-side-grid">
                    {trayTab === "box"
                      ? ownedBoxes.length === 0
                        ? <span className="rg-empty-inline" style={{ gridColumn: "1 / -1", fontSize: 10.5, padding: 6 }}>暂无已拆盲盒</span>
                        : ownedBoxes.map((b) => (
                            <button key={b.id} type="button" className="rg-side-card" onClick={() => addItem("box", b.id)}>
                              <SafeStickerImg src={b.image} alt={b.name} />
                              <span>{b.name}</span>
                            </button>
                          ))
                      : trayFurniture.map((f) => (
                          <button key={f.id} type="button" className="rg-side-card" onClick={() => addItem("furn", f.id)}>
                            <SafeStickerImg src={f.image} alt={f.name} />
                            <span>{f.name}</span>
                          </button>
                        ))}
                  </div>
                </div>
              </>
            )}
          </div>
        ) : (
          <div className={`rg-bottom-dock${trayCollapsed ? " is-collapsed" : ""}`}>
            {trayCollapsed ? (
              <button
                type="button"
                className="rg-dock-trigger"
                onClick={() => setTrayCollapsed(false)}
              >
                <Sparkles size={14} strokeWidth={ICON_SW} />
                <span>家具 / 盲盒</span>
                <ChevronUp size={15} strokeWidth={ICON_SW} />
              </button>
            ) : (
              <>
                <div className="rg-cat-row">
                  <button
                    type="button"
                    className="rg-collapse-btn"
                    onClick={() => setTrayCollapsed(true)}
                    aria-label="收起托盘"
                  >
                    <ChevronDown size={13} strokeWidth={ICON_SW} />
                    <span>收起</span>
                  </button>
                  {FURNITURE_CATEGORIES.map((c) => (
                    <button
                      key={c.id}
                      type="button"
                      className={trayTab === c.id ? "is-active" : ""}
                      onClick={() => setTrayTab(c.id)}
                    >
                      {c.label}
                    </button>
                  ))}
                  <button
                    type="button"
                    className={trayTab === "box" ? "is-active" : ""}
                    onClick={() => setTrayTab("box")}
                  >
                    盲盒({ownedBoxes.length})
                  </button>
                </div>
                <div className="rg-item-strip">
                  {trayTab === "box"
                    ? ownedBoxes.length === 0
                      ? <span className="rg-empty-inline">还没有拆开的盲盒，去扭蛋机摇一颗吧</span>
                      : ownedBoxes.map((b) => (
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
              </>
            )}
          </div>
        )}
      </>
    ) : (
      /* Default Minimal View Mode: ~95% unobstructed room */
      <div className="rg-view-topbar">
        <div className="rg-capsule">
          {gameMode && (
            <button type="button" className="rg-hud-btn" onClick={exitGameMode} aria-label="退出全屏">
              <ArrowLeft size={16} strokeWidth={ICON_SW} />
            </button>
          )}
          <span className="rg-stat-chip">
            <Sparkles size={13} strokeWidth={ICON_SW} />
            <span>舒适 {comfort.score}</span>
          </span>
          <span className="rg-stat-chip is-pink">
            <Heart size={13} strokeWidth={ICON_SW} />
            <span>{visitData ? visitData.hugs : hugs}</span>
          </span>
        </div>

        <div className="rg-capsule">
          <button
            type="button"
            className="rg-hud-btn"
            onClick={() => setPhotoMode(true)}
            aria-label="拍照纯享"
            title="拍照"
          >
            <Camera size={16} strokeWidth={ICON_SW} />
          </button>
          {!visitData && (
            <button
              type="button"
              className="rg-pill-btn is-gold"
              onClick={() => {
                setEditMode(true);
                setTrayCollapsed(false);
              }}
              aria-label="编辑装修"
            >
              <Pencil size={14} strokeWidth={ICON_SW} />
              <span>装修</span>
            </button>
          )}
          <button
            type="button"
            className="rg-hud-btn"
            onClick={() => (gameMode ? exitGameMode() : void enterGameMode())}
            aria-label={gameMode ? "退出全屏" : "全屏横屏"}
            title={gameMode ? "退出全屏" : "全屏横屏"}
          >
            {gameMode ? <Minimize2 size={16} strokeWidth={ICON_SW} /> : <Maximize2 size={16} strokeWidth={ICON_SW} />}
          </button>
        </div>
      </div>
    )
  ) : (
    <button type="button" className="rg-photo-exit" onClick={() => setPhotoMode(false)}>
      <Minimize2 size={14} strokeWidth={ICON_SW} />
      <span>退出拍照</span>
    </button>
  );

  // Fullscreen Landscape Game Shell (with right-side vertical dock class)
  if (gameMode) {
    return (
      <div
        className={`room-game-shell${cssRotated ? " is-css-rotated" : ""}${editMode && !visitData && !photoMode && !trayCollapsed ? " has-right-dock" : ""}`}
        style={{ background: skin.backdrop }}
      >
        {stageEl}
        {hudOverlay}
        <ExploreNotice message={notice} />
      </div>
    );
  }

  // Standard Desktop / Portrait Page (Clean centered 16:9 stage + collapsible helper drawers)
  return (
    <SubPageShell
      title={visitData ? `${visitData.nickname} 的小屋` : "我的盲盒小屋"}
      accent="amber"
      right={
        <div className="room-top-btns">
          {visitData ? (
            <button type="button" className="ex-sub-pill-btn" onClick={() => setVisitData(null)}>返回我家</button>
          ) : (
            <Link href={buildChildHref("/explore/pet", "/explore/room")} className="ex-sub-pill-btn">
              <Heart size={13} strokeWidth={ICON_SW} />
              <span>萌宠</span>
            </Link>
          )}
        </div>
      }
    >
      <div className="room-main-shell">
        <div className="room-inline-stage-wrap">
          {stageEl}
          {hudOverlay}
        </div>

        {/* Subtle status strip directly beneath stage */}
        <div className="room-meta-bar">
          <div className="room-buff-strip">
            {activePet ? (
              <span className="room-drag-tip">按住「{activePet.name}」可拖到沙发/地毯/小窝上互动</span>
            ) : (
              <span className="room-drag-tip">双指捏合或滚轮可缩放小屋视角</span>
            )}
            {(visitData || editMode) && comfort.tags.map((tag) => <em key={tag}>{tag}</em>)}
          </div>
          {!visitData && (
            <div className="room-quick-tools">
              <button
                type="button"
                className={`room-tool-chip${presetPanelOpen ? " is-active" : ""}`}
                onClick={() => setPresetPanelOpen((v) => !v)}
              >
                <Palette size={13} strokeWidth={ICON_SW} />
                <span>墙面模板</span>
              </button>
              <button
                type="button"
                className={`room-tool-chip${visitPanelOpen ? " is-active" : ""}`}
                onClick={() => setVisitPanelOpen((v) => !v)}
              >
                <Users size={13} strokeWidth={ICON_SW} />
                <span>串门({notes.length})</span>
              </button>
            </div>
          )}
        </div>

        {visitData && !visitData.isSelf && (
          <section className="ps-ctrl-block">
            <div className="room-visit-bar" style={{ marginBottom: 8 }}>
              <span>已集 {visitData.ownedCount} 款 · 舒适度 {visitData.comfort.score}</span>
              <button type="button" className="growth-btn-primary" onClick={() => void sendHug()}>
                <Heart size={14} strokeWidth={ICON_SW} />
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

        {/* Rich Room Archive Dashboard in portrait/view mode (eliminates empty void!) */}
        {!visitData && !editMode && (
          <section className="rm-archive-grid" aria-label="小屋档案">
            <article className="rm-arch-card">
              <div className="rm-arch-head">
                <h3><Sparkles size={14} strokeWidth={ICON_SW} /> 舒适度档案</h3>
                <small>{activeItems.length} / 59 件</small>
              </div>
              <div className="rm-arch-score-row">
                <span className="rm-arch-score">{comfort.score}</span>
                <span className="rm-arch-tier">{comfortTier.label}</span>
              </div>
              <div className="rm-arch-bar"><i style={{ width: `${comfortTier.pct}%` }} /></div>
              <div className="rm-arch-breakdown">
                <div className="rm-arch-kv"><span>地毯层</span><b>{renderLayers.rugs.length}</b></div>
                <div className="rm-arch-kv"><span>墙饰层</span><b>{renderLayers.walls.length}</b></div>
                <div className="rm-arch-kv"><span>地面摆件</span><b>{renderLayers.ground.length}</b></div>
              </div>
              {comfort.tags.length > 0 && (
                <div className="rm-buff-chips">
                  {comfort.tags.map((tag) => <em key={tag}>{tag}</em>)}
                </div>
              )}
            </article>

            <article className="rm-arch-card">
              <div className="rm-arch-head">
                <h3><SunMedium size={14} strokeWidth={ICON_SW} /> 光影与墙面</h3>
                <small>{skin.label} · {AMBIENT_OPTIONS.find((o) => o.id === ambientMode)?.label}</small>
              </div>
              <div className="rm-ambient-row" role="radiogroup" aria-label="光影氛围">
                {AMBIENT_OPTIONS.map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    className={`rm-ambient-btn${ambientMode === opt.id ? " is-active" : ""}`}
                    onClick={() => setAmbient(opt.id)}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
              <div className="rm-skin-grid">
                {ROOM_SKINS.map((s) => (
                  <button
                    key={s.id}
                    type="button"
                    className={`rm-skin-tile${skinId === s.id ? " is-active" : ""}`}
                    onClick={() => setSkinId(s.id)}
                  >
                    <i style={{ background: s.wall }} />
                    <span>{s.label}</span>
                  </button>
                ))}
              </div>
              <div className="rm-preset-grid">
                {ROOM_PRESETS.map((pr) => (
                  <button key={pr.id} type="button" className="rm-preset-tile" onClick={() => applyPreset(pr.id)}>
                    <span>{pr.label}</span>
                    <Sparkles size={11} strokeWidth={ICON_SW} />
                  </button>
                ))}
              </div>
            </article>

            <article className="rm-arch-card">
              <div className="rm-arch-head">
                <h3><Layers size={14} strokeWidth={ICON_SW} /> 已摆放清单</h3>
                <small>点按直达编辑定位</small>
              </div>
              <div className="rm-placed-strip">
                {activeItems.length === 0 ? (
                  <small style={{ color: "var(--at-ink-3)" }}>还没有摆放家具，点上方「装修」开始吧</small>
                ) : (
                  activeItems.map((it) => (
                    <button
                      key={it.uid}
                      type="button"
                      className="rm-placed-chip"
                      onClick={() => {
                        setEditMode(true);
                        setSelectedUid(it.uid);
                        setItemMenuOpen(true);
                      }}
                    >
                      <SafeStickerImg src={resolveImage(it)} alt="" />
                      <span>{resolveLabel(it)}</span>
                    </button>
                  ))
                )}
              </div>
              {activePet && (
                <Link href={buildChildHref("/explore/pet", "/explore/room")} className="rm-pet-mini">
                  <SafeStickerImg src={activePet.image} alt={activePet.name} />
                  <div className="rm-pet-mini-body">
                    <strong>{activePet.name} · {activePet.stageLabel}</strong>
                    <small>按住拖拽可互动 · 享受小屋舒适度加成</small>
                  </div>
                  <span className="rm-pet-mini-go">去陪伴 ›</span>
                </Link>
              )}
            </article>

            <article className="rm-arch-card">
              <div className="rm-arch-head">
                <h3><Copy size={14} strokeWidth={ICON_SW} /> 装修方案槽位</h3>
                <small>本地一键切换 4 套</small>
              </div>
              <div className="rm-slot-grid">
                {[0, 1, 2, 3].map((idx) => {
                  const slot = roomSlots[idx];
                  const fallbackNames = ["默认方案", "午后茶角", "深夜书房", "灵感备用"];
                  return (
                    <div key={idx} className="rm-slot-tile">
                      <div className="rm-slot-head">
                        <strong>{slot?.name || fallbackNames[idx]}</strong>
                        <small>{slot ? `${slot.layout.length} 件 · ${slot.savedAt}` : "空槽位"}</small>
                      </div>
                      <div className="rm-slot-actions">
                        <button type="button" className="is-save" onClick={() => saveToSlot(idx)}>存入</button>
                        <button type="button" disabled={!slot} onClick={() => loadFromSlot(idx)}>载入</button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </article>
          </section>
        )}

        {!visitData && presetPanelOpen && (
          <SmoothPanel panelKey="preset-drawer" distance={6}>
            <section className="ps-ctrl-block">
              <div className="room-skin-preset-row">
                {ROOM_SKINS.map((s) => (
                  <button
                    key={s.id}
                    type="button"
                    className={`sb-theme-btn${skinId === s.id ? " is-active" : ""}`}
                    onClick={() => setSkinId(s.id)}
                  >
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
          </SmoothPanel>
        )}

        {!visitData && visitPanelOpen && (
          <SmoothPanel panelKey="visit-drawer" distance={6}>
            <section className="ps-ctrl-block" style={{ display: "flex", flexDirection: "column", gap: 8 }}>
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
                    <Copy size={12} strokeWidth={ICON_SW} />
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
            </section>
          </SmoothPanel>
        )}
      </div>

      <ExploreNotice message={notice} />
    </SubPageShell>
  );
}
