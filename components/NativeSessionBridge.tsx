"use client";

import { useEffect } from "react";

type NativeBridge = { session?: () => string };

/** 从 JWT 载荷里只取 sub（用户标识），不解析、不保留其他声明。 */
function tokenSub(token: string): string | null {
  try {
    const payload = token.split(".")[1] || "";
    const json = JSON.parse(atob(payload.replace(/-/g, "+").replace(/_/g, "/")));
    return typeof json?.sub === "string" ? json.sub : null;
  } catch {
    return null;
  }
}

/**
 * APP 内嵌打开时，只做两件事：
 *
 * 1. 安装「装扮已应用」回执钩子（APP 完成渲染后回调网页）。
 * 2. 校验账号一致性：网页里如果还留着**别的账号**的登录态，清掉。
 *    避免在 A 的容器里编辑 B 的资料。
 *
 * 注意这里**不再**用 APP 的令牌调用 setSession。
 * 原因：APP 与 WebView 共用同一个 refresh_token，Supabase 的令牌轮换会让两边互相作废，
 * 于是每次打开网页都像没登录。登录改由 AppLoginGate 在网页内独立完成，
 * 会话由 WebView 自己保管，与 APP 隔离。
 */
/** 退出登录或切换账号时清理 heika-media-* 离线缓存，避免共享设备上残留隐私媒体。 */
async function clearHeikaMediaCaches() {
  try {
    if (typeof window === "undefined" || !("caches" in window)) return;
    const keys = await window.caches.keys();
    await Promise.all(
      keys.filter((key) => key.startsWith("heika-media-")).map((key) => window.caches.delete(key)),
    );
  } catch {
    /* 清理缓存失败不阻塞登出流程 */
  }
}

export default function NativeSessionBridge() {
  useEffect(() => {
    let active = true;
    let unsubscribe: (() => void) | undefined;
    void (async () => {
      try {
        const { browserDb } = await import("@/lib/browser-db");
        const db = await browserDb();
        if (!active) return;
        const { data } = db.auth.onAuthStateChange((event) => {
          if (event === "SIGNED_OUT") void clearHeikaMediaCaches();
        });
        unsubscribe = () => data.subscription.unsubscribe();
      } catch {
        /* 订阅失败不阻塞页面渲染 */
      }
    })();
    return () => {
      active = false;
      unsubscribe?.();
    };
  }, []);

  useEffect(() => {
    // APP 打开需要登录的网页（如会员中心）时带一次性 bridge_ticket：
    // 立刻同步从地址栏剥离票据，再发起兑换请求，避免 Referer / 刷新 / 分享泄露。
    const url = new URL(window.location.href);
    const ticket = url.searchParams.get("bridge_ticket");
    if (ticket) {
      url.searchParams.delete("bridge_ticket");
      window.history.replaceState({}, "", url.pathname + url.search + url.hash);
      let cancelled = false;
      void (async () => {
        try {
          const response = await fetch("/api/v1/auth/web-session/exchange", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ ticket }),
          });
          const result = await response.json().catch(() => ({}));
          const session = result?.data || result;
          if (!response.ok || !session?.access_token || !session?.refresh_token) throw new Error("exchange failed");
          const { browserDb } = await import("@/lib/browser-db");
          const db = await browserDb();
          await db.auth.setSession({ access_token: session.access_token, refresh_token: session.refresh_token });
          if (cancelled) return;
          // 仅静默广播会话就绪事件，由 Supabase onAuthStateChange 无感刷新组件状态，避免整页二次重载。
          window.dispatchEvent(new CustomEvent("heika-session-ready"));
        } catch {
          /* 兑换失败时地址栏票据已剥离，交由登录门处理 */
        }
      })();
      return () => { cancelled = true; };
    }
    const hook = (version?: string) => {
      window.dispatchEvent(new CustomEvent("heika-decor-applied", { detail: version ?? "" }));
    };
    (window as unknown as { __heikaDecorApplied?: typeof hook }).__heikaDecorApplied = hook;
    const cleanupHook = () => {
      delete (window as unknown as { __heikaDecorApplied?: typeof hook }).__heikaDecorApplied;
    };
    const bridge = (window as unknown as { HeikaNative?: NativeBridge }).HeikaNative;
    if (!bridge?.session) return cleanupHook;
    let cancelled = false;
    void (async () => {
      try {
        const { browserDb } = await import("@/lib/browser-db");
        const db = await browserDb();
        const { data } = await db.auth.getSession();
        // 网页没有会话：交给登录门，不做任何静默注入。
        if (cancelled || !data.session) return;
        const raw = bridge.session?.();
        if (!raw) return;
        const parsed = JSON.parse(raw) as { access_token?: string; user_id?: string };
        const nativeUser = parsed.user_id || (parsed.access_token ? tokenSub(parsed.access_token) : null);
        const webUser = data.session.user?.id ?? null;
        if (!nativeUser || !webUser || nativeUser === webUser) return;
        // 网页里是另一个账号：清掉本地会话与离线媒体缓存，让登录门重新出现，避免串号写入。
        await db.auth.signOut({ scope: "local" });
        await clearHeikaMediaCaches();
        if (!cancelled) window.dispatchEvent(new CustomEvent("heika-session-cleared"));
      } catch {
        /* 桥接失败不阻塞网页自身的登录与浏览 */
      }
    })();
    return () => {
      cancelled = true;
      cleanupHook();
    };
  }, []);

  return null;
}
