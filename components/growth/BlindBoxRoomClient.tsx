"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Copy, Heart, Save, Trash2, Users } from "lucide-react";
import { motion } from "motion/react";
import { cloudFetch } from "@/lib/cloud";
import { BLIND_BOX_BY_ID, ROOM_FURNITURE, ROOM_SKINS } from "@/lib/arcade-catalog";
import AnimatedNotice from "../AnimatedNotice";
import { SpringTile } from "./MotionArcade";
import SafeStickerImg from "./SafeStickerImg";
import SubPageShell from "./SubPageShell";

type PlacedRoomItem = {
  uid: string;
  kind: "furn" | "box";
  id: string;
  x: number;
  y: number;
  scale: number;
};

type VisitData = {
  code: string;
  nickname: string;
  ownedCount: number;
  hugs: number;
  roomLayout: PlacedRoomItem[];
  roomSkin: string;
  isSelf: boolean;
};

const DEFAULT_ROOM: PlacedRoomItem[] = [
  { uid: "d-win", kind: "furn", id: "furn-window", x: 52, y: 31, scale: 1.15 },
  { uid: "d-rug", kind: "furn", id: "furn-rug", x: 46, y: 76, scale: 1.38 },
  { uid: "d-sofa", kind: "furn", id: "furn-sofa", x: 45, y: 63, scale: 1.15 },
  { uid: "d-plant", kind: "furn", id: "furn-plant", x: 80, y: 65, scale: 0.96 },
];

