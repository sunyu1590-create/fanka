"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Check, ChevronRight, Loader2, RefreshCw, ShieldCheck, X } from "lucide-react";
import { cloudFetch } from "@/lib/cloud";

/**
 * 滑动拼图人机验证（网页端 & 原生 App 嵌入共用）。
 *
 * 缺口位置与异形拼图蒙版仅保留在服务端；客户端仅展示服务端渲染的底图与拼图块，
 * 采集真实拖动轨迹（t / x / y）提交服务端核验并换取一次性 ticket。
 */

export type CaptchaScene = {
  id: string;
  pieceX: number;
  pieceY: number;
  pieceSize: number;
  width: number;
  height: number;
  /** 已绘制异形缺口与干扰轮廓的背景图（Data URL） */
  background: string;
  /** 独立裁剪的透明异形拼图块（Data URL） */
  pieceImage: string;
  word: string;
  expiresAt: string;
};

type TracePoint = { t: number; x: number; y: number };

export default function CaptchaSlider({
  purpose = "signup",
  embedded = false,
  onVerified,
  onCancel,
}: {
  purpose?: string;
  embedded?: boolean;
  onVerified: (ticket: string) => void;
  onCancel?: () => void;
}) {
  const [scene, setScene] = useState<CaptchaScene | null>(null);
  const [offset, setOffset] = useState(0);
  const [loading, setLoading] = useState(false);
  const [verifying, setVerifying] = useState(false);
  const [error, setError] = useState("");
  const [shake, setShake] = useState(false);
  const [done, setDone] = useState(false);
  const [dragging, setDragging] = useState(false);
  const trackRef = useRef<HTMLDivElement | null>(null);
  const traceRef = useRef<TracePoint[]>([]);
  const draggingRef = useRef(false);
  const startXRef = useRef(0);
  const startOffsetRef = useRef(0);

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    setDone(false);
    setShake(false);
    setOffset(0);
    setDragging(false);
    traceRef.current = [];
    try {
      const response = await cloudFetch("/api/v1/auth/captcha/challenge", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ purpose }),
      });
      const json = await response.json().catch(() => null);
      if (!response.ok) throw new Error(json?.error || "人机验证加载失败");
      setScene((json?.data ?? json) as CaptchaScene);
    } catch (e) {
      setError(e instanceof Error ? e.message : "人机验证加载失败");
    } finally {
      setLoading(false);
    }
  }, [purpose]);

  useEffect(() => {
    void load();
  }, [load]);

  const triggerFailFeedback = (msg: string, shouldReload: boolean) => {
    setError(msg);
    setShake(true);
    setOffset(0);
    traceRef.current = [];
    window.setTimeout(() => setShake(false), 420);
    if (shouldReload) {
      window.setTimeout(() => {
        void load();
      }, 650);
    }
  };

  const onPointerDown = (event: React.PointerEvent<HTMLButtonElement>) => {
    if (!scene || verifying || done) return;
    draggingRef.current = true;
    setDragging(true);
    setError("");
    setShake(false);
    startXRef.current = event.clientX;
    startOffsetRef.current = offset;
    traceRef.current = [{ t: Date.now(), x: offset, y: Math.round(event.clientY) }];
    event.currentTarget.setPointerCapture(event.pointerId);
  };

  const onPointerMove = (event: React.PointerEvent<HTMLButtonElement>) => {
    if (!draggingRef.current || !scene || !trackRef.current) return;
    const width = trackRef.current.getBoundingClientRect().width || 1;
    const maxPx = Math.max(0, scene.width * (1 - scene.pieceSize));
    const delta = ((event.clientX - startXRef.current) / width) * scene.width;
    const next = Math.min(maxPx, Math.max(0, startOffsetRef.current + delta));
    setOffset(next);
    const trace = traceRef.current;
    trace.push({ t: Date.now(), x: Math.round(next * 100) / 100, y: Math.round(event.clientY) });
    if (trace.length > 90) trace.shift();
  };

  const onPointerUp = async (event: React.PointerEvent<HTMLButtonElement>) => {
    if (!draggingRef.current || !scene) return;
    draggingRef.current = false;
    setDragging(false);
    event.currentTarget.releasePointerCapture?.(event.pointerId);
    const trace = traceRef.current;
    if (trace.length < 3 || offset < 8) {
      triggerFailFeedback("请按住滑块拖到缺口位置", false);
      return;
    }
    setVerifying(true);
    setError("");
    try {
      const response = await cloudFetch("/api/v1/auth/captcha/verify", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: scene.id, x: scene.width ? offset / scene.width : 0, trace }),
      });
      const json = await response.json().catch(() => null);
      if (!response.ok) {
        const msg = json?.error || "验证未通过，请重试";
        const shouldReload = response.status === 429 || /刷新|过期|失效|已使用/.test(msg);
        triggerFailFeedback(msg, shouldReload);
        return;
      }
      const ticket = String((json?.data ?? json)?.ticket || "");
      if (!ticket) {
        triggerFailFeedback("验证未通过，请重试", false);
        return;
      }
      setDone(true);
      window.setTimeout(() => onVerified(ticket), 260);
    } catch (e) {
      triggerFailFeedback(e instanceof Error ? e.message : "验证未通过，请重试", false);
    } finally {
      setVerifying(false);
    }
  };

  const width = scene?.width ?? 320;
  const height = scene?.height ?? 160;
  const pieceSize = (scene?.pieceSize ?? 0.16) * width;
  const maxOffset = Math.max(1, width - pieceSize);
  const progressRatio = Math.min(1, Math.max(0, offset / maxOffset));

  const pieceStyle = scene
    ? {
        left: `${(offset / width) * 100}%`,
        top: `${scene.pieceY * 100}%`,
        width: `${scene.pieceSize * 100}%`,
        height: `${(pieceSize / height) * 100}%`,
        backgroundImage: `url("${scene.pieceImage}")`,
        backgroundSize: "100% 100%",
        backgroundPosition: "center",
      }
    : null;

  return (
    <div
      className={`captcha-panel${embedded ? " is-embedded" : ""}${shake ? " is-shake" : ""}${done ? " is-passed" : ""}`}
      role="dialog"
      aria-label="安全验证"
    >
      <div className="captcha-head">
        <div className="captcha-head-left">
          <span className={`captcha-badge${done ? " is-done" : ""}`}>
            <ShieldCheck size={15} />
          </span>
          <div className="captcha-head-copy">
            <span className="captcha-title">安全验证</span>
            <span className="captcha-subtitle">拖动下方滑块补全拼图</span>
          </div>
        </div>
        <div className="captcha-head-actions">
          <button
            type="button"
            className="captcha-icon-btn"
            onClick={() => void load()}
            disabled={loading || verifying || done}
            aria-label="换一张拼图"
          >
            <RefreshCw size={14} className={loading ? "spin" : ""} />
          </button>
          {onCancel ? (
            <button
              type="button"
              className="captcha-icon-btn"
              onClick={onCancel}
              aria-label="关闭验证"
            >
              <X size={15} />
            </button>
          ) : null}
        </div>
      </div>

      <div className="captcha-canvas" ref={trackRef} style={{ aspectRatio: `${width} / ${height}` }}>
        {scene && pieceStyle ? (
          <>
            <img className="captcha-bg" src={scene.background} alt="" draggable={false} />
            <span
              className={`captcha-piece${dragging ? " is-dragging" : ""}${done ? " is-done" : ""}`}
              style={pieceStyle}
            />
            {done ? (
              <div className="captcha-success-mask">
                <span className="captcha-success-pill">
                  <Check size={14} />验证通过
                </span>
              </div>
            ) : null}
          </>
        ) : (
          <div className="captcha-loading">
            <Loader2 size={18} className="spin" />
            <span>正在生成安全拼图…</span>
          </div>
        )}
      </div>

      <div className={`captcha-track${dragging ? " is-dragging" : ""}${done ? " is-done" : ""}${error ? " is-error" : ""}`}>
        <div
          className="captcha-track-fill"
          style={{ width: `calc(${progressRatio * 100}% + ${22 * (1 - progressRatio)}px)` }}
        />
        <span className={`captcha-track-text${dragging ? " is-hidden" : ""}`}>
          {done ? "验证通过" : verifying ? "正在安全校验…" : "向右滑动完成拼图"}
        </span>
        <button
          type="button"
          className={`captcha-knob${dragging ? " is-dragging" : ""}${done ? " is-done" : ""}`}
          style={{ left: `calc(${progressRatio * 100}% - ${progressRatio * 40}px)` }}
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerUp}
          onPointerCancel={onPointerUp}
          disabled={!scene || verifying || done}
          aria-label="拖动滑块完成验证"
        >
          {done ? (
            <Check size={17} strokeWidth={2.5} />
          ) : verifying ? (
            <Loader2 size={15} className="spin" />
          ) : (
            <ChevronRight size={18} strokeWidth={2.4} />
          )}
        </button>
      </div>

      {error ? <p className="captcha-error">{error}</p> : null}
    </div>
  );
}
