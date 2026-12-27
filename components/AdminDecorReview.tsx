"use client";

import "@/app/decor-center.css";
import { useCallback, useEffect, useMemo, useState } from "react";
import {
  Check,
  Compass,
  Edit3,
  Eye,
  Heart,
  Home,
  MessageSquare,
  Palette,
  RefreshCw,
  RotateCcw,
  Search,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Star,
  Trash2,
  UserRound,
  X,
  ArrowDownToLine,
  ArrowUpFromLine,
  Moon,
  Sun,
} from "lucide-react";
import { cloudRequest } from "@/lib/cloud";
import {
  DECOR_ICON_SLOTS,
  SLOT_LABELS,
  normalizeDecor,
  paletteFor,
  withAlpha,
  type BottomBarConfig,
  type CardConfig,
  type DecorIconSlot,
  type DecorKind,
} from "@/lib/decor/types";
import { useAdminToastSync } from "./admin/AdminUIKit";

type DecorStatus = "pending" | "approved" | "rejected" | "delisted";
type DecorOrigin = "official" | "community";

type DecorThemeRow = {
  id: string;
  slug: string | null;
  title: string;
  description: string;
  origin?: DecorOrigin;
  kind: DecorKind;
  author_id: string | null;
  author_name: string | null;
  status: DecorStatus;
  version: number;
  tags: string[];
  config: unknown;
  published_config?: unknown;
  previous_config?: unknown;
  has_previous_config?: boolean;
  author_restricted?: boolean;
  is_featured?: boolean;
  featured?: boolean;
  favorite_count?: number;
  usage_count?: number;
  install_count?: number;
  review_note: string | null;
  published_at: string | null;
  created_at: string;
  updated_at: string;
};

type RestrictedAuthorEntry =
  | string
  | {
      id?: string;
      author_id?: string;
      user_id?: string;
      reason?: string | null;
      restricted_at?: string | null;
    };

type DecorCounts = Partial<Record<DecorStatus | "all", number>>;

type ModalState =
  | { type: "preview"; theme: DecorThemeRow }
  | { type: "reject"; theme: DecorThemeRow }
  | { type: "delist"; theme: DecorThemeRow }
  | { type: "edit"; theme: DecorThemeRow }
  | { type: "delete"; ids: string[]; label: string }
  | { type: "restrict"; theme: DecorThemeRow }
  | { type: "unrestrict"; theme: DecorThemeRow }
  | null;

const KIND_LABEL: Record<string, string> = { bundle: "整套", bottom: "底栏", card: "卡片" };
const STATUS_LABEL: Record<string, string> = { pending: "待审核", approved: "已通过", rejected: "已驳回", delisted: "已下架" };
const STATUS_FILTERS: Array<[DecorStatus | "all", string]> = [
  ["pending", "待审核"],
  ["approved", "已通过"],
  ["rejected", "已驳回"],
  ["delisted", "已下架"],
  ["all", "全部"],
];
const KIND_FILTERS: Array<["all" | DecorKind, string]> = [
  ["all", "全部类型"],
  ["bundle", "整套"],
  ["bottom", "底栏"],
  ["card", "卡片"],
];
const ORIGIN_FILTERS: Array<["community" | "official" | "all", string]> = [
  ["community", "玩家投稿"],
  ["official", "官方"],
  ["all", "全部来源"],
];
const SORT_OPTIONS: Array<["updated" | "favorites" | "users", string]> = [
  ["updated", "最近更新"],
  ["favorites", "收藏最多"],
  ["users", "使用最多"],
];

const SLOT_GLYPH = {
  home: Home,
  discover: Compass,
  messages: MessageSquare,
  mine: UserRound,
} as const;

function restrictedAuthorId(entry: RestrictedAuthorEntry): string {
  if (typeof entry === "string") return entry;
  return String(entry.author_id || entry.user_id || entry.id || "");
}

function isFeaturedTheme(theme: DecorThemeRow): boolean {
  return Boolean(theme.is_featured || theme.featured);
}

function canRollbackTheme(theme: DecorThemeRow): boolean {
  return Boolean(theme.has_previous_config || theme.previous_config);
}

function getUsageCount(theme: DecorThemeRow): number {
  return Number(theme.usage_count ?? theme.install_count ?? 0);
}

function getFavoriteCount(theme: DecorThemeRow): number {
  return Number(theme.favorite_count ?? 0);
}

/** 使用真实深浅双套配色渲染缩略色板，避免审核仅凭标题判断。 */
function ThemeSwatch({ config }: { config: unknown }) {
  const cfg = normalizeDecor(config);
  const dkBar = cfg.bottomBar.dark;
  const dkCard = cfg.card.dark;
  const ltBar = paletteFor(cfg.bottomBar, "light");
  const ltCard = paletteFor(cfg.card, "light");
  return (
    <span className="adm-decor-swatch" aria-hidden="true">
      <span className="adm-decor-swatch-half" style={{ background: dkCard.backBg, borderColor: `${dkCard.accent}66` }}>
        <i className="adm-decor-swatch-card" style={{ background: dkCard.contentBg, borderColor: dkCard.backBorder }} />
        <i className="adm-decor-swatch-bar" style={{ background: withAlpha(dkBar.bg, Math.max(0.45, dkBar.bgOpacity)), borderColor: withAlpha(dkBar.activeIcon, 0.55) }}>
          <b style={{ background: dkBar.activeIcon }} />
        </i>
      </span>
      <span className="adm-decor-swatch-half" style={{ background: ltCard.backBg, borderColor: `${ltCard.accent}66` }}>
        <i className="adm-decor-swatch-card" style={{ background: ltCard.contentBg, borderColor: ltCard.backBorder }} />
        <i className="adm-decor-swatch-bar" style={{ background: withAlpha(ltBar.bg, Math.max(0.45, ltBar.bgOpacity)), borderColor: withAlpha(ltBar.activeIcon, 0.55) }}>
          <b style={{ background: ltBar.activeIcon }} />
        </i>
      </span>
    </span>
  );
}

