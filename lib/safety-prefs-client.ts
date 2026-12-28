"use client";

import { browserDb } from "./browser-db";

export type ClientSafetyPrefs = {
  external_contact_notice: boolean;
  privacy_notice: boolean;
  link_protection: boolean;
  harassment_filter: boolean;
  enhanced_privacy: boolean;
};

const DEFAULTS: ClientSafetyPrefs = {
  external_contact_notice: true,
  privacy_notice: true,
  link_protection: true,
  harassment_filter: true,
  enhanced_privacy: false,
};

let cached: ClientSafetyPrefs = { ...DEFAULTS };
let inFlight: Promise<ClientSafetyPrefs> | null = null;
let loadedAt = 0;
const STALE_MS = 30_000;

export function getClientSafetyPrefs(): ClientSafetyPrefs {
  return cached;
}

export function updateClientSafetyPrefs(patch: Partial<ClientSafetyPrefs> | Record<string, unknown>) {
  const next = { ...cached };
  if (typeof patch.external_contact_notice === "boolean") next.external_contact_notice = patch.external_contact_notice;
  if (typeof patch.privacy_notice === "boolean") next.privacy_notice = patch.privacy_notice;
  if (typeof patch.link_protection === "boolean") next.link_protection = patch.link_protection;
  if (typeof patch.harassment_filter === "boolean") next.harassment_filter = patch.harassment_filter;
  if (typeof patch.enhanced_privacy === "boolean") next.enhanced_privacy = patch.enhanced_privacy;
  cached = next;
}

export function resetClientSafetyPrefs() {
  cached = { ...DEFAULTS };
  loadedAt = 0;
  inFlight = null;
}

/** 拉取当前账号的安全提醒开关（与安全中心同一份 browsing_preferences）。 */
export async function refreshClientSafetyPrefs(force = false): Promise<ClientSafetyPrefs> {
  if (!force && loadedAt && Date.now() - loadedAt < STALE_MS) return cached;
  if (inFlight) return inFlight;
  inFlight = (async () => {
    try {
      const db = await browserDb();
      const { data } = await db.auth.getSession();
      if (!data.session) return cached;
      const response = await fetch("/api/v1/messages?view=privacy", {
        headers: { Authorization: `Bearer ${data.session.access_token}` },
      });
      if (!response.ok) return cached;
      const payload = await response.json().catch(() => null) as { data?: Record<string, unknown> } | null;
      const prefs = payload?.data ?? (payload as unknown as Record<string, unknown> | null);
      if (prefs) updateClientSafetyPrefs(prefs);
      loadedAt = Date.now();
      return cached;
    } catch {
      return cached;
    } finally {
      inFlight = null;
    }
  })();
  return inFlight;
}

export function ensureClientSafetyPrefs() {
  if (loadedAt && Date.now() - loadedAt < STALE_MS) return;
  if (inFlight) return;
  void refreshClientSafetyPrefs();
}

/** 仿冒官方、内网 IP 等高风险链接属于核心防护，即使关闭外链提示也仍然提醒。 */
export function isSuspiciousExternalHost(host: string): boolean {
  const lower = host.toLowerCase().replace(/\.$/, "");
  if (lower.includes("heika.cloud") && lower !== "heika.cloud" && lower !== "www.heika.cloud") return true;
  if (lower === "localhost" || lower.endsWith(".localhost") || lower.endsWith(".local")) return true;
  if (lower.includes(":")) return true;
  if (/^\d{1,3}(?:\.\d{1,3}){3}$/.test(lower)) return true;
  return false;
}

export function shouldGuardExternalHref(href: string): boolean {
  if (!/^https?:/i.test(href)) return false;
  if (cached.link_protection !== false) return true;
  try {
    const origin = typeof window !== "undefined" ? window.location.origin : "https://heika.cloud";
    const target = new URL(href, origin);
    if (target.origin === origin) return false;
    return isSuspiciousExternalHost(target.hostname);
  } catch {
    return true;
  }
}

/** 站外链接统一走 /link-warning；关闭「站外链接保护」后普通站外链接直接打开。 */
export function guardedExternalHref(href: string): string {
  if (!/^https?:/i.test(href)) return href;
  if (!shouldGuardExternalHref(href)) return href;
  return `/link-warning?u=${encodeURIComponent(href)}`;
}
