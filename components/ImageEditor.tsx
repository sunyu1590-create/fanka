"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";

type EditMode = "crop" | "rotate" | "filter" | "adjust" | "mark";

type Stroke = { color: string; width: number; points: { x: number; y: number }[] };

const PRESETS: { id: string; label: string; filter: string }[] = [
  { id: "original", label: "原图", filter: "" },
  { id: "standard", label: "标准", filter: "contrast(1.06) saturate(1.10)" },
  { id: "fresh", label: "清新", filter: "brightness(1.06) saturate(1.06) sepia(0.06) hue-rotate(-8deg)" },
  { id: "retro", label: "复古", filter: "sepia(0.38) contrast(1.06) saturate(0.90) brightness(1.02)" },
  { id: "mono", label: "黑白", filter: "grayscale(1) contrast(1.10)" },
  { id: "cool", label: "冷调", filter: "sepia(0.16) hue-rotate(170deg) saturate(1.10) brightness(1.02)" },
  { id: "warm", label: "暖调", filter: "sepia(0.24) saturate(1.14) brightness(1.03)" },
  { id: "film", label: "胶片", filter: "contrast(1.13) saturate(0.88) sepia(0.16)" },
  { id: "vivid", label: "鲜艳", filter: "saturate(1.45) contrast(1.08)" },
];

const BRUSH_COLORS = ["#FF453A", "#FFD60A", "#30D158", "#0A84FF", "#FFFFFF", "#000000"];
const ASPECTS: { id: string; label: string; ratio: number | null }[] = [
  { id: "free", label: "自由", ratio: null },
  { id: "1:1", label: "1:1", ratio: 1 },
  { id: "4:3", label: "4:3", ratio: 4 / 3 },
  { id: "16:9", label: "16:9", ratio: 16 / 9 },
];

type CropRect = { x: number; y: number; w: number; h: number };

function fullCrop(): CropRect {
  return { x: 0, y: 0, w: 1, h: 1 };
}

function loadImage(url: string, crossOrigin: "anonymous" | null = "anonymous"): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    if (crossOrigin) img.crossOrigin = crossOrigin;
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error("load failed"));
    img.src = url;
  });
}

/**
 * 网页端图片编辑器：裁剪（自由/1:1/4:3/16:9）、旋转、翻转、滤镜预设、
 * 亮度/对比度/饱和度/色温调节、涂鸦标注，完成后返回编辑结果用于保存。
 */