function PreviewCardFace({
  config,
  mode,
  face,
}: {
  config: CardConfig;
  mode: "dark" | "light";
  face: "back" | "content";
}) {
  const p = paletteFor(config, mode);
  if (face === "content") {
    return (
      <div
        className="adm-decor-card-mock is-content"
        style={{
          backgroundColor: p.contentBg,
          backgroundImage: p.contentImage ? `url("${p.contentImage}")` : undefined,
          borderColor: p.contentBorder,
        }}
      >
        {p.contentScrim > 0 && (
          <span
            className="adm-decor-card-scrim"
            aria-hidden="true"
            style={{ background: mode === "dark" ? `rgba(0,0,0,${p.contentScrim})` : `rgba(255,255,255,${Math.min(0.6, p.contentScrim * 0.7)})` }}
          />
        )}
        <div className="adm-decor-card-content-inner">
          <div className="adm-decor-card-chip-row">
            <span className="adm-decor-card-chip" style={{ background: p.chipBg, borderColor: p.chipBorder, color: p.bodyColor }}>
              社区精选
            </span>
            <span className="adm-decor-card-dot" style={{ background: p.accent }} />
          </div>
          <strong style={{ color: p.titleColor }}>把复杂的事讲清楚</strong>
          <p style={{ color: p.bodyColor }}>示例摘要文本，用于验证主题在深浅色模式下的标题与正文对比度。</p>
          <span className="adm-decor-card-cta" style={{ background: p.actionBg, color: p.actionText }}>
            翻阅全文
          </span>
        </div>
      </div>
    );
  }

  return (
    <div
      className="adm-decor-card-mock is-back"
      style={{
        backgroundColor: p.backBg,
        backgroundImage: p.backImage ? `url("${p.backImage}")` : undefined,
        borderColor: p.backBorder,
        color: p.numberColor,
      }}
    >
      {p.texture === "linen" && (
        <span aria-hidden="true" className="adm-decor-tex" style={{ backgroundImage: `repeating-linear-gradient(42deg, ${withAlpha(p.backBorder, 0.28)} 0 1px, transparent 1px 5px)` }} />
      )}
      {p.texture === "dots" && (
        <span aria-hidden="true" className="adm-decor-tex" style={{ backgroundImage: `radial-gradient(${withAlpha(p.backBorder, 0.36)} 1.1px, transparent 1.3px)`, backgroundSize: "12px 12px" }} />
      )}
      {p.texture === "grid" && (
        <span aria-hidden="true" className="adm-decor-tex" style={{ backgroundImage: `linear-gradient(${withAlpha(p.backBorder, 0.3)} 1px, transparent 1px), linear-gradient(90deg, ${withAlpha(p.backBorder, 0.3)} 1px, transparent 1px)`, backgroundSize: "20px 20px" }} />
      )}
      {p.texture === "paper" && (
        <span aria-hidden="true" className="adm-decor-tex" style={{ backgroundImage: `radial-gradient(${withAlpha(p.backBorder, 0.32)} 0.7px, transparent 0.9px)`, backgroundSize: "6px 6px" }} />
      )}
      {p.texture === "noise" && (
        <span aria-hidden="true" className="adm-decor-tex" style={{ backgroundImage: `radial-gradient(${withAlpha(p.backBorder, 0.34)} 0.8px, transparent 0.9px)`, backgroundSize: "5px 5px" }} />
      )}
      {p.texture === "rings" && (
        <span aria-hidden="true" className="adm-decor-tex" style={{ backgroundImage: `repeating-radial-gradient(circle at 50% 46%, ${withAlpha(p.backBorder, 0.24)} 0 1px, transparent 1px 20px)` }} />
      )}
      {p.texture === "diamonds" && (
        <span aria-hidden="true" className="adm-decor-tex" style={{ backgroundImage: `repeating-linear-gradient(45deg, ${withAlpha(p.backBorder, 0.24)} 0 1px, transparent 1px 14px), repeating-linear-gradient(-45deg, ${withAlpha(p.backBorder, 0.24)} 0 1px, transparent 1px 14px)` }} />
      )}
      {p.pattern === "monogram" && <span aria-hidden="true" className="adm-decor-pat-mono" style={{ color: withAlpha(p.backBorder, 0.55) }}>H</span>}
      {p.pattern === "diamond" && <span aria-hidden="true" className="adm-decor-pat-diamond" style={{ borderColor: withAlpha(p.backBorder, 0.78) }} />}
      {p.pattern === "frame" && <span aria-hidden="true" className="adm-decor-pat-frame" style={{ borderColor: withAlpha(p.backBorder, 0.62) }} />}
      <span className="adm-decor-card-num" style={{ color: p.numberColor }}>01</span>
      <span className="adm-decor-card-kicker" style={{ color: p.hintColor }}>HEIKA</span>
      <strong className="adm-decor-card-brand" style={{ color: p.titleColor }}>黑卡</strong>
      <span className="adm-decor-card-hint" style={{ color: p.hintColor }}>轻触翻开</span>
      <span className="adm-decor-card-cta" style={{ background: p.actionBg, color: p.actionText, position: "relative", zIndex: 1 }}>
        确认翻开
      </span>
    </div>
  );
}

