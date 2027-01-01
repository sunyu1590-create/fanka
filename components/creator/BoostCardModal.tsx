"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { CalendarCheck2, Check, Layers, X, Zap } from "lucide-react";
import { cloudRequest } from "@/lib/cloud";
import {
  formatMultiplier,
  formatBoostTargetCount,
  getBoostCardVisual,
  normalizeBoostCardType,
  resolveContributionTier,
  stripBoostSubtitleNoise,
  type BoostCard,
  type BoostCardSummary,
  type BoostCardType,
  type BoostCardsPayload,
  type BoostEligiblePost,
} from "./types";

export interface BoostCardModalPostRef {
  id: string;
  title: string;
  coverUrl?: string | null;
}

export interface BoostCardModalProps {
  open: boolean;
  preselectedPost?: BoostCardModalPostRef | null;
  onClose: () => void;
  onSuccess?: (msg: string) => void;
  onNotice?: (msg: string) => void;
  onChanged?: () => void;
}

const DEFAULT_SUMMARY: BoostCardSummary = {
  availableCount: 0,
  activeCount: 0,
  usedCount: 0,
  expiredCount: 0,
  expiringSoonCount: 0,
  checkinStreakDays: 0,
  checkinCycleProgress: 0,
  checkedInToday: false,
  daysUntilNextCard: 4,
  nextPostMilestone: null,
  publishedPostCount: 0,
};

export function formatBoostDaysLeft(expiresAt?: string | null): {
  days: number;
  text: string;
  expiringSoon: boolean;
} {
  if (!expiresAt) return { days: 30, text: "30天有效", expiringSoon: false };
  const ms = Date.parse(expiresAt);
  if (Number.isNaN(ms)) return { days: 30, text: "30天有效", expiringSoon: false };
  const diff = ms - Date.now();
  if (diff <= 0) return { days: 0, text: "已到期", expiringSoon: false };
  const days = Math.max(1, Math.ceil(diff / 86400000));
  return { days, text: `剩 ${days} 天`, expiringSoon: days <= 3 };
}

export function formatBoostSource(sourceType?: string | null): string {
  const s = String(sourceType || "").toLowerCase();
  if (s.includes("check")) return "签到奖励";
  if (s.includes("perk_10k") || s.includes("perk_50k") || s.includes("perk")) return "激励权益";
  if (s.includes("incentive")) return "激励奖励";
  if (s.includes("post") || s.includes("milestone") || s.includes("publish")) return "创作里程碑";
  if (s.includes("event") || s.includes("activity")) return "活动奖励";
  if (s.includes("admin") || s.includes("official") || s.includes("grant") || s.includes("system")) return "官方发放";
  return "创作者卡券";
}

export function isEligiblePostActive(post: BoostEligiblePost): boolean {
  return Boolean(post.hasActiveBoost || post.activeBoostCardId);
}

export function normalizeBoostCardsPayload(raw: unknown): BoostCardsPayload {
  const obj = (raw && typeof raw === "object" ? raw : {}) as Partial<BoostCardsPayload> & {
    cards?: unknown;
    eligiblePosts?: unknown;
    summary?: Partial<BoostCardSummary> | null;
  };
  const cards: BoostCard[] = Array.isArray(obj.cards)
    ? (obj.cards as BoostCard[]).map((c) => ({
        ...c,
        cardType: normalizeBoostCardType(c.cardType),
        title: stripBoostSubtitleNoise(c.title) || c.title,
        postTitle: c.postTitle ?? c.post?.title ?? null,
        postCoverUrl: c.postCoverUrl ?? c.post?.coverUrl ?? null,
      }))
    : [];
  const eligiblePosts: BoostEligiblePost[] = Array.isArray(obj.eligiblePosts)
    ? (obj.eligiblePosts as BoostEligiblePost[])
    : [];
  const s: Partial<BoostCardSummary> = obj.summary ?? {};
  const availableCount =
    typeof s.availableCount === "number"
      ? s.availableCount
      : cards.filter((c) => c.status === "available").length;
  const activeCount =
    typeof s.activeCount === "number"
      ? s.activeCount
      : cards.filter((c) => c.status === "active").length;
  const usedCount =
    typeof s.usedCount === "number"
      ? s.usedCount
      : cards.filter((c) => c.status === "used").length;
  const expiredCount =
    typeof s.expiredCount === "number"
      ? s.expiredCount
      : cards.filter((c) => c.status === "expired").length;
  const expiringSoonCount =
    typeof s.expiringSoonCount === "number"
      ? s.expiringSoonCount
      : cards.filter(
          (c) =>
            c.status === "available" &&
            (c.expiringSoon || formatBoostDaysLeft(c.expiresAt).expiringSoon),
        ).length;

  const topBreakout = obj.suggestions?.breakoutPosts?.[0];
  const suggestion =
    obj.suggestion ??
    (topBreakout
      ? {
          postId: topBreakout.id,
          title: topBreakout.title,
          coverUrl: topBreakout.coverUrl ?? null,
          views: topBreakout.views,
          likes: topBreakout.likes,
          bookmarks: topBreakout.bookmarks,
        }
      : null);

  return {
    cards,
    summary: {
      ...DEFAULT_SUMMARY,
      ...s,
      availableCount,
      activeCount,
      usedCount,
      expiredCount,
      expiringSoonCount,
    },
    contributionTier: obj.contributionTier ?? null,
    suggestion,
    suggestions: obj.suggestions ?? null,
    activeByPostId: obj.activeByPostId ?? undefined,
    eligiblePosts,
  };
}

