"use client";

import { useState } from "react";
import { ChevronDown, Shield, ShieldAlert } from "lucide-react";

/**
 * 私信风险提示（分级）
 *
 * L1 轻度：一行精简提示，不阻断；
 * L2 中度：默认收起说明，可展开并举报/屏蔽；
 * L3 高度：明确警示，附可执行动作。
 *
 * 同一会话内同 eventKey 只展示一次；新出现的高风险事件始终展示。
 */

export type MessageRiskNoticeProps = {
  level?: number | null;
  categories?: string[] | null;
  title?: string | null;
  body?: string | null;
  eventKey?: string | null;
  /** 是否为当前用户发送的消息，用于区分发送者/接收者提示 */
  mine?: boolean;
  /** 已展示过的低风险事件键（由列表维护） */
  seenKeys?: Set<string>;
  onReport?: () => void;
  onBlock?: () => void;
};

const CATEGORY_TEXT: Record<string, string> = {
  offsite_contact: "站外联系方式",
  privacy_leak: "隐私信息",
  offsite_payment: "站外转账",
  fraud: "疑似诈骗",
  phishing: "仿冒链接",
  credential_request: "凭证索要",
  impersonation: "身份冒充",
  dangerous_attachment: "危险文件",
  harassment: "攻击性语言",
  extortion: "威胁勒索",
  minor_safety: "未成年人保护",
  spam: "推广内容",
  secret_leak: "密钥泄露",
  account_anomaly: "账号异常",
};

export default function MessageRiskNotice({
  level,
  categories,
  title,
  body,
  eventKey,
  mine = false,
  seenKeys,
  onReport,
  onBlock,
}: MessageRiskNoticeProps) {
  const [open, setOpen] = useState(false);

  const normalized = Math.max(0, Math.min(3, Number(level) || 0));
  if (normalized === 0) return null;

  // 低风险同事件只提示一次；中高风险始终展示。
  if (normalized === 1 && eventKey && seenKeys) {
    if (seenKeys.has(eventKey)) return null;
    seenKeys.add(eventKey);
  }

  const label = (categories ?? []).map((item) => CATEGORY_TEXT[item]).filter(Boolean).slice(0, 2).join(" · ");
  const heading = title || (normalized >= 3
    ? (mine ? "你发送的内容存在高度风险" : "高度风险提醒")
    : normalized === 2 ? "请注意安全" : "安全提醒");

  if (normalized === 1) {
    return (
      <div className="msg-risk" data-level="1">
        <Shield size={12} style={{ marginTop: 2, flex: "none" }} />
        <span>{body || (mine
          ? `这条消息包含${label || "站外联系信息"}，已同时提醒对方谨慎处理。`
          : `这条消息包含${label || "站外联系信息"}，请谨慎处理。`)}</span>
      </div>
    );
  }

  return (
    <div className="msg-risk" data-level={normalized} role={normalized >= 3 ? "alert" : undefined}>
      <ShieldAlert size={13} style={{ marginTop: 2, flex: "none" }} />
      <div style={{ minWidth: 0 }}>
        <div>
          <strong>{heading}</strong>
          {label ? ` · ${label}` : ""}
        </div>
        {open && <div className="msg-risk-detail">{body || "请勿在站外转账，也不要向任何人提供密码、验证码或密钥。"}</div>}
        <button type="button" onClick={() => setOpen((value) => !value)} aria-expanded={open}>
          {open ? "收起" : "查看说明"}
          <ChevronDown size={11} style={{ marginLeft: 2, transform: open ? "rotate(180deg)" : undefined }} />
        </button>
        {open && (onReport || onBlock) && (
          <div className="msg-risk-detail" style={{ display: "flex", gap: 10 }}>
            {onReport && <button type="button" onClick={onReport}>举报这条消息</button>}
            {onBlock && <button type="button" onClick={onBlock}>屏蔽对方</button>}
          </div>
        )}
      </div>
    </div>
  );
}
