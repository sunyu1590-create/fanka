"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Loader2, RefreshCw, ShieldCheck } from "lucide-react";
import { cloudFetch } from "@/lib/cloud";

/**
 * 注册用滑动拼图人机验证（网页端）。
 *
 * 服务端只下发渲染参数（底色、卡片、光斑、缺口位置），这里用 SVG 自绘，
 * 与 APP 端 Compose 画布共用同一套参数，两端视觉一致且无需额外图片资源。
 */

export type CaptchaScene = {
  id: string;
  answerX: number;
  pieceX: number;
  pieceY: number;
  pieceSize: number;
  width: number;
  height: number;
  base: string;
  cards: { x: number; y: number; w: number; h: number; r: number; rot: number; tone: number }[];
  glows: { x: number; y: number; r: number; tone: number }[];
  word: string;
  expiresAt: string;
};

type TracePoint = { t: number; x: number };

export default function CaptchaSlider({
  purpose = "signup",
  onVerified,
  onCancel,
}: {
  purpose?: string;
  onVerified: (ticket: string) => void;
  onCancel?: () => void;
}) {
  const [scene, setScene] = useState<CaptchaScene | null>(null);
  const [offset, setOffset] = useState(0);
  const [loading, setLoading] = useState(false);
  const [verifying, setVerifying] = useState(false);
  const [error, setError] = useState("");
  const [done, setDone] = useState(false);
  const trackRef = useRef<HTMLDivElement | null>(null);
  const traceRef = useRef<TracePoint[]>([]);
  const draggingRef = useRef(false);
  const startXRef = useRef(0);
  const startOffsetRef = useRef(0);

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    setDone(false);
    setOffset(0);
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

  const onPointerDown = (event: React.PointerEvent<HTMLButtonElement>) => {
    if (!scene || verifying || done) return;
    draggingRef.current = true;
    startXRef.current = event.clientX;
    startOffsetRef.current = offset;
    traceRef.current = [{ t: Date.now(), x: offset }];
    event.currentTarget.setPointerCapture(event.pointerId);
  };

  const onPointerMove = (event: React.PointerEvent<HTMLButtonElement>) => {
    if (!draggingRef.current || !scene || !trackRef.current) return;
    const width = trackRef.current.getBoundingClientRect().width || 1;
    const max = Math.max(0, width * (1 - scene.pieceSize));
    const delta = ((event.clientX - startXRef.current) / width) * scene.width;
    const next = Math.min(max, Math.max(0, startOffsetRef.current + delta));
    setOffset(next);
    const trace = traceRef.current;
    trace.push({ t: Date.now(), x: next });
    if (trace.length > 60) trace.shift();
  };

  const onPointerUp = async (event: React.PointerEvent<HTMLButtonElement>) => {
    if (!draggingRef.current || !scene) return;
    draggingRef.current = false;
    event.currentTarget.releasePointerCapture?.(event.pointerId);
    let trace = traceRef.current;
    if (trace.length < 3) {
      setError("请按住滑块拖到缺口位置");
      return;
    }
    // 拖得很快时采样点可能不够，按实际耗时插值补点，避免真人被误判成机器人
    if (trace.length < 8) {
      const start = trace[0];
      const end = trace[trace.length - 1];
      const duration = Math.max(300, end.t - start.t);
      const steps = 8;
      trace = Array.from({ length: steps + 1 }, (_, index) => ({
        t: start.t + Math.round((duration * index) / steps),
        x: start.x + ((end.x - start.x) * index) / steps,
      }));
    }
    setVerifying(true);
    setError("");
    try {
      const response = await cloudFetch("/api/v1/auth/captcha/verify", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        // 服务端比对的是归一化坐标（0-1），这里把像素位移换算过去
        body: JSON.stringify({ id: scene.id, x: scene.width ? offset / scene.width : 0, trace }),
      });
      const json = await response.json().catch(() => null);
      if (!response.ok) throw new Error(json?.error || "验证未通过");
      const ticket = String((json?.data ?? json)?.ticket || "");
      if (!ticket) throw new Error("验证未通过");
      setDone(true);
      onVerified(ticket);
    } catch (e) {
      setError(e instanceof Error ? e.message : "验证未通过，请重试");
      setOffset(0);
      traceRef.current = [];
    } finally {
      setVerifying(false);
    }
  };

  const width = scene?.width ?? 320;
  const height = scene?.height ?? 160;
  const pieceSize = (scene?.pieceSize ?? 0.14) * width;
  const maxOffset = Math.max(0, width - pieceSize);

  return (
    <div className="captcha-panel" role="dialog" aria-label="人机验证">
      <div className="captcha-head">
        <span className="captcha-title"><ShieldCheck size={15} />安全验证</span>
        <button type="button" className="captcha-refresh" onClick={() => void load()} aria-label="换一个验证">
          <RefreshCw size={14} className={loading ? "spin" : ""} />
        </button>
      </div>

      <div className="captcha-canvas" ref={trackRef} style={{ aspectRatio: `${width} / ${height}` }}>
        {scene ? (
          <svg viewBox={`0 0 ${width} ${height}`} className="captcha-svg" aria-hidden="true">
            <defs>
              {scene.glows.map((glow, index) => (
                <radialGradient key={`g${index}`} id={`captcha-glow-${index}`}>
                  <stop offset="0%" stopColor="#e8b464" stopOpacity={0.34 * glow.tone + 0.1} />
                  <stop offset="100%" stopColor="#e8b464" stopOpacity="0" />
                </radialGradient>
              ))}
            </defs>
            <rect width={width} height={height} fill={scene.base} />
            {scene.glows.map((glow, index) => (
              <circle key={`c${index}`} cx={glow.x * width} cy={glow.y * height} r={glow.r * width} fill={`url(#captcha-glow-${index})`} />
            ))}
            {scene.cards.map((card, index) => (
              <rect
                key={`r${index}`}
                x={card.x * width}
                y={card.y * height}
                width={card.w * width}
                height={card.h * height}
                rx={card.r * width}
                fill="#ffffff"
                fillOpacity={card.tone}
                transform={`rotate(${card.rot} ${(card.x + card.w / 2) * width} ${(card.y + card.h / 2) * height})`}
              />
            ))}
            <text x={width - 12} y={height - 12} textAnchor="end" fill="#ffffff" fillOpacity="0.14" fontSize="26" fontWeight="700">
              {scene.word}
            </text>
            {/* 缺口 */}
            <rect
              x={scene.answerX * width}
              y={scene.pieceY * height}
              width={pieceSize}
              height={pieceSize}
              rx={6}
              fill="#000000"
              fillOpacity="0.42"
              stroke="#e8b464"
              strokeOpacity="0.55"
              strokeWidth="1.5"
            />
          </svg>
        ) : (
          <div className="captcha-loading"><Loader2 size={18} className="spin" />加载验证…</div>
        )}

        {scene && (
          <svg
            viewBox={`0 0 ${width} ${height}`}
            className="captcha-piece-layer"
            style={{ width: `${(pieceSize / width) * 100}%`, height: `${(pieceSize / height) * 100}%`, left: `${(offset / width) * 100}%`, top: `${scene.pieceY * 100}%` }}
            aria-hidden="true"
          >
            <rect x={0} y={0} width={pieceSize} height={pieceSize} rx={6} fill="#e8b464" fillOpacity="0.92" />
            <path d={`M ${pieceSize * 0.3} ${pieceSize * 0.68} L ${pieceSize * 0.62} ${pieceSize * 0.34} L ${pieceSize * 0.74} ${pieceSize * 0.46} L ${pieceSize * 0.42} ${pieceSize * 0.8} Z`} fill="#0b0b0c" fillOpacity="0.72" />
          </svg>
        )}
      </div>

      <div className="captcha-track">
        <div className="captcha-track-fill" style={{ width: `${((offset + pieceSize / 2) / width) * 100}%` }} />
        <span className="captcha-track-text">{done ? "验证通过" : verifying ? "校验中…" : "按住滑块，拖动到缺口位置"}</span>
        <button
          type="button"
          className={`captcha-knob${done ? " is-done" : ""}`}
          style={{ left: `${(offset / width) * 100}%` }}
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerUp}
          onPointerCancel={onPointerUp}
          disabled={!scene || verifying || done}
          aria-label="拖动滑块完成验证"
        >
          {done ? <ShieldCheck size={16} /> : <span className="captcha-knob-grip" />}
        </button>
      </div>

      {error ? <p className="captcha-error">{error}</p> : null}

      {onCancel ? (
        <button type="button" className="captcha-cancel" onClick={onCancel}>取消</button>
      ) : null}
    </div>
  );
}