interface StackedModalCard {
  stackKey: string;
  primary: BoostCard;
  count: number;
  visual: ReturnType<typeof getBoostCardVisual>;
  earliestLeft: ReturnType<typeof formatBoostDaysLeft>;
}

// Self-contained pure-solid matte styles so the modal works identically on / (Community) and /creator.
const BOOST_MODAL_CSS = `
.hbc-backdrop {
  position: fixed;
  inset: 0;
  z-index: 9500;
  background: rgba(8, 9, 14, 0.76);
  display: flex;
  align-items: flex-end;
  justify-content: center;
  padding: 12px;
}
@media (min-width: 640px) {
  .hbc-backdrop {
    align-items: center;
  }
}
.hbc-dialog {
  --hbc-bg: #12131C;
  --hbc-surface: #1C1E2A;
  --hbc-elevated: #252736;
  --hbc-fg: #F4F5F8;
  --hbc-fg-sub: #9DA3B4;
  --hbc-fg-muted: #6E7488;
  --hbc-border: rgba(255, 255, 255, 0.08);
  --hbc-border-strong: rgba(255, 255, 255, 0.16);
  --hbc-gold-fg: #D8BB70;
  --hbc-gold-bg: #282216;
  --hbc-gold-border: rgba(216, 187, 112, 0.32);
  --hbc-blue-fg: #4A86F7;
  --hbc-blue-bg: #172235;
  --hbc-blue-border: rgba(74, 134, 247, 0.34);
  --hbc-green-fg: #34D399;
  --hbc-green-bg: #1A2E26;
  --hbc-cta-bg: #FFFFFF;
  --hbc-cta-fg: #111218;
  width: 100%;
  max-width: 472px;
  max-height: 88dvh;
  overflow-y: auto;
  border-radius: 14px;
  background: var(--hbc-bg);
  color: var(--hbc-fg);
  border: 1px solid var(--hbc-border-strong);
  padding: 18px;
  display: flex;
  flex-direction: column;
  gap: 14px;
  box-sizing: border-box;
  font-family: -apple-system, BlinkMacSystemFont, "PingFang SC", "Microsoft YaHei", sans-serif;
}
.hbc-dialog *, .hbc-dialog *::before, .hbc-dialog *::after {
  box-sizing: border-box;
}
:root[data-theme="light"] .hbc-dialog {
  --hbc-bg: #FFFFFF;
  --hbc-surface: #F5F6F8;
  --hbc-elevated: #ECEEF2;
  --hbc-fg: #111218;
  --hbc-fg-sub: #525866;
  --hbc-fg-muted: #7D8596;
  --hbc-border: rgba(15, 23, 42, 0.08);
  --hbc-border-strong: rgba(15, 23, 42, 0.16);
  --hbc-gold-fg: #9A6B00;
  --hbc-gold-bg: #FAF3E1;
  --hbc-gold-border: rgba(154, 107, 0, 0.28);
  --hbc-blue-fg: #2563EB;
  --hbc-blue-bg: #EBF2FE;
  --hbc-blue-border: rgba(37, 99, 235, 0.28);
  --hbc-green-fg: #15803D;
  --hbc-green-bg: #E8F5EE;
  --hbc-cta-bg: #111218;
  --hbc-cta-fg: #FFFFFF;
}
.hbc-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
}
.hbc-title {
  margin: 0;
  display: inline-flex;
  align-items: center;
  gap: 7px;
  font-size: 16px;
  font-weight: 700;
  letter-spacing: -0.015em;
}
.hbc-close {
  width: 30px;
  height: 30px;
  border-radius: 8px;
  border: 0;
  background: transparent;
  color: var(--hbc-fg-sub);
  display: inline-flex;
  align-items: center;
  justify-content: center;
  cursor: pointer;
}
.hbc-close:hover {
  background: var(--hbc-elevated);
  color: var(--hbc-fg);
}
.hbc-tier-strip {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding: 9px 12px;
  border-radius: 10px;
  background: var(--hbc-surface);
  border: 1px solid var(--hbc-border);
  font-size: 12px;
}
.hbc-tier-strip b {
  color: var(--hbc-fg);
  font-weight: 700;
}
.hbc-tier-strip span {
  color: var(--hbc-blue-fg);
  font-weight: 700;
  font-variant-numeric: tabular-nums;
}
.hbc-section-label {
  font-size: 12px;
  font-weight: 600;
  color: var(--hbc-fg-sub);
  margin-bottom: 8px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}
.hbc-type-tabs {
  display: inline-flex;
  align-items: center;
  gap: 2px;
  padding: 2px;
  border-radius: 8px;
  background: var(--hbc-surface);
  border: 1px solid var(--hbc-border);
  margin-bottom: 8px;
}
.hbc-type-tab {
  height: 26px;
  padding: 0 10px;
  border: 0;
  border-radius: 6px;
  background: transparent;
  color: var(--hbc-fg-sub);
  font-size: 11.5px;
  font-weight: 600;
  cursor: pointer;
  white-space: nowrap;
}
.hbc-type-tab.is-active {
  background: var(--hbc-elevated);
  color: var(--hbc-fg);
}
.hbc-list {
  display: flex;
  flex-direction: column;
  gap: 8px;
  max-height: 212px;
  overflow-y: auto;
  padding-right: 1px;
}
.hbc-post-item {
  width: 100%;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  padding: 9px 11px;
  border-radius: 10px;
  background: var(--hbc-surface);
  border: 1px solid var(--hbc-border);
  color: inherit;
  text-align: left;
  cursor: pointer;
}
.hbc-post-item:hover:not(:disabled) {
  border-color: var(--hbc-border-strong);
}
.hbc-post-item.is-selected {
  background: var(--hbc-elevated);
  border-color: var(--hbc-cta-bg);
}
.hbc-post-item:disabled {
  opacity: 0.5;
  cursor: not-allowed;
}
.hbc-voucher {
  position: relative;
  width: 100%;
  display: flex;
  align-items: stretch;
  border-radius: 11px;
  background: var(--hbc-surface);
  border: 1px solid var(--hbc-border);
  color: inherit;
  text-align: left;
  cursor: pointer;
  overflow: hidden;
  padding: 0;
}
.hbc-voucher:hover {
  border-color: var(--hbc-border-strong);
}
.hbc-voucher.is-exposure.is-selected {
  border-color: var(--hbc-gold-fg);
}
.hbc-voucher.is-speed.is-selected {
  border-color: var(--hbc-blue-fg);
}
.hbc-voucher-stub {
  position: relative;
  width: 82px;
  flex-shrink: 0;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 2px;
  padding: 12px 6px;
  border-right: 1px dashed var(--hbc-border-strong);
}
.hbc-voucher.is-exposure .hbc-voucher-stub {
  background: var(--hbc-gold-bg);
  color: var(--hbc-gold-fg);
  border-right-color: var(--hbc-gold-border);
}
.hbc-voucher.is-speed .hbc-voucher-stub {
  background: var(--hbc-blue-bg);
  color: var(--hbc-blue-fg);
  border-right-color: var(--hbc-blue-border);
}
.hbc-voucher-stub::before,
.hbc-voucher-stub::after {
  content: "";
  position: absolute;
  right: -6px;
  width: 11px;
  height: 11px;
  border-radius: 50%;
  background: var(--hbc-bg);
  border: 1px solid var(--hbc-border);
}
.hbc-voucher-stub::before {
  top: -6px;
}
.hbc-voucher-stub::after {
  bottom: -6px;
}
.hbc-voucher-stub strong {
  font-size: 16px;
  font-weight: 800;
  line-height: 1.05;
  letter-spacing: -0.02em;
  font-variant-numeric: tabular-nums;
}
.hbc-voucher-stub span {
  font-size: 10px;
  font-weight: 600;
  opacity: 0.9;
}
.hbc-voucher-body {
  flex: 1;
  min-width: 0;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  padding: 10px 12px;
}
.hbc-voucher-copy {
  min-width: 0;
  flex: 1;
}
.hbc-voucher-title-row {
  display: flex;
  align-items: center;
  gap: 6px;
  min-width: 0;
}
.hbc-voucher-title-row b {
  font-size: 13.5px;
  font-weight: 700;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.hbc-stack-badge {
  flex-shrink: 0;
  display: inline-flex;
  align-items: center;
  height: 18px;
  padding: 0 6px;
  border-radius: 4px;
  background: var(--hbc-elevated);
  border: 1px solid var(--hbc-border-strong);
  color: var(--hbc-fg);
  font-size: 10.5px;
  font-weight: 700;
  font-variant-numeric: tabular-nums;
}
.hbc-voucher-sub {
  margin: 4px 0 0;
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 6px;
  font-size: 11px;
  color: var(--hbc-fg-sub);
}
.hbc-tag {
  display: inline-flex;
  align-items: center;
  gap: 3px;
  height: 18px;
  padding: 0 6px;
  border-radius: 4px;
  font-size: 10px;
  font-weight: 600;
  background: var(--hbc-elevated);
  color: var(--hbc-fg-sub);
  white-space: nowrap;
}
.hbc-tag.is-gold {
  background: var(--hbc-gold-bg);
  color: var(--hbc-gold-fg);
}
.hbc-tag.is-green {
  background: var(--hbc-green-bg);
  color: var(--hbc-green-fg);
}
.hbc-item-main {
  min-width: 0;
  flex: 1;
  display: flex;
  align-items: center;
  gap: 10px;
}
.hbc-item-copy {
  min-width: 0;
  flex: 1;
}
.hbc-item-copy b {
  display: block;
  font-size: 13px;
  font-weight: 700;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.hbc-item-meta {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 6px;
  margin-top: 3px;
  font-size: 11px;
  color: var(--hbc-fg-sub);
  font-variant-numeric: tabular-nums;
}
.hbc-radio {
  width: 18px;
  height: 18px;
  border-radius: 999px;
  border: 1.5px solid var(--hbc-border-strong);
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
  background: transparent;
  color: var(--hbc-cta-fg);
}
.hbc-radio.is-checked {
  background: var(--hbc-cta-bg);
  border-color: var(--hbc-cta-bg);
}
.hbc-thumb {
  width: 40px;
  height: 52px;
  border-radius: 6px;
  overflow: hidden;
  background: var(--hbc-elevated);
  color: var(--hbc-fg-muted);
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
}
.hbc-thumb img {
  width: 100%;
  height: 100%;
  object-fit: cover;
  display: block;
}
.hbc-pinned {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 9px 11px;
  border-radius: 10px;
  background: var(--hbc-surface);
  border: 1px solid var(--hbc-border);
}
.hbc-preview-box {
  padding: 9px 12px;
  border-radius: 9px;
  background: var(--hbc-surface);
  border: 1px solid var(--hbc-border);
  font-size: 11.5px;
  color: var(--hbc-fg-sub);
  line-height: 1.45;
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  justify-content: space-between;
  gap: 4px 10px;
}
.hbc-preview-box span {
  flex-shrink: 0;
}
.hbc-preview-box strong {
  color: var(--hbc-fg);
  font-weight: 700;
  font-variant-numeric: tabular-nums;
}
.hbc-preview-box.is-gold strong {
  color: var(--hbc-gold-fg);
}
.hbc-preview-box.is-blue strong {
  color: var(--hbc-blue-fg);
}
.hbc-empty {
  padding: 18px 14px;
  border-radius: 10px;
  background: var(--hbc-surface);
  border: 1px solid var(--hbc-border);
  text-align: center;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 8px;
}
.hbc-empty b {
  font-size: 13.5px;
}
.hbc-empty p {
  margin: 0;
  font-size: 12px;
  color: var(--hbc-fg-sub);
  line-height: 1.45;
}
.hbc-warn {
  padding: 9px 12px;
  border-radius: 9px;
  background: var(--hbc-gold-bg);
  border: 1px solid var(--hbc-gold-border);
  color: var(--hbc-gold-fg);
  font-size: 12px;
  line-height: 1.45;
}
.hbc-foot {
  display: flex;
  align-items: center;
  gap: 8px;
  padding-top: 2px;
}
.hbc-btn {
  height: 38px;
  padding: 0 16px;
  border-radius: 999px;
  border: 1px solid transparent;
  font-size: 13px;
  font-weight: 700;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  cursor: pointer;
  white-space: nowrap;
}
.hbc-btn:disabled {
  opacity: 0.45;
  cursor: not-allowed;
}
.hbc-btn-primary {
  background: var(--hbc-cta-bg);
  color: var(--hbc-cta-fg);
  flex: 1;
}
.hbc-btn-ghost {
  background: var(--hbc-surface);
  color: var(--hbc-fg);
  border-color: var(--hbc-border-strong);
}
.hbc-btn,
.hbc-post-item,
.hbc-voucher,
.hbc-type-tab {
  transition: transform 120ms cubic-bezier(0.22, 1, 0.36, 1), border-color 150ms ease, background-color 150ms ease, opacity 150ms ease;
}
.hbc-btn:active:not(:disabled),
.hbc-post-item:active:not(:disabled),
.hbc-voucher:active:not(:disabled),
.hbc-type-tab:active {
  transform: scale(0.97);
}
@media (prefers-reduced-motion: reduce) {
  .hbc-btn,
  .hbc-post-item,
  .hbc-voucher,
  .hbc-type-tab {
    transition: none !important;
  }
  .hbc-btn:active:not(:disabled),
  .hbc-post-item:active:not(:disabled),
  .hbc-voucher:active:not(:disabled),
  .hbc-type-tab:active {
    transform: none !important;
  }
}
html[data-motion-mode="reduce"] .hbc-btn,
html[data-motion-mode="reduce"] .hbc-post-item,
html[data-motion-mode="reduce"] .hbc-voucher,
html[data-motion-mode="reduce"] .hbc-type-tab {
  transition: none !important;
  transform: none !important;
}
`;

