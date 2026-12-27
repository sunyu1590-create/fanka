"use client";

import { useEffect, useRef, useState } from "react";
import { AlertCircle, CheckCircle2 } from "lucide-react";
import { userMessage } from "@/lib/user-message";
import { emitGlobalNotice } from "./NoticeCenterProvider";

type NoticeState = {
  message: string;
  phase: "entering" | "leaving";
  id: number;
};

function looksLikeError(text: string, className?: string): boolean {
  if (className?.includes("error")) return true;
  if (className?.includes("success") || className?.includes("saved")) return false;
  return /(失败|错误|无效|不能|暂不可用|未保存|未能|连不上|权限|不存在|过期|无权)/.test(text);
}

export default function AnimatedNotice({
  message,
  className,
  onClick,
  inline,
}: {
  message: string;
  className?: string;
  onClick?: () => void;
  inline?: boolean;
}) {
  const [notice, setNotice] = useState<NoticeState | null>(null);
  const sequence = useRef(0);
  const lastEmittedRef = useRef("");
  const exitTimer = useRef<number | null>(null);

  const cleaned = message ? userMessage(message).trim() : "";
  const isSuccess = Boolean(className?.includes("success") || className?.includes("saved"));
  const isError = looksLikeError(cleaned, className);
  const keepInline = Boolean(
    onClick ||
      inline ||
      className?.includes("inline"),
  );

  useEffect(() => {
    if (exitTimer.current !== null) window.clearTimeout(exitTimer.current);
    exitTimer.current = null;

    if (cleaned) {
      // Forward every distinct non-empty message to the global iOS capsule pill
      if (lastEmittedRef.current !== cleaned) {
        lastEmittedRef.current = cleaned;
        emitGlobalNotice(cleaned, {
          kind: isSuccess ? "success" : isError ? "error" : undefined,
        });
      }
      if (keepInline) {
        sequence.current += 1;
        setNotice({ message: cleaned, phase: "entering", id: sequence.current });
      } else {
        setNotice(null);
      }
    } else {
      lastEmittedRef.current = "";
      if (sequence.current > 0 && notice) {
        setNotice((current) => (current ? { ...current, phase: "leaving" } : null));
        const exitId = sequence.current;
        exitTimer.current = window.setTimeout(() => {
          setNotice((current) => (current?.id === exitId ? null : current));
          exitTimer.current = null;
        }, 240);
      } else {
        setNotice(null);
      }
    }

    return () => {
      if (exitTimer.current !== null) window.clearTimeout(exitTimer.current);
      exitTimer.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cleaned, isSuccess, isError, keepInline]);

  if (!keepInline || !notice) return null;

  return (
    <div
      key={notice.id}
      role={isError ? "alert" : "status"}
      aria-live={isError ? "assertive" : "polite"}
      className={`${className || ""} animated-notice animated-notice--chip${isSuccess ? " is-success" : isError ? " is-error" : ""} ${notice.phase === "leaving" ? "is-leaving" : ""}`.trim()}
      onClick={onClick}
    >
      <span className="animated-notice-icon" aria-hidden="true">
        {isSuccess ? <CheckCircle2 size={14} /> : <AlertCircle size={14} />}
      </span>
      <span className="animated-notice-copy">{notice.message}</span>
    </div>
  );
}
