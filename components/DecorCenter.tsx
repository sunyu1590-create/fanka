"use client";

import "@/app/decor-center.css";
import { type CSSProperties, useCallback, useEffect, useRef, useState } from "react";
import {
  AlertTriangle, ArrowLeft, Check, ChevronDown, ChevronRight, ChevronUp, Compass, Copy, Download, Eye, Heart,
  Home, Image as ImageIcon, Layers, MessageSquare, Palette, Redo2, RotateCcw, Search, Send, ShieldCheck,
  Sparkles, Trash2, Undo2, Upload, UserRound, X,
} from "lucide-react";
import { cloudFetch, cloudRequest } from "@/lib/cloud";
import { contrastRatio, hexLuminance, isLowContrast } from "@/lib/decor/contrast";
import { blobToFile, renderBackdrop, renderIcon } from "@/lib/decor/image";
import { uploadDecorAsset } from "@/lib/decor/upload";
import { OFFICIAL_PRESETS } from "@/lib/decor/official";
import { saveDecor, useDecor, isDecorAppEmbed, installDecorAppliedHook } from "@/lib/decor/store";
import {
  DECOR_ICON_SLOTS, SLOT_LABELS, DEFAULT_BOTTOM_BAR, DEFAULT_CARD, normalizeBottomBar, normalizeCard,
  paletteFor, safeColor, hexToRgb, withAlpha,
  type BottomBarConfig, type BottomBarPalette, type CardConfig, type CardPalette,
  type DecorConfig, type DecorIconSlot, type DecorTheme,
} from "@/lib/decor/types";

/**
 * 三个主入口：发现装扮 / 我的装扮 / 创作工坊。
 * 二级内容用分段控件承载，层级压到两层。
 */
type Tab = "discover" | "mine" | "studio";
type DiscoverSection = "official" | "community";
type MineSection = "active" | "favorite" | "submissions";
type LegacyTab = "official" | "community" | "submissions";
type KindFilter = "all" | "bottom" | "card";
type PreviewBackdrop = "dark" | "light" | "photo";
type WorkingState = { bottomBar: BottomBarConfig; card: CardConfig };

const TABS: { id: Tab; label: string }[] = [
  { id: "discover", label: "发现装扮" },
  { id: "mine", label: "我的装扮" },
  { id: "studio", label: "创作工坊" },
];

const DISCOVER_SECTIONS: { id: DiscoverSection; label: string }[] = [
  { id: "official", label: "官方精选" },
  { id: "community", label: "玩家工坊" },
];

const MINE_SECTIONS: { id: MineSection; label: string }[] = [
  { id: "active", label: "正在使用" },
  { id: "favorite", label: "我的收藏" },
  { id: "submissions", label: "我的投稿" },
];

const BACKDROP_OPTIONS: { id: PreviewBackdrop; label: string }[] = [
  { id: "dark", label: "深色底" },
  { id: "light", label: "浅色底" },
  { id: "photo", label: "图片底" },
];

const TEXTURE_OPTIONS: { value: CardPalette["texture"]; label: string }[] = [
  { value: "none", label: "无纹理" },
  { value: "linen", label: "细斜线" },
  { value: "dots", label: "稀疏点阵" },
  { value: "grid", label: "精细方格" },
  { value: "paper", label: "纸张颗粒" },
  { value: "noise", label: "磨砂噪点" },
  { value: "rings", label: "同心圆" },
  { value: "diamonds", label: "几何菱形" },
];

const PATTERN_OPTIONS: { value: CardPalette["pattern"]; label: string }[] = [
  { value: "none", label: "无" },
  { value: "monogram", label: "字母 H" },
  { value: "diamond", label: "菱形" },
  { value: "frame", label: "内框" },
];

const STATUS_LABEL: Record<string, string> = { pending: "审核中", approved: "已上架", rejected: "需修改", delisted: "已下架" };

/** 没有上传自定义图标时，预览用底栏真实的内置图标占位，避免出现一排空方块。 */
const SLOT_GLYPH = { home: Home, discover: Compass, messages: MessageSquare, mine: UserRound } as const;

const RECENT_COLORS_KEY = "heika-decor-recent-colors";
const MAX_RECENT_COLORS = 8;
const MAX_HISTORY = 20;

/** 40 个去重后的克制色板：黑曜/中性灰/暖纸白/品牌金/低饱和松绿石板陶土。 */
const COLOR_SWATCHES = [
  "#0B0D0F", "#12151A", "#171A1E", "#1C2227", "#242830", "#2C3238", "#333A42", "#3A4148",
  "#4B535B", "#5A6068", "#6B7480", "#8A8F95", "#A7ADB4", "#C4CBD1", "#E3E6E8", "#F4F4F1",
  "#D9D4C7", "#EDEBE4", "#F7F5EF", "#FBFAF7", "#FFFFFF", "#E9D9AE", "#D8C28D", "#C9A961",
  "#B8954A", "#93762F", "#8A6E28", "#6B5416", "#3B2F14", "#C4DEC9", "#7C8F79", "#4F6B57",
  "#2F4638", "#18231F", "#7A8CA8", "#3F5566", "#243240", "#B7654F", "#8C4A3C", "#5A2E26",
];

function useMode(): "dark" | "light" {
  const [mode, setMode] = useState<"dark" | "light">("dark");
  useEffect(() => {
    const read = () => setMode(document.documentElement.dataset.theme === "light" ? "light" : "dark");
    read();
    const observer = new MutationObserver(read);
    observer.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
    return () => observer.disconnect();
  }, []);
  return mode;
}

function sameColor(a: string, b: string) {
  return a.replace("#", "").toLowerCase() === b.replace("#", "").toLowerCase();
}

