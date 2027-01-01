"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { cloudFetch } from "@/lib/cloud";
import { IpCode, IpRefresh } from "./IconParkIcons";
import type {
  GithubConnectionPublic,
  GithubLiveSearchItem,
  GithubSearchQuotaInfo,
} from "@/lib/server/github-live";

type Props = {
  query: string;
  suffix?: string;
};

type CachedSearchPayload = {
  ts: number;
  items: GithubLiveSearchItem[];
  quota: GithubSearchQuotaInfo | null;
  connection: GithubConnectionPublic | null;
};

const SEARCH_CACHE_TTL_MS = 5 * 60_000;
const memorySearchCache = new Map<string, CachedSearchPayload>();

function readSearchCache(key: string): CachedSearchPayload | null {
  const now = Date.now();
  const mem = memorySearchCache.get(key);
  if (mem && now - mem.ts < SEARCH_CACHE_TTL_MS) return mem;
  if (typeof window === "undefined") return null;
  try {
    const raw = window.sessionStorage.getItem(`ghl_s:${key}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as CachedSearchPayload;
    if (parsed && now - parsed.ts < SEARCH_CACHE_TTL_MS && Array.isArray(parsed.items)) {
      memorySearchCache.set(key, parsed);
      return parsed;
    }
  } catch {
    /* ignore */
  }
  return null;
}

function writeSearchCache(key: string, payload: CachedSearchPayload) {
  memorySearchCache.set(key, payload);
  if (typeof window === "undefined") return;
  try {
    window.sessionStorage.setItem(`ghl_s:${key}`, JSON.stringify(payload));
  } catch {
    /* ignore quota */
  }
}

function formatStars(n: number): string {
  if (n >= 10000) return `${(n / 10000).toFixed(1)}w`;
  if (n >= 1000) return `${(n / 1000).toFixed(1)}k`;
  return String(n);
}

export default function GithubLiveSearchSection({ query, suffix = "" }: Props) {
  const [items, setItems] = useState<GithubLiveSearchItem[]>([]);
  const [quota, setQuota] = useState<GithubSearchQuotaInfo | null>(null);
  const [connection, setConnection] = useState<GithubConnectionPublic | null>(null);
  const [loading, setLoading] = useState(false);
  const [authBusy, setAuthBusy] = useState(false);
  const [error, setError] = useState("");
  const [errorCode, setErrorCode] = useState("");
  const [notice, setNotice] = useState("");

  const searchAbortRef = useRef<AbortController | null>(null);
  const cleanQ = query.trim();

  useEffect(() => {
    if (typeof window === "undefined") return;
    const sp = new URLSearchParams(window.location.search);
    const bound = sp.get("gh_bound");
    const login = sp.get("gh_login");
    const err = sp.get("gh_err");
    if (bound === "1") {
      memorySearchCache.clear();
      setNotice(login ? `已绑定 GitHub 账号 @${login}，实时搜索已解锁` : "已成功绑定 GitHub 账号");
    } else if (err) {
      setError(err);
    }
    if (bound || err) {
      sp.delete("gh_bound");
      sp.delete("gh_login");
      sp.delete("gh_err");
      const next = `${window.location.pathname}${sp.toString() ? `?${sp.toString()}` : ""}`;
      window.history.replaceState(null, "", next);
    }
  }, []);

  const runLiveSearch = useCallback(async (term: string, forceFresh = false) => {
    searchAbortRef.current?.abort();
    if (!term) {
      setItems([]);
      setError("");
      setErrorCode("");
      return;
    }
    const cacheKey = term.toLowerCase();
    if (!forceFresh) {
      const hit = readSearchCache(cacheKey);
      if (hit) {
        setItems(hit.items);
        setQuota(hit.quota);
        setConnection(hit.connection);
        setError("");
        setErrorCode("");
        setLoading(false);
        return;
      }
    }

    const ctrl = new AbortController();
    searchAbortRef.current = ctrl;
    setLoading(true);
    setError("");
    setErrorCode("");
    try {
      const res = await cloudFetch(`/api/v1/apps/github/search?q=${encodeURIComponent(term)}`, {
        cache: "no-store",
        signal: ctrl.signal,
      });
      const json = await res.json().catch(() => ({}));
      if (ctrl.signal.aborted) return;
      if (!res.ok) {
        setError(json.error || "GitHub 实时搜索失败");
        setErrorCode(json.code || "");
        setItems([]);
        const stRes = await cloudFetch("/api/v1/auth/github/status", {
          cache: "no-store",
          signal: ctrl.signal,
        }).catch(() => null);
        if (stRes?.ok && !ctrl.signal.aborted) {
          const stJson = await stRes.json().catch(() => ({}));
          if (stJson?.data) {
            setQuota(stJson.data.quota || null);
            setConnection(stJson.data.connection || null);
          }
        }
        return;
      }
      const nextItems = (json.data?.items || []) as GithubLiveSearchItem[];
      const nextQuota = (json.data?.quota || null) as GithubSearchQuotaInfo | null;
      const nextConn = (json.data?.connection || null) as GithubConnectionPublic | null;
      setItems(nextItems);
      setQuota(nextQuota);
      setConnection(nextConn);
      writeSearchCache(cacheKey, {
        ts: Date.now(),
        items: nextItems,
        quota: nextQuota,
        connection: nextConn,
      });
    } catch (e) {
      if (e instanceof Error && e.name === "AbortError") return;
      setError(e instanceof Error ? e.message : "网络异常");
    } finally {
      if (!ctrl.signal.aborted) setLoading(false);
    }
  }, []);

  useEffect(() => {
    void runLiveSearch(cleanQ);
    return () => searchAbortRef.current?.abort();
  }, [cleanQ, runLiveSearch]);

  const startGithubBind = async () => {
    setAuthBusy(true);
    setError("");
    try {
      const returnTo =
        typeof window !== "undefined"
          ? `${window.location.pathname}${window.location.search}`
          : "/apps/discover";
      const res = await cloudFetch("/api/v1/auth/github/start", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ returnTo }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || !json.data?.authorizeUrl) {
        throw new Error(json.error || "无法发起 GitHub 授权");
      }
      window.location.href = String(json.data.authorizeUrl);
    } catch (e) {
      setError(e instanceof Error ? e.message : "发起授权失败");
      setAuthBusy(false);
    }
  };

  if (!cleanQ) return null;

  const isBound = quota?.tier === "authed_bound" || Boolean(connection?.connected);
  const quotaLabel = isBound
    ? `@${connection?.githubLogin || "GitHub"}`
    : quota?.tier === "authed_unbound"
      ? `剩余体验 ${quota.remaining ?? 0}/${quota.limit ?? 2} 次`
      : quota?.tier === "guest"
        ? `游客剩余 ${quota.remaining ?? 0}/${quota.limit ?? 3} 次`
        : "";

  return (
    <section className="ghl-section" aria-label="GitHub 开源实时探索">
      <div className="ghl-head">
        <div className="ghl-title-group">
          <IpCode size={14} />
          <span className="ghl-title">GitHub 实时探索</span>
          {quotaLabel && (
            isBound ? (
              <Link href={`/apps/developer${suffix}#github-bind`} className="ghl-quota-pill is-bound">
                已授权 {quotaLabel}
              </Link>
            ) : (
              <span className="ghl-quota-pill">{quotaLabel}</span>
            )
          )}
        </div>
        {!isBound && (
          <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
            {quota?.tier === "guest" ? (
              <Link href="/?login=1" className="ghl-btn is-primary">
                登录解锁更多
              </Link>
            ) : (
              <button
                type="button"
                className="ghl-btn is-primary"
                onClick={() => void startGithubBind()}
                disabled={authBusy}
              >
                {authBusy ? "跳转中…" : "授权 GitHub"}
              </button>
            )}
          </div>
        )}
      </div>

      {notice && <p className="ghl-notice">{notice}</p>}

      {loading ? (
        <div className="apc-flat-list" aria-busy="true">
          {[0, 1, 2].map((idx) => (
            <div key={idx} className="apc-flat-row" style={{ pointerEvents: "none" }}>
              <div className="apps-skeleton" style={{ width: 46, height: 46, borderRadius: 11, flexShrink: 0 }} />
              <div style={{ flex: 1, minWidth: 0, display: "grid", gap: 7 }}>
                <div className="apps-skeleton" style={{ width: "42%", height: 14 }} />
                <div className="apps-skeleton" style={{ width: "80%", height: 12 }} />
              </div>
            </div>
          ))}
        </div>
      ) : error ? (
        <div className="ghl-error-box">
          <span>{error}</span>
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            {errorCode === "GUEST_QUOTA_EXHAUSTED" && (
              <Link href="/?login=1" className="ghl-btn is-primary">
                登录账号
              </Link>
            )}
            {(errorCode === "GITHUB_BIND_REQUIRED" || errorCode === "GITHUB_TOKEN_EXPIRED") && (
              <button
                type="button"
                className="ghl-btn is-primary"
                onClick={() => void startGithubBind()}
                disabled={authBusy}
              >
                {authBusy ? "跳转中…" : "立即授权 GitHub"}
              </button>
            )}
            {!errorCode && (
              <button
                type="button"
                className="ghl-btn"
                onClick={() => void runLiveSearch(cleanQ, true)}
              >
                <IpRefresh size={12} /> 重试
              </button>
            )}
          </div>
        </div>
      ) : items.length === 0 ? (
        <div className="ghl-error-box">
          <span>未在 GitHub 找到与「{cleanQ}」相关的开源项目</span>
        </div>
      ) : (
        <div className="apc-flat-list">
          {items.map((item) => {
            const title = item.aiTitle || item.repoName;
            const desc = item.aiTagline || item.description || item.fullName;
            const href = item.promotedSlug
              ? `/apps/${encodeURIComponent(item.promotedSlug)}${suffix}`
              : `/apps/github/${encodeURIComponent(item.owner)}/${encodeURIComponent(item.repoName)}${suffix}`;
            const licText = item.license?.trim() ? item.license.trim().slice(0, 12) : "开源";
            const statusSuffix = item.promotedSlug
              ? " · 已收录"
              : item.hydrated
                ? " · 已解析"
                : "";
            return (
              <Link key={item.repoKey} href={href} className="apc-flat-row">
                <div className="ghl-row-monogram" aria-hidden="true">
                  {title.slice(0, 1).toUpperCase()}
                </div>
                <div className="apc-row-main">
                  <strong>
                    <span className="apc-row-title-txt">{title}</span>
                  </strong>
                  <span className="apc-row-tagline">{desc}</span>
                  <div className="apc-meta-band">
                    <span className="apc-lic-pill">{licText}</span>
                    {item.language && (
                      <span className="apc-plat-icons">
                        <em>{item.language}</em>
                      </span>
                    )}
                    <span className="apc-meta-stat">
                      ★ {formatStars(item.stars)}{statusSuffix}
                    </span>
                  </div>
                </div>
                <div className="apc-row-actions">
                  <span className={`apc-cta-btn${item.promotedSlug ? " is-open" : ""}`}>
                    {item.promotedSlug ? "打开" : "查看"}
                  </span>
                </div>
              </Link>
            );
          })}
        </div>
      )}
    </section>
  );
}
