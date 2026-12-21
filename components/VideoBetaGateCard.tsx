"use client";

import { useState } from "react";
import { KeyRound, Sparkles } from "lucide-react";
import { cloudRequest } from "@/lib/cloud";

export default function VideoBetaGateCard({
  onUnlocked,
  onNotice,
}: {
  onUnlocked: () => void;
  onNotice?: (text: string) => void;
}) {
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const handleRedeem = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = code.trim();
    if (!trimmed || busy) return;
    setBusy(true);
    setError("");
    try {
      await cloudRequest("/api/v1/video-beta", { code: trimmed }, "POST");
      onNotice?.("已解锁视频发布 Beta 权限");
      onUnlocked();
    } catch (err) {
      setError(err instanceof Error ? err.message : "邀请码无效");
    } finally {
      setBusy(false);
    }
  };

  return (
    <form
      onSubmit={(e) => void handleRedeem(e)}
      className="hk-jelly-expand"
      style={{
        display: "grid",
        gap: 8,
        padding: 12,
        borderRadius: 12,
        border: "1px solid var(--line, rgba(255,255,255,.12))",
        background: "var(--surface, rgba(255,255,255,.04))",
      }}
    >
      <div style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 13 }}>
        <Sparkles size={14} />
        <strong>视频发布 Beta 资格</strong>
      </div>
      <div style={{ display: "flex", gap: 8 }}>
        <input
          type="text"
          value={code}
          onChange={(e) => setCode(e.target.value.toUpperCase())}
          placeholder="输入 HKV-XXXX 邀请码"
          maxLength={32}
          style={{
            flex: 1,
            minHeight: 36,
            padding: "0 10px",
            borderRadius: 8,
            border: "1px solid var(--line, rgba(255,255,255,.15))",
            background: "transparent",
            color: "var(--ink)",
            fontSize: 13,
          }}
        />
        <button type="submit" className="primary-button" disabled={busy || code.trim().length < 4} style={{ minHeight: 36, padding: "0 12px" }}>
          <KeyRound size={13} style={{ marginRight: 4 }} />
          {busy ? "验证…" : "解锁"}
        </button>
      </div>
      {error && <small style={{ color: "#e06c75", fontSize: 12 }}>{error}</small>}
    </form>
  );
}