function normalizeHex(value: string): string | null {
  const cleaned = value.trim().replace(/^#/, "");
  if (/^[0-9a-f]{6}$/i.test(cleaned)) return `#${cleaned.toUpperCase()}`;
  if (/^[0-9a-f]{3}$/i.test(cleaned)) {
    return `#${cleaned.split("").map((ch) => ch + ch).join("").toUpperCase()}`;
  }
  return null;
}

function loadRecentColors(): string[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(RECENT_COLORS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const result: string[] = [];
    for (const item of parsed) {
      if (typeof item !== "string") continue;
      const hex = normalizeHex(item);
      if (hex && !result.some((existing) => sameColor(existing, hex))) {
        result.push(hex);
        if (result.length >= MAX_RECENT_COLORS) break;
      }
    }
    return result;
  } catch {
    return [];
  }
}

function persistRecentColor(color: string, current: string[]): string[] {
  const hex = normalizeHex(color);
  if (!hex) return current;
  const next = [hex, ...current.filter((item) => !sameColor(item, hex))].slice(0, MAX_RECENT_COLORS);
  try {
    window.localStorage.setItem(RECENT_COLORS_KEY, JSON.stringify(next));
  } catch {
    /* 隐私模式或存储受限时忽略持久化 */
  }
  return next;
}

function hexToHsl(hex: string): [number, number, number] {
  const [rRaw, gRaw, bRaw] = hexToRgb(normalizeHex(hex) || "#000000");
  const r = rRaw / 255;
  const g = gRaw / 255;
  const b = bRaw / 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const l = (max + min) / 2;
  if (max === min) return [0, 0, l];
  const d = max - min;
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  let h = 0;
  if (max === r) h = (g - b) / d + (g < b ? 6 : 0);
  else if (max === g) h = (b - r) / d + 2;
  else h = (r - g) / d + 4;
  return [h * 60, s, l];
}

function hslToHex(h: number, s: number, l: number): string {
  const hue = ((h % 360) + 360) % 360;
  const sat = Math.min(1, Math.max(0, s));
  const lig = Math.min(1, Math.max(0, l));
  const c = (1 - Math.abs(2 * lig - 1)) * sat;
  const x = c * (1 - Math.abs(((hue / 60) % 2) - 1));
  const m = lig - c / 2;
  let r = 0; let g = 0; let b = 0;
  if (hue < 60) { r = c; g = x; }
  else if (hue < 120) { r = x; g = c; }
  else if (hue < 180) { g = c; b = x; }
  else if (hue < 240) { g = x; b = c; }
  else if (hue < 300) { r = x; b = c; }
  else { r = c; b = x; }
  const toByte = (v: number) => Math.round((v + m) * 255).toString(16).padStart(2, "0");
  return `#${toByte(r)}${toByte(g)}${toByte(b)}`.toUpperCase();
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function adaptNeutral(hex: string, target: "dark" | "light", role: "surface" | "surfaceAlt" | "border" | "text" | "muted" | "accent"): string {
  const [h, s, l] = hexToHsl(hex);
  const mirrored = 1 - l;
  if (role === "accent") {
    const nextS = clamp(s, s < 0.08 ? s : 0.22, 0.56);
    const nextL = target === "dark" ? clamp(Math.max(l, 0.66), 0.66, 0.84) : clamp(Math.min(l, 0.42), 0.26, 0.44);
    return hslToHex(h, nextS, nextL);
  }
  if (role === "surface") {
    const nextS = target === "dark" ? Math.min(s, 0.26) : Math.min(s, 0.14);
    const nextL = target === "dark" ? clamp(mirrored, 0.05, 0.14) : clamp(mirrored, 0.93, 0.985);
    return hslToHex(h, nextS, nextL);
  }
  if (role === "surfaceAlt") {
    const nextS = target === "dark" ? Math.min(s, 0.28) : Math.min(s, 0.18);
    const nextL = target === "dark" ? clamp(mirrored, 0.08, 0.18) : clamp(mirrored, 0.88, 0.95);
    return hslToHex(h, nextS, nextL);
  }
  if (role === "border") {
    const nextS = target === "dark" ? Math.min(s, 0.22) : Math.min(s, 0.16);
    const nextL = target === "dark" ? clamp(mirrored, 0.18, 0.34) : clamp(mirrored, 0.72, 0.87);
    return hslToHex(h, nextS, nextL);
  }
  if (role === "text") {
    const nextS = Math.min(s, 0.18);
    const nextL = target === "dark" ? clamp(mirrored, 0.86, 0.96) : clamp(mirrored, 0.09, 0.20);
    return hslToHex(h, nextS, nextL);
  }
  const nextS = Math.min(s, 0.16);
  const nextL = target === "dark" ? clamp(mirrored, 0.62, 0.74) : clamp(mirrored, 0.30, 0.44);
  return hslToHex(h, nextS, nextL);
}

function ensureReadable(fg: string, bg: string, minRatio: number): string {
  if (contrastRatio(fg, bg) >= minRatio) return fg;
  const [h, s, startL] = hexToHsl(fg);
  const darken = hexLuminance(bg) > 0.45;
  let l = startL;
  for (let i = 0; i < 18; i += 1) {
    l = clamp(l + (darken ? -0.05 : 0.05), 0.04, 0.97);
    const candidate = hslToHex(h, Math.min(s, 0.42), l);
    if (contrastRatio(candidate, bg) >= minRatio) return candidate;
  }
  return darken ? "#111113" : "#F5F4F0";
}

function deriveOppositeBarPalette(source: BottomBarPalette, target: "dark" | "light"): BottomBarPalette {
  const bg = adaptNeutral(source.bg, target, "surface");
  const border = adaptNeutral(source.border, target, "border");
  const icon = ensureReadable(adaptNeutral(source.icon, target, "muted"), bg, 3.6);
  const label = ensureReadable(adaptNeutral(source.label, target, "muted"), bg, 4.5);
  const activeIcon = ensureReadable(adaptNeutral(source.activeIcon, target, "accent"), bg, 3.6);
  const activeLabel = ensureReadable(adaptNeutral(source.activeLabel, target, "accent"), bg, 4.5);
  const activePill = adaptNeutral(source.activePill, target, "accent");
  return {
    ...source,
    bg,
    border,
    icon,
    label,
    activeIcon,
    activeLabel,
    activePill,
  };
}

function deriveOppositeCardPalette(source: CardPalette, target: "dark" | "light"): CardPalette {
  const backBg = adaptNeutral(source.backBg, target, "surfaceAlt");
  const backBorder = adaptNeutral(source.backBorder, target, "border");
  const contentBg = adaptNeutral(source.contentBg, target, "surface");
  const contentBorder = adaptNeutral(source.contentBorder, target, "border");
  const chipBg = adaptNeutral(source.chipBg, target, "surfaceAlt");
  const chipBorder = adaptNeutral(source.chipBorder, target, "border");
  const accent = adaptNeutral(source.accent, target, "accent");
  const numberColor = ensureReadable(adaptNeutral(source.numberColor, target, "text"), backBg, 4.5);
  const hintColor = ensureReadable(adaptNeutral(source.hintColor, target, "muted"), backBg, 3.6);
  const titleColor = ensureReadable(adaptNeutral(source.titleColor, target, "text"), contentBg, 4.8);
  const bodyColor = ensureReadable(adaptNeutral(source.bodyColor, target, "muted"), contentBg, 4.5);
  const actionBg = source.actionBg === source.accent
    ? accent
    : adaptNeutral(source.actionBg, target, hexToHsl(source.actionBg)[1] > 0.2 ? "accent" : "text");
  const actionText = ensureReadable(
    hexLuminance(actionBg) > 0.45 ? "#171410" : "#F5F4F0",
    actionBg,
    4.5,
  );
  return {
    ...source,
    backBg,
    backBorder,
    contentBg,
    contentBorder,
    chipBg,
    chipBorder,
    accent,
    numberColor,
    hintColor,
    titleColor,
    bodyColor,
    actionBg,
    actionText,
  };
}

/**
 * 与 app/decor.css 1:1 对齐的纹理样式生成器。
 * surface === "thumb" 用于横滑缩略图，对比度略强，便于小方块里分辨线条与点阵。
 */
function textureLayerStyle(
  texture: CardPalette["texture"],
  lineColor: string,
  surface: "back" | "content" | "thumb",
): CSSProperties {
  if (texture === "none") return {};
  const boost = surface === "thumb" ? 1.85 : 1;
  const a = (base: number) => Math.min(0.75, base * boost);
  if (surface === "content") {
    switch (texture) {
      case "linen":
        return { backgroundImage: `repeating-linear-gradient(105deg, transparent 0 2px, ${withAlpha(lineColor, a(0.14))} 2px 3px)` };
      case "dots":
        return { backgroundImage: `radial-gradient(${withAlpha(lineColor, a(0.22))} 1px, transparent 1.4px)`, backgroundSize: "12px 12px" };
      case "grid":
        return {
          backgroundImage: `repeating-linear-gradient(0deg, transparent 0 6px, ${withAlpha(lineColor, a(0.14))} 6px 7px), repeating-linear-gradient(90deg, transparent 0 6px, ${withAlpha(lineColor, a(0.14))} 6px 7px)`,
        };
      case "paper":
        return {
          backgroundImage: `radial-gradient(${withAlpha(lineColor, a(0.16))} .7px, transparent 1px), radial-gradient(${withAlpha(lineColor, a(0.12))} .6px, transparent .9px)`,
          backgroundSize: "10px 10px, 14px 14px",
        };
      case "noise":
        return {
          backgroundImage: `repeating-conic-gradient(${withAlpha(lineColor, a(0.12))} 0% .0001%, transparent .0002% .0004%)`,
          backgroundSize: "3px 3px",
        };
      case "rings":
        return { backgroundImage: `repeating-radial-gradient(circle at 50% 46%, transparent 0 9px, ${withAlpha(lineColor, a(0.16))} 9px 10px)` };
      case "diamonds":
        return {
          backgroundImage: `repeating-linear-gradient(45deg, transparent 0 9px, ${withAlpha(lineColor, a(0.13))} 9px 10px), repeating-linear-gradient(-45deg, transparent 0 9px, ${withAlpha(lineColor, a(0.13))} 9px 10px)`,
        };
    }
  }
  const scale = surface === "thumb" ? 0.65 : 1;
  switch (texture) {
    case "linen":
      return { backgroundImage: `repeating-linear-gradient(42deg, ${withAlpha(lineColor, a(0.26))} 0 1px, transparent 1px ${surface === "thumb" ? 4 : 5}px)` };
    case "dots":
      return { backgroundImage: `radial-gradient(${withAlpha(lineColor, a(0.34))} 1.1px, transparent 1.3px)`, backgroundSize: `${Math.round(13 * scale)}px ${Math.round(13 * scale)}px` };
    case "grid":
      return {
        backgroundImage: `linear-gradient(${withAlpha(lineColor, a(0.3))} 1px, transparent 1px), linear-gradient(90deg, ${withAlpha(lineColor, a(0.3))} 1px, transparent 1px)`,
        backgroundSize: `${Math.round(22 * scale)}px ${Math.round(22 * scale)}px`,
      };
    case "paper":
      return {
        backgroundImage: `radial-gradient(${withAlpha(lineColor, a(0.3))} .7px, transparent .9px), radial-gradient(${withAlpha(lineColor, a(0.22))} .6px, transparent .8px)`,
        backgroundSize: "6px 6px, 9px 7px",
      };
    case "noise":
      return { backgroundImage: `radial-gradient(${withAlpha(lineColor, a(0.32))} .8px, transparent .9px)`, backgroundSize: "5px 5px" };
    case "rings":
      return { backgroundImage: `repeating-radial-gradient(circle at 50% 46%, ${withAlpha(lineColor, a(0.24))} 0 1px, transparent 1px ${surface === "thumb" ? 7 : 22}px)` };
    case "diamonds":
      return {
        backgroundImage: `repeating-linear-gradient(45deg, ${withAlpha(lineColor, a(0.24))} 0 1px, transparent 1px ${surface === "thumb" ? 8 : 16}px), repeating-linear-gradient(-45deg, ${withAlpha(lineColor, a(0.24))} 0 1px, transparent 1px ${surface === "thumb" ? 8 : 16}px)`,
      };
  }
}

function TextureStrip({
  label, value, bgColor, lineColor, surface, defaultValue, onChange,
}: {
  label: string;
  value: CardPalette["texture"];
  bgColor: string;
  lineColor: string;
  surface: "back" | "content";
  defaultValue?: CardPalette["texture"];
  onChange: (value: CardPalette["texture"]) => void;
}) {
  const dirty = defaultValue !== undefined && defaultValue !== value;
  // 若当前描边与底色太接近，缩略图里轻度拉高可见性，保证纹理区别一目了然。
  const swatchLine = contrastRatio(lineColor, bgColor) < 1.35
    ? (hexLuminance(bgColor) < 0.4 ? "#8E96A0" : "#5F666E")
    : lineColor;
  return (
    <div className="decor-strip-field">
      <div className="decor-strip-head">
        <span>{label}</span>
        {dirty && (
          <button type="button" className="decor-row-reset" aria-label={`恢复${label}默认值`} onClick={() => onChange(defaultValue)}>↺</button>
        )}
      </div>
      <div className="decor-texture-strip" role="radiogroup" aria-label={label}>
        {TEXTURE_OPTIONS.map((option) => {
          const active = option.value === value;
          return (
            <button
              key={option.value}
              type="button"
              role="radio"
              aria-checked={active}
              className={`decor-texture-tile${active ? " active" : ""}`}
              onClick={() => onChange(option.value)}
            >
              <span
                className="decor-texture-swatch"
                style={{ backgroundColor: bgColor, borderColor: withAlpha(swatchLine, surface === "content" ? 0.45 : 0.6) }}
                aria-hidden="true"
              >
                {option.value !== "none" && (
                  <i className="decor-texture-pattern" style={textureLayerStyle(option.value, swatchLine, "thumb")} />
                )}
              </span>
              <span className="decor-texture-label">{option.label}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}

function PatternStrip({
  label, value, bgColor, lineColor, defaultValue, onChange,
}: {
  label: string;
  value: CardPalette["pattern"];
  bgColor: string;
  lineColor: string;
  defaultValue?: CardPalette["pattern"];
  onChange: (value: CardPalette["pattern"]) => void;
}) {
  const dirty = defaultValue !== undefined && defaultValue !== value;
  const markColor = contrastRatio(lineColor, bgColor) < 1.35
    ? (hexLuminance(bgColor) < 0.4 ? "#9EA6B0" : "#5B6169")
    : lineColor;
  return (
    <div className="decor-strip-field">
      <div className="decor-strip-head">
        <span>{label}</span>
        {dirty && (
          <button type="button" className="decor-row-reset" aria-label={`恢复${label}默认值`} onClick={() => onChange(defaultValue)}>↺</button>
        )}
      </div>
      <div className="decor-texture-strip is-patterns" role="radiogroup" aria-label={label}>
        {PATTERN_OPTIONS.map((option) => {
          const active = option.value === value;
          return (
            <button
              key={option.value}
              type="button"
              role="radio"
              aria-checked={active}
              className={`decor-texture-tile${active ? " active" : ""}`}
              onClick={() => onChange(option.value)}
            >
              <span
                className="decor-texture-swatch is-pattern"
                style={{ backgroundColor: bgColor, borderColor: withAlpha(markColor, 0.55) }}
                aria-hidden="true"
              >
                {option.value === "monogram" && <b className="decor-mini-mono" style={{ color: withAlpha(markColor, 0.85) }}>H</b>}
                {option.value === "diamond" && <b className="decor-mini-diamond" style={{ borderColor: withAlpha(markColor, 0.9) }} />}
                {option.value === "frame" && <b className="decor-mini-frame" style={{ borderColor: withAlpha(markColor, 0.85) }} />}
              </span>
              <span className="decor-texture-label">{option.label}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}

function BarPreview({
  config, mode, active = "home", compact = false, onActiveChange,
}: {
  config: BottomBarConfig;
  mode: "dark" | "light";
  active?: DecorIconSlot;
  compact?: boolean;
  onActiveChange?: (slot: DecorIconSlot) => void;
}) {
  const palette = paletteFor(config, mode);
  return (
    <div
      className="decor-preview-bar"
      style={{
        background: withAlpha(palette.bg, Math.max(0.28, palette.bgOpacity)),
        borderColor: withAlpha(palette.border, palette.borderOpacity),
        ["--decor-bar-label" as string]: palette.label,
        ["--decor-bar-active-label" as string]: palette.activeLabel,
        ["--decor-bar-icon" as string]: palette.icon,
        ["--decor-bar-active-icon" as string]: palette.activeIcon,
        ["--decor-bar-pill" as string]: withAlpha(palette.activePill, palette.activePillOpacity),
        padding: compact ? "5px" : undefined,
      }}
    >
      {DECOR_ICON_SLOTS.map((slot) => {
        const icon = config.icons[slot];
        const src = slot === active ? icon?.active || icon?.normal : icon?.normal;
        const content = (
          <>
            {src ? (
              icon?.tint ? (
                <span
                  className="decor-nav-icon is-mask"
                  style={{
                    width: 22 * (icon.scale || 1), height: 22 * (icon.scale || 1),
                    WebkitMaskImage: `url("${src}")`, maskImage: `url("${src}")`,
                    backgroundColor: slot === active ? palette.activeIcon : palette.icon,
                  }}
                />
              ) : (
                <img src={src} alt="" className={`decor-nav-icon${icon?.fit === "cover" ? " is-cover" : ""}`} style={{ width: 22 * (icon?.scale || 1), height: 22 * (icon?.scale || 1) }} />
              )
            ) : (
              (() => {
                const Glyph = SLOT_GLYPH[slot];
                return <Glyph size={21} strokeWidth={1.7} />;
              })()
            )}
            {config.showLabel !== false && <span className="bottom-nav-label">{SLOT_LABELS[slot]}</span>}
          </>
        );
        return onActiveChange ? (
          <button
            type="button"
            key={slot}
            className={slot === active ? "active" : ""}
            onClick={() => onActiveChange(slot)}
            aria-pressed={slot === active}
            aria-label={`预览${SLOT_LABELS[slot]}`}
          >
            {content}
          </button>
        ) : (
          <span key={slot} className={slot === active ? "active" : ""} aria-hidden="true">{content}</span>
        );
      })}
    </div>
  );
}

function CardPreview({ config, mode, state = "back" }: { config: CardConfig; mode: "dark" | "light"; state?: "back" | "content" }) {
  const palette = paletteFor(config, mode);
  if (state === "content") {
    return (
      <div
        className={`decor-preview-card is-content${palette.contentImage ? " has-image" : ""}`}
        style={{
          backgroundColor: palette.contentBg,
          backgroundImage: palette.contentImage ? `url("${palette.contentImage}")` : undefined,
          backgroundSize: palette.contentImage ? "cover" : undefined,
          backgroundPosition: palette.contentImage ? "center" : undefined,
          borderColor: palette.contentBorder,
        }}
      >
        {palette.contentTexture !== "none" && (
          <span
            aria-hidden="true"
            className="decor-preview-tex"
            style={textureLayerStyle(palette.contentTexture, palette.contentBorder, "content")}
          />
        )}
        {palette.contentScrim > 0 && (
          <span
            aria-hidden="true"
            className="decor-preview-scrim"
            style={{ background: withAlpha(palette.contentBg, palette.contentScrim) }}
          />
        )}
        <div className="decor-preview-content" style={{ background: "transparent", borderTopColor: "transparent" }}>
          <span className="decor-chip" style={{ background: palette.chipBg, borderColor: palette.chipBorder, color: palette.bodyColor }}>AI 知识</span>
          <strong style={{ color: palette.titleColor }}>把复杂的事讲清楚</strong>
          <p style={{ color: palette.bodyColor }}>这是一段示例摘要，用来确认翻开后的标题、正文与按钮在主题下的可读性。</p>
          <em style={{ background: palette.actionBg, color: palette.actionText }}>查看更多</em>
        </div>
      </div>
    );
  }
  return (
    <div
      className="decor-preview-card"
      style={{
        backgroundColor: palette.backBg,
        backgroundImage: palette.backImage ? `url("${palette.backImage}")` : undefined,
        backgroundSize: palette.backImage ? "cover" : undefined,
        backgroundPosition: palette.backImage ? "center" : undefined,
        borderColor: palette.backBorder,
        color: palette.numberColor,
      }}
    >
      {palette.texture !== "none" && (
        <span
          aria-hidden="true"
          className="decor-preview-tex"
          style={textureLayerStyle(palette.texture, palette.backBorder, "back")}
        />
      )}
      {palette.pattern === "monogram" && <span aria-hidden="true" className="decor-preview-pat-mono" style={{ color: withAlpha(palette.backBorder, .55) }}>H</span>}
      {palette.pattern === "diamond" && <span aria-hidden="true" className="decor-preview-pat-diamond" style={{ borderColor: withAlpha(palette.backBorder, .8) }} />}
      {palette.pattern === "frame" && <span aria-hidden="true" className="decor-preview-pat-frame" style={{ borderColor: withAlpha(palette.backBorder, .6) }} />}
      <span className="decor-preview-number">01</span>
      <span className="decor-preview-kicker" style={{ color: palette.hintColor }}>HEIKA</span>
      <span className="decor-preview-brand">黑卡</span>
      <span className="decor-preview-prompt">轻触翻开</span>
      <span className="decor-preview-cta" style={{ background: palette.actionBg, color: palette.actionText }}>确认翻开</span>
    </div>
  );
}

/**
 * 统一颜色选择器：点开再选，支持最近使用颜色与 WCAG 实时对比度提示。
 */
function ColorPickerSheet({
  label, value, defaultValue, recentColors, compareBg, compareLabel, onChange, onRecordRecent, onClose,
}: {
  label: string;
  value: string;
  defaultValue?: string;
  recentColors: string[];
  compareBg?: string;
  compareLabel?: string;
  onChange: (value: string) => void;
  onRecordRecent: (value: string) => void;
  onClose: () => void;
}) {
  const [text, setText] = useState(value);
  useEffect(() => setText(value), [value]);

  const ratio = compareBg ? contrastRatio(value, compareBg) : null;
  const ratioTone = ratio === null ? "" : ratio < 3.0 ? "is-low" : ratio < 4.5 ? "is-warn" : "is-good";

  const finish = () => {
    onRecordRecent(value);
    onClose();
  };

  return (
    <div className="decor-color-pop" role="dialog" aria-modal="true" aria-label={`${label}颜色`} onClick={finish}>
      <div className="decor-color-pop-inner" onClick={(event) => event.stopPropagation()}>
        <header>
          <strong>{label}</strong>
          <button type="button" onClick={finish} aria-label="关闭"><X size={17} /></button>
        </header>
        <div className="decor-color-now">
          <span className="decor-color-now-chip" style={{ background: safeColor(value, "#000000") }} aria-hidden="true" />
          <div className="decor-color-now-meta">
            <span>{value.toUpperCase()}</span>
            {ratio !== null && (
              <em className={`decor-contrast-pill ${ratioTone}`}>
                {ratio < 3.0 && <AlertTriangle size={11} aria-hidden="true" />}
                {ratio.toFixed(1)}:1{compareLabel ? ` · 对${compareLabel}` : ""}{ratio < 3.0 ? "（对比度偏低）" : ratio >= 4.5 ? "（清晰）" : ""}
              </em>
            )}
          </div>
        </div>
        {recentColors.length > 0 && (
          <div className="decor-color-recent">
            <span className="decor-color-subhead">最近使用</span>
            <div className="decor-color-recent-row" role="group" aria-label="最近使用的颜色">
              {recentColors.map((color) => (
                <button
                  key={color}
                  type="button"
                  className={sameColor(color, value) ? "active" : ""}
                  style={{ background: color }}
                  aria-label={`最近颜色 ${color}`}
                  aria-pressed={sameColor(color, value)}
                  onClick={() => { onChange(color); onRecordRecent(color); }}
                />
              ))}
            </div>
          </div>
        )}
        <span className="decor-color-subhead">推荐色板</span>
        <div className="decor-color-grid" role="group" aria-label={`${label}常用颜色`}>
          {COLOR_SWATCHES.map((color) => (
            <button
              key={color}
              type="button"
              className={sameColor(color, value) ? "active" : ""}
              style={{ background: color }}
              aria-label={color}
              aria-pressed={sameColor(color, value)}
              onClick={() => { onChange(color); onRecordRecent(color); }}
            />
          ))}
        </div>
        <div className="decor-color-custom">
          <label className="decor-color-pick">
            <input
              type="color"
              value={safeColor(value, "#000000")}
              onChange={(event) => onChange(event.target.value)}
              aria-label={`${label}自定义颜色`}
            />
            <span>取色器</span>
          </label>
          <input
            type="text"
            value={text}
            inputMode="text"
            spellCheck={false}
            aria-label={`${label}色值`}
            onChange={(event) => {
              const next = event.target.value;
              setText(next);
              if (/^#(?:[0-9a-f]{3}|[0-9a-f]{6})$/i.test(next)) onChange(next);
            }}
            onBlur={() => setText(value)}
          />
        </div>
        <div className="decor-color-pop-actions">
          {defaultValue !== undefined && !sameColor(defaultValue, value) && (
            <button type="button" onClick={() => onChange(defaultValue)}>恢复默认</button>
          )}
          <button type="button" className="is-primary" onClick={finish}>完成</button>
        </div>
      </div>
    </div>
  );
}

function ColorRow({
  label, value, onChange, defaultValue, recentColors, onRecordRecent, compareBg, compareLabel,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  defaultValue?: string;
  recentColors: string[];
  onRecordRecent: (value: string) => void;
  compareBg?: string;
  compareLabel?: string;
}) {
  const [open, setOpen] = useState(false);
  const dirty = defaultValue !== undefined && !sameColor(defaultValue, value);
  const lowContrast = compareBg ? isLowContrast(value, compareBg, 3.0) : false;
  return (
    <>
      <button type="button" className="decor-color-field" aria-haspopup="dialog" onClick={() => setOpen(true)}>
        <span className="decor-color-chip" style={{ background: safeColor(value, "#000000") }} aria-hidden="true" />
        <span className="decor-color-name">{label}</span>
        {lowContrast && (
          <span className="decor-low-contrast" title={`与${compareLabel || "背景"}对比度偏低`}>
            <AlertTriangle size={10} aria-hidden="true" /> 对比度偏低
          </span>
        )}
        <span className="decor-color-code">{value.toUpperCase()}{dirty ? " · 已改" : ""}</span>
        <ChevronRight size={14} />
      </button>
      {open && (
        <ColorPickerSheet
          label={label}
          value={value}
          defaultValue={defaultValue}
          recentColors={recentColors}
          compareBg={compareBg}
          compareLabel={compareLabel}
          onChange={onChange}
          onRecordRecent={onRecordRecent}
          onClose={() => setOpen(false)}
        />
      )}
    </>
  );
}

function OpacityRow({
  label, value, onChange, defaultValue, max = 1,
}: {
  label: string;
  value: number;
  onChange: (value: number) => void;
  defaultValue?: number;
  max?: number;
}) {
  return (
    <label className="decor-slider-row">
      <span>
        <span className="decor-slider-title">{label}</span>
        <span className="decor-slider-meta">
          <em>{Math.round(value * 100)}%</em>
          {defaultValue !== undefined && Math.abs(defaultValue - value) > 0.004 && (
            <button type="button" className="decor-row-reset" aria-label={`恢复${label}默认值`} onClick={() => onChange(defaultValue)}>↺</button>
          )}
        </span>
      </span>
      <input type="range" min={0} max={max} step={0.01} value={Math.min(max, Math.max(0, value))} onChange={(event) => onChange(Number(event.target.value))} />
    </label>
  );
}

/**
 * 保存后的反馈分层：
 * - 纯网页：只报「已保存到账户」；
 * - APP 内嵌：先报「正在同步到 APP」，收到原生渲染回执后报「APP 已应用」，超时报「已保存，APP 待同步」。
 */
function announceSaved(onNotice: (message: string) => void) {
  if (!isDecorAppEmbed()) {
    onNotice("已保存到账户");
    return;
  }
  onNotice("已保存到账户，正在同步到 APP");
  let settled = false;
  const finish = (message: string) => {
    if (settled) return;
    settled = true;
    window.clearTimeout(timer);
    window.removeEventListener("heika-decor-applied", onApplied);
    onNotice(message);
  };
  const onApplied = () => finish("APP 已应用");
  const timer = window.setTimeout(() => finish("已保存，APP 待同步"), 5000);
  window.addEventListener("heika-decor-applied", onApplied, { once: true });
}

const resolveTab = (value: Tab | LegacyTab): Tab =>
  value === "studio" ? "studio" : value === "mine" || value === "submissions" ? "mine" : "discover";
const resolveDiscover = (value: Tab | LegacyTab): DiscoverSection =>
  value === "community" ? "community" : "official";
const resolveMine = (value: Tab | LegacyTab): MineSection =>
  value === "submissions" ? "submissions" : "active";

/** 「正在使用」：只读呈现账号当前生效的装扮，改动一律从创作工坊发起。 */
function ActiveDecorPanel({ decor, mode, accountId, onEdit, onDiscover, onLogin }: {
  decor: WorkingState;
  mode: "dark" | "light";
  accountId: string | null;
  onEdit: () => void;
  onDiscover: () => void;
  onLogin: () => void;
}) {
  const [slot, setSlot] = useState<DecorIconSlot>("home");
  return (
    <div className="decor-active">
      <div className="decor-active-stage">
        <CardPreview config={decor.card} mode={mode} />
        <BarPreview config={decor.bottomBar} mode={mode} active={slot} onActiveChange={setSlot} />
      </div>
      <p className="decor-active-hint">这是账号当前生效的装扮，其他登录设备读到的也是它。调整会先进草稿，确认后才同步。</p>
      <div className="decor-active-actions">
        <button type="button" className="is-primary" onClick={() => accountId ? onEdit() : onLogin()}><Palette size={15} /> 继续调整</button>
        <button type="button" onClick={() => (accountId ? onDiscover() : onLogin())}><Sparkles size={15} /> 换个主题</button>
      </div>
    </div>
  );
}

export default function DecorCenter({
  open, initialTab = "discover", initialKind = "all", accountId, onClose, onNotice, onLogin,
}: {
  open: boolean;
  initialTab?: Tab | LegacyTab;
  initialKind?: KindFilter;
  accountId: string | null;
  onClose: () => void;
  onNotice: (message: string) => void;
  onLogin: () => void;
}) {
  const decor = useDecor();
  const mode = useMode();
  const [tab, setTab] = useState<Tab>(resolveTab(initialTab));
  const [discoverSection, setDiscoverSection] = useState<DiscoverSection>(resolveDiscover(initialTab));
  const [mineSection, setMineSection] = useState<MineSection>(resolveMine(initialTab));
  const [kind, setKind] = useState<KindFilter>(initialKind);
  const [query, setQuery] = useState("");
  const [items, setItems] = useState<DecorTheme[]>([]);
  const [mine, setMine] = useState<DecorTheme[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [detail, setDetail] = useState<DecorTheme | null>(null);
  const [detailSlot, setDetailSlot] = useState<DecorIconSlot>("home");
  const [demo, setDemo] = useState<{ config: DecorTheme; state: "back" | "confirm" | "content" } | null>(null);
  const [history, setHistory] = useState<{ past: WorkingState[]; present: WorkingState; future: WorkingState[] }>({
    past: [],
    present: { bottomBar: decor.decor.bottomBar, card: decor.decor.card },
    future: [],
  });
  const working = history.present;
  const historyPast = history.past;
  const historyFuture = history.future;
  const lastHistoryRef = useRef<{ key: string; at: number }>({ key: "", at: 0 });
  const [recentColors, setRecentColors] = useState<string[]>([]);
  const [savePhase, setSavePhase] = useState<"idle" | "loading" | "success" | "error">("idle");
  const [studioKind, setStudioKind] = useState<"bottom" | "card">(initialKind === "card" ? "card" : "bottom");
  const [previewSlot, setPreviewSlot] = useState<DecorIconSlot>("home");
  const [previewBackdrop, setPreviewBackdrop] = useState<PreviewBackdrop>("dark");
  const [previewCollapsed, setPreviewCollapsed] = useState(false);
  const [studioMode, setStudioMode] = useState<"dark" | "light">("dark");
  const [dirty, setDirty] = useState(false);
  const [busy, setBusy] = useState(false);
  const [submitOpen, setSubmitOpen] = useState(false);
  const [closeConfirm, setCloseConfirm] = useState(false);
  const [withdrawConfirmId, setWithdrawConfirmId] = useState<string | null>(null);
  const [withdrawingId, setWithdrawingId] = useState<string | null>(null);
  const [submitForm, setSubmitForm] = useState({ title: "", description: "", tags: "" });
  const [iconEditing, setIconEditing] = useState<{ slot: DecorIconSlot; state: "normal" | "active"; file: File; url: string } | null>(null);
  const [iconScale, setIconScale] = useState(1);
  const [iconFit, setIconFit] = useState<"contain" | "cover">("contain");
  const [iconTrim, setIconTrim] = useState(true);
  const [iconBusy, setIconBusy] = useState(false);
  const bodyRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    setRecentColors(loadRecentColors());
  }, []);

  const recordRecentColor = useCallback((color: string) => {
    setRecentColors((current) => persistRecentColor(color, current));
  }, []);

  const resetWorking = useCallback((next: WorkingState) => {
    setHistory({ past: [], present: next, future: [] });
    lastHistoryRef.current = { key: "", at: 0 };
  }, []);

  const applyWorkingChange = useCallback(
    (updater: WorkingState | ((current: WorkingState) => WorkingState), historyKey?: string) => {
      const now = Date.now();
      const shouldCoalesce = Boolean(
        historyKey && lastHistoryRef.current.key === historyKey && now - lastHistoryRef.current.at < 450,
      );
      lastHistoryRef.current = { key: historyKey || "", at: now };
      setHistory((state) => {
        const next = typeof updater === "function" ? updater(state.present) : updater;
        return {
          past: shouldCoalesce ? state.past : [...state.past, state.present].slice(-MAX_HISTORY),
          present: next,
          future: [],
        };
      });
      setDirty(true);
      setSavePhase((phase) => (phase === "success" || phase === "error" ? "idle" : phase));
    },
    [],
  );

  const undo = useCallback(() => {
    if (!history.past.length) return;
    lastHistoryRef.current = { key: "", at: 0 };
    setHistory((state) => {
      if (!state.past.length) return state;
      const previous = state.past[state.past.length - 1];
      return {
        past: state.past.slice(0, -1),
        present: previous,
        future: [state.present, ...state.future].slice(0, MAX_HISTORY),
      };
    });
    setDirty(true);
    setSavePhase("idle");
  }, [history.past.length]);

  const redo = useCallback(() => {
    if (!history.future.length) return;
    lastHistoryRef.current = { key: "", at: 0 };
    setHistory((state) => {
      if (!state.future.length) return state;
      const [next, ...rest] = state.future;
      return {
        past: [...state.past, state.present].slice(-MAX_HISTORY),
        present: next,
        future: rest,
      };
    });
    setDirty(true);
    setSavePhase("idle");
  }, [history.future.length]);

  useEffect(() => {
    if (!open) return;
    setTab(resolveTab(initialTab));
    setDiscoverSection(resolveDiscover(initialTab));
    setMineSection(resolveMine(initialTab));
    setKind(initialKind);
    if (initialKind === "card" || initialKind === "bottom") setStudioKind(initialKind);
    setDetail(null);
    setSubmitOpen(false);
    setWithdrawConfirmId(null);
    resetWorking({ bottomBar: decor.decor.bottomBar, card: decor.decor.card });
    setPreviewBackdrop(document.documentElement.dataset.theme === "light" ? "light" : "dark");
    setStudioMode(document.documentElement.dataset.theme === "light" ? "light" : "dark");
    setPreviewCollapsed(false);
    setDirty(false);
    setSavePhase("idle");
  }, [open, initialTab, initialKind]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => installDecorAppliedHook(), []);

  const loadList = useCallback(async (scope: "official" | "community" | "favorites" | "mine") => {
    setLoading(true);
    setError("");
    try {
      const params = new URLSearchParams({ scope });
      if (kind !== "all") params.set("kind", kind);
      if (query.trim()) params.set("q", query.trim());
      const response = await cloudFetch(`/api/v1/decor/themes?${params.toString()}`, { cache: "no-store" });
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.error || "主题列表加载失败");
      const list = (payload.data?.items || []) as DecorTheme[];
      if (scope === "favorites" || scope === "mine") setMine(list);
      else setItems(list);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "主题列表加载失败");
    } finally {
      setLoading(false);
    }
  }, [kind, query]);

  const listScope = tab === "discover"
    ? discoverSection
    : mineSection === "favorite" ? "favorites" : mineSection === "submissions" ? "mine" : null;

  useEffect(() => {
    if (!open || !listScope) return;
    const timer = window.setTimeout(() => { void loadList(listScope); }, query ? 260 : 0);
    return () => window.clearTimeout(timer);
  }, [open, listScope, loadList, query]);

  useEffect(() => {
    if (!open) return;
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKey = (event: KeyboardEvent) => {
      if (tab === "studio" && (event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "z") {
        const tag = (event.target as HTMLElement | null)?.tagName;
        if (tag !== "INPUT" && tag !== "TEXTAREA") {
          event.preventDefault();
          if (event.shiftKey) redo();
          else undo();
          return;
        }
      }
      if (event.key !== "Escape") return;
      if (demo) { setDemo(null); return; }
      if (detail) { setDetail(null); return; }
      if (submitOpen) { setSubmitOpen(false); return; }
      if (withdrawConfirmId) { setWithdrawConfirmId(null); return; }
      if (dirty) { setCloseConfirm(true); return; }
      onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = previous;
      window.removeEventListener("keydown", onKey);
    };
  }, [open, detail, demo, submitOpen, withdrawConfirmId, dirty, tab, undo, redo, onClose]);

  const requestClose = () => {
    if (dirty) { setCloseConfirm(true); return; }
    onClose();
  };

  const applyTheme = async (theme: DecorTheme, part: "all" | "palette" | "icons" = "all") => {
    if (!accountId) { onLogin(); return; }
    setBusy(true);
    try {
      const patch: Parameters<typeof saveDecor>[0] = {};
      if (theme.kind !== "card") {
        const bottomBar = normalizeBottomBar(theme.config.bottomBar);
        patch.bottomBar = part === "icons"
          ? { ...bottomBar, mode: "follow" as const, icons: bottomBar.icons }
          : { ...bottomBar, icons: part === "palette" ? {} : bottomBar.icons };
        patch.bottomBarThemeId = theme.id;
      }
      if (theme.kind !== "bottom") {
        patch.card = normalizeCard(theme.config.card);
        patch.cardThemeId = theme.id;
      }
      await saveDecor(patch);
      announceSaved(onNotice);
      setDetail(null);
    } catch (cause) {
      onNotice(cause instanceof Error ? cause.message : "应用失败，请重试");
    } finally {
      setBusy(false);
    }
  };

  const applyPreset = async (theme: DecorTheme) => {
    if (!accountId) { onLogin(); return; }
    setBusy(true);
    try {
      await saveDecor({ bottomBar: theme.config.bottomBar, card: theme.config.card, bottomBarThemeId: null, cardThemeId: null });
      resetWorking({ bottomBar: theme.config.bottomBar, card: theme.config.card });
      setDirty(false);
      setSavePhase("idle");
      announceSaved(onNotice);
      setDetail(null);
    } catch (cause) {
      onNotice(cause instanceof Error ? cause.message : "应用失败，请重试");
    } finally {
      setBusy(false);
    }
  };

  const favorite = async (theme: DecorTheme) => {
    if (!accountId) { onLogin(); return; }
    try {
      const result = await cloudRequest(`/api/v1/decor/themes/${theme.id}/favorite`, { favorite: !theme.favorite }) as { favorite: boolean; favoriteCount: number };
      const update = (list: DecorTheme[]) => list.map((item) => item.id === theme.id ? { ...item, favorite: result.favorite, favoriteCount: result.favoriteCount } : item);
      setItems(update);
      setMine(update);
      setDetail((current) => current && current.id === theme.id ? { ...current, favorite: result.favorite, favoriteCount: result.favoriteCount } : current);
    } catch (cause) {
      onNotice(cause instanceof Error ? cause.message : "收藏失败");
    }
  };

  const withdrawSubmission = async (theme: DecorTheme) => {
    if (!accountId) { onLogin(); return; }
    if (withdrawingId) return;
    setWithdrawingId(theme.id);
    try {
      await cloudRequest(`/api/v1/decor/themes/${encodeURIComponent(theme.id)}`, undefined, "DELETE");
      setWithdrawConfirmId(null);
      setDetail((current) => (current?.id === theme.id ? null : current));
      onNotice("已撤回投稿");
      await loadList("mine");
    } catch (cause) {
      onNotice(cause instanceof Error ? cause.message : "撤回失败，请重试");
    } finally {
      setWithdrawingId(null);
    }
  };

  const saveStudio = async (apply: boolean) => {
    if (!accountId) { onLogin(); return; }
    if (busy) return;
    setBusy(true);
    setSavePhase("loading");
    try {
      if (apply) {
        await saveDecor({ bottomBar: working.bottomBar, card: working.card, bottomBarThemeId: null, cardThemeId: null });
        setDirty(false);
        setSavePhase("success");
        window.setTimeout(() => setSavePhase((phase) => (phase === "success" ? "idle" : phase)), 2200);
        announceSaved(onNotice);
      } else {
        onNotice("方案已保存在本地预览，点击「应用装扮」后才会同步到账号");
        setSavePhase("idle");
      }
    } catch (cause) {
      setSavePhase("error");
      onNotice(cause instanceof Error ? cause.message : "保存失败，请重试");
    } finally {
      setBusy(false);
    }
  };

  const uploadIcon = async () => {
    if (!iconEditing) return;
    setIconBusy(true);
    try {
      const blob = await renderIcon(iconEditing.file, { scale: iconScale, fit: iconFit, trim: iconTrim });
      const response = await uploadDecorAsset(blobToFile(blob, `icon-${iconEditing.slot}.png`), "icon");
      const slot = iconEditing.slot;
      applyWorkingChange((current) => {
        const existing = current.bottomBar.icons[slot];
        return {
          ...current,
          bottomBar: {
            ...current.bottomBar,
            icons: {
              ...current.bottomBar.icons,
              [slot]: { ...(existing || { tint: true, scale: 1, fit: "contain", trim: true }), [iconEditing.state]: response.url },
            },
          },
        };
      });
      setIconEditing(null);
      onNotice("图标已替换，记得点击应用装扮");
    } catch (cause) {
      onNotice(cause instanceof Error ? cause.message : "图标上传失败");
    } finally {
      setIconBusy(false);
    }
  };

  const uploadBackdrop = async (file: File, target: "backImage" | "contentImage") => {
    if (!accountId) { onLogin(); return; }
    setBusy(true);
    try {
      const blob = await renderBackdrop(file);
      const { url } = await uploadDecorAsset(blobToFile(blob, "backdrop.webp"), target === "backImage" ? "card-back" : "content-image");
      applyWorkingChange((current) => ({
        ...current,
        card: {
          ...current.card,
          mode: "split",
          [studioMode]: { ...paletteFor(current.card, studioMode), [target]: url },
        },
      }));
      onNotice("底图已更新");
    } catch (cause) {
      onNotice(cause instanceof Error ? cause.message : "底图上传失败");
    } finally {
      setBusy(false);
    }
  };

  const submitTheme = async () => {
    if (!accountId) { onLogin(); return; }
    if (submitForm.title.trim().length < 2) { onNotice("主题名称至少 2 个字"); return; }
    if (submitForm.description.trim().length < 4) { onNotice("写一句简介，方便别人了解这套装扮"); return; }
    setBusy(true);
    try {
      const config: DecorConfig = { version: 1, bottomBar: working.bottomBar, card: working.card };
      const created = await cloudRequest("/api/v1/decor/themes", {
        title: submitForm.title.trim(),
        description: submitForm.description.trim(),
        tags: submitForm.tags.split(/[,，\s]+/).filter(Boolean).slice(0, 4),
        kind: studioKind === "bottom" ? "bottom" : "card",
        config,
      }) as DecorTheme | null;
      if (!created) throw new Error("投稿失败，请重试");
      setSubmitOpen(false);
      setSubmitForm({ title: "", description: "", tags: "" });
      setTab("mine");
      setMineSection("submissions");
      onNotice("已提交审核，通过后其他用户就能使用");
    } catch (cause) {
      onNotice(cause instanceof Error ? cause.message : "投稿失败，请重试");
    } finally {
      setBusy(false);
    }
  };

  // 使用 paletteFor 确保 split 与 follow 模式下编辑器与预览始终一致。
  const barPalette = paletteFor(working.bottomBar, studioMode);
  const cardPalette = paletteFor(working.card, studioMode);
  const barDefaults = DEFAULT_BOTTOM_BAR[studioMode];
  const cardDefaults = DEFAULT_CARD[studioMode];
  const oppositeMode: "dark" | "light" = studioMode === "dark" ? "light" : "dark";
  const oppositeLabel = oppositeMode === "light" ? "浅色" : "深色";

  const updateBar = (patch: Partial<BottomBarPalette>, historyKey?: string) => {
    applyWorkingChange((current) => ({
      ...current,
      bottomBar: {
        ...current.bottomBar,
        mode: "split",
        [studioMode]: { ...paletteFor(current.bottomBar, studioMode), ...patch },
      },
    }), historyKey);
  };

  const updateCard = (patch: Partial<CardPalette>, historyKey?: string) => {
    applyWorkingChange((current) => ({
      ...current,
      card: {
        ...current.card,
        mode: "split",
        [studioMode]: { ...paletteFor(current.card, studioMode), ...patch },
      },
    }), historyKey);
  };

  const cloneBarToOpposite = () => {
    const derived = deriveOppositeBarPalette(barPalette, oppositeMode);
    applyWorkingChange((current) => ({
      ...current,
      bottomBar: { ...current.bottomBar, mode: "split", [oppositeMode]: derived },
    }));
    setStudioMode(oppositeMode);
    setPreviewBackdrop(oppositeMode);
    onNotice(`已复制并适配到${oppositeLabel}底栏，已切换预览`);
  };

  const cloneCardToOpposite = () => {
    const derived = deriveOppositeCardPalette(cardPalette, oppositeMode);
    applyWorkingChange((current) => ({
      ...current,
      card: { ...current.card, mode: "split", [oppositeMode]: derived },
    }));
    setStudioMode(oppositeMode);
    onNotice(`已复制并适配到${oppositeLabel}卡片，已切换预览`);
  };

  const toggleSplitMode = (target: "bottom" | "card", nextMode: "follow" | "split") => {
    applyWorkingChange((current) => {
      if (target === "bottom") {
        if (nextMode === "follow") {
          const active = paletteFor(current.bottomBar, studioMode);
          return { ...current, bottomBar: { ...current.bottomBar, mode: "follow", dark: active } };
        }
        return {
          ...current,
          bottomBar: {
            ...current.bottomBar,
            mode: "split",
            light: current.bottomBar.mode === "follow" ? deriveOppositeBarPalette(current.bottomBar.dark, "light") : current.bottomBar.light,
          },
        };
      }
      if (nextMode === "follow") {
        const active = paletteFor(current.card, studioMode);
        return { ...current, card: { ...current.card, mode: "follow", dark: active } };
      }
      return {
        ...current,
        card: {
          ...current.card,
          mode: "split",
          light: current.card.mode === "follow" ? deriveOppositeCardPalette(current.card.dark, "light") : current.card.light,
        },
      };
    });
  };

  const list = tab === "discover" ? items : mine;
  const galleryItems = (() => {
    if (tab !== "discover" || discoverSection !== "official") return list;
    const bySlug = new Map(list.filter((theme) => theme.slug).map((theme) => [theme.slug as string, theme]));
    const merged: DecorTheme[] = OFFICIAL_PRESETS.map((preset) => {
      const record = bySlug.get(preset.slug);
      if (record) { bySlug.delete(preset.slug); return record; }
      return {
        id: `preset:${preset.slug}`,
        slug: preset.slug,
        title: preset.title,
        description: preset.description,
        origin: "official" as const,
        kind: preset.kind,
        authorId: null,
        authorName: null,
        status: "approved" as const,
        version: 1,
        tags: preset.tags,
        config: preset.config,
        liveConfig: preset.config,
        reviewNote: null,
        publishedAt: null,
        createdAt: "",
        updatedAt: "",
        favorite: false,
        favoriteCount: 0,
        installCount: 0,
        mine: false,
        hasLiveVersion: true,
      };
    });
    return [...merged, ...bySlug.values()];
  })();

  const statusText = savePhase === "loading"
    ? "正在保存…"
    : savePhase === "success"
      ? "已同步到账户"
      : savePhase === "error"
        ? "保存失败，点击重试"
        : dirty
          ? "有未保存修改"
          : "未修改（已应用）";

  const statusClass = savePhase === "loading"
    ? "is-loading"
    : savePhase === "success"
      ? "is-success"
      : savePhase === "error"
        ? "is-error"
        : dirty
          ? "is-dirty"
          : "is-synced";

  if (!open) return null;

  return (
    <div className="decor-center" role="dialog" aria-modal="true" aria-label="装扮中心">
      <header className="decor-center-head">
        <button type="button" onClick={requestClose} aria-label="关闭"><ArrowLeft size={20} /></button>
        <strong>装扮中心</strong>
        <button type="button" className="decor-center-studio" onClick={() => setTab("studio")} aria-label="打开装扮工作室"><Palette size={18} /></button>
      </header>

      <div className="decor-center-tabs" role="tablist" aria-label="装扮分类">
        {TABS.map((item) => (
          <button key={item.id} type="button" role="tab" aria-selected={tab === item.id} className={tab === item.id ? "active" : ""} onClick={() => { setTab(item.id); setDetail(null); }}>
            {item.label}
          </button>
        ))}
      </div>

      <div className={`decor-center-body${tab === "studio" ? " is-studio" : ""}`} ref={bodyRef}>
        {tab === "studio" ? (
          <div className="decor-studio">
            <div className={`decor-studio-preview${previewCollapsed ? " is-collapsed" : ""}`}>
              <div className="decor-studio-preview-head">
                <span className="decor-preview-heading">
                  <span>实时预览</span>
                  {previewCollapsed && (
                    <span className="decor-preview-mini-dot" style={{ background: studioKind === "bottom" ? barPalette.activeIcon : cardPalette.accent }} aria-hidden="true" />
                  )}
                </span>
                <div className="decor-studio-preview-controls">
                  {(["dark", "light"] as const).map((value) => (
                    <button
                      key={value}
                      type="button"
                      className={studioMode === value ? "active" : ""}
                      onClick={() => { setStudioMode(value); if (studioKind === "bottom" && previewBackdrop !== "photo") setPreviewBackdrop(value); }}
                    >
                      {value === "dark" ? "深色" : "浅色"}
                    </button>
                  ))}
                  <button
                    type="button"
                    className="decor-preview-collapse-btn"
                    onClick={() => setPreviewCollapsed((value) => !value)}
                    aria-expanded={!previewCollapsed}
                    aria-label={previewCollapsed ? "展开预览" : "收起预览"}
                  >
                    {previewCollapsed ? <ChevronDown size={15} /> : <ChevronUp size={15} />}
                  </button>
                </div>
              </div>

              <div className={`decor-studio-preview-collapse${previewCollapsed ? " is-collapsed" : ""}`}>
                <div className="decor-studio-preview-content">
                  <div className="decor-studio-kind">
                    <button type="button" className={studioKind === "bottom" ? "active" : ""} onClick={() => setStudioKind("bottom")}><Layers size={15} /> 底栏</button>
                    <button type="button" className={studioKind === "card" ? "active" : ""} onClick={() => setStudioKind("card")}><ImageIcon size={15} /> 卡片</button>
                  </div>

                  {studioKind === "bottom" ? (
                    <div className="decor-studio-bars">
                      <div className={`decor-bar-stage is-${previewBackdrop}`}>
                        <BarPreview config={working.bottomBar} mode={studioMode} active={previewSlot} onActiveChange={setPreviewSlot} />
                      </div>
                      <div className="decor-backdrop-switch" role="group" aria-label="底栏预览背景">
                        {BACKDROP_OPTIONS.map((option) => (
                          <button
                            key={option.id}
                            type="button"
                            className={previewBackdrop === option.id ? "active" : ""}
                            aria-pressed={previewBackdrop === option.id}
                            onClick={() => setPreviewBackdrop(option.id)}
                          >
                            {option.label}
                          </button>
                        ))}
                      </div>
                    </div>
                  ) : (
                    <div className="decor-studio-cards">
                      <CardPreview config={working.card} mode={studioMode} />
                      <CardPreview config={working.card} mode={studioMode} state="content" />
                    </div>
                  )}
                </div>
              </div>
            </div>

            <div className="decor-studio-editor">
              <section>
                <h3>官方预设</h3>
                <p className="decor-section-hint">点选即套用到预览，确认后点击底部「应用装扮」保存并同步。</p>
                <div className="decor-preset-strip">
                  {OFFICIAL_PRESETS.map((preset) => {
                    const presetBar = paletteFor(preset.config.bottomBar, studioMode);
                    const presetCard = paletteFor(preset.config.card, studioMode);
                    return (
                      <button
                        key={preset.slug}
                        type="button"
                        className="decor-preset-tile"
                        onClick={() => applyWorkingChange({ bottomBar: preset.config.bottomBar, card: preset.config.card })}
                      >
                        <span className="decor-preset-thumb" style={{ background: presetCard.backBg, borderColor: presetCard.backBorder }}>
                          <span className="decor-preset-sheet" style={{ background: presetCard.contentBg, borderColor: presetCard.contentBorder }} />
                          <span
                            className="decor-preset-bar"
                            style={{
                              background: withAlpha(presetBar.bg, Math.max(0.34, presetBar.bgOpacity)),
                              borderColor: withAlpha(presetBar.border, presetBar.borderOpacity),
                            }}
                          >
                            <i style={{ background: presetBar.icon }} />
                            <i style={{ background: presetBar.activeIcon }} />
                            <i style={{ background: presetBar.icon }} />
                            <i style={{ background: presetBar.icon }} />
                          </span>
                        </span>
                        <span className="decor-preset-name">{preset.title}</span>
                      </button>
                    );
                  })}
                </div>
              </section>

              {studioKind === "bottom" ? (
                <>
                  <section>
                    <div className="decor-section-head">
                      <h3>配色模式与基础设置</h3>
                      <div className="decor-mode-pill" role="group" aria-label="底栏深浅模式">
                        <button type="button" className={working.bottomBar.mode === "follow" ? "active" : ""} onClick={() => toggleSplitMode("bottom", "follow")}>统一</button>
                        <button type="button" className={working.bottomBar.mode === "split" ? "active" : ""} onClick={() => toggleSplitMode("bottom", "split")}>分离</button>
                      </div>
                    </div>
                    {working.bottomBar.mode === "split" && (
                      <button type="button" className="decor-adapt-btn" onClick={cloneBarToOpposite}>
                        <Copy size={13} /> 复制并适配到{oppositeLabel}
                      </button>
                    )}
                    <div className="decor-row decor-row-toggle">
                      <span>显示导航文字<small>{working.bottomBar.showLabel !== false ? "图标＋文字" : "仅图标"}</small></span>
                      <button
                        type="button"
                        role="switch"
                        aria-checked={working.bottomBar.showLabel !== false}
                        aria-label="显示导航文字"
                        className={`toggle-switch ${working.bottomBar.showLabel !== false ? "on" : ""}`}
                        onClick={() => applyWorkingChange((current) => ({ ...current, bottomBar: { ...current.bottomBar, showLabel: current.bottomBar.showLabel === false } }))}
                      ><i /></button>
                    </div>
                    <p className="decor-section-hint">关闭后底栏只显示图标，图标在按钮内居中，点击区域不变（仅作用于网页端）。</p>
                  </section>

                  <section>
                    <h3>基础配色</h3>
                    <p className="decor-section-hint">先定背景与强调色就能看出气质，其余细节收在「高级自定义」。</p>
                    <ColorRow label="底栏背景" value={barPalette.bg} onChange={(value) => updateBar({ bg: value })} defaultValue={barDefaults.bg} recentColors={recentColors} onRecordRecent={recordRecentColor} />
                    <ColorRow label="强调色 · 选中图标" value={barPalette.activeIcon} onChange={(value) => updateBar({ activeIcon: value })} defaultValue={barDefaults.activeIcon} recentColors={recentColors} onRecordRecent={recordRecentColor} compareBg={barPalette.bg} compareLabel="底栏背景" />
                    <OpacityRow label="背景透明度" value={barPalette.bgOpacity} onChange={(value) => updateBar({ bgOpacity: value }, "bar-bg-opacity")} defaultValue={barDefaults.bgOpacity} />
                  </section>

                  <section>
                    <h3>底栏图标</h3>
                    <p className="decor-section-hint">每个位置可分别替换普通态与选中态；只上传一张时，选中态用颜色区分。单色图标可跟随主题色。</p>
                    {DECOR_ICON_SLOTS.map((slot) => {
                      const icon = working.bottomBar.icons[slot];
                      return (
                        <div className="decor-icon-slot" key={slot}>
                          <strong>{SLOT_LABELS[slot]}</strong>
                          <div className="decor-icon-slot-previews">
                            {(["normal", "active"] as const).map((state) => (
                              <label key={state} className="decor-icon-upload">
                                <input type="file" accept="image/png,image/webp,image/jpeg" onChange={(event) => {
                                  const file = event.target.files?.[0];
                                  event.currentTarget.value = "";
                                  if (!file) return;
                                  setIconScale(1); setIconFit("contain"); setIconTrim(true);
                                  setIconEditing({ slot, state, file, url: URL.createObjectURL(file) });
                                }} />
                                {icon?.[state] ? <img src={icon[state]} alt="" /> : <span>{state === "normal" ? "普通" : "选中"}</span>}
                              </label>
                            ))}
                          </div>
                          {icon && (
                            <div className="decor-icon-flags">
                              <label><input type="checkbox" checked={icon.tint} onChange={(event) => applyWorkingChange((current) => ({
                                ...current,
                                bottomBar: { ...current.bottomBar, icons: { ...current.bottomBar.icons, [slot]: { ...icon, tint: event.target.checked } } },
                              }))} /> 跟随主题色</label>
                              <label><input type="range" min={0.6} max={1.4} step={0.02} value={icon.scale} onChange={(event) => applyWorkingChange((current) => ({
                                ...current,
                                bottomBar: { ...current.bottomBar, icons: { ...current.bottomBar.icons, [slot]: { ...icon, scale: Number(event.target.value) } } },
                              }), `icon-scale-${slot}`)} /></label>
                              <button type="button" aria-label={`移除${SLOT_LABELS[slot]}图标`} onClick={() => applyWorkingChange((current) => {
                                const icons = { ...current.bottomBar.icons };
                                delete icons[slot];
                                return { ...current, bottomBar: { ...current.bottomBar, icons } };
                              })}><Trash2 size={13} /></button>
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </section>

                  <details className="decor-advanced">
                    <summary>高级自定义</summary>
                    <section>
                      <h3>文字与图标</h3>
                      <ColorRow label="图标" value={barPalette.icon} onChange={(value) => updateBar({ icon: value })} defaultValue={barDefaults.icon} recentColors={recentColors} onRecordRecent={recordRecentColor} compareBg={barPalette.bg} compareLabel="底栏背景" />
                      <ColorRow label="文字" value={barPalette.label} onChange={(value) => updateBar({ label: value })} defaultValue={barDefaults.label} recentColors={recentColors} onRecordRecent={recordRecentColor} compareBg={barPalette.bg} compareLabel="底栏背景" />
                      <ColorRow label="选中文字" value={barPalette.activeLabel} onChange={(value) => updateBar({ activeLabel: value })} defaultValue={barDefaults.activeLabel} recentColors={recentColors} onRecordRecent={recordRecentColor} compareBg={barPalette.bg} compareLabel="底栏背景" />
                    </section>
                    <section>
                      <h3>透明度与描边</h3>
                      <ColorRow label="描边" value={barPalette.border} onChange={(value) => updateBar({ border: value })} defaultValue={barDefaults.border} recentColors={recentColors} onRecordRecent={recordRecentColor} />
                      <OpacityRow label="描边透明度" value={barPalette.borderOpacity} onChange={(value) => updateBar({ borderOpacity: value }, "bar-border-opacity")} defaultValue={barDefaults.borderOpacity} />
                      <ColorRow label="选中底色" value={barPalette.activePill} onChange={(value) => updateBar({ activePill: value })} defaultValue={barDefaults.activePill} recentColors={recentColors} onRecordRecent={recordRecentColor} />
                      <OpacityRow label="选中底色透明度" value={barPalette.activePillOpacity} onChange={(value) => updateBar({ activePillOpacity: value }, "bar-pill-opacity")} defaultValue={barDefaults.activePillOpacity} />
                    </section>
                  </details>
                </>
              ) : (
                <>
                  <section>
                    <div className="decor-section-head">
                      <h3>卡背与纹理</h3>
                      <div className="decor-mode-pill" role="group" aria-label="卡片深浅模式">
                        <button type="button" className={working.card.mode === "follow" ? "active" : ""} onClick={() => toggleSplitMode("card", "follow")}>统一</button>
                        <button type="button" className={working.card.mode === "split" ? "active" : ""} onClick={() => toggleSplitMode("card", "split")}>分离</button>
                      </div>
                    </div>
                    {working.card.mode === "split" && (
                      <button type="button" className="decor-adapt-btn" onClick={cloneCardToOpposite}>
                        <Copy size={13} /> 复制并适配到{oppositeLabel}
                      </button>
                    )}
                    <ColorRow label="卡背底色" value={cardPalette.backBg} onChange={(value) => updateCard({ backBg: value })} defaultValue={cardDefaults.backBg} recentColors={recentColors} onRecordRecent={recordRecentColor} />
                    <ColorRow label="强调色" value={cardPalette.accent} onChange={(value) => updateCard({ accent: value })} defaultValue={cardDefaults.accent} recentColors={recentColors} onRecordRecent={recordRecentColor} />
                    <TextureStrip
                      label="卡背纹理"
                      value={cardPalette.texture}
                      bgColor={cardPalette.backBg}
                      lineColor={cardPalette.backBorder}
                      surface="back"
                      defaultValue={cardDefaults.texture}
                      onChange={(texture) => updateCard({ texture })}
                    />
                    <PatternStrip
                      label="中央图案"
                      value={cardPalette.pattern}
                      bgColor={cardPalette.backBg}
                      lineColor={cardPalette.backBorder}
                      defaultValue={cardDefaults.pattern}
                      onChange={(pattern) => updateCard({ pattern })}
                    />
                  </section>

                  <section>
                    <h3>内容面与可读性</h3>
                    <p className="decor-section-hint">纹理与遮罩实时叠加到右侧内容面预览，调高遮罩可提升自定义底图上的文字可读性。</p>
                    <TextureStrip
                      label="内容面纹理"
                      value={cardPalette.contentTexture}
                      bgColor={cardPalette.contentBg}
                      lineColor={cardPalette.contentBorder}
                      surface="content"
                      defaultValue={cardDefaults.contentTexture}
                      onChange={(contentTexture) => updateCard({ contentTexture })}
                    />
                    <OpacityRow
                      label="内容区域遮罩"
                      value={cardPalette.contentScrim}
                      max={0.6}
                      onChange={(contentScrim) => updateCard({ contentScrim }, "card-content-scrim")}
                      defaultValue={cardDefaults.contentScrim}
                    />
                  </section>

                  <section>
                    <h3>卡面素材</h3>
                    <p className="decor-section-hint">卡背图与内容区底图随装扮一起保存；竖版图片效果最好，单张不超过 4 MB。</p>
                    <div className="decor-backdrop-row">
                      <span>卡背图片</span>
                      <div className="decor-backdrop-btns">
                        <label className="decor-backdrop-upload">
                          <input type="file" accept="image/png,image/webp,image/jpeg" onChange={(event) => { const file = event.target.files?.[0]; event.currentTarget.value = ""; if (file) void uploadBackdrop(file, "backImage"); }} />
                          <ImageIcon size={14} /> 上传
                        </label>
                        {cardPalette.backImage && <button type="button" onClick={() => updateCard({ backImage: "" })}><X size={13} /> 移除</button>}
                      </div>
                    </div>
                    <div className="decor-backdrop-row">
                      <span>内容区底图</span>
                      <div className="decor-backdrop-btns">
                        <label className="decor-backdrop-upload">
                          <input type="file" accept="image/png,image/webp,image/jpeg" onChange={(event) => { const file = event.target.files?.[0]; event.currentTarget.value = ""; if (file) void uploadBackdrop(file, "contentImage"); }} />
                          <ImageIcon size={14} /> 上传
                        </label>
                        {cardPalette.contentImage && <button type="button" onClick={() => updateCard({ contentImage: "" })}><X size={13} /> 移除</button>}
                      </div>
                    </div>
                  </section>

                  <details className="decor-advanced">
                    <summary>高级自定义</summary>
                    <section>
                      <h3>卡背细节</h3>
                      <ColorRow label="卡背描边" value={cardPalette.backBorder} onChange={(value) => updateCard({ backBorder: value })} defaultValue={cardDefaults.backBorder} recentColors={recentColors} onRecordRecent={recordRecentColor} />
                      <ColorRow label="编号颜色" value={cardPalette.numberColor} onChange={(value) => updateCard({ numberColor: value })} defaultValue={cardDefaults.numberColor} recentColors={recentColors} onRecordRecent={recordRecentColor} compareBg={cardPalette.backBg} compareLabel="卡背底色" />
                      <ColorRow label="提示文字" value={cardPalette.hintColor} onChange={(value) => updateCard({ hintColor: value })} defaultValue={cardDefaults.hintColor} recentColors={recentColors} onRecordRecent={recordRecentColor} compareBg={cardPalette.backBg} compareLabel="卡背底色" />
                      <ColorRow label="按钮底色" value={cardPalette.actionBg} onChange={(value) => updateCard({ actionBg: value })} defaultValue={cardDefaults.actionBg} recentColors={recentColors} onRecordRecent={recordRecentColor} />
                      <ColorRow label="按钮文字" value={cardPalette.actionText} onChange={(value) => updateCard({ actionText: value })} defaultValue={cardDefaults.actionText} recentColors={recentColors} onRecordRecent={recordRecentColor} compareBg={cardPalette.actionBg} compareLabel="按钮底色" />
                    </section>
                    <section>
                      <h3>翻开后的内容面</h3>
                      <ColorRow label="内容区底色" value={cardPalette.contentBg} onChange={(value) => updateCard({ contentBg: value })} defaultValue={cardDefaults.contentBg} recentColors={recentColors} onRecordRecent={recordRecentColor} />
                      <ColorRow label="内容区描边" value={cardPalette.contentBorder} onChange={(value) => updateCard({ contentBorder: value })} defaultValue={cardDefaults.contentBorder} recentColors={recentColors} onRecordRecent={recordRecentColor} />
                      <ColorRow label="标题" value={cardPalette.titleColor} onChange={(value) => updateCard({ titleColor: value })} defaultValue={cardDefaults.titleColor} recentColors={recentColors} onRecordRecent={recordRecentColor} compareBg={cardPalette.contentBg} compareLabel="内容底色" />
                      <ColorRow label="正文" value={cardPalette.bodyColor} onChange={(value) => updateCard({ bodyColor: value })} defaultValue={cardDefaults.bodyColor} recentColors={recentColors} onRecordRecent={recordRecentColor} compareBg={cardPalette.contentBg} compareLabel="内容底色" />
                      <ColorRow label="分类底色" value={cardPalette.chipBg} onChange={(value) => updateCard({ chipBg: value })} defaultValue={cardDefaults.chipBg} recentColors={recentColors} onRecordRecent={recordRecentColor} />
                      <ColorRow label="分类描边" value={cardPalette.chipBorder} onChange={(value) => updateCard({ chipBorder: value })} defaultValue={cardDefaults.chipBorder} recentColors={recentColors} onRecordRecent={recordRecentColor} />
                    </section>
                  </details>
                </>
              )}
            </div>
          </div>
        ) : (
          <>
            <div className="decor-segments" role="tablist" aria-label={tab === "discover" ? "装扮来源" : "我的装扮分类"}>
              {(tab === "discover" ? DISCOVER_SECTIONS : MINE_SECTIONS).map((item) => {
                const active = tab === "discover" ? discoverSection === item.id : mineSection === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    className={active ? "active" : ""}
                    onClick={() => {
                      setDetail(null);
                      if (tab === "discover") setDiscoverSection(item.id as DiscoverSection);
                      else setMineSection(item.id as MineSection);
                    }}
                  >{item.label}</button>
                );
              })}
            </div>
            {tab === "mine" && mineSection === "active" ? (
              <ActiveDecorPanel
                decor={{ bottomBar: decor.decor.bottomBar, card: decor.decor.card }}
                mode={mode}
                accountId={accountId}
                onEdit={() => setTab("studio")}
                onDiscover={() => { setTab("discover"); setDiscoverSection("official"); }}
                onLogin={onLogin}
              />
            ) : (
              <>
                <div className="decor-filters">
                  <label className="decor-search"><Search size={15} /><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="搜索主题" /></label>
                  <div className="decor-kind-chips">
                    {([["all", "全部"], ["bottom", "底栏"], ["card", "卡片"]] as const).map(([value, label]) => (
                      <button key={value} type="button" className={kind === value ? "active" : ""} onClick={() => setKind(value)}>{label}</button>
                    ))}
                  </div>
                </div>

                {tab === "mine" && mineSection === "submissions" ? (
                  <div className="decor-submissions">
                    {loading ? <div className="decor-empty">正在加载投稿…</div> : mine.length ? mine.map((theme) => {
                      const canWithdraw = (theme.status === "pending" || theme.status === "rejected") && !theme.hasLiveVersion;
                      const confirming = withdrawConfirmId === theme.id;
                      const withdrawing = withdrawingId === theme.id;
                      return (
                        <article key={theme.id} className="decor-submission">
                          <div className="decor-submission-head">
                            <strong>{theme.title}</strong>
                            <span className={`decor-status is-${theme.status}`}>{STATUS_LABEL[theme.status] || theme.status}</span>
                          </div>
                          <p>{theme.description}</p>
                          {theme.reviewNote && <blockquote>审核意见：{theme.reviewNote}</blockquote>}
                          <div className="decor-submission-actions">
                            <button type="button" onClick={() => setDetail(theme)}>预览</button>
                            {theme.status === "rejected" && (
                              <button type="button" onClick={() => {
                                resetWorking({ bottomBar: theme.config.bottomBar, card: theme.config.card });
                                setStudioKind(theme.kind === "card" ? "card" : "bottom");
                                setDirty(true);
                                setTab("studio");
                              }}>按意见修改</button>
                            )}
                            {canWithdraw && !confirming && (
                              <button
                                type="button"
                                className="decor-btn-danger"
                                disabled={Boolean(withdrawingId)}
                                onClick={() => setWithdrawConfirmId(theme.id)}
                              >
                                <Trash2 size={13} /> 撤回投稿
                              </button>
                            )}
                            {theme.status === "pending" && !confirming && <small>通过审核后其他用户才能使用</small>}
                            {theme.status === "approved" && <small>已上架 · 更新需要重新审核</small>}
                          </div>
                          {canWithdraw && confirming && (
                            <div className="decor-withdraw-confirm" role="alert">
                              <span>确认撤回这条投稿？撤回后将无法恢复。</span>
                              <div>
                                <button type="button" disabled={withdrawing} onClick={() => setWithdrawConfirmId(null)}>取消</button>
                                <button type="button" className="is-danger" disabled={withdrawing} onClick={() => void withdrawSubmission(theme)}>
                                  {withdrawing ? "撤回中…" : "确认撤回"}
                                </button>
                              </div>
                            </div>
                          )}
                        </article>
                      );
                    }) : (
                      <div className="decor-empty">
                        <ShieldCheck size={22} />
                        <strong>还没有投稿</strong>
                        <span>在创作工坊里调好一套装扮，就可以投稿给其他探索者。</span>
                        <button type="button" onClick={() => setTab("studio")}>去创作工坊</button>
                      </div>
                    )}
                  </div>
                ) : (
                  <div className="decor-grid">
                    {loading && !galleryItems.length ? <div className="decor-empty">正在加载主题…</div> : error && !galleryItems.length ? <div className="decor-empty"><strong>加载失败</strong><span>{error}</span><button type="button" onClick={() => { if (listScope) void loadList(listScope); }}>重试</button></div> : galleryItems.length ? galleryItems.map((theme) => (
                      <button key={theme.id} type="button" className={`decor-theme-card${theme.id.startsWith("preset:") ? " is-preset" : ""}`} onClick={() => { setDetail(theme); setDetailSlot("home"); }}>
                        <div className={`decor-theme-preview is-${theme.kind}`}>
                          {theme.kind !== "bottom" && <CardPreview config={theme.config.card} mode={mode} />}
                          {theme.kind !== "card" && <BarPreview config={theme.config.bottomBar} mode={mode} />}
                          {theme.kind === "bundle" && <span className="decor-theme-badge"><Layers size={11} /> 整套</span>}
                          {theme.favorite && <span className="decor-theme-fav" aria-label="已收藏"><Heart size={12} fill="currentColor" /></span>}
                        </div>
                        <div className="decor-theme-meta">
                          <strong>{theme.title}</strong>
                          {theme.tags.length > 0 && <div className="decor-theme-tags">{theme.tags.slice(0, 3).map((tag) => <span key={tag}>{tag}</span>)}</div>}
                          <small className="decor-theme-source">
                            {theme.origin === "official" && <ShieldCheck size={11} aria-label="官方主题" />}
                            {theme.origin === "official" ? "官方" : theme.authorName || "玩家"}
                            {theme.installCount > 0 ? ` · ${theme.installCount} 人在用` : ""}
                          </small>
                        </div>
                      </button>
                    )) : <div className="decor-empty"><Sparkles size={22} /><strong>暂时没有匹配的主题</strong><span>换个关键词，或者去创作工坊自己做一套。</span></div>}
                  </div>
                )}
              </>
            )}
          </>
        )}
      </div>

      {tab === "studio" && (
        <footer className="decor-studio-dock" aria-label="工作室操作栏">
          <div className="decor-studio-dock-top">
            <span className={`decor-studio-status ${statusClass}`} role="status" aria-live="polite">
              <i className="decor-status-dot" aria-hidden="true" />
              {statusText}
            </span>
            <div className="decor-studio-tools">
              <button type="button" className="decor-tool-icon" disabled={!historyPast.length} onClick={undo} aria-label="撤销" title="撤销">
                <Undo2 size={15} />
              </button>
              <button type="button" className="decor-tool-icon" disabled={!historyFuture.length} onClick={redo} aria-label="重做" title="重做">
                <Redo2 size={15} />
              </button>
              <button
                type="button"
                className="decor-tool-btn"
                onClick={() => applyWorkingChange({ bottomBar: DEFAULT_BOTTOM_BAR, card: DEFAULT_CARD })}
              >
                <RotateCcw size={13} /> <span>恢复默认</span>
              </button>
              <button type="button" className="decor-tool-btn" onClick={() => setSubmitOpen(true)}>
                <Upload size={13} /> <span>投稿</span>
              </button>
            </div>
          </div>
          <div className="decor-studio-dock-cta">
            {!dirty && isDecorAppEmbed() && (
              <button type="button" className="decor-dock-secondary" onClick={() => {
                try { (window as unknown as { HeikaNative?: { post?: (m: string) => void } }).HeikaNative?.post?.(JSON.stringify({ type: "close" })); } catch { /* 用户仍可点左上角返回 */ }
              }}>
                <Check size={15} /> 返回 APP
              </button>
            )}
            <button
              type="button"
              className={`decor-action-button is-${savePhase === "idle" ? (dirty ? "ready" : "done") : savePhase}`}
              disabled={busy || savePhase === "loading" || (!dirty && savePhase !== "error")}
              onClick={() => void saveStudio(true)}
            >
              {savePhase === "loading" ? <><i className="decor-button-spinner" aria-hidden="true" /> 正在保存…</>
                : savePhase === "success" ? <><Check size={15} /> 已同步到账户</>
                : savePhase === "error" ? <><RotateCcw size={15} /> 保存失败，点击重试</>
                : dirty ? <><Check size={15} /> 应用装扮</>
                : <><Check size={15} /> 已应用</>}
            </button>
          </div>
        </footer>
      )}

      {detail && (
        <div className="decor-detail" role="dialog" aria-modal="true" aria-label={`${detail.title}详情`}>
          <header>
            <button type="button" onClick={() => setDetail(null)} aria-label="返回"><ArrowLeft size={19} /></button>
            <strong>{detail.title}</strong>
            {detail.id.startsWith("preset:")
              ? <span className="decor-detail-official" aria-label="官方主题"><ShieldCheck size={17} /></span>
              : <button type="button" aria-label="收藏" className={detail.favorite ? "is-favorite" : ""} onClick={() => void favorite(detail)}><Heart size={18} /></button>}
          </header>
          <div className="decor-detail-body">
            <div className="decor-detail-stage">
              {detail.kind === "card" ? (
                <div className="decor-studio-cards">
                  <CardPreview config={detail.config.card} mode={mode} />
                  <CardPreview config={detail.config.card} mode={mode} state="content" />
                </div>
              ) : (
                <div className="decor-studio-bars">
                  <BarPreview config={detail.config.bottomBar} mode={mode} active={detailSlot} onActiveChange={setDetailSlot} />
                  <div className="decor-detail-slot-picker">
                    {DECOR_ICON_SLOTS.map((slot) => (
                      <button key={slot} type="button" className={detailSlot === slot ? "active" : ""} onClick={() => setDetailSlot(slot)}>{SLOT_LABELS[slot]}</button>
                    ))}
                  </div>
                </div>
              )}
              {detail.kind === "bundle" && <button type="button" className="decor-detail-demo" onClick={() => setDemo({ config: detail, state: "back" })}><Eye size={15} /> 演示翻卡</button>}
            </div>

            <div className="decor-detail-copy">
              <p>{detail.description}</p>
              <div className="decor-detail-stats">
                <span><UserRound size={13} />{detail.authorName || "官方"}</span>
                <span><Download size={13} />{detail.installCount} 人在用</span>
                <span><Heart size={13} />{detail.favoriteCount} 收藏</span>
                <span className={`decor-status is-${detail.status}`}>{STATUS_LABEL[detail.status]}</span>
              </div>
              {detail.tags.length > 0 && <div className="decor-tags">{detail.tags.map((tag) => <span key={tag}>#{tag}</span>)}</div>}
              {detail.hasLiveVersion && detail.status === "pending" && <blockquote>新版本审核中，当前线上版本仍可继续使用。</blockquote>}
              {detail.reviewNote && <blockquote>审核意见：{detail.reviewNote}</blockquote>}
              <div className="decor-detail-actions">
                <button type="button" className="is-primary" disabled={busy || (detail.status !== "approved" && !detail.mine)} onClick={() => void (detail.id.startsWith("preset:") ? applyPreset(detail) : applyTheme(detail))}>
                  <Check size={15} /> {detail.status === "approved" ? "应用这套装扮" : "仅自己可用"}
                </button>
                {detail.kind === "bundle" && !detail.id.startsWith("preset:") && (
                  <>
                    <button type="button" onClick={() => void applyTheme(detail, "palette")}>仅用配色</button>
                    <button type="button" onClick={() => void applyTheme(detail, "icons")}>仅用图标</button>
                  </>
                )}
              </div>
              {detail.mine && detail.status !== "delisted" && (
                <button type="button" className="decor-detail-edit" onClick={() => {
                  resetWorking({ bottomBar: detail.config.bottomBar, card: detail.config.card });
                  setDirty(true);
                  setTab("studio");
                  setDetail(null);
                }}>继续编辑这套主题</button>
              )}
            </div>
          </div>
        </div>
      )}

      {demo && (
        <div className="decor-demo" role="dialog" aria-modal="true" aria-label="翻卡演示" onClick={() => setDemo(null)}>
          <div className="decor-demo-inner" onClick={(event) => event.stopPropagation()}>
            <div className="decor-demo-head">
              <strong>翻卡演示</strong>
              <button type="button" onClick={() => setDemo(null)} aria-label="关闭"><X size={18} /></button>
            </div>
            <div className="decor-demo-stage">
              {demo.state === "back" && <button type="button" className="decor-demo-card" onClick={() => setDemo({ ...demo, state: "confirm" })}><CardPreview config={demo.config.config.card} mode={mode} /></button>}
              {demo.state === "confirm" && <button type="button" className="decor-demo-card" onClick={() => setDemo({ ...demo, state: "content" })}><CardPreview config={demo.config.config.card} mode={mode} /></button>}
              {demo.state === "content" && <div className="decor-demo-card"><CardPreview config={demo.config.config.card} mode={mode} state="content" /></div>}
            </div>
            <p>这是固定示例内容，不会消耗今日翻卡次数，也不会改变真实卡片的翻开状态。</p>
            <div className="decor-demo-actions">
              <button type="button" onClick={() => setDemo({ ...demo, state: "back" })}>重新演示</button>
              <button type="button" className="is-primary" onClick={() => setDemo(null)}>完成</button>
            </div>
          </div>
        </div>
      )}

      {closeConfirm && (
        <div className="decor-confirm" role="dialog" aria-modal="true" aria-label="有未应用的修改">
          <div className="decor-confirm-inner">
            <strong>还有未应用的修改</strong>
            <p>当前配色只存在于草稿里，关闭后不会写入账号。</p>
            <div>
              <button type="button" onClick={() => setCloseConfirm(false)}>继续编辑</button>
              <button type="button" className="is-primary" onClick={() => { setCloseConfirm(false); onClose(); }}>放弃修改</button>
            </div>
          </div>
        </div>
      )}

      {iconEditing && (
        <div className="decor-icon-editor" role="dialog" aria-modal="true" aria-label="调整图标">
          <div className="decor-icon-editor-inner">
            <header><strong>调整图标</strong><button type="button" onClick={() => setIconEditing(null)} aria-label="取消"><X size={18} /></button></header>
            <div className="decor-icon-editor-stage">
              <img src={iconEditing.url} alt="" style={{ transform: `scale(${iconScale})`, objectFit: iconFit }} />
            </div>
            <label className="decor-slider-row"><span>主体大小<em>{Math.round(iconScale * 100)}%</em></span><input type="range" min={0.6} max={1.4} step={0.02} value={iconScale} onChange={(event) => setIconScale(Number(event.target.value))} /></label>
            <div className="decor-icon-editor-flags">
              <label><input type="radio" checked={iconFit === "contain"} onChange={() => setIconFit("contain")} /> 完整显示</label>
              <label><input type="radio" checked={iconFit === "cover"} onChange={() => setIconFit("cover")} /> 裁剪填满</label>
              <label><input type="checkbox" checked={iconTrim} onChange={(event) => setIconTrim(event.target.checked)} /> 裁去透明留白</label>
            </div>
            <p>输出 192×192 的透明 PNG，透明背景会保留。</p>
            <button type="button" className="is-primary" disabled={iconBusy} onClick={() => void uploadIcon()}>{iconBusy ? "上传中…" : "使用这张图标"}</button>
          </div>
        </div>
      )}

      {submitOpen && (
        <div className="decor-submit" role="dialog" aria-modal="true" aria-label="投稿主题">
          <div className="decor-submit-inner">
            <header><strong>投稿到创意工坊</strong><button type="button" onClick={() => setSubmitOpen(false)} aria-label="关闭"><X size={18} /></button></header>
            <p>预览图会由当前主题自动生成，保证与真实效果一致。</p>
            <label><span>主题名称</span><input maxLength={24} value={submitForm.title} onChange={(event) => setSubmitForm((current) => ({ ...current, title: event.target.value }))} placeholder="例如：夜航日志" /></label>
            <label><span>简介</span><textarea maxLength={120} rows={3} value={submitForm.description} onChange={(event) => setSubmitForm((current) => ({ ...current, description: event.target.value }))} placeholder="说说这套装扮的气质与适用场景" /></label>
            <label><span>标签</span><input maxLength={40} value={submitForm.tags} onChange={(event) => setSubmitForm((current) => ({ ...current, tags: event.target.value }))} placeholder="深色 极简（空格分隔，最多 4 个）" /></label>
            <div className="decor-submit-actions">
              <button type="button" onClick={() => setSubmitOpen(false)}>取消</button>
              <button type="button" className="is-primary" disabled={busy} onClick={() => void submitTheme()}><Send size={15} />{busy ? "提交中…" : "提交审核"}</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