export default function BlindBoxRoomClient() {
  const [signedIn, setSignedIn] = useState(false);
  const [skinId, setSkinId] = useState("cream");
  const [layout, setLayout] = useState<PlacedRoomItem[]>(DEFAULT_ROOM);
  const [ownedIds, setOwnedIds] = useState<string[]>([]);
  const [showcaseCode, setShowcaseCode] = useState<string | null>(null);
  const [hugs, setHugs] = useState(0);
  const [selectedUid, setSelectedUid] = useState<string | null>(null);
  const [trayTab, setTrayTab] = useState<"furn" | "box">("furn");
  const [visitCode, setVisitCode] = useState("");
  const [visitData, setVisitData] = useState<VisitData | null>(null);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState("");
  const stageRef = useRef<HTMLDivElement>(null);
  const dragRef = useRef<{ uid: string; sx: number; sy: number; ox: number; oy: number } | null>(null);

  const showNotice = useCallback((msg: string) => {
    setNotice(msg);
    window.setTimeout(() => setNotice((c) => (c === msg ? "" : c)), 2500);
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
        setHugs(Number(d.showcaseHugs || 0));
      })
      .catch(() => {});
  }, []);

  const skin = ROOM_SKINS.find((s) => s.id === (visitData ? visitData.roomSkin : skinId)) || ROOM_SKINS[0];
  const activeItems = visitData ? visitData.roomLayout : layout;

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
    const uid = `rm-${Date.now()}-${Math.floor(Math.random() * 999)}`;
    setLayout((prev) => [...prev.slice(-23), { uid, kind, id, x: 35 + Math.random() * 30, y: 55 + Math.random() * 20, scale: 1 }]);
    setSelectedUid(uid);
  };

  const onPointerDownItem = (e: React.PointerEvent, it: PlacedRoomItem) => {
    if (visitData) return;
    e.stopPropagation();
    setSelectedUid(it.uid);
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    dragRef.current = { uid: it.uid, sx: e.clientX, sy: e.clientY, ox: it.x, oy: it.y };
  };

  const onPointerMove = (e: React.PointerEvent) => {
    if (!dragRef.current || !stageRef.current || visitData) return;
    const rect = stageRef.current.getBoundingClientRect();
    const dx = ((e.clientX - dragRef.current.sx) / rect.width) * 100;
    const dy = ((e.clientY - dragRef.current.sy) / rect.height) * 100;
    const nx = Math.min(92, Math.max(8, dragRef.current.ox + dx));
    const ny = Math.min(90, Math.max(14, dragRef.current.oy + dy));
    const uid = dragRef.current.uid;
    setLayout((prev) => prev.map((it) => (it.uid === uid ? { ...it, x: nx, y: ny } : it)));
  };

  const onPointerUp = () => {
    dragRef.current = null;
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
      showNotice(json.data?.notice || "小屋已保存");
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

  const selectedItem = layout.find((i) => i.uid === selectedUid) || null;
  const ownedBoxes = ownedIds.map((id) => BLIND_BOX_BY_ID.get(id)).filter((x): x is NonNullable<typeof x> => Boolean(x));

  return (
    <SubPageShell
      title={visitData ? `${visitData.nickname} 的小屋` : "我的盲盒小屋"}
      accent="amber"
      right={
        visitData ? (
          <button type="button" className="ex-sub-pill-btn" onClick={() => setVisitData(null)}>返回我家</button>
        ) : (
          <button type="button" className="ex-sub-pill-btn" disabled={saving} onClick={() => void saveRoom()}>
            <Save size={14} />
            <span>{saving ? "保存中" : "保存"}</span>
          </button>
        )
      }
    >
      <SpringTile index={0}>
        <div
          ref={stageRef}
          className="room-stage"
          style={{ background: skin.wall, color: skin.ink }}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerUp}
          onPointerDown={() => setSelectedUid(null)}
        >
          <span className="room-hug-badge">
            <Heart size={13} />
            <span>{visitData ? visitData.hugs : hugs} 抱抱</span>
          </span>

          {activeItems.map((it) => {
            const img = resolveImage(it);
            if (!img) return null;
            return (
              <motion.div
                key={it.uid}
                className={`room-item${selectedUid === it.uid && !visitData ? " is-selected" : ""}`}
                style={{ left: `${it.x}%`, top: `${it.y}%` }}
                initial={{ scale: 0.72, opacity: 0 }}
                animate={{ scale: it.scale, opacity: 1 }}
                transition={{ type: "spring", stiffness: 360, damping: 20 }}
                onPointerDown={(e) => onPointerDownItem(e, it)}
              >
                <SafeStickerImg src={img} alt={resolveLabel(it)} draggable={false} />
              </motion.div>
            );
          })}
        </div>

        {!visitData && selectedItem && (
          <div className="sb-dock-panel">
            <div className="sb-dock-sliders">
              <label>
                <span>大小</span>
                <input
                  type="range"
                  min="0.55"
                  max="1.75"
                  step="0.05"
                  value={selectedItem.scale}
                  onChange={(e) => {
                    const v = Number(e.target.value);
                    setLayout((prev) => prev.map((it) => (it.uid === selectedUid ? { ...it, scale: v } : it)));
                  }}
                />
              </label>
            </div>
            <div className="sb-dock-actions">
              <button
                type="button"
                className="sb-dock-btn is-danger"
                onClick={() => {
                  setLayout((prev) => prev.filter((it) => it.uid !== selectedUid));
                  setSelectedUid(null);
                }}
              >
                <Trash2 size={14} />
                <span>收起</span>
              </button>
            </div>
          </div>
        )}

        {visitData && !visitData.isSelf && (
          <div className="room-visit-bar">
            <span>已收藏 {visitData.ownedCount} 款盲盒</span>
            <button type="button" className="growth-btn-primary" onClick={() => void sendHug()}>
              <Heart size={15} />
              <span>贴一个暖心抱抱</span>
            </button>
          </div>
        )}

        {!visitData && (
          <>
            <section className="ps-ctrl-block" style={{ marginTop: 12 }}>
              <div className="ps-ctrl-label">墙面色调</div>
              <div className="sb-theme-row">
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
            </section>

            <section className="ps-ctrl-block">
              <div className="sb-tabs">
                <button type="button" className={trayTab === "furn" ? "is-active" : ""} onClick={() => setTrayTab("furn")}>
                  家具陈设 ({ROOM_FURNITURE.length})
                </button>
                <button type="button" className={trayTab === "box" ? "is-active" : ""} onClick={() => setTrayTab("box")}>
                  我的盲盒 ({ownedBoxes.length})
                </button>
              </div>
              <div className="sb-asset-grid">
                {trayTab === "furn"
                  ? ROOM_FURNITURE.map((f) => (
                      <button key={f.id} type="button" className="sb-asset-btn" onClick={() => addItem("furn", f.id)}>
                        <SafeStickerImg src={f.image} alt={f.name} />
                        <span>{f.name}</span>
                      </button>
                    ))
                  : ownedBoxes.length === 0
                    ? <p className="sb-empty">还没有拆开的盲盒，去扭蛋机摇一颗就能摆进来</p>
                    : ownedBoxes.map((b) => (
                        <button key={b.id} type="button" className="sb-asset-btn" onClick={() => addItem("box", b.id)}>
                          <SafeStickerImg src={b.image} alt={b.name} />
                          <span>{b.name}</span>
                        </button>
                      ))}
              </div>
            </section>

            <section className="ps-ctrl-block">
              <div className="ps-ctrl-label">
                <Users size={13} style={{ display: "inline", verticalAlign: "-2px", marginRight: 5 }} />
                串门参观口令
              </div>
              {showcaseCode && (
                <div className="room-code-row">
                  <span>我的口令：<strong>{showcaseCode}</strong></span>
                  <button
                    type="button"
                    className="ps-mini-shuffle"
                    onClick={() => {
                      void navigator.clipboard?.writeText(showcaseCode);
                      showNotice("已复制参观口令");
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
                  maxLength={8}
                  placeholder="输入朋友的 6 位口令"
                  value={visitCode}
                  onChange={(e) => setVisitCode(e.target.value.toUpperCase())}
                  className="ps-custom-input"
                />
                <button type="button" className="growth-btn-ghost" onClick={() => void visitFriend()}>串门</button>
              </div>
            </section>
          </>
        )}
      </SpringTile>
      <AnimatedNotice message={notice} />
    </SubPageShell>
  );
}
