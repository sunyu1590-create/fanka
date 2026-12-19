"use client";

import { useEffect, useState } from "react";
import { cloudRequest } from "@/lib/cloud";
import { IpClose, IpCopy, IpCheck, IpRefresh } from "./IconParkIcons";

type VisualPromptRow = {
  id: "icon" | "cover" | "feature";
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
  features,
}: {
  open: boolean;
  onClose: () => void;
  appName: string;
  tagline: string;
  features?: string[];
}) {
  const [styleTone, setStyleTone] = useState<"dark" | "light">("dark");
  const [rows, setRows] = useState<VisualPromptRow[]>([]);
  const [quota, setQuota] = useState<QuotaInfo | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const generate = async (tone: "dark" | "light") => {
    if (!appName.trim()) {
      setError("请先填写应用名称");
      return;
    }
    setLoading(true);
    setError("");
    try {
      const res = (await cloudRequest("/api/v1/apps/developer", {
        action: "ai_visual_prompts",
        name: appName.trim(),
        tagline: tagline.trim(),
        features: (features || []).filter(Boolean).slice(0, 6),
        styleTone: tone,
      })) as { prompts?: VisualPromptRow[]; quota?: QuotaInfo } | null;
      if (res?.prompts) setRows(res.prompts);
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
    if (rows.length === 0) {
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

  const copyPrompt = async (row: VisualPromptRow) => {
    try {
      await navigator.clipboard?.writeText(row.prompt);
      setCopiedId(row.id);
      window.setTimeout(() => setCopiedId((prev) => (prev === row.id ? null : prev)), 1600);
    } catch {
      /* ignore */
    }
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
        padding: 20,
        background: "var(--apps-guide-backdrop, rgba(0,0,0,0.58))",
        backdropFilter: "blur(10px)",
      }}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        style={{
          width: "100%",
          maxWidth: 680,
          maxHeight: "84vh",
          overflowY: "auto",
          borderRadius: 20,
          padding: "22px 22px 24px",
          background: "var(--apps-surface, #111317)",
          boxShadow: "var(--apps-guide-shadow)",
          display: "grid",
          gap: 16,
        }}
      >
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
            <h2 style={{ margin: 0, fontSize: 17, fontWeight: 600, color: "var(--apps-ink)" }}>
              AI 视觉提示词
            </h2>
            {quota && (
              <span style={{ fontSize: 12, color: "var(--apps-ink-3)", fontVariantNumeric: "tabular-nums" }}>
                {quota.unlimited ? "管理员无限" : `本小时 ${quota.remaining}/${quota.limit}`}
              </span>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="关闭"
            style={{
              width: 30,
              height: 30,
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

        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10, flexWrap: "wrap" }}>
          <div style={{ display: "flex", gap: 6 }}>
            {([
              ["dark", "深色黑曜石"],
              ["light", "浅色磨砂白"],
            ] as const).map(([key, label]) => {
              const active = styleTone === key;
              return (
                <button
                  key={key}
                  type="button"
                  onClick={() => {
                    setStyleTone(key);
                    void generate(key);
                  }}
                  style={{
                    fontSize: 12,
                    padding: "5px 12px",
                    borderRadius: 999,
                    border: active ? "1px solid var(--apps-gold)" : "1px solid var(--apps-line)",
                    background: active ? "rgba(212,175,55,0.14)" : "transparent",
                    color: active ? "var(--apps-gold)" : "var(--apps-ink-2)",
                    cursor: "pointer",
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
            style={{ fontSize: 12, padding: "5px 12px", borderRadius: 999, display: "inline-flex", alignItems: "center", gap: 5 }}
          >
            <IpRefresh size={12} /> {loading ? "生成中" : "重新生成"}
          </button>
        </div>

        {error && (
          <div style={{ fontSize: 12.5, color: "#f87171", padding: "10px 12px", borderRadius: 10, background: "rgba(248,113,113,0.1)", border: "1px solid rgba(248,113,113,0.28)" }}>
            {error}
          </div>
        )}

        {loading && rows.length === 0 && (
          <div style={{ fontSize: 13, color: "var(--apps-ink-2)", padding: "24px 12px", textAlign: "center", borderRadius: 12, background: "rgba(255,255,255,0.03)", border: "1px solid var(--apps-line)" }}>
            正在根据「{appName.trim() || "当前应用"}」生成图标、封面与功能图提示词…
          </div>
        )}

        {!loading && !error && rows.length === 0 && (
          <div style={{ fontSize: 13, color: "var(--apps-ink-3)", padding: "20px 12px", textAlign: "center", borderRadius: 12, background: "rgba(255,255,255,0.02)", border: "1px solid var(--apps-line)" }}>
            点击上方「重新生成」即可生成三组统一风格的 AI 绘图提示词
          </div>
        )}

        {rows.length > 0 && (
          <div style={{ overflowX: "auto" }}>
            <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 12.5 }}>
              <thead>
                <tr style={{ borderBottom: "1px solid var(--apps-line)", color: "var(--apps-ink-3)", textAlign: "left" }}>
                  <th style={{ padding: "8px 10px 10px 4px", fontWeight: 500, width: 92 }}>类型</th>
                  <th style={{ padding: "8px 10px 10px", fontWeight: 500, width: 68 }}>比例</th>
                  <th style={{ padding: "8px 10px 10px", fontWeight: 500 }}>提示词</th>
                  <th style={{ padding: "8px 4px 10px 10px", fontWeight: 500, width: 68, textAlign: "right" }}>操作</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.id} style={{ borderBottom: "1px solid color-mix(in srgb, var(--apps-ink) 6%, transparent)", verticalAlign: "top" }}>
                    <td style={{ padding: "12px 10px 12px 4px", color: "var(--apps-ink)", fontWeight: 500 }}>
                      <div>{r.label}</div>
                      <div style={{ fontSize: 11, color: "var(--apps-ink-3)", marginTop: 2 }}>{r.usage}</div>
                    </td>
                    <td style={{ padding: "12px 10px", color: "var(--apps-gold)", fontVariantNumeric: "tabular-nums" }}>
                      {r.aspectRatio}
                    </td>
                    <td style={{ padding: "12px 10px", color: "var(--apps-ink-2)", lineHeight: 1.55 }}>
                      {r.prompt}
                    </td>
                    <td style={{ padding: "12px 4px 12px 10px", textAlign: "right" }}>
                      <button
                        type="button"
                        onClick={() => void copyPrompt(r)}
                        style={{
                          fontSize: 11.5,
                          padding: "4px 10px",
                          borderRadius: 999,
                          border: "1px solid var(--apps-line)",
                          background: "transparent",
                          color: copiedId === r.id ? "#34D399" : "var(--apps-ink)",
                          display: "inline-flex",
                          alignItems: "center",
                          gap: 4,
                          cursor: "pointer",
                          whiteSpace: "nowrap",
                        }}
                      >
                        {copiedId === r.id ? <><IpCheck size={11} /> 已复制</> : <><IpCopy size={11} /> 复制</>}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