function PreviewBottomBar({
  config,
  mode,
  activeSlot,
  onSelectSlot,
}: {
  config: BottomBarConfig;
  mode: "dark" | "light";
  activeSlot: DecorIconSlot;
  onSelectSlot: (slot: DecorIconSlot) => void;
}) {
  const p = paletteFor(config, mode);
  return (
    <div
      className="adm-decor-bar-mock"
      style={{
        background: withAlpha(p.bg, Math.max(0.32, p.bgOpacity)),
        borderColor: withAlpha(p.border, Math.max(0.12, p.borderOpacity)),
      }}
    >
      {DECOR_ICON_SLOTS.map((slot) => {
        const isActive = slot === activeSlot;
        const icon = config.icons[slot];
        const src = isActive ? icon?.active || icon?.normal : icon?.normal;
        const Glyph = SLOT_GLYPH[slot];
        return (
          <button
            key={slot}
            type="button"
            className="adm-decor-bar-slot"
            onClick={() => onSelectSlot(slot)}
            aria-pressed={isActive}
            style={{ color: isActive ? p.activeLabel : p.label }}
          >
            <span
              className="adm-decor-bar-pill"
              style={{ background: isActive ? withAlpha(p.activePill, p.activePillOpacity) : "transparent" }}
            >
              {src ? (
                icon?.tint ? (
                  <span
                    className="decor-nav-icon is-mask"
                    style={{
                      width: 16 * Math.min(1.25, icon.scale || 1),
                      height: 16 * Math.min(1.25, icon.scale || 1),
                      WebkitMaskImage: `url("${src}")`,
                      maskImage: `url("${src}")`,
                      backgroundColor: isActive ? p.activeIcon : p.icon,
                    }}
                  />
                ) : (
                  <img
                    src={src}
                    alt=""
                    className={`decor-nav-icon${icon?.fit === "cover" ? " is-cover" : ""}`}
                    style={{ width: 16 * Math.min(1.25, icon?.scale || 1), height: 16 * Math.min(1.25, icon?.scale || 1) }}
                  />
                )
              ) : (
                <Glyph size={16} strokeWidth={1.8} color={isActive ? p.activeIcon : p.icon} />
              )}
            </span>
            {config.showLabel !== false && (
              <span className="adm-decor-bar-label" style={{ color: isActive ? p.activeLabel : p.label }}>
                {SLOT_LABELS[slot]}
              </span>
            )}
          </button>
        );
      })}
      <span
        className="adm-decor-bar-pub"
        title="发布按钮"
        style={{ background: config.publish.bg, color: config.publish.icon }}
      >
        +
      </span>
    </div>
  );
}

