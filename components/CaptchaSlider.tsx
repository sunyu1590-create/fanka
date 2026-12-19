"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Loader2, RefreshCw, ShieldCheck } from "lucide-react";
import { cloudFetch } from "@/lib/cloud";

/**
 * 注册用滑动拼图人机验证（网页端）。
 *
 * 缺口位置仅保留在服务端；服务端下发已绘制缺口的底图与独立拼图块（Data URL），
 * 客户端只负责展示与采集拖动轨迹提交校验。
 */

export type CaptchaScene = {
  id: string;
  pieceX: number;
  pieceY: number;
  pieceSize: number;
  width: number;
  height: number;
  /** 已绘制缺口凹槽的背景图（Data URL） */
  background: string;
  /** 独立裁剪的拼图块图像（Data URL） */
  pieceImage: string;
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
    <div className="captcha-panel" role="dialog" aria-label="人机验证">
      <div className="captcha-head">
        <span className="captcha-title"><ShieldCheck size={15} />安全验证</span>
        <span className="captcha-subtitle">拖动滑块补全拼图</span>
        <button type="button" className="captcha-refresh" onClick={() => void load()} aria-label="换一个验证">
          <RefreshCw size={14} className={loading ? "spin" : ""} />
        </button>
      </div>

      <div className="captcha-canvas" ref={trackRef} style={{ aspectRatio: `${width} / ${height}` }}>
        {scene && pieceStyle ? (
          <>
            <img className="captcha-bg" src={scene.background} alt="" draggable={false} />
            <span className={`captcha-piece${offset > 0.5 ? " is-moving" : ""}`} style={pieceStyle} />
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
