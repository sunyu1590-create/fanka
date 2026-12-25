"use client";

import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { Music, X } from "lucide-react";

export const AUDIO_CONSENT_PHRASE = "我已知晓并同意";
export const AUDIO_TERMS_VERSION = "v1-2026-12-25";

export default function AudioCopyrightModal({
  open,
  onClose,
  onConfirmed,
}: {
  open: boolean;
  onClose: () => void;
  onConfirmed: (consent: { text: string; version: string }) => void;
}) {
  const [typed, setTyped] = useState("");

  useEffect(() => {
    if (open) setTyped("");
  }, [open]);

  if (!open || typeof document === "undefined") return null;
  const matched = typed.trim() === AUDIO_CONSENT_PHRASE;

  return createPortal(
    <div
      className="hk-poster-backdrop"
      style={{ zIndex: 9650 }}
      role="dialog"
      aria-modal="true"
      aria-label="音乐版权声明确认"
      onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}
    >
      <div className="hk-poster-sheet hk-jelly-expand bgm-consent-modal">
        <header className="hk-poster-head">
          <strong style={{ display: "inline-flex", alignItems: "center", gap: 7 }}>
            <Music size={17} aria-hidden="true" />
            上传背景音乐 · 版权确认
          </strong>
          <button type="button" className="hk-plain-close" aria-label="关闭" onClick={onClose}>
            <X size={18} />
          </button>
        </header>
        <div className="bgm-consent-body">
          <div className="bgm-consent-box">
            <strong>请先阅读版权责任说明</strong>
            <p style={{ margin: 0 }}>
              1. 仅上传你拥有版权或已获合法授权的音频（原文件 ≤ 200 MB，时长 ≤ 10 分钟，终端自动压缩至 15 MB 以内）。<br />
              2. 因音频版权引起的投诉、下架或法律纠纷，全部由上传者本人自行承担。<br />
              3. 若收到侵权投诉，平台有权在不删除正文的前提下单独下架该背景音乐。
            </p>
          </div>
          <label style={{ display: "grid", gap: 6 }}>
            <span style={{ fontSize: 13 }}>
              请手动输入 <strong>{AUDIO_CONSENT_PHRASE}</strong> 以继续上传：
            </span>
            <input
              className="bgm-consent-input"
              value={typed}
              onChange={(e) => setTyped(e.target.value)}
              placeholder={AUDIO_CONSENT_PHRASE}
              autoComplete="off"
              autoFocus
            />
          </label>
          <div className="bgm-consent-footer">
            <button type="button" className="bgm-btn-cancel" onClick={onClose}>取消</button>
            <button
              type="button"
              className="bgm-btn-confirm"
              disabled={!matched}
              onClick={() => {
                if (!matched) return;
                onConfirmed({ text: AUDIO_CONSENT_PHRASE, version: AUDIO_TERMS_VERSION });
              }}
            >
              确认并选择音频
            </button>
          </div>
        </div>
      </div>
    </div>,
    document.body,
  );
}