function DecorPreviewModal({ theme, onClose }: { theme: DecorThemeRow; onClose: () => void }) {
  const config = useMemo(() => normalizeDecor(theme.config), [theme.config]);
  const [cardFace, setCardFace] = useState<"back" | "content">("back");
  const [activeSlot, setActiveSlot] = useState<DecorIconSlot>("home");

  const showCard = theme.kind === "bundle" || theme.kind === "card";
  const showBar = theme.kind === "bundle" || theme.kind === "bottom";

  return (
    <div className="adm-decor-backdrop" role="dialog" aria-modal="true" aria-label={`预览装扮：${theme.title}`} onClick={onClose}>
      <div className="adm-decor-modal is-preview" onClick={(e) => e.stopPropagation()}>
        <div className="adm-decor-modal-head">
          <div>
            <strong>{theme.title}</strong>
            <span className="adm-decor-modal-sub">
              {KIND_LABEL[theme.kind] || theme.kind} · v{theme.version || 1} · {theme.origin === "official" ? "官方" : `作者 ${theme.author_name || "未知"}`}
              {config.bottomBar.mode === "split" || config.card.mode === "split" ? " · 深浅独立配色" : " · 深色同步浅色"}
            </span>
          </div>
          <button type="button" className="adm-decor-icon-btn" onClick={onClose} aria-label="关闭预览">
            <X size={16} />
          </button>
        </div>

        <div className="adm-decor-preview-controls">
          {showCard && (
            <div className="adm-decor-seg" role="group" aria-label="卡片预览面">
              <button type="button" className={cardFace === "back" ? "active" : ""} onClick={() => setCardFace("back")}>
                卡背视图
              </button>
              <button type="button" className={cardFace === "content" ? "active" : ""} onClick={() => setCardFace("content")}>
                内容面视图
              </button>
            </div>
          )}
          {showBar && (
            <div className="adm-decor-seg" role="group" aria-label="底栏选中项">
              {DECOR_ICON_SLOTS.map((slot) => (
                <button key={slot} type="button" className={activeSlot === slot ? "active" : ""} onClick={() => setActiveSlot(slot)}>
                  {SLOT_LABELS[slot]}
                </button>
              ))}
            </div>
          )}
        </div>

        <div className="adm-decor-device-grid">
          {(["dark", "light"] as const).map((mode) => (
            <div key={mode} className={`adm-decor-device is-${mode}`}>
              <div className="adm-decor-device-label">
                {mode === "dark" ? <Moon size={12} /> : <Sun size={12} />}
                <span>{mode === "dark" ? "深色模式（OLED）" : "浅色模式（Light）"}</span>
              </div>
              <div className="adm-decor-phone-frame">
                <div className="adm-decor-phone-status">
                  <span>09:41</span>
                  <span className="adm-decor-phone-notch" aria-hidden="true" />
                  <span>5G</span>
                </div>
                <div className="adm-decor-phone-screen">
                  {showCard ? (
                    <PreviewCardFace config={config.card} mode={mode} face={cardFace} />
                  ) : (
                    <div className="adm-decor-card-placeholder">
                      <span>仅底栏装扮 · 卡片维持用户默认</span>
                    </div>
                  )}
                </div>
                <div className="adm-decor-phone-dock">
                  {showBar ? (
                    <PreviewBottomBar config={config.bottomBar} mode={mode} activeSlot={activeSlot} onSelectSlot={setActiveSlot} />
                  ) : (
                    <div className="adm-decor-bar-placeholder">仅卡片装扮 · 底栏维持用户默认</div>
                  )}
                </div>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

export default function AdminDecorReview() {
  const [status, setStatus] = useState<DecorStatus | "all">("pending");
  const [kind, setKind] = useState<"all" | DecorKind>("all");
  const [origin, setOrigin] = useState<"community" | "official" | "all">("community");
  const [sort, setSort] = useState<"updated" | "favorites" | "users">("updated");
  const [searchInput, setSearchInput] = useState("");
  const [appliedQ, setAppliedQ] = useState("");

  const [items, setItems] = useState<DecorThemeRow[]>([]);
  const [counts, setCounts] = useState<DecorCounts>({});
  const [restrictedAuthors, setRestrictedAuthors] = useState<RestrictedAuthorEntry[]>([]);
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [selectedIds, setSelectedIds] = useState<string[]>([]);

  const [busy, setBusy] = useState(false);
  const [savingKey, setSavingKey] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  useAdminToastSync(notice, error);

  const [modal, setModal] = useState<ModalState>(null);
  const [modalReason, setModalReason] = useState("");
  const [editTitle, setEditTitle] = useState("");
  const [editDesc, setEditDesc] = useState("");
  const [editKind, setEditKind] = useState<DecorKind>("bundle");
  const [editTags, setEditTags] = useState("");

  const restrictedMap = useMemo(() => {
    const map = new Map<string, string>();
    for (const entry of restrictedAuthors) {
      const id = restrictedAuthorId(entry);
      if (!id) continue;
      map.set(id, typeof entry === "string" ? "已限制投稿" : entry.reason || "已限制投稿");
    }
    return map;
  }, [restrictedAuthors]);

  const load = useCallback(async () => {
    setBusy(true);
    setError("");
    try {
      const qs = new URLSearchParams({ status, kind, origin, sort });
      if (appliedQ) qs.set("q", appliedQ);
      const result = (await cloudRequest(`/api/v1/admin/decor-themes?${qs.toString()}`)) as {
        items?: DecorThemeRow[];
        restrictedAuthors?: RestrictedAuthorEntry[];
        counts?: DecorCounts;
      };
      setItems(result?.items || []);
      setCounts(result?.counts || {});
      setRestrictedAuthors(result?.restrictedAuthors || []);
      setSelectedIds([]);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "装扮队列加载失败");
    } finally {
      setBusy(false);
    }
  }, [status, kind, origin, sort, appliedQ]);

  useEffect(() => {
    void load();
  }, [load]);

  const toggleSelect = (id: string) => {
    setSelectedIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  const toggleSelectAll = () => {
    if (items.length > 0 && selectedIds.length === items.length) setSelectedIds([]);
    else setSelectedIds(items.map((item) => item.id));
  };

  const runAction = async (
    payload: Record<string, unknown>,
    successMsg: string,
    key: string,
    clearNoteId?: string,
  ) => {
    setSavingKey(key);
    setError("");
    setNotice("");
    try {
      await cloudRequest("/api/v1/admin/decor-themes", payload);
      setNotice(successMsg);
      if (clearNoteId) setNotes((current) => ({ ...current, [clearNoteId]: "" }));
      setModal(null);
      setModalReason("");
      await load();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "操作失败，请重试");
    } finally {
      setSavingKey(null);
    }
  };

  const openRejectModal = (theme: DecorThemeRow) => {
    setModalReason(notes[theme.id] || "");
    setModal({ type: "reject", theme });
  };

  const openDelistModal = (theme: DecorThemeRow) => {
    setModalReason("");
    setModal({ type: "delist", theme });
  };

  const openEditModal = (theme: DecorThemeRow) => {
    setEditTitle(theme.title || "");
    setEditDesc(theme.description || "");
    setEditKind(theme.kind || "bundle");
    setEditTags((theme.tags || []).join(", "));
    setModal({ type: "edit", theme });
  };

  const openDeleteModal = (ids: string[], label: string) => {
    setModalReason("");
    setModal({ type: "delete", ids, label });
  };

  const openRestrictModal = (theme: DecorThemeRow) => {
    setModalReason("");
    setModal({ type: "restrict", theme });
  };

  const handleModalSubmit = async () => {
    if (!modal) return;
    if (modal.type === "reject") {
      const reason = modalReason.trim();
      if (reason.length < 3) {
        setError("驳回时必须填写至少 3 个字的原因，作者将在投稿列表看到");
        return;
      }
      await runAction(
        { id: modal.theme.id, action: "reject", note: reason, reason },
        "已驳回投稿，作者可查看原因并修改重提",
        modal.theme.id,
        modal.theme.id,
      );
      return;
    }
    if (modal.type === "delist") {
      await runAction(
        { id: modal.theme.id, action: "delist", note: modalReason.trim(), reason: modalReason.trim() },
        "已下架装扮，已应用的用户不受影响",
        modal.theme.id,
      );
      return;
    }
    if (modal.type === "edit") {
      const title = editTitle.trim();
      if (title.length < 2 || title.length > 24) {
        setError("装扮标题长度须为 2–24 个字");
        return;
      }
      if (editDesc.trim().length > 120) {
        setError("简介描述不能超过 120 个字");
        return;
      }
      const tags = editTags
        .split(/[,，\s]+/)
        .map((t) => t.trim())
        .filter(Boolean)
        .slice(0, 4);
      await runAction(
        {
          id: modal.theme.id,
          action: "edit",
          patch: { title, description: editDesc.trim(), kind: editKind, tags },
        },
        "已保存装扮元信息",
        modal.theme.id,
      );
      return;
    }
    if (modal.type === "delete") {
      const isBatch = modal.ids.length > 1;
      await runAction(
        {
          ...(isBatch ? { ids: modal.ids } : { id: modal.ids[0] }),
          action: isBatch ? "batch_delete" : "delete",
          reason: modalReason.trim() || undefined,
          note: modalReason.trim() || undefined,
        },
        isBatch ? `已删除 ${modal.ids.length} 套指定装扮` : "已删除该装扮",
        isBatch ? "batch-delete" : modal.ids[0],
      );
      return;
    }
    if (modal.type === "restrict") {
      const reason = modalReason.trim();
      if (reason.length < 3) {
        setError("限制投稿需填写至少 3 个字的原因");
        return;
      }
      await runAction(
        {
          action: "restrict_author",
          authorId: modal.theme.author_id,
          id: modal.theme.id,
          reason,
          note: reason,
        },
        `已限制「${modal.theme.author_name || "该作者"}」继续投稿`,
        `restrict:${modal.theme.author_id}`,
      );
      return;
    }
    if (modal.type === "unrestrict") {
      await runAction(
        {
          action: "unrestrict_author",
          authorId: modal.theme.author_id,
          id: modal.theme.id,
          reason: modalReason.trim() || undefined,
        },
        `已解除「${modal.theme.author_name || "该作者"}」的投稿限制`,
        `restrict:${modal.theme.author_id}`,
      );
    }
  };

  const countForStatus = (key: DecorStatus | "all") => {
    const val = counts[key];
    if (typeof val === "number") return val;
    if (key === "all") {
      const sum =
        (counts.pending ?? 0) +
        (counts.approved ?? 0) +
        (counts.rejected ?? 0) +
        (counts.delisted ?? 0);
      return Object.keys(counts).length ? sum : null;
    }
    return null;
  };

  const hasFiltersApplied = kind !== "all" || origin !== "community" || sort !== "updated" || Boolean(appliedQ);

  return (
    <section className="adm-decor-hub">
      <div className="adm-decor-header">
        <div>
          <h2>装扮中心管理</h2>
          <p>审核与治理底栏、卡片及整套装扮；支持双色真机预览、元信息编辑、版本回滚与作者投稿风控。</p>
        </div>
        <div className="adm-decor-header-right">
          {restrictedMap.size > 0 && (
            <span className="adm-decor-chip is-bad" title="当前受限投稿作者数量">
              <ShieldAlert size={12} /> 限投作者 {restrictedMap.size}
            </span>
          )}
          <button type="button" className="adm-decor-btn" disabled={busy} onClick={() => void load()}>
            <RefreshCw size={13} className={busy ? "adm-decor-spin" : ""} /> 刷新
          </button>
        </div>
      </div>

      {/* 状态切换 & 计数 */}
      <div className="adm-decor-status-strip" role="tablist" aria-label="装扮审核状态">
        {STATUS_FILTERS.map(([val, label]) => {
          const n = countForStatus(val);
          const active = status === val;
          return (
            <button
              key={val}
              type="button"
              role="tab"
              aria-selected={active}
              className={`adm-decor-status-pill${active ? " active" : ""}`}
              onClick={() => setStatus(val)}
            >
              <span className={`adm-decor-dot is-${val}`} aria-hidden="true" />
              <span>{label}</span>
              {n !== null && <em className="adm-decor-count">{n}</em>}
            </button>
          );
        })}
      </div>

      {/* 多维筛选与排序栏 */}
      <div className="adm-decor-toolbar">
        <div className="adm-decor-filter-group">
          <div className="adm-decor-seg" role="group" aria-label="装扮类型筛选">
            {KIND_FILTERS.map(([val, label]) => (
              <button key={val} type="button" className={kind === val ? "active" : ""} onClick={() => setKind(val)}>
                {label}
              </button>
            ))}
          </div>
          <div className="adm-decor-seg" role="group" aria-label="装扮来源筛选">
            {ORIGIN_FILTERS.map(([val, label]) => (
              <button key={val} type="button" className={origin === val ? "active" : ""} onClick={() => setOrigin(val)}>
                {label}
              </button>
            ))}
          </div>
        </div>

        <form
          className="adm-decor-search-group"
          onSubmit={(e) => {
            e.preventDefault();
            setAppliedQ(searchInput.trim());
          }}
        >
          <label className="adm-decor-search">
            <Search size={13} aria-hidden="true" />
            <input
              type="search"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder="搜索标题、作者、标签或 slug"
              aria-label="搜索装扮"
            />
            {searchInput && (
              <button
                type="button"
                className="adm-decor-clear"
                aria-label="清空搜索"
                onClick={() => {
                  setSearchInput("");
                  setAppliedQ("");
                }}
              >
                <X size={12} />
              </button>
            )}
          </label>
          <select
            className="adm-decor-select"
            aria-label="排序方式"
            value={sort}
            onChange={(e) => setSort(e.target.value as typeof sort)}
          >
            {SORT_OPTIONS.map(([val, label]) => (
              <option key={val} value={val}>
                {label}
              </option>
            ))}
          </select>
          <button type="submit" className="adm-decor-btn" disabled={busy}>
            查询
          </button>
          {hasFiltersApplied && (
            <button
              type="button"
              className="adm-decor-btn is-ghost"
              onClick={() => {
                setKind("all");
                setOrigin("community");
                setSort("updated");
                setSearchInput("");
                setAppliedQ("");
              }}
            >
              重置
            </button>
          )}
        </form>
      </div>

      {/* 全选控制行 */}
      {items.length > 0 && (
        <div className="adm-decor-select-bar">
          <label className="adm-decor-check-label">
            <input
              type="checkbox"
              checked={selectedIds.length === items.length && items.length > 0}
              onChange={toggleSelectAll}
            />
            <span>全选当前列表（已选 {selectedIds.length} / {items.length}）</span>
          </label>
        </div>
      )}

      {error && <p className="moderation-feedback error" role="alert">{error}</p>}
      {notice && <p className="moderation-feedback" role="status">{notice}</p>}

      {busy && !items.length ? (
        <p className="adm-decor-empty">正在加载装扮列表…</p>
      ) : items.length ? (
        <div className="adm-decor-list">
          {items.map((theme) => {
            const checked = selectedIds.includes(theme.id);
            const featured = isFeaturedTheme(theme);
            const rollbackable = canRollbackTheme(theme);
            const authorRestricted = Boolean(theme.author_restricted || (theme.author_id && restrictedMap.has(theme.author_id)));
            const rowSaving = savingKey === theme.id;

            return (
              <article key={theme.id} className={`adm-decor-card${checked ? " is-selected" : ""}`}>
                <div className="adm-decor-card-top">
                  <div className="adm-decor-card-lead">
                    <input
                      type="checkbox"
                      aria-label={`选择 ${theme.title}`}
                      checked={checked}
                      onChange={() => toggleSelect(theme.id)}
                    />
                    <ThemeSwatch config={theme.config} />
                    <div className="adm-decor-card-info">
                      <div className="adm-decor-title-row">
                        <strong>{theme.title}</strong>
                        <span className="adm-decor-chip">{KIND_LABEL[theme.kind] || theme.kind}</span>
                        <span className={`adm-decor-chip is-status-${theme.status}`}>
                          {STATUS_LABEL[theme.status] || theme.status}
                        </span>
                        {theme.origin === "official" && <span className="adm-decor-chip is-info">官方</span>}
                        {featured && (
                          <span className="adm-decor-chip is-gold">
                            <Star size={10} /> 精选置顶
                          </span>
                        )}
                        {authorRestricted && (
                          <span className="adm-decor-chip is-bad" title={restrictedMap.get(theme.author_id!) || "已限制投稿"}>
                            <ShieldAlert size={10} /> 作者限投
                          </span>
                        )}
                      </div>

                      <div className="adm-decor-meta-row">
                        <span>
                          <Palette size={11} /> {theme.author_name || (theme.author_id ? theme.author_id.slice(0, 8) : "未知作者")}
                        </span>
                        <span className="adm-decor-mono">v{theme.version || 1}</span>
                        <span className="adm-decor-mono">
                          <Heart size={11} /> {getFavoriteCount(theme)} 收藏
                        </span>
                        <span className="adm-decor-mono">
                          <Sparkles size={11} /> {getUsageCount(theme)} 使用
                        </span>
                        <time>{new Date(theme.updated_at || theme.created_at).toLocaleString("zh-CN")}</time>
                      </div>

                      {theme.tags?.length > 0 && (
                        <div className="adm-decor-tags">
                          {theme.tags.map((tag) => (
                            <span key={tag}>#{tag}</span>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>
                </div>

                {theme.description && <p className="adm-decor-desc">{theme.description}</p>}
                {theme.review_note && (
                  <p className="adm-decor-note-history">
                    <strong>审核备注</strong>
                    <span>{theme.review_note}</span>
                  </p>
                )}

                {theme.status === "pending" && (
                  <label className="adm-decor-inline-note">
                    <span>审核备注（通过选填；点击驳回时带入弹窗）</span>
                    <input
                      type="text"
                      maxLength={300}
                      value={notes[theme.id] || ""}
                      onChange={(e) => setNotes((curr) => ({ ...curr, [theme.id]: e.target.value }))}
                      placeholder="例如：配色对比度良好，同意发布"
                    />
                  </label>
                )}

                <div className="adm-decor-actions">
                  <div className="adm-decor-actions-main">
                    <button type="button" className="adm-decor-btn" onClick={() => setModal({ type: "preview", theme })}>
                      <Eye size={13} /> 预览
                    </button>
                    {theme.status === "pending" && (
                      <>
                        <button
                          type="button"
                          className="adm-decor-btn is-primary"
                          disabled={rowSaving}
                          onClick={() =>
                            void runAction(
                              { id: theme.id, action: "approve", note: notes[theme.id]?.trim() || "" },
                              "已通过，装扮立即出现在创意工坊",
                              theme.id,
                              theme.id,
                            )
                          }
                        >
                          <Check size={13} /> 通过
                        </button>
                        <button
                          type="button"
                          className="adm-decor-btn is-danger"
                          disabled={rowSaving}
                          onClick={() => openRejectModal(theme)}
                        >
                          <X size={13} /> 驳回
                        </button>
                      </>
                    )}
                    {theme.status === "approved" && (
                      <button
                        type="button"
                        className="adm-decor-btn"
                        disabled={rowSaving}
                        onClick={() => openDelistModal(theme)}
                      >
                        <ArrowDownToLine size={13} /> 下架
                      </button>
                    )}
                    {(theme.status === "rejected" || theme.status === "delisted") && (
                      <button
                        type="button"
                        className="adm-decor-btn"
                        disabled={rowSaving}
                        onClick={() =>
                          void runAction(
                            { id: theme.id, action: "relist" },
                            "已重新上架该装扮",
                            theme.id,
                          )
                        }
                      >
                        <ArrowUpFromLine size={13} /> 重新上架
                      </button>
                    )}
                    <button
                      type="button"
                      className={`adm-decor-btn${featured ? " is-active-gold" : ""}`}
                      disabled={rowSaving}
                      onClick={() =>
                        void runAction(
                          { id: theme.id, action: featured ? "unfeature" : "feature" },
                          featured ? "已取消精选置顶" : "已设为精选置顶",
                          theme.id,
                        )
                      }
                    >
                      <Star size={13} /> {featured ? "取消置顶" : "精选置顶"}
                    </button>
                  </div>

                  <div className="adm-decor-actions-sec">
                    <button type="button" className="adm-decor-btn is-ghost" disabled={rowSaving} onClick={() => openEditModal(theme)}>
                      <Edit3 size={13} /> 编辑
                    </button>
                    <button
                      type="button"
                      className="adm-decor-btn is-ghost"
                      disabled={rowSaving || !rollbackable}
                      title={rollbackable ? "回滚至上一发布版本" : "暂无可回滚的历史版本"}
                      onClick={() =>
                        void runAction(
                          { id: theme.id, action: "rollback" },
                          "已回滚至上一版本",
                          theme.id,
                        )
                      }
                    >
                      <RotateCcw size={13} /> 回滚上一版
                    </button>
                    {theme.author_id && (
                      <button
                        type="button"
                        className={`adm-decor-btn is-ghost${authorRestricted ? " is-ok-text" : " is-warn-text"}`}
                        disabled={savingKey === `restrict:${theme.author_id}`}
                        onClick={() => (authorRestricted ? setModal({ type: "unrestrict", theme }) : openRestrictModal(theme))}
                      >
                        {authorRestricted ? <ShieldCheck size={13} /> : <ShieldAlert size={13} />}
                        {authorRestricted ? "解除限制" : "限制投稿"}
                      </button>
                    )}
                    <button
                      type="button"
                      className="adm-decor-btn is-ghost is-danger-text"
                      disabled={rowSaving}
                      onClick={() => openDeleteModal([theme.id], `「${theme.title}」`)}
                    >
                      <Trash2 size={13} /> 删除
                    </button>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      ) : (
        <p className="adm-decor-empty">
          当前筛选条件下没有{status === "all" ? "" : STATUS_LABEL[status] || ""}装扮记录。
        </p>
      )}

      {/* 粘性底部批量操作栏 */}
      {selectedIds.length > 0 && (
        <div className="adm-decor-batch-bar" role="region" aria-label="批量操作栏">
          <div className="adm-decor-batch-info">
            <strong>已选 {selectedIds.length} 项</strong>
            <button type="button" className="adm-decor-btn is-ghost" onClick={() => setSelectedIds([])}>
              取消选择
            </button>
          </div>
          <div className="adm-decor-batch-btns">
            <button
              type="button"
              className="adm-decor-btn is-primary"
              disabled={savingKey === "batch-approve"}
              onClick={() =>
                void runAction(
                  { ids: selectedIds, action: "batch_approve" },
                  `已批量通过 ${selectedIds.length} 套指定装扮`,
                  "batch-approve",
                )
              }
            >
              <Check size={13} /> 批量通过
            </button>
            <button
              type="button"
              className="adm-decor-btn"
              disabled={savingKey === "batch-delist"}
              onClick={() =>
                void runAction(
                  { ids: selectedIds, action: "batch_delist" },
                  `已批量下架 ${selectedIds.length} 套指定装扮`,
                  "batch-delist",
                )
              }
            >
              <ArrowDownToLine size={13} /> 批量下架
            </button>
            <button
              type="button"
              className="adm-decor-btn is-danger"
              disabled={savingKey === "batch-delete"}
              onClick={() => openDeleteModal(selectedIds, `选中的 ${selectedIds.length} 套指定装扮`)}
            >
              <Trash2 size={13} /> 批量删除
            </button>
          </div>
        </div>
      )}

      {/* 实时双模式预览弹窗 */}
      {modal?.type === "preview" && <DecorPreviewModal theme={modal.theme} onClose={() => setModal(null)} />}

      {/* 驳回 / 下架 / 删除 / 限投 / 解除限投 / 编辑 弹窗 */}
      {modal && modal.type !== "preview" && (
        <div className="adm-decor-backdrop" role="dialog" aria-modal="true" onClick={() => setModal(null)}>
          <div className="adm-decor-modal" onClick={(e) => e.stopPropagation()}>
            <div className="adm-decor-modal-head">
              <strong>
                {modal.type === "reject" && `驳回投稿 · ${modal.theme.title}`}
                {modal.type === "delist" && `下架装扮 · ${modal.theme.title}`}
                {modal.type === "edit" && `编辑装扮 · ${modal.theme.title}`}
                {modal.type === "delete" && `确认删除 ${modal.label}`}
                {modal.type === "restrict" && `限制投稿 · ${modal.theme.author_name || "未知作者"}`}
                {modal.type === "unrestrict" && `解除投稿限制 · ${modal.theme.author_name || "未知作者"}`}
              </strong>
              <button type="button" className="adm-decor-icon-btn" onClick={() => setModal(null)} aria-label="关闭弹窗">
                <X size={16} />
              </button>
            </div>

            {modal.type === "edit" ? (
              <div className="adm-decor-form">
                <label>
                  <span>标题 *（2–24 字）</span>
                  <input
                    type="text"
                    minLength={2}
                    maxLength={24}
                    value={editTitle}
                    onChange={(e) => setEditTitle(e.target.value)}
                    placeholder="装扮标题"
                  />
                </label>
                <label>
                  <span>装扮类型</span>
                  <select value={editKind} onChange={(e) => setEditKind(e.target.value as DecorKind)}>
                    <option value="bundle">整套（底栏 + 卡片）</option>
                    <option value="bottom">仅底栏</option>
                    <option value="card">仅卡片</option>
                  </select>
                </label>
                <label>
                  <span>标签（逗号或空格分隔，最多 4 个）</span>
                  <input
                    type="text"
                    maxLength={120}
                    value={editTags}
                    onChange={(e) => setEditTags(e.target.value)}
                    placeholder="极简, 暗夜, 复古"
                  />
                </label>
                <label>
                  <span>简介描述（最多 120 字）</span>
                  <textarea
                    rows={3}
                    maxLength={120}
                    value={editDesc}
                    onChange={(e) => setEditDesc(e.target.value)}
                    placeholder="向玩家说明该装扮的配色风格与特点"
                  />
                </label>
              </div>
            ) : (
              <div className="adm-decor-form">
                <p className="adm-decor-modal-note">
                  {modal.type === "reject" && "退回后作者可在「我的投稿」查看原因并重新修改提交。请至少填写 3 个字。"}
                  {modal.type === "delist" && "下架后创意工坊不再展示该装扮，已应用的用户不会受影响。"}
                  {modal.type === "delete" && "删除后无法恢复。若填写原因，系统将同步通知相关作者。"}
                  {modal.type === "restrict" && "限制后该作者将无法继续向创意工坊投稿，直至管理员解除。请写明原因。"}
                  {modal.type === "unrestrict" && "解除后该作者将恢复向创意工坊投稿的权限。"}
                </p>
                <label>
                  <span>
                    {modal.type === "reject" || modal.type === "restrict" ? "原因（必填）" : "原因（选填，将通知作者）"}
                  </span>
                  <textarea
                    rows={3}
                    maxLength={300}
                    value={modalReason}
                    onChange={(e) => setModalReason(e.target.value)}
                    placeholder={
                      modal.type === "reject"
                        ? "例如：暗色文字与底色对比度不足，影响阅读"
                        : modal.type === "restrict"
                          ? "例如：多次上传含水印或违规素材"
                          : "选填处理说明"
                    }
                  />
                </label>
              </div>
            )}

            <div className="adm-decor-modal-foot">
              <button type="button" className="adm-decor-btn is-ghost" onClick={() => setModal(null)}>
                取消
              </button>
              <button
                type="button"
                className={`adm-decor-btn${modal.type === "delete" || modal.type === "reject" || modal.type === "restrict" ? " is-danger" : " is-primary"}`}
                disabled={savingKey !== null}
                onClick={() => void handleModalSubmit()}
              >
                {savingKey ? "处理中…" : modal.type === "edit" ? "保存修改" : modal.type === "delete" ? "确认永久删除" : modal.type === "reject" ? "确认驳回" : modal.type === "restrict" ? "确认限制投稿" : modal.type === "unrestrict" ? "确认解除" : "确认下架"}
              </button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
