"use client";

import { useEffect, useState } from "react";
import { cloudRequest } from "@/lib/cloud";
import { IpClose, IpCopy, IpCheck, IpRefresh } from "./IconParkIcons";

type VisualPromptRow = {
  id: "icon" | "cover" | "scene" | "feature" | "ecosystem";
  label: string;
  aspectRatio: string;
  usage: string;
  prompt: string;
};

type QuotaInfo = {
  limit: number;
  remaining: number;
  resetAt: string | null;
  unlimited: boolean;
};

export default function AiPromptChartModal({
  open,
  onClose,
  appName,
  tagline,
  description,
  category,
  features,
  versionName,
  changelog,
}: {
  open: boolean;
  onClose: () => void;
  appName: string;
  tagline: string;
  description?: string;
  category?: string;
  features?: string[];
  versionName?: string;
  changelog?: string;
}) {
  const [styleTone, setStyleTone] = useState<"dark" | "light">("dark");
  const [rows, setRows] = useState<VisualPromptRow[]>([]);
  const [source, setSource] = useState<"ai" | "template" | null>(null);
  const [quota, setQuota] = useState<QuotaInfo | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [lastGeneratedKey, setLastGeneratedKey] = useState("");

  const descKey = (description || "").trim().slice(0, 240);
  const featKey = (features || []).filter(Boolean).slice(0, 6).join(";");
  const verKey = (versionName || "").trim();
  const logKey = (changelog || "").trim().slice(0, 160);
  const currentKey = `${appName.trim()}|${tagline.trim()}|${(category || "").trim()}|${descKey}|${featKey}|${verKey}|${logKey}|${styleTone}`;

  const generate = async (tone: "dark" | "light") => {
    if (!appName.trim()) {
      setError("请先在「定位」步骤填写应用名称，再生成 AI 视觉提示词");
      return;
    }
    setLoading(true);
    setError("");
    try {
      const res = (await cloudRequest("/api/v1/apps/developer", {
        action: "ai_visual_prompts",
        name: appName.trim(),
        tagline: tagline.trim(),
        description: (description || "").trim().slice(0, 800),
        category: (category || "").trim().slice(0, 40),
        features: (features || []).filter(Boolean).slice(0, 6),
        versionName: verKey.slice(0, 24),
        changelog: (changelog || "").trim().slice(0, 400),
        styleTone: tone,
      })) as { prompts?: VisualPromptRow[]; source?: "ai" | "template"; quota?: QuotaInfo } | null;
      if (res?.prompts) {
        setRows(res.prompts);
        setLastGeneratedKey(`${appName.trim()}|${tagline.trim()}|${(category || "").trim()}|${descKey}|${featKey}|${verKey}|${logKey}|${tone}`);
      }
      if (res?.source) setSource(res.source);
      if (res?.quota) setQuota(res.quota);
    } catch (e) {
      setError(e instanceof Error ? e.message : "生成失败，请稍后重试");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (!open) return;
    if (!appName.trim()) {
      setError("请先在「定位」步骤填写应用名称，再生成 AI 视觉提示词");
      return;
    }
    if (rows.length === 0 || lastGeneratedKey !== currentKey) {
      void generate(styleTone);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  if (!open) return null;

  const copyText = async (id: string, text: string) => {
    try {
      await navigator.clipboard?.writeText(text);
      setCopiedId(id);
      window.setTimeout(() => setCopiedId((prev) => (prev === id ? null : prev)), 1800);
    } catch {
      /* ignore */
    }
  };

  const copyAllForDoubao = () => {
    if (rows.length === 0) return;
    const combined = rows
      .map((r, idx) => `【${idx + 1}. ${r.label}（${r.aspectRatio} · ${r.usage}）】\n${r.prompt}`)
      .join("\n\n");
    void copyText("__all__", combined);
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="AI 视觉提示词"
      onClick={onClose}
      style={{
        position: "fixed",
        inset: 0,
        zIndex: 1200,
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        padding: "14px 12px",
        background: "var(--apps-guide-backdrop, rgba(0,0,0,0.64))",
        backdropFilter: "blur(10px)",
      }}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        style={{
          width: "100%",
          maxWidth: 640,
          maxHeight: "88vh",
          borderRadius: 20,
          border: "1px solid var(--apps-line, rgba(255,255,255,0.1))",
          background: "var(--apps-surface, #111317)",
          boxShadow: "var(--apps-guide-shadow, 0 24px 60px rgba(0,0,0,0.55))",
          display: "flex",
          flexDirection: "column",
          overflow: "hidden",
        }}
      >
        {/* 顶部标题区 */}
        <div
          style={{
            padding: "16px 16px 12px",
            borderBottom: "1px solid color-mix(in srgb, var(--apps-ink, #fff) 8%, transparent)",
            display: "flex",
            flexDirection: "column",
            gap: 10,
            flexShrink: 0,
          }}
        >
          <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", gap: 10 }}>
            <div style={{ minWidth: 0 }}>
              <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                <h2 style={{ margin: 0, fontSize: 16, fontWeight: 600, color: "var(--apps-ink)" }}>
                  AI 视觉提示词
                </h2>
                {quota && (
                  <span style={{ fontSize: 11.5, color: "var(--apps-ink-3)", fontVariantNumeric: "tabular-nums" }}>
                    {quota.unlimited ? "管理员无限" : `本小时 ${quota.remaining}/${quota.limit}`}
                  </span>
                )}
                {source === "ai" && (
                  <span
                    style={{
                      fontSize: 10.5,
                      padding: "1px 7px",
                      borderRadius: 999,
                      background: "rgba(212,175,55,0.14)",
                      color: "var(--apps-gold)",
                      border: "1px solid rgba(212,175,55,0.28)",
                    }}
                  >
                    AI 定制
                  </span>
                )}
                {source === "template" && (
                  <span
                    style={{
                      fontSize: 10.5,
                      padding: "1px 7px",
                      borderRadius: 999,
                      background: "rgba(255,255,255,0.06)",
                      color: "var(--apps-ink-3)",
                      border: "1px solid var(--apps-line)",
                    }}
                  >
                    模板兜底
                  </span>
                )}
              </div>
              <p style={{ margin: "3px 0 0", fontSize: 12, color: "var(--apps-ink-3)", lineHeight: 1.4 }}>
                已按「{appName.trim() || "当前应用"}」生成 1 套精简提示词（3 条），应用信息或版本更新后自动刷新
              </p>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="关闭"
              style={{
                width: 30,
                height: 30,
                flexShrink: 0,
                borderRadius: 999,
                border: "1px solid var(--apps-line)",
                background: "transparent",
                color: "var(--apps-ink-2)",
                display: "grid",
                placeItems: "center",
                cursor: "pointer",
              }}
            >
              <IpClose size={14} />
            </button>
          </div>

          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8, flexWrap: "wrap" }}>
            <div style={{ display: "flex", gap: 6 }}>
              {([
                ["dark", "深色旗舰风"],
                ["light", "浅色纯净风"],
              ] as const).map(([key, label]) => {
                const active = styleTone === key;
                return (
                  <button
                    key={key}
                    type="button"
                    disabled={loading}
                    onClick={() => {
                      setStyleTone(key);
                      void generate(key);
                    }}
                    style={{
                      fontSize: 12,
                      padding: "5px 11px",
                      borderRadius: 999,
                      border: active ? "1px solid var(--apps-gold)" : "1px solid var(--apps-line)",
                      background: active ? "rgba(212,175,55,0.14)" : "transparent",
                      color: active ? "var(--apps-gold)" : "var(--apps-ink-2)",
                      cursor: loading ? "wait" : "pointer",
                    }}
                  >
                    {label}
                  </button>
                );
              })}
            </div>
            <button
              type="button"
              className="apps-btn-ghost"
              disabled={loading}
              onClick={() => void generate(styleTone)}
              style={{
                fontSize: 12,
                padding: "5px 11px",
                borderRadius: 999,
                display: "inline-flex",
                alignItems: "center",
                gap: 5,
              }}
            >
              <IpRefresh size={12} /> {loading ? "生成中…" : "重新生成"}
            </button>
          </div>
        </div>

        {/* 可滚动提示词卡片流 */}
        <div
          style={{
            flex: 1,
            minHeight: 0,
            overflowY: "auto",
            WebkitOverflowScrolling: "touch",
            padding: "12px 14px 16px",
            display: "flex",
            flexDirection: "column",
            gap: 10,
          }}
        >
          {error && (
            <div
              style={{
                fontSize: 12.5,
                color: "#f87171",
                padding: "10px 12px",
                borderRadius: 12,
                background: "rgba(248,113,113,0.1)",
                border: "1px solid rgba(248,113,113,0.28)",
              }}
            >
              {error}
            </div>
          )}

          {loading && rows.length === 0 && (
            <div
              style={{
                fontSize: 13,
                color: "var(--apps-ink-2)",
                padding: "28px 14px",
                textAlign: "center",
                borderRadius: 14,
                background: "rgba(255,255,255,0.03)",
                border: "1px solid var(--apps-line)",
                lineHeight: 1.6,
              }}
            >
              正在根据「{appName.trim() || "当前应用"}」定位与特色，生成图标、封面与 3 张详情轮播提示词…
            </div>
          )}

          {!loading && !error && rows.length === 0 && (
            <div
              style={{
                fontSize: 13,
                color: "var(--apps-ink-3)",
                padding: "24px 14px",
                textAlign: "center",
                borderRadius: 14,
                background: "rgba(255,255,255,0.02)",
                border: "1px solid var(--apps-line)",
              }}
            >
              点击上方「重新生成」即可生成全套 5 组旗舰宣传图提示词
            </div>
          )}

          {rows.map((r, idx) => (
            <div
              key={r.id}
              style={{
                borderRadius: 14,
                padding: "12px 13px",
                background: "color-mix(in srgb, var(--apps-ink, #fff) 3.5%, transparent)",
                border: "1px solid color-mix(in srgb, var(--apps-ink, #fff) 10%, transparent)",
                display: "flex",
                flexDirection: "column",
                gap: 8,
              }}
            >
              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
                <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap", minWidth: 0 }}>
                  <span
                    style={{
                      width: 19,
                      height: 19,
                      borderRadius: 999,
                      background: "rgba(212,175,55,0.16)",
                      color: "var(--apps-gold)",
                      fontSize: 11,
                      fontWeight: 600,
                      display: "inline-grid",
                      placeItems: "center",
                      flexShrink: 0,
                    }}
                  >
                    {idx + 1}
                  </span>
                  <span style={{ fontSize: 13.5, fontWeight: 600, color: "var(--apps-ink)" }}>{r.label}</span>
                  <span
                    style={{
                      fontSize: 11,
                      padding: "1px 7px",
                      borderRadius: 999,
                      background: "rgba(212,175,55,0.12)",
                      color: "var(--apps-gold)",
                      fontVariantNumeric: "tabular-nums",
                    }}
                  >
                    {r.aspectRatio}
                  </span>
                  <span style={{ fontSize: 11, color: "var(--apps-ink-3)" }}>{r.usage}</span>
                </div>
                <button
                  type="button"
                  onClick={() => void copyText(r.id, r.prompt)}
                  style={{
                    fontSize: 11.5,
                    padding: "4px 10px",
                    borderRadius: 999,
                    border: copiedId === r.id ? "1px solid rgba(52,211,153,0.45)" : "1px solid var(--apps-line)",
                    background: copiedId === r.id ? "rgba(52,211,153,0.12)" : "transparent",
                    color: copiedId === r.id ? "#34D399" : "var(--apps-ink)",
                    display: "inline-flex",
                    alignItems: "center",
                    gap: 4,
                    cursor: "pointer",
                    whiteSpace: "nowrap",
                    flexShrink: 0,
                  }}
                >
                  {copiedId === r.id ? <><IpCheck size={11} /> 已复制</> : <><IpCopy size={11} /> 复制</>}
                </button>
              </div>
              <p
                style={{
                  margin: 0,
                  fontSize: 12.8,
                  lineHeight: 1.65,
                  color: "var(--apps-ink-2)",
                  wordBreak: "break-word",
                  userSelect: "text",
                }}
              >
                {r.prompt}
              </p>
            </div>
          ))}
        </div>

        {/* 底部一键复制全套 */}
        {rows.length > 0 && (
          <div
            style={{
              padding: "11px 14px",
              borderTop: "1px solid color-mix(in srgb, var(--apps-ink, #fff) 8%, transparent)",
              background: "color-mix(in srgb, var(--apps-surface, #111317) 96%, #000)",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              flexShrink: 0,
            }}
          >
            <button
              type="button"
              onClick={copyAllForDoubao}
              style={{
                width: "100%",
                fontSize: 13,
                fontWeight: 600,
                padding: "9px 16px",
                borderRadius: 999,
                border: "none",
                background: copiedId === "__all__" ? "#10B981" : "var(--apps-gold, #D4AF37)",
                color: "#0B0D11",
                display: "inline-flex",
                alignItems: "center",
                justifyContent: "center",
                gap: 6,
                cursor: "pointer",
                whiteSpace: "nowrap",
              }}
            >
              {copiedId === "__all__" ? (
                <><IpCheck size={14} /> 已复制全套提示词</>
              ) : (
                <><IpCopy size={14} /> 复制全套提示词（发给豆包）</>
              )}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
