"use client";

import React, { useCallback, useRef, useState } from "react";
import {
  READING_BG_SOLID_PRESETS,
  isLightHexColor,
  type ReadingBackgroundWebConfig,
} from "@/lib/readingBackground";

type AspectPreset = "free" | "9:16" | "16:9" | "1:1";

interface Props {
  config: ReadingBackgroundWebConfig;
  onChange: (patch: Partial<ReadingBackgroundWebConfig>) => void;
  onReset: () => void;
  variant?: "reading" | "chat";
  title?: string;
}

const ASPECT_OPTIONS: ReadonlyArray<{ id: AspectPreset; label: string; ratio: number | null }> = [
  { id: "9:16", label: "9:16 竖屏", ratio: 9 / 16 },
  { id: "16:9", label: "16:9 横屏", ratio: 16 / 9 },
  { id: "1:1", label: "1:1 方形", ratio: 1 },
  { id: "free", label: "原图比例", ratio: null },
];

function cropImageToDataUrl(
  src: string,
  aspect: AspectPreset,
  zoom: number,
  offsetX: number,
  offsetY: number,
): Promise<string> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onerror = () => reject(new Error("图片解析失败"));
    img.onload = () => {
      const iw = img.naturalWidth || img.width || 1;
      const ih = img.naturalHeight || img.height || 1;
      const targetRatio =
        aspect === "9:16" ? 9 / 16 : aspect === "16:9" ? 16 / 9 : aspect === "1:1" ? 1 : iw / ih;

      // Compute base crop box at zoom=1 fitting inside the source image with targetRatio
      let baseW = iw;
      let baseH = ih;
      if (iw / ih > targetRatio) {
        baseW = ih * targetRatio;
      } else {
        baseH = iw / targetRatio;
      }
      const cropW = baseW / Math.max(1, zoom);
      const cropH = baseH / Math.max(1, zoom);
      const maxShiftX = Math.max(0, (iw - cropW) / 2);
      const maxShiftY = Math.max(0, (ih - cropH) / 2);
      const sx = (iw - cropW) / 2 + offsetX * maxShiftX;
      const sy = (ih - cropH) / 2 + offsetY * maxShiftY;

      const maxOut = 1280;
      const scale = Math.min(1, maxOut / Math.max(cropW, cropH));
      const outW = Math.max(1, Math.round(cropW * scale));
      const outH = Math.max(1, Math.round(cropH * scale));

      const canvas = document.createElement("canvas");
      canvas.width = outW;
      canvas.height = outH;
      const ctx = canvas.getContext("2d");
      if (!ctx) {
        resolve(src);
        return;
      }
      ctx.drawImage(img, sx, sy, cropW, cropH, 0, 0, outW, outH);
      resolve(canvas.toDataURL("image/jpeg", 0.84));
    };
    img.src = src;
  });
}