export default function ImageEditor({
  url,
  onCancel,
  onDone,
}: {
  url: string;
  onCancel: () => void;
  onDone: (resultUrl: string) => void;
}) {
  const [mode, setMode] = useState<EditMode>("crop");
  const [working, setWorking] = useState<HTMLCanvasElement | null>(null);
  const [loadFailed, setLoadFailed] = useState(false);
  const [taintedWarn, setTaintedWarn] = useState("");
  const [exportError, setExportError] = useState("");
  const [crop, setCrop] = useState<CropRect>(fullCrop);
  const [aspect, setAspect] = useState<string>("free");
  const [presetId, setPresetId] = useState("original");
  const [brightness, setBrightness] = useState(100);
  const [contrast, setContrast] = useState(100);
  const [saturation, setSaturation] = useState(100);
  const [warmth, setWarmth] = useState(0);
  const [brushColor, setBrushColor] = useState(BRUSH_COLORS[0]);
  const [brushWidth, setBrushWidth] = useState(0.012);
  const [strokes, setStrokes] = useState<Stroke[]>([]);
  const [busy, setBusy] = useState(false);
  const [box, setBox] = useState({ w: 0, h: 0 });
  const wrapRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const dragRef = useRef<{
    kind: "none" | "mark" | "crop-resize" | "crop-move";
    handle?: string;
    last?: { x: number; y: number };
    startCrop?: CropRect;
    startNorm?: { x: number; y: number };
  }>({ kind: "none" });

  const filterString = useMemo(() => {
    const preset = PRESETS.find((p) => p.id === presetId)?.filter || "";
    const adj = [
      `brightness(${brightness}%)`,
      `contrast(${contrast}%)`,
      `saturate(${saturation}%)`,
      warmth !== 0 ? `sepia(${Math.min(1, Math.abs(warmth) / 140)})` : "",
      warmth < 0 ? `hue-rotate(${Math.round(warmth * -0.35)}deg)` : "",
    ]
      .filter(Boolean)
      .join(" ");
    return `${preset} ${adj}`.trim();
  }, [presetId, brightness, contrast, saturation, warmth]);

  // 读取图片：优先 fetch 成 blob（依次尝试 omit、same-origin include、相对 /api/v1/media 代理），
  // 避免跨域污染 canvas 导致无法导出；实在受跨域限制时仅作预览并提示用户。
  useEffect(() => {
    let cancelled = false;
    let objectUrl = "";
    setLoadFailed(false);
    setTaintedWarn("");
    setExportError("");
    const tryFetchBlob = async (target: string, credentials: RequestCredentials) => {
      const res = await fetch(target, { credentials });
      if (!res.ok) throw new Error("fetch failed");
      const blob = await res.blob();
      if (!blob.size) throw new Error("empty blob");
      return blob;
    };
    const sameOriginMediaUrl = (() => {
      if (typeof window === "undefined") return null;
      try {
        const parsed = new URL(url, window.location.origin);
        if (parsed.pathname === "/api/v1/media" && parsed.searchParams.get("path")) {
          return `/api/v1/media${parsed.search}`;
        }
      } catch {
        /* ignore */
      }
      return null;
    })();
    (async () => {
      try {
        let src = url;
        let cleanBlob = false;
        const attempts: Array<{ target: string; creds: RequestCredentials }> = url.startsWith("blob:") || url.startsWith("data:")
          ? []
          : [
              { target: url, creds: "omit" },
              { target: url, creds: "include" },
              ...(sameOriginMediaUrl && sameOriginMediaUrl !== url
                ? [{ target: sameOriginMediaUrl, creds: "include" as RequestCredentials }]
                : []),
            ];
        for (const attempt of attempts) {
          try {
            const blob = await tryFetchBlob(attempt.target, attempt.creds);
            if (cancelled) return;
            objectUrl = URL.createObjectURL(blob);
            src = objectUrl;
            cleanBlob = true;
            break;
          } catch {
            /* try next fallback */
          }
        }
        let img: HTMLImageElement;
        if (cleanBlob || url.startsWith("blob:") || url.startsWith("data:")) {
          img = await loadImage(src, "anonymous");
        } else {
          try {
            img = await loadImage(src, "anonymous");
          } catch {
            img = await loadImage(src, null);
            if (!cancelled) setTaintedWarn("当前图片受跨域安全限制，预览可编辑但可能无法导出保存");
          }
        }
        if (cancelled) return;
        const maxSide = 2400;
        const scale = Math.min(1, maxSide / Math.max(img.naturalWidth, img.naturalHeight));
        const c = document.createElement("canvas");
        c.width = Math.max(1, Math.round(img.naturalWidth * scale));
        c.height = Math.max(1, Math.round(img.naturalHeight * scale));
        const ctx = c.getContext("2d");
        if (!ctx) throw new Error("no ctx");
        ctx.drawImage(img, 0, 0, c.width, c.height);
        setWorking(c);
      } catch {
        if (!cancelled) setLoadFailed(true);
      }
    })();
    return () => {
      cancelled = true;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [url]);

  // 预区域尺寸
  useEffect(() => {
    const el = wrapRef.current;
    if (!el) return;
    const update = () => setBox({ w: el.clientWidth, h: el.clientHeight });
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const fit = useMemo(() => {
    if (!working || box.w <= 0 || box.h <= 0) return { scale: 1, w: 0, h: 0 };
    const pad = 20;
    const scale = Math.min((box.w - pad * 2) / working.width, (box.h - pad * 2) / working.height, 1.8);
    return { scale, w: working.width * scale, h: working.height * scale };
  }, [working, box]);

  // 渲染预览
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !working || fit.w <= 0) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const cssW = Math.max(1, Math.round(fit.w));
    const cssH = Math.max(1, Math.round(fit.h));
    canvas.width = Math.round(cssW * dpr);
    canvas.height = Math.round(cssH * dpr);
    canvas.style.width = `${cssW}px`;
    canvas.style.height = `${cssH}px`;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, cssW, cssH);
    ctx.save();
    try {
      ctx.filter = filterString || "none";
    } catch {
      /* ignore */
    }
    ctx.drawImage(working, 0, 0, cssW, cssH);
    ctx.restore();

    // 涂鸦
    for (const stroke of strokes) {
      if (!stroke.points.length) continue;
      ctx.save();
      try {
        ctx.filter = "none";
      } catch {
        /* ignore */
      }
      ctx.strokeStyle = stroke.color;
      ctx.fillStyle = stroke.color;
      ctx.lineWidth = Math.max(1, stroke.width * cssW);
      ctx.lineCap = "round";
      ctx.lineJoin = "round";
      if (stroke.points.length === 1) {
        const p = stroke.points[0];
        ctx.beginPath();
        ctx.arc(p.x * cssW, p.y * cssH, Math.max(1, (stroke.width * cssW) / 2), 0, Math.PI * 2);
        ctx.fill();
      } else {
        ctx.beginPath();
        stroke.points.forEach((p, i) => {
          const x = p.x * cssW;
          const y = p.y * cssH;
          if (i === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        });
        ctx.stroke();
      }
      ctx.restore();
    }

    // 裁剪遮罩
    if (mode === "crop") {
      const l = crop.x * cssW;
      const t = crop.y * cssH;
      const r = (crop.x + crop.w) * cssW;
      const b = (crop.y + crop.h) * cssH;
      ctx.fillStyle = "rgba(0,0,0,.55)";
      ctx.fillRect(0, 0, cssW, Math.max(0, t));
      ctx.fillRect(0, b, cssW, Math.max(0, cssH - b));
      ctx.fillRect(0, t, Math.max(0, l), Math.max(0, b - t));
      ctx.fillRect(r, t, Math.max(0, cssW - r), Math.max(0, b - t));
      ctx.strokeStyle = "#fff";
      ctx.lineWidth = 2;
      ctx.strokeRect(l, t, r - l, b - t);
      ctx.strokeStyle = "rgba(255,255,255,.35)";
      ctx.lineWidth = 1;
      for (let i = 1; i < 3; i++) {
        const gx = l + ((r - l) * i) / 3;
        const gy = t + ((b - t) * i) / 3;
        ctx.beginPath();
        ctx.moveTo(gx, t);
        ctx.lineTo(gx, b);
        ctx.moveTo(l, gy);
        ctx.lineTo(r, gy);
        ctx.stroke();
      }
      ctx.fillStyle = "#fff";
      for (const [hx, hy] of [
        [l, t],
        [r, t],
        [l, b],
        [r, b],
      ]) {
        ctx.beginPath();
        ctx.arc(hx, hy, 7, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }, [working, fit, strokes, crop, mode, filterString]);

  const rotate = useCallback(
    (deg: number) => {
      if (!working) return;
      const c = document.createElement("canvas");
      const swap = Math.abs(deg) === 90;
      c.width = swap ? working.height : working.width;
      c.height = swap ? working.width : working.height;
      const ctx = c.getContext("2d");
      if (!ctx) return;
      ctx.translate(c.width / 2, c.height / 2);
      ctx.rotate((deg * Math.PI) / 180);
      ctx.drawImage(working, -working.width / 2, -working.height / 2);
      setWorking(c);
      setCrop(fullCrop());
      setAspect("free");
      setStrokes([]);
    },
    [working],
  );

  const flip = useCallback(
    (horizontal: boolean) => {
      if (!working) return;
      const c = document.createElement("canvas");
      c.width = working.width;
      c.height = working.height;
      const ctx = c.getContext("2d");
      if (!ctx) return;
      ctx.translate(horizontal ? c.width : 0, horizontal ? 0 : c.height);
      ctx.scale(horizontal ? -1 : 1, horizontal ? 1 : -1);
      ctx.drawImage(working, 0, 0);
      setWorking(c);
      setStrokes([]);
    },
    [working],
  );

  const applyAspect = (id: string) => {
    setAspect(id);
    if (!working) return;
    const a = ASPECTS.find((x) => x.id === id)?.ratio;
    if (!a) {
      setCrop(fullCrop());
      return;
    }
    const imgRatio = working.width / working.height;
    const w = a / imgRatio > 1 ? 1 : a / imgRatio;
    const h = a / imgRatio > 1 ? imgRatio / a : 1;
    setCrop({ x: (1 - w) / 2, y: (1 - h) / 2, w, h });
  };

  const resetAll = () => {
    setCrop(fullCrop());
    setAspect("free");
    setPresetId("original");
    setBrightness(100);
    setContrast(100);
    setSaturation(100);
    setWarmth(0);
    setStrokes([]);
  };

  const normPoint = (event: React.PointerEvent<HTMLCanvasElement>) => {
    const rect = event.currentTarget.getBoundingClientRect();
    return {
      x: Math.min(1, Math.max(0, (event.clientX - rect.left) / Math.max(1, rect.width))),
      y: Math.min(1, Math.max(0, (event.clientY - rect.top) / Math.max(1, rect.height))),
      rect,
    };
  };

  const hitHandle = (event: React.PointerEvent<HTMLCanvasElement>) => {
    const { x, y, rect } = normPoint(event);
    const l = crop.x;
    const t = crop.y;
    const r = crop.x + crop.w;
    const b = crop.y + crop.h;
    const handles: Record<string, { x: number; y: number }> = {
      nw: { x: l, y: t },
      ne: { x: r, y: t },
      sw: { x: l, y: b },
      se: { x: r, y: b },
    };
    const thresholdX = 22 / Math.max(1, rect.width);
    const thresholdY = 22 / Math.max(1, rect.height);
    for (const [name, p] of Object.entries(handles)) {
      if (Math.abs(x - p.x) <= thresholdX && Math.abs(y - p.y) <= thresholdY) return name;
    }
    if (x > l && x < r && y > t && y < b) return "inside";
    return null;
  };

  const onPointerDown = (event: React.PointerEvent<HTMLCanvasElement>) => {
    if (!working) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    if (mode === "mark") {
      const { x, y } = normPoint(event);
      setStrokes((prev) => [...prev, { color: brushColor, width: brushWidth, points: [{ x, y }] }]);
      dragRef.current = { kind: "mark" };
      return;
    }
    if (mode === "crop") {
      const hit = hitHandle(event);
      if (!hit) return;
      const { x, y } = normPoint(event);
      dragRef.current = {
        kind: hit === "inside" ? "crop-move" : "crop-resize",
        handle: hit,
        startCrop: crop,
        startNorm: { x, y },
      };
    }
  };

  const onPointerMove = (event: React.PointerEvent<HTMLCanvasElement>) => {
    const drag = dragRef.current;
    if (drag.kind === "none") return;
    const { x, y } = normPoint(event);
    if (drag.kind === "mark") {
      setStrokes((prev) => {
        if (!prev.length) return prev;
        const last = prev[prev.length - 1];
        const next = { ...last, points: [...last.points, { x, y }] };
        return [...prev.slice(0, -1), next];
      });
      return;
    }
    const start = drag.startCrop;
    if (!start || !drag.startNorm) return;
    if (drag.kind === "crop-move") {
      const dx = x - drag.startNorm.x;
      const dy = y - drag.startNorm.y;
      setCrop({
        ...start,
        x: Math.min(1 - start.w, Math.max(0, start.x + dx)),
        y: Math.min(1 - start.h, Math.max(0, start.y + dy)),
      });
      return;
    }
    const minSize = 0.08;
    let l = start.x;
    let t = start.y;
    let r = start.x + start.w;
    let b = start.y + start.h;
    const hnd = drag.handle || "";
    if (hnd.includes("w")) l = Math.min(x, r - minSize);
    if (hnd.includes("e")) r = Math.max(x, l + minSize);
    if (hnd.includes("n")) t = Math.min(y, b - minSize);
    if (hnd.includes("s")) b = Math.max(y, t + minSize);
    l = Math.max(0, l);
    t = Math.max(0, t);
    r = Math.min(1, r);
    b = Math.min(1, b);
    let nw = Math.max(minSize, r - l);
    let nh = Math.max(minSize, b - t);
    const ratio = ASPECTS.find((a) => a.id === aspect)?.ratio ?? null;
    if (ratio && working) {
      const imgRatio = working.width / working.height;
      const target = ratio / imgRatio; // normalized width / height
      if (nw / nh > target) nw = nh * target;
      else nh = nw / target;
      if (hnd.includes("w")) l = r - nw;
      if (hnd.includes("n")) t = b - nh;
      if (l < 0) {
        l = 0;
        nw = Math.max(minSize, r - l);
        nh = nw / target;
      }
      if (t < 0) {
        t = 0;
        nh = Math.max(minSize, b - t);
        nw = nh * target;
      }
      if (l + nw > 1) {
        nw = 1 - l;
        nh = nw / target;
      }
      if (t + nh > 1) {
        nh = 1 - t;
        nw = nh * target;
      }
    }
    setCrop({ x: l, y: t, w: Math.min(nw, 1 - l), h: Math.min(nh, 1 - t) });
  };

  const onPointerUp = () => {
    dragRef.current = { kind: "none" };
  };

  const finish = async () => {
    if (!working || busy) return;
    setBusy(true);
    setExportError("");
    try {
      const sw = Math.max(1, Math.round(working.width * crop.w));
      const sh = Math.max(1, Math.round(working.height * crop.h));
      const sx = Math.round(working.width * crop.x);
      const sy = Math.round(working.height * crop.y);
      const out = document.createElement("canvas");
      out.width = sw;
      out.height = sh;
      const ctx = out.getContext("2d");
      if (!ctx) throw new Error("画布上下文不可用");
      try {
        ctx.filter = filterString || "none";
      } catch {
        /* ignore */
      }
      ctx.drawImage(working, sx, sy, sw, sh, 0, 0, sw, sh);
      ctx.filter = "none";
      // 在输出画布像素坐标系 (sw × sh) 上绘制涂鸦标注并按裁剪范围裁剪
      ctx.save();
      ctx.beginPath();
      ctx.rect(0, 0, sw, sh);
      ctx.clip();
      for (const stroke of strokes) {
        if (!stroke.points.length) continue;
        ctx.strokeStyle = stroke.color;
        ctx.fillStyle = stroke.color;
        ctx.lineWidth = Math.max(1, stroke.width * working.width);
        ctx.lineCap = "round";
        ctx.lineJoin = "round";
        const pts = stroke.points.map((p) => ({
          x: p.x * working.width - sx,
          y: p.y * working.height - sy,
        }));
        if (pts.length === 1) {
          ctx.beginPath();
          ctx.arc(pts[0].x, pts[0].y, Math.max(1, ctx.lineWidth / 2), 0, Math.PI * 2);
          ctx.fill();
        } else {
          ctx.beginPath();
          ctx.moveTo(pts[0].x, pts[0].y);
          pts.slice(1).forEach((p) => ctx.lineTo(p.x, p.y));
          ctx.stroke();
        }
      }
      ctx.restore();
      const blob = await new Promise<Blob | null>((resolve, reject) => {
        try {
          out.toBlob((res) => resolve(res), "image/png", 0.95);
        } catch (err) {
          reject(err);
        }
      });
      if (!blob) throw new Error("生成编辑图片失败，请重试");
      onDone(URL.createObjectURL(blob));
    } catch (err) {
      const msg =
        err instanceof DOMException && err.name === "SecurityError"
          ? "图片受跨域安全限制，无法导出编辑结果，请先保存原图"
          : err instanceof Error && err.message
            ? `导出失败：${err.message}`
            : "导出编辑图片失败，请重试";
      setExportError(msg);
      setBusy(false);
    }
  };

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.stopPropagation();
        onCancel();
      }
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [onCancel]);

  return (
    <div className="hie-root" role="dialog" aria-modal="true" aria-label="编辑图片">
      <div className="hie-top">
        <button type="button" className="hie-pill" onClick={onCancel}>取消</button>
        <span className="hie-title">编辑图片</span>
        <button type="button" className="hie-pill hie-pill-primary" onClick={() => void finish()} disabled={!working || busy}>
          {busy ? "导出中…" : "完成"}
        </button>
      </div>

      <div className="hie-stage" ref={wrapRef}>
        {loadFailed ? (
          <p className="hie-failed">图片加载失败，无法编辑</p>
        ) : !working ? (
          <span className="hie-loading">正在载入原图…</span>
        ) : (
          <canvas
            ref={canvasRef}
            className={`hie-canvas${mode === "mark" ? " is-mark" : mode === "crop" ? " is-crop" : ""}`}
            onPointerDown={onPointerDown}
            onPointerMove={onPointerMove}
            onPointerUp={onPointerUp}
            onPointerCancel={onPointerUp}
          />
        )}
      </div>

      <div className="hie-panel">
        {(exportError || taintedWarn) && (
          <div
            role={exportError ? "alert" : "status"}
            style={{
              margin: "0 0 8px",
              padding: "7px 10px",
              borderRadius: 10,
              fontSize: 12,
              lineHeight: 1.4,
              color: exportError ? "#ffb4ae" : "#ffe08a",
              background: exportError ? "rgba(255, 69, 58, 0.16)" : "rgba(255, 214, 10, 0.12)",
              border: exportError ? "1px solid rgba(255, 69, 58, 0.35)" : "1px solid rgba(255, 214, 10, 0.28)",
            }}
          >
            {exportError || taintedWarn}
          </div>
        )}
        <div className="hie-tabs">
          {(
            [
              ["crop", "裁剪"],
              ["rotate", "旋转"],
              ["filter", "滤镜"],
              ["adjust", "调节"],
              ["mark", "标注"],
            ] as [EditMode, string][]
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              className={`hie-tab${mode === id ? " is-active" : ""}`}
              onClick={() => setMode(id)}
            >
              {label}
            </button>
          ))}
          <span className="hie-tab-space" />
          <button type="button" className="hie-tab hie-tab-ghost" onClick={resetAll}>重置</button>
        </div>

        {mode === "crop" && (
          <div className="hie-row hie-row-wrap">
            {ASPECTS.map((item) => (
              <button
                key={item.id}
                type="button"
                className={`hie-chip${aspect === item.id ? " is-active" : ""}`}
                onClick={() => applyAspect(item.id)}
              >
                {item.label}
              </button>
            ))}
          </div>
        )}

        {mode === "rotate" && (
          <div className="hie-row hie-row-wrap">
            <button type="button" className="hie-chip" onClick={() => rotate(-90)}>向左旋转 90°</button>
            <button type="button" className="hie-chip" onClick={() => rotate(90)}>向右旋转 90°</button>
            <button type="button" className="hie-chip" onClick={() => flip(true)}>水平翻转</button>
            <button type="button" className="hie-chip" onClick={() => flip(false)}>垂直翻转</button>
          </div>
        )}

        {mode === "filter" && (
          <div className="hie-row hie-row-scroll">
            {PRESETS.map((p) => (
              <button
                key={p.id}
                type="button"
                className={`hie-chip${presetId === p.id ? " is-active" : ""}`}
                onClick={() => setPresetId(p.id)}
              >
                {p.label}
              </button>
            ))}
          </div>
        )}

        {mode === "adjust" && (
          <div className="hie-sliders">
            {(
              [
                ["亮度", brightness, 50, 150, setBrightness],
                ["对比度", contrast, 50, 150, setContrast],
                ["饱和度", saturation, 0, 200, setSaturation],
                ["色温", warmth, -100, 100, setWarmth],
              ] as [string, number, number, number, (v: number) => void][]
            ).map(([label, value, min, max, setter]) => (
              <label key={label} className="hie-slider">
                <span>{label}</span>
                <input type="range" min={min} max={max} value={value} onChange={(e) => setter(Number(e.target.value))} />
                <b>{Math.round(value)}</b>
              </label>
            ))}
          </div>
        )}

        {mode === "mark" && (
          <div className="hie-mark">
            <div className="hie-swatches">
              {BRUSH_COLORS.map((color) => (
                <button
                  key={color}
                  type="button"
                  aria-label={`画笔颜色 ${color}`}
                  className={`hie-swatch${brushColor === color ? " is-active" : ""}`}
                  style={{ background: color }}
                  onClick={() => setBrushColor(color)}
                />
              ))}
            </div>
            <label className="hie-slider hie-slider-brush">
              <span>笔触</span>
              <input type="range" min={4} max={36} value={Math.round(brushWidth * 1000)} onChange={(e) => setBrushWidth(Number(e.target.value) / 1000)} />
            </label>
            <div className="hie-mark-actions">
              <button type="button" className="hie-chip" onClick={() => setStrokes((prev) => prev.slice(0, -1))} disabled={!strokes.length}>撤销</button>
              <button type="button" className="hie-chip" onClick={() => setStrokes([])} disabled={!strokes.length}>清空</button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
