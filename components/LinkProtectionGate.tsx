"use client";

import { useEffect, useState, type ReactNode } from "react";
import { browserDb } from "@/lib/browser-db";
import { isSuspiciousExternalHost } from "@/lib/safety-prefs-client";

/**
 * 安全中心「站外链接保护」开关：关闭后，普通站外链接不再经过提示页直接打开。
 * 仿冒官方域名与 IP 地址属于核心防护，仍然显示提示页。
 */
export default function LinkProtectionGate({
  href,
  host,
  fallback,
  children,
}: {
  href: string;
  host: string;
  fallback: ReactNode;
  children: ReactNode;
}) {
  const [ready, setReady] = useState(!href);

  useEffect(() => {
    if (!href) { setReady(true); return; }
    if (isSuspiciousExternalHost(host)) { setReady(true); return; }
    let alive = true;
    void (async () => {
      try {
        const db = await browserDb();
        const { data } = await db.auth.getSession();
        if (!data.session) { if (alive) setReady(true); return; }
        const response = await fetch("/api/v1/messages?view=privacy", {
          headers: { Authorization: `Bearer ${data.session.access_token}` },
        });
        if (response.ok) {
          const payload = await response.json().catch(() => null) as { data?: { link_protection?: unknown } } | null;
          if (payload?.data?.link_protection === false && alive) {
            window.location.replace(href);
            return;
          }
        }
      } catch {
        // 读取设置失败时保持外链提示，避免关闭保护。
      }
      if (alive) setReady(true);
    })();
    return () => { alive = false; };
  }, [href, host]);

  return <>{ready ? children : fallback}</>;
}
