/**
 * WCAG 2.1 相对亮度与对比度计算（纯函数，无浏览器依赖）。
 */

function parseHexRgb(hex: string): [number, number, number] | null {
  if (typeof hex !== "string") return null;
  const cleaned = hex.trim().replace(/^#/, "");
  const full =
    cleaned.length === 3
      ? cleaned.split("").map((ch) => ch + ch).join("")
      : cleaned.length === 6
        ? cleaned
        : null;
  if (!full || !/^[0-9a-f]{6}$/i.test(full)) return null;
  const value = Number.parseInt(full, 16);
  return [(value >> 16) & 255, (value >> 8) & 255, value & 255];
}

function channelToLinear(channel: number): number {
  const s = channel / 255;
  return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
}

/** 计算 #RGB / #RRGGBB 的 WCAG 相对亮度（0–1）；非法值返回 0。 */
export function hexLuminance(hex: string): number {
  const rgb = parseHexRgb(hex);
  if (!rgb) return 0;
  const [r, g, b] = rgb;
  return 0.2126 * channelToLinear(r) + 0.7152 * channelToLinear(g) + 0.0722 * channelToLinear(b);
}

/** 计算前景色与背景色的 WCAG 对比度（1–21）。 */
export function contrastRatio(fg: string, bg: string): number {
  const l1 = hexLuminance(fg);
  const l2 = hexLuminance(bg);
  const lighter = Math.max(l1, l2);
  const darker = Math.min(l1, l2);
  return (lighter + 0.05) / (darker + 0.05);
}

/** 对比度是否低于给定阈值（默认 3.0，覆盖大字号与 UI 图标下限）。 */
export function isLowContrast(fg: string, bg: string, threshold = 3.0): boolean {
  return contrastRatio(fg, bg) < threshold;
}
