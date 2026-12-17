"use client";

import { useEffect } from "react";
import { Lock, X } from "lucide-react";

/**
 * 全站统一的登录墙。
 *
 * 未登录用户触发受限操作（收藏、评论、点赞、发布、翻卡额度用尽…）时统一走这里，
 * 不再散落各种 toast。视觉与登录页一致：黑卡底 + 金色强调。
 */
export default function LoginWall({
  open,
  title = "登录后继续",
  description = "登录即可同步收藏、消息与个人资料。",
  onClose,
  onLogin,
  onRegister,
  closeText = "暂不登录",
}: {
  open: boolean;
  title?: string;
  description?: string;
  onClose?: () => void;
  onLogin: () => void;
  onRegister?: () => void;
  closeText?: string;
}) {
  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose?.();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  if (!open) return null;
  return (
    <div className="login-wall-backdrop" role="dialog" aria-modal="true" aria-label={title} onClick={() => onClose?.()}>
      <div className="login-wall" onClick={(event) => event.stopPropagation()}>
        <button type="button" className="login-wall-close" aria-label="关闭" onClick={() => onClose?.()}>
          <X size={16} />
        </button>
        <span className="login-wall-icon"><Lock size={18} /></span>
        <h3 className="login-wall-title">{title}</h3>
        <p className="login-wall-desc">{description}</p>
        <div className="login-wall-actions">
          <button type="button" className="login-wall-primary" onClick={onLogin}>登录</button>
          {onRegister ? (
            <button type="button" className="login-wall-secondary" onClick={onRegister}>注册新账号</button>
          ) : null}
        </div>
        {onClose ? <button type="button" className="login-wall-ghost" onClick={onClose}>{closeText}</button> : null}
      </div>
    </div>
  );
}