export default function BoostCardModal({
  open,
  preselectedPost = null,
  onClose,
  onSuccess,
  onNotice,
  onChanged,
}: BoostCardModalProps) {
  const [loading, setLoading] = useState(false);
  const [unauth, setUnauth] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [payload, setPayload] = useState<BoostCardsPayload | null>(null);
  const [typeFilter, setTypeFilter] = useState<"all" | BoostCardType>("all");
  const [selectedCardId, setSelectedCardId] = useState<string>("");
  const [selectedPostId, setSelectedPostId] = useState<string>("");
  const [submitting, setSubmitting] = useState(false);
  const [checkingIn, setCheckingIn] = useState(false);

  const onNoticeRef = useRef(onNotice);
  onNoticeRef.current = onNotice;
  const onSuccessRef = useRef(onSuccess);
  onSuccessRef.current = onSuccess;
  const onChangedRef = useRef(onChanged);
  onChangedRef.current = onChanged;

  const notify = useCallback((msg: string) => {
    if (onNoticeRef.current) onNoticeRef.current(msg);
    else onSuccessRef.current?.(msg);
  }, []);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const raw = await cloudRequest("/api/v1/creator/boost-cards");
      if (raw === null) {
        setUnauth(true);
        setPayload(null);
        return;
      }
      setUnauth(false);
      const normalized = normalizeBoostCardsPayload(raw);
      setPayload(normalized);
      const avail = normalized.cards
        .filter((c) => c.status === "available")
        .sort((a, b) => Date.parse(a.expiresAt) - Date.parse(b.expiresAt));
      setSelectedCardId((prev) =>
        avail.some((c) => c.id === prev) ? prev : avail[0]?.id ?? "",
      );
      if (!preselectedPost) {
        const selectable = normalized.eligiblePosts.filter((p) => !isEligiblePostActive(p));
        setSelectedPostId((prev) =>
          selectable.some((p) => p.id === prev) ? prev : selectable[0]?.id ?? "",
        );
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "加载卡包失败");
    } finally {
      setLoading(false);
    }
  }, [preselectedPost]);

  useEffect(() => {
    if (!open) return;
    setTypeFilter("all");
    setSelectedPostId(preselectedPost?.id ?? "");
    void loadData();
  }, [open, preselectedPost?.id, loadData]);

  useEffect(() => {
    if (!open || typeof document === "undefined") return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !submitting && !checkingIn) onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [open, submitting, checkingIn, onClose]);

  const tier = useMemo(() => resolveContributionTier(payload), [payload]);

  const availableCards = useMemo(() => {
    const list = payload?.cards ?? [];
    return list
      .filter((c) => c.status === "available")
      .sort((a, b) => Date.parse(a.expiresAt) - Date.parse(b.expiresAt));
  }, [payload?.cards]);

  const hasExposurePack = useMemo(
    () => availableCards.some((c) => normalizeBoostCardType(c.cardType) === "exposure_pack"),
    [availableCards],
  );
  const hasSpeed7d = useMemo(
    () => availableCards.some((c) => normalizeBoostCardType(c.cardType) === "speed_7d"),
    [availableCards],
  );

  const stackedCards = useMemo<StackedModalCard[]>(() => {
    const groups = new Map<string, { primary: BoostCard; count: number; visual: ReturnType<typeof getBoostCardVisual> }>();
    for (const card of availableCards) {
      const visual = getBoostCardVisual(card, tier.multiplier);
      if (typeFilter !== "all" && visual.type !== typeFilter) continue;
      const existing = groups.get(visual.stackKey);
      if (existing) {
        existing.count += 1;
      } else {
        groups.set(visual.stackKey, { primary: card, count: 1, visual });
      }
    }
    return [...groups.entries()].map(([stackKey, entry]) => ({
      stackKey,
      primary: entry.primary,
      count: entry.count,
      visual: entry.visual,
      earliestLeft: formatBoostDaysLeft(entry.primary.expiresAt),
    }));
  }, [availableCards, tier.multiplier, typeFilter]);

  useEffect(() => {
    if (!stackedCards.length) return;
    const stillVisible = stackedCards.some((g) => g.primary.id === selectedCardId);
    if (!stillVisible) {
      setSelectedCardId(stackedCards[0].primary.id);
    }
  }, [stackedCards, selectedCardId]);

  const selectedCard = useMemo(
    () => availableCards.find((c) => c.id === selectedCardId) ?? stackedCards[0]?.primary ?? null,
    [availableCards, selectedCardId, stackedCards],
  );

  const selectedVisual = useMemo(
    () => (selectedCard ? getBoostCardVisual(selectedCard, tier.multiplier) : null),
    [selectedCard, tier.multiplier],
  );

  const targetPostId = preselectedPost?.id || selectedPostId;

  const preselectedAlreadyActive = useMemo(() => {
    if (!preselectedPost || !payload) return false;
    const match = payload.eligiblePosts.find((p) => p.id === preselectedPost.id);
    if (match && isEligiblePostActive(match)) return true;
    return payload.cards.some(
      (c) => c.status === "active" && c.postId === preselectedPost.id,
    );
  }, [preselectedPost, payload]);

  const handleCheckin = async () => {
    if (checkingIn) return;
    setCheckingIn(true);
    try {
      const res = (await cloudRequest(
        "/api/v1/creator/boost-cards/checkin",
        {},
        "POST",
      )) as {
        message?: string;
        alreadyCheckedIn?: boolean;
        daysUntilNextCard?: number;
        grantedCard?: unknown;
        cardGranted?: boolean;
        overview?: unknown;
      } | null;
      const msg =
        res?.message ||
        (res?.alreadyCheckedIn
          ? "今日已签到"
          : res?.grantedCard || res?.cardGranted
            ? "签到成功，已获得 1 张流量卡"
            : typeof res?.daysUntilNextCard === "number"
              ? `签到成功，再签 ${res.daysUntilNextCard} 天可得流量卡`
              : "签到成功");
      notify(msg);
      if (res?.overview) {
        const normalized = normalizeBoostCardsPayload(res.overview);
        setPayload(normalized);
        const avail = normalized.cards
          .filter((c) => c.status === "available")
          .sort((a, b) => Date.parse(a.expiresAt) - Date.parse(b.expiresAt));
        setSelectedCardId((prev) =>
          avail.some((c) => c.id === prev) ? prev : avail[0]?.id ?? "",
        );
      } else {
        await loadData();
      }
      if (typeof window !== "undefined") {
        window.dispatchEvent(new CustomEvent("heika:creator-dots-updated"));
      }
      onChangedRef.current?.();
    } catch (err) {
      notify(err instanceof Error ? err.message : "签到失败，请稍后重试");
    } finally {
      setCheckingIn(false);
    }
  };

  const handleConfirm = async () => {
    if (submitting || !selectedCard || !targetPostId) return;
    setSubmitting(true);
    try {
      const res = (await cloudRequest(
        "/api/v1/creator/boost-cards/use",
        { cardId: selectedCard.id, postId: targetPostId },
        "POST",
      )) as { message?: string } | null;
      const msg =
        res?.message ||
        (selectedVisual?.type === "exposure_pack"
          ? `已投放 ${selectedVisual.stubValue} 曝光卡`
          : `已开启 ${selectedVisual?.shortTitle ?? "流量卡"}（${formatMultiplier(tier.multiplier)}×）`);
      if (onSuccessRef.current) onSuccessRef.current(msg);
      else onNoticeRef.current?.(msg);
      if (typeof window !== "undefined") {
        window.dispatchEvent(new CustomEvent("heika:creator-dots-updated"));
      }
      onChangedRef.current?.();
      onClose();
    } catch (err) {
      notify(err instanceof Error ? err.message : "使用卡券失败");
    } finally {
      setSubmitting(false);
    }
  };

  if (!open || typeof document === "undefined") return null;

  const summary = payload?.summary ?? DEFAULT_SUMMARY;
  const canConfirm =
    !loading &&
    !unauth &&
    !submitting &&
    Boolean(selectedCard) &&
    Boolean(targetPostId) &&
    !preselectedAlreadyActive;

  return createPortal(
    <>
      <style>{BOOST_MODAL_CSS}</style>
      <div
        className="hbc-backdrop"
        role="dialog"
        aria-modal="true"
        aria-label="选择投流卡券"
        onClick={(e) => {
          if (e.target === e.currentTarget && !submitting && !checkingIn) onClose();
        }}
      >
        <div className="hbc-dialog" onClick={(e) => e.stopPropagation()}>
          <header className="hbc-head">
            <h3 className="hbc-title">
              <Zap size={16} strokeWidth={2.2} />
              作品投流
            </h3>
            <button
              type="button"
              className="hbc-close"
              aria-label="关闭"
              disabled={submitting || checkingIn}
              onClick={onClose}
            >
              <X size={18} strokeWidth={1.9} />
            </button>
          </header>

          {loading ? (
            <div className="hbc-empty">
              <p>正在读取可用卡券…</p>
            </div>
          ) : unauth ? (
            <div className="hbc-empty">
              <b>登录后可使用投流卡券</b>
              <p>签到领卡与作品投流仅对已登录创作者开放。</p>
            </div>
          ) : error ? (
            <div className="hbc-empty">
              <b>加载失败</b>
              <p>{error}</p>
              <button
                type="button"
                className="hbc-btn hbc-btn-ghost"
                onClick={() => void loadData()}
              >
                重试
              </button>
            </div>
          ) : (
            <>
              <div className="hbc-tier-strip">
                <b>Lv.{tier.level} {tier.label}</b>
                <span>当前加速倍率 {formatMultiplier(tier.multiplier)}×</span>
              </div>

              {/* 1. Target work */}
              <div>
                <div className="hbc-section-label">
                  <span>投放作品</span>
                  <span>{preselectedPost ? "已选定" : "公开已发布作品"}</span>
                </div>
                {preselectedPost ? (
                  <div className="hbc-pinned">
                    <span className="hbc-thumb">
                      {preselectedPost.coverUrl ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img src={preselectedPost.coverUrl} alt="" />
                      ) : (
                        <Layers size={15} strokeWidth={1.6} />
                      )}
                    </span>
                    <div className="hbc-item-copy">
                      <b>{preselectedPost.title || "未命名作品"}</b>
                      <div className="hbc-item-meta">
                        <span className="hbc-tag">公开作品</span>
                        {preselectedAlreadyActive ? (
                          <span className="hbc-tag is-green">加速中</span>
                        ) : null}
                      </div>
                    </div>
                  </div>
                ) : (payload?.eligiblePosts.length ?? 0) === 0 ? (
                  <div className="hbc-empty">
                    <p>暂无可投流的公开已发布作品</p>
                  </div>
                ) : (
                  <div className="hbc-list" role="radiogroup" aria-label="选择投放作品">
                    {payload!.eligiblePosts.map((post) => {
                      const alreadyActive = isEligiblePostActive(post);
                      const checked = selectedPostId === post.id && !alreadyActive;
                      return (
                        <button
                          key={post.id}
                          type="button"
                          role="radio"
                          aria-checked={checked}
                          disabled={alreadyActive}
                          className={`hbc-post-item${checked ? " is-selected" : ""}`}
                          onClick={() => setSelectedPostId(post.id)}
                        >
                          <div className="hbc-item-main">
                            <span className="hbc-thumb">
                              {post.coverUrl ? (
                                // eslint-disable-next-line @next/next/no-img-element
                                <img src={post.coverUrl} alt="" loading="lazy" />
                              ) : (
                                <Layers size={15} strokeWidth={1.6} />
                              )}
                            </span>
                            <div className="hbc-item-copy">
                              <b>{post.title || "未命名作品"}</b>
                              <div className="hbc-item-meta">
                                <span>曝光 {post.views ?? 0}</span>
                                <span>赞 {post.likes ?? 0}</span>
                                <span>藏 {post.bookmarks ?? 0}</span>
                                {alreadyActive ? (
                                  <span className="hbc-tag is-green">加速中</span>
                                ) : null}
                              </div>
                            </div>
                          </div>
                          <span className={`hbc-radio${checked ? " is-checked" : ""}`}>
                            {checked ? <Check size={11} strokeWidth={3} /> : null}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>

              {preselectedAlreadyActive ? (
                <div className="hbc-warn">
                  该作品当前正在投流加速中，结算完成后可再次投放。
                </div>
              ) : null}

              {/* 2. Card selector (stacked vouchers with black-gold exposure_pack vs steel-blue speed_7d) */}
              <div>
                <div className="hbc-section-label">
                  <span>选择卡券</span>
                  <span>可用 {availableCards.length} 张</span>
                </div>

                {hasExposurePack && hasSpeed7d ? (
                  <div className="hbc-type-tabs" role="tablist" aria-label="卡券类型筛选">
                    <button
                      type="button"
                      role="tab"
                      aria-selected={typeFilter === "all"}
                      className={`hbc-type-tab${typeFilter === "all" ? " is-active" : ""}`}
                      onClick={() => setTypeFilter("all")}
                    >
                      全部
                    </button>
                    <button
                      type="button"
                      role="tab"
                      aria-selected={typeFilter === "exposure_pack"}
                      className={`hbc-type-tab${typeFilter === "exposure_pack" ? " is-active" : ""}`}
                      onClick={() => setTypeFilter("exposure_pack")}
                    >
                      曝光卡
                    </button>
                    <button
                      type="button"
                      role="tab"
                      aria-selected={typeFilter === "speed_7d"}
                      className={`hbc-type-tab${typeFilter === "speed_7d" ? " is-active" : ""}`}
                      onClick={() => setTypeFilter("speed_7d")}
                    >
                      流量卡
                    </button>
                  </div>
                ) : null}

                {availableCards.length === 0 ? (
                  <div className="hbc-empty">
                    <CalendarCheck2 size={22} strokeWidth={1.8} />
                    <b>暂无可用卡券</b>
                    <p>
                      {summary.checkedInToday
                        ? `还差 ${Math.max(1, summary.daysUntilNextCard)} 天领卡（进度 ${summary.checkinCycleProgress}/4）`
                        : `每日签到满 4 天即可领 1 张流量卡（进度 ${summary.checkinCycleProgress}/4）`}
                    </p>
                    {!summary.checkedInToday ? (
                      <button
                        type="button"
                        className="hbc-btn hbc-btn-primary"
                        style={{ flex: "none", height: 32, fontSize: 12 }}
                        disabled={checkingIn}
                        onClick={() => void handleCheckin()}
                      >
                        {checkingIn ? "签到中…" : "签到领卡"}
                      </button>
                    ) : null}
                  </div>
                ) : (
                  <div className="hbc-list" role="radiogroup" aria-label="选择可用卡券">
                    {stackedCards.map((group) => {
                      const checked = selectedCard?.id === group.primary.id;
                      const isExposure = group.visual.type === "exposure_pack";
                      return (
                        <button
                          key={group.stackKey}
                          type="button"
                          role="radio"
                          aria-checked={checked}
                          className={`hbc-voucher ${isExposure ? "is-exposure" : "is-speed"}${checked ? " is-selected" : ""}`}
                          onClick={() => setSelectedCardId(group.primary.id)}
                        >
                          <div className="hbc-voucher-stub">
                            <strong>{group.visual.stubValue}</strong>
                            <span>{group.visual.stubLabel}</span>
                          </div>
                          <div className="hbc-voucher-body">
                            <div className="hbc-voucher-copy">
                              <div className="hbc-voucher-title-row">
                                <b>{group.visual.shortTitle}</b>
                                {group.count > 1 ? (
                                  <span className="hbc-stack-badge">×{group.count}</span>
                                ) : null}
                              </div>
                              <div className="hbc-voucher-sub">
                                <span>
                                  {formatBoostSource(group.primary.sourceType)} ·{" "}
                                  {group.count > 1 ? "最早" : ""}
                                  {group.earliestLeft.text}
                                </span>
                                {group.earliestLeft.expiringSoon ? (
                                  <span className="hbc-tag is-gold">即将到期</span>
                                ) : null}
                              </div>
                            </div>
                            <span className={`hbc-radio${checked ? " is-checked" : ""}`}>
                              {checked ? <Check size={11} strokeWidth={3} /> : null}
                            </span>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>

              {selectedVisual ? (
                <div
                  className={`hbc-preview-box ${selectedVisual.type === "exposure_pack" ? "is-gold" : "is-blue"}`}
                >
                  <span>预计效果</span>
                  <strong>
                    {selectedVisual.type === "exposure_pack"
                      ? `预计冲刺 +${formatBoostTargetCount(selectedVisual.targetImpressions)} 曝光，14 天内达标自动结算`
                      : (() => {
                          const endDate = new Date(
                            Date.now() + (selectedCard?.durationDays || 7) * 86400000,
                          );
                          return `Lv.${tier.level} 当前 ${formatMultiplier(tier.multiplier)}×，预计加速至 ${endDate.getMonth() + 1} 月 ${endDate.getDate()} 日`;
                        })()}
                  </strong>
                </div>
              ) : null}

              <footer className="hbc-foot">
                <button
                  type="button"
                  className="hbc-btn hbc-btn-ghost"
                  disabled={submitting}
                  onClick={onClose}
                >
                  取消
                </button>
                <button
                  type="button"
                  className="hbc-btn hbc-btn-primary"
                  disabled={!canConfirm}
                  onClick={() => void handleConfirm()}
                >
                  {submitting ? "正在投放…" : "确认投流"}
                </button>
              </footer>
            </>
          )}
        </div>
      </div>
    </>,
    document.body,
  );
}