export default function ReadingBackgroundPanel({
  config,
  onChange,
  onReset,
  variant = "reading",
  title,
}: Props) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [rawSourceUrl, setRawSourceUrl] = useState<string | null>(null);
  const [cropOpen, setCropOpen] = useState(false);
  const [aspect, setAspect] = useState<AspectPreset>(variant === "chat" ? "9:16" : "16:9");
  const [zoom, setZoom] = useState(1);
  const [offsetX, setOffsetX] = useState(0);
  const [offsetY, setOffsetY] = useState(0);
  const [cropBusy, setCropBusy] = useState(false);
  const dragRef = useRef<{ x: number; y: number; ox: number; oy: number } | null>(null);

  const heading = title || (variant === "chat" ? "自定义聊天背景" : "自定义阅读背景");
  const customActive = config.mode !== "default";
  const lightTone = config.mode === "solid" && isLightHexColor(config.solidColorHex);

  const handleFileChange = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const result = typeof reader.result === "string" ? reader.result : "";
      if (!result) return;
      setRawSourceUrl(result);
      setZoom(1);
      setOffsetX(0);
      setOffsetY(0);
      setCropOpen(true);
    };
    reader.readAsDataURL(file);
  };

  const applyCrop = useCallback(async () => {
    const src = rawSourceUrl || config.imageDataUrl;
    if (!src) return;
    setCropBusy(true);
    try {
      const cropped = await cropImageToDataUrl(src, aspect, zoom, offsetX, offsetY);
      onChange({ mode: "image", imageDataUrl: cropped });
      setCropOpen(false);
    } catch {
      onChange({ mode: "image", imageDataUrl: src });
      setCropOpen(false);
    } finally {
      setCropBusy(false);
    }
  }, [rawSourceUrl, config.imageDataUrl, aspect, zoom, offsetX, offsetY, onChange]);

  const previewAspectCss =
    aspect === "9:16" ? "9 / 14" : aspect === "16:9" ? "16 / 9" : aspect === "1:1" ? "1 / 1" : "4 / 3";

  return (
    <section
      aria-label={heading}
      style={{
        marginTop: 12,
        paddingTop: 12,
        borderTop: "1px solid var(--line, rgba(255,255,255,0.1))",
        display: "flex",
        flexDirection: "column",
        gap: 12,
      }}
    >
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
        <strong style={{ fontSize: 13 }}>{heading}</strong>
        {customActive && (
          <button
            type="button"
            onClick={onReset}
            style={{
              background: "transparent",
              border: "none",
              color: "var(--accent, #D0B571)",
              fontSize: 12,
              cursor: "pointer",
            }}
          >
            恢复默认
          </button>
        )}
      </div>

      {/* Live Preview */}
      <div
        className={`heika-bg-preview${lightTone ? " is-light" : ""}`}
        style={{
          position: "relative",
          borderRadius: 14,
          overflow: "hidden",
          minHeight: variant === "chat" ? 132 : 112,
          padding: 14,
          background:
            config.mode === "solid"
              ? config.solidColorHex
              : "var(--surface-2, rgba(255,255,255,0.04))",
          border: "1px solid var(--line, rgba(255,255,255,0.12))",
        }}
      >
        {config.mode === "image" && config.imageDataUrl && (
          <>
            <div
              aria-hidden="true"
              style={{
                position: "absolute",
                inset: 0,
                backgroundImage: `url(${config.imageDataUrl})`,
                backgroundSize: "cover",
                backgroundPosition: "center",
                filter: config.blurPx > 0 ? `blur(${config.blurPx}px)` : undefined,
                transform: config.blurPx > 0 ? "scale(1.08)" : undefined,
                pointerEvents: "none",
              }}
            />
            <div
              aria-hidden="true"
              style={{
                position: "absolute",
                inset: 0,
                backgroundColor: `rgba(12, 13, 16, ${config.dimAlpha})`,
                pointerEvents: "none",
              }}
            />
          </>
        )}

        {variant === "chat" ? (
          <div style={{ position: "relative", zIndex: 1, display: "flex", flexDirection: "column", gap: 8 }}>
            <span
              style={{
                textAlign: "center",
                fontSize: 11,
                color: lightTone ? "rgba(24,24,28,0.62)" : "rgba(244,244,248,0.72)",
              }}
            >
              今天 10:24
            </span>
            <div
              style={{
                alignSelf: "flex-start",
                maxWidth: "82%",
                padding: "7px 11px",
                borderRadius: 12,
                fontSize: 12.5,
                background: lightTone ? "rgba(255,255,255,0.88)" : "rgba(24,26,32,0.82)",
                color: lightTone ? "#18181c" : "#f4f4f8",
              }}
            >
              这张背景的柔焦和对比度刚刚好
            </div>
            <div
              style={{
                alignSelf: "flex-end",
                maxWidth: "82%",
                padding: "7px 11px",
                borderRadius: 12,
                fontSize: 12.5,
                background: "rgba(212,180,118,0.30)",
                color: lightTone ? "#1c1a16" : "#f8f6f0",
              }}
            >
              支持纯色、上传裁切与自定义模糊度
            </div>
          </div>
        ) : (
          <div style={{ position: "relative", zIndex: 1, display: "flex", flexDirection: "column", gap: 6 }}>
            <strong
              style={{
                fontSize: 14,
                color: lightTone ? "#1c1e23" : "#f4f3ef",
              }}
            >
              阅读背景实时预览
            </strong>
            <p
              style={{
                margin: 0,
                fontSize: 12.5,
                lineHeight: 1.65,
                color: lightTone ? "rgba(28,30,35,0.78)" : "rgba(244,243,239,0.82)",
              }}
            >
              好的排版像一张安静的纸：支持纯色纸感、上传图片裁切，并可调节高斯模糊与压暗程度，文字对比度自动适配。
            </p>
          </div>
        )}
      </div>

      {/* Mode Tabs */}
      <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 8 }}>
        {(
          [
            ["default", "跟随主题"],
            ["solid", variant === "chat" ? "纯色背景" : "纯色纸感"],
            ["image", "自定义图片"],
          ] as const
        ).map(([mode, label]) => {
          const active = config.mode === mode;
          return (
            <button
              key={mode}
              type="button"
              onClick={() => (mode === "default" ? onReset() : onChange({ mode }))}
              style={{
                padding: "8px 6px",
                borderRadius: 10,
                fontSize: 12,
                fontWeight: active ? 600 : 400,
                cursor: "pointer",
                border: active
                  ? "1px solid var(--accent, #D0B571)"
                  : "1px solid var(--line, rgba(255,255,255,0.14))",
                background: active
                  ? "rgba(208, 181, 113, 0.16)"
                  : "var(--surface-2, rgba(255,255,255,0.04))",
                color: active ? "var(--accent, #D0B571)" : "inherit",
              }}
            >
              {label}
            </button>
          );
        })}
      </div>

      {/* Solid Color Presets + Custom Color Picker */}
      {config.mode === "solid" && (
        <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 8 }}>
            {READING_BG_SOLID_PRESETS.map((preset) => {
              const selected = config.solidColorHex.toLowerCase() === preset.hex.toLowerCase();
              return (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => onChange({ mode: "solid", solidColorHex: preset.hex })}
                  style={{
                    display: "flex",
                    alignItems: "center",
                    gap: 6,
                    padding: "7px 8px",
                    borderRadius: 10,
                    cursor: "pointer",
                    border: selected
                      ? "1.5px solid var(--accent, #D0B571)"
                      : "1px solid var(--line, rgba(255,255,255,0.12))",
                    background: "var(--surface-2, rgba(255,255,255,0.04))",
                    color: "inherit",
                    fontSize: 11.5,
                  }}
                >
                  <span
                    style={{
                      width: 16,
                      height: 16,
                      borderRadius: 999,
                      background: preset.hex,
                      border: "1px solid rgba(128,128,128,0.35)",
                      flexShrink: 0,
                    }}
                  />
                  <span>{preset.label}</span>
                </button>
              );
            })}
          </div>
          <label
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              padding: "7px 10px",
              borderRadius: 10,
              border: "1px solid var(--line, rgba(255,255,255,0.12))",
              background: "var(--surface-2, rgba(255,255,255,0.03))",
              fontSize: 12,
              cursor: "pointer",
            }}
          >
            <span>自定义任意纯色（{config.solidColorHex.toUpperCase()}）</span>
            <input
              type="color"
              value={/^#[0-9a-fA-F]{6}$/.test(config.solidColorHex) ? config.solidColorHex : "#121316"}
              onChange={(e) => onChange({ mode: "solid", solidColorHex: e.target.value })}
              aria-label="选择自定义纯色"
              style={{
                width: 28,
                height: 22,
                border: "none",
                background: "transparent",
                cursor: "pointer",
                padding: 0,
              }}
            />
          </label>
        </div>
      )}

      {/* Image Upload + Interactive Cropper + Blur + Dim */}
      {config.mode === "image" && (
        <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
          <input
            ref={fileInputRef}
            type="file"
            accept="image/*"
            onChange={handleFileChange}
            style={{ display: "none" }}
          />
          <div style={{ display: "flex", gap: 8 }}>
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              style={{
                flex: 1,
                padding: "9px 12px",
                borderRadius: 10,
                border: "1px dashed var(--line, rgba(255,255,255,0.22))",
                background: "var(--surface-2, rgba(255,255,255,0.04))",
                color: "inherit",
                fontSize: 12.5,
                cursor: "pointer",
              }}
            >
              {config.imageDataUrl ? "更换背景图片" : "上传本地背景图"}
            </button>
            {(rawSourceUrl || config.imageDataUrl) && (
              <button
                type="button"
                onClick={() => {
                  if (!rawSourceUrl && config.imageDataUrl) setRawSourceUrl(config.imageDataUrl);
                  setCropOpen((v) => !v);
                }}
                style={{
                  padding: "9px 12px",
                  borderRadius: 10,
                  border: "1px solid var(--line, rgba(255,255,255,0.16))",
                  background: cropOpen ? "rgba(208,181,113,0.16)" : "transparent",
                  color: cropOpen ? "var(--accent, #D0B571)" : "inherit",
                  fontSize: 12.5,
                  cursor: "pointer",
                }}
              >
                {cropOpen ? "收起裁切" : "裁切调整"}
              </button>
            )}
          </div>

          {cropOpen && (rawSourceUrl || config.imageDataUrl) && (
            <div
              className="heika-bg-cropper"
              style={{
                padding: 12,
                borderRadius: 12,
                border: "1px solid var(--line, rgba(255,255,255,0.14))",
                background: "var(--surface-2, rgba(255,255,255,0.03))",
                display: "flex",
                flexDirection: "column",
                gap: 10,
              }}
            >
              <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                {ASPECT_OPTIONS.map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setAspect(opt.id)}
                    style={{
                      padding: "4px 9px",
                      borderRadius: 8,
                      fontSize: 11.5,
                      cursor: "pointer",
                      border:
                        aspect === opt.id
                          ? "1px solid var(--accent, #D0B571)"
                          : "1px solid var(--line, rgba(255,255,255,0.12))",
                      background: aspect === opt.id ? "rgba(208,181,113,0.16)" : "transparent",
                      color: aspect === opt.id ? "var(--accent, #D0B571)" : "inherit",
                    }}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>

              <div
                style={{
                  position: "relative",
                  width: "100%",
                  maxHeight: 220,
                  aspectRatio: previewAspectCss,
                  margin: "0 auto",
                  borderRadius: 10,
                  overflow: "hidden",
                  background: "#0d0e11",
                  cursor: "grab",
                  touchAction: "none",
                  border: "1px solid rgba(255,255,255,0.18)",
                }}
                onPointerDown={(e) => {
                  (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
                  dragRef.current = { x: e.clientX, y: e.clientY, ox: offsetX, oy: offsetY };
                }}
                onPointerMove={(e) => {
                  const d = dragRef.current;
                  if (!d) return;
                  const dx = (d.x - e.clientX) / 140;
                  const dy = (d.y - e.clientY) / 140;
                  setOffsetX(Math.max(-1, Math.min(1, d.ox + dx)));
                  setOffsetY(Math.max(-1, Math.min(1, d.oy + dy)));
                }}
                onPointerUp={() => { dragRef.current = null; }}
                onPointerCancel={() => { dragRef.current = null; }}
              >
                <img
                  src={rawSourceUrl || config.imageDataUrl}
                  alt="裁切预览"
                  draggable={false}
                  style={{
                    width: "100%",
                    height: "100%",
                    objectFit: "cover",
                    objectPosition: `${50 + offsetX * 50}% ${50 + offsetY * 50}%`,
                    transform: `scale(${zoom})`,
                    userSelect: "none",
                    pointerEvents: "none",
                  }}
                />
              </div>

              <label style={{ display: "flex", flexDirection: "column", gap: 4, fontSize: 11.5 }}>
                <span>缩放裁切 · {zoom.toFixed(1)}x（可拖动预览图微调构图）</span>
                <input
                  type="range"
                  min={1}
                  max={3}
                  step={0.1}
                  value={zoom}
                  onChange={(e) => setZoom(Number(e.target.value))}
                  aria-label="裁切缩放比例"
                />
              </label>

              <div style={{ display: "flex", gap: 8, justifyContent: "flex-end" }}>
                <button
                  type="button"
                  onClick={() => setCropOpen(false)}
                  style={{
                    padding: "6px 12px",
                    borderRadius: 8,
                    border: "1px solid var(--line, rgba(255,255,255,0.14))",
                    background: "transparent",
                    color: "inherit",
                    fontSize: 12,
                    cursor: "pointer",
                  }}
                >
                  取消
                </button>
                <button
                  type="button"
                  disabled={cropBusy}
                  onClick={() => void applyCrop()}
                  style={{
                    padding: "6px 14px",
                    borderRadius: 8,
                    border: "none",
                    background: "var(--accent, #D0B571)",
                    color: "#141417",
                    fontWeight: 600,
                    fontSize: 12,
                    cursor: "pointer",
                  }}
                >
                  {cropBusy ? "裁切中…" : "确认裁切并应用"}
                </button>
              </div>
            </div>
          )}

          <label style={{ display: "flex", flexDirection: "column", gap: 4, fontSize: 12 }}>
            <span>高斯模糊 · {Math.round(config.blurPx)}px</span>
            <input
              type="range"
              min={0}
              max={24}
              step={1}
              value={config.blurPx}
              onChange={(e) => onChange({ blurPx: Number(e.target.value) })}
              aria-label="背景高斯模糊"
            />
          </label>

          <label style={{ display: "flex", flexDirection: "column", gap: 4, fontSize: 12 }}>
            <span>背景压暗 · {Math.round(config.dimAlpha * 100)}%</span>
            <input
              type="range"
              min={0.1}
              max={0.78}
              step={0.02}
              value={config.dimAlpha}
              onChange={(e) => onChange({ dimAlpha: Number(e.target.value) })}
              aria-label="背景压暗程度"
            />
          </label>
        </div>
      )}
    </section>
  );
}
