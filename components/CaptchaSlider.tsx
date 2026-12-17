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
  /** 背景图地址（黑卡品牌素材） */
  background: string;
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

  // 背景与画布同比例（16:9），整图铺满；拼图块与缺口都从同一张图裁切，因此严丝合缝。
  const pieceBox = (() => {
    if (!scene) return null;
    const bw = scene.pieceSize * width;          // 块宽（CSS px）
    const bh = bw;                                // 正方形，素材等比不变形
    const sizeW = (width / bw) * 100;             // 背景显示宽 = 画布宽
    const sizeH = (height / bh) * 100;            // 背景显示高 = 画布高
    const posX = (-scene.answerX / (1 - scene.pieceSize)) * 100;
    const posY = (-scene.pieceY * height / (height - bh)) * 100;
    const moveX = (-offset / (width - bw)) * 100;
    return {
      holeStyle: {
        left: `${scene.answerX * 100}%`,
        top: `${scene.pieceY * 100}%`,
        width: `${scene.pieceSize * 100}%`,
        height: `${(bh / height) * 100}%`,
        backgroundImage: `url("${scene.background}")`,
        backgroundSize: `${sizeW}% ${sizeH}%`,
        backgroundPosition: `${posX}% ${posY}%`,
      },
      pieceStyle: {
        left: `${(offset / width) * 100}%`,
        top: `${scene.pieceY * 100}%`,
        width: `${scene.pieceSize * 100}%`,
        height: `${(bh / height) * 100}%`,
        backgroundImage: `url("${scene.background}")`,
        backgroundSize: `${sizeW}% ${sizeH}%`,
        backgroundPosition: `${moveX}% ${posY}%`,
      },
    };
  })();

  return (
    <div className="captcha-panel" role="dialog" aria-label="人机验证">
      <div className="captcha-head">
        <span className="captcha-title"><ShieldCheck size={15} />安全验证</span>
        <span className="captcha-subtitle">拖动滑块补全拼图</span>
        <button type="button" className="captcha-refresh" onClick={() => void load()} aria-label="换一个验证">
          <RefreshCw size={14} className={loading ? "spin" : ""} />
        </button>
      </div>

      <div className="captcha-canvas" ref={trackRef} style={{ aspectRatio: `${width} / ${height}` }}>
        {scene && pieceBox ? (
          <>
            <img className="captcha-bg" src={scene.background} alt="" draggable={false} />
            <span className="captcha-hole" style={pieceBox.holeStyle} />
            <span className={`captcha-piece${offset > 0.5 ? " is-moving" : ""}`} style={pieceBox.pieceStyle} />
          </>
        ) : (
          <div className="captcha-loading"><Loader2 size={18} className="spin" />加载验证…</div>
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

      <div className="captcha-foot">
        <span className="captcha-note">黑卡仅用于防止机器批量注册</span>
        {onCancel ? (
          <button type="button" className="captcha-cancel" onClick={onCancel}>取消</button>
        ) : null}
      </div>
    </div>
  );
}
