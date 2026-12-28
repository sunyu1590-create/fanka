"use client";

import { useEffect } from "react";

const CHUNK_RELOAD_KEY = "__heika_chunk_reload_at";
const CHUNK_RELOAD_COOLDOWN_MS = 30_000;
const CHUNK_ERROR_RE =
  /Loading chunk \d+ failed|Failed to fetch dynamically imported module|ChunkLoadError/i;

function isChunkLoadError(error: Error & { digest?: string }): boolean {
  const name = error?.name || "";
  const message = error?.message || "";
  return name === "ChunkLoadError" || CHUNK_ERROR_RE.test(message);
}

export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  const chunkError = isChunkLoadError(error);

  useEffect(() => {
    if (!chunkError) return;
    try {
      const raw = window.sessionStorage.getItem(CHUNK_RELOAD_KEY);
      const last = raw ? Number(raw) : 0;
      const now = Date.now();
      if (!Number.isFinite(last) || now - last > CHUNK_RELOAD_COOLDOWN_MS) {
        window.sessionStorage.setItem(CHUNK_RELOAD_KEY, String(now));
        window.location.reload();
      }
    } catch {
      /* ignore sessionStorage restrictions */
    }
  }, [chunkError]);

  const handleReload = () => {
    if (chunkError) {
      try {
        window.sessionStorage.setItem(CHUNK_RELOAD_KEY, String(Date.now()));
      } catch {
        /* ignore sessionStorage restrictions */
      }
      window.location.reload();
      return;
    }
    reset();
  };

  return (
    <html lang="zh-CN">
      <body
        style={{
          margin: 0,
          minHeight: "100vh",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          padding: "24px 16px",
          background: "#101115",
          color: "#f4f5f8",
          fontFamily:
            'system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif',
          boxSizing: "border-box",
        }}
      >
        <div
          role="alert"
          style={{
            width: "100%",
            maxWidth: 400,
            background: "#17191f",
            border: "1px solid rgba(255,255,255,0.12)",
            borderRadius: 16,
            padding: "28px 24px",
            textAlign: "center",
            boxShadow: "0 16px 48px rgba(0,0,0,0.45)",
            boxSizing: "border-box",
          }}
        >
          <div
            style={{
              fontSize: 12,
              letterSpacing: "0.18em",
              textTransform: "uppercase",
              color: "#9aa0a6",
              marginBottom: 10,
            }}
          >
            HEIKA · 黑卡
          </div>
          <h1
            style={{
              margin: "0 0 10px",
              fontSize: 19,
              fontWeight: 600,
              lineHeight: 1.4,
              color: "#f4f5f8",
            }}
          >
            页面加载中断 / 弱网连接波动
          </h1>
          <p
            style={{
              margin: "0 0 22px",
              fontSize: 14,
              lineHeight: 1.65,
              color: "#9aa0a6",
            }}
          >
            {chunkError
              ? "检测到站点版本更新或资源分片加载失败，请重新加载页面以恢复。"
              : "当前网络连接不稳定或页面遇到临时异常，请稍后重试。"}
          </p>
          <div
            style={{
              display: "flex",
              gap: 10,
              justifyContent: "center",
              flexWrap: "wrap",
            }}
          >
            <button
              type="button"
              onClick={handleReload}
              style={{
                minWidth: 112,
                padding: "10px 20px",
                borderRadius: 999,
                border: "1px solid #f4f5f8",
                background: "#f4f5f8",
                color: "#101115",
                fontSize: 14,
                fontWeight: 600,
                cursor: "pointer",
              }}
            >
              重新加载
            </button>
            <a
              href="/"
              style={{
                minWidth: 112,
                padding: "10px 20px",
                borderRadius: 999,
                border: "1px solid rgba(255,255,255,0.12)",
                background: "transparent",
                color: "#f4f5f8",
                fontSize: 14,
                fontWeight: 500,
                textDecoration: "none",
                display: "inline-flex",
                alignItems: "center",
                justifyContent: "center",
                boxSizing: "border-box",
              }}
            >
              返回首页
            </a>
          </div>
        </div>
      </body>
    </html>
  );
}
