"use client";

import { useCallback, useEffect, useState } from "react";
import {
  ArrowDown,
  ArrowUp,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Film,
  Image as ImageIcon,
  Plus,
  RefreshCw,
  Save,
  Smartphone,
  Trash2,
  Upload,
} from "lucide-react";
import { cloudFetch, cloudRequest } from "@/lib/cloud";
import { userMessage } from "@/lib/user-message";
import { useAdminToastSync } from "./AdminUIKit";

type SplashRotationMode = "random_no_repeat" | "round_robin" | "weighted";
type SplashPlatform = "native" | "lite";

type SplashItemTargeting = {
  platforms?: SplashPlatform[];
  minAppCode?: number;
  maxAppCode?: number;
  userSegments?: string[];
};

type SplashItem = {
  id: string;
  enabled: boolean;
  title?: string | null;
  mediaType: "image" | "video";
  imagePath: string | null;
  imageUrl: string | null;
  videoPath: string | null;
  videoUrl: string | null;
  posterPath: string | null;
  posterUrl: string | null;
  durationMs: number;
  videoPlayUntilEnd: boolean;
  videoMutedDefault: boolean;
  videoWifiOnly: boolean;
  skipEnabled: boolean;
  targetUrl: string | null;
  startsAt: string | null;
  endsAt: string | null;
  weight: number;
  targeting?: SplashItemTargeting;
};

type SplashConfig = {
  enabled: boolean;
  rotationMode: SplashRotationMode;
  items: SplashItem[];
  mediaType: "image" | "video";
  imagePath: string | null;
  imageUrl: string | null;
  videoPath: string | null;
  videoUrl: string | null;
  posterPath: string | null;
  posterUrl: string | null;
  durationMs: number;
  videoPlayUntilEnd: boolean;
  videoMutedDefault: boolean;
  videoWifiOnly: boolean;
  skipEnabled: boolean;
  frequency: "every_cold_start" | "daily" | "interval_hours";
  intervalHours: number;
  startsAt: string | null;
  endsAt: string | null;
  targetUrl: string | null;
  version: number;
  updatedAt: string;
};

const MAX_ITEMS = 20;

const ROTATION_LABELS: Array<{ key: SplashRotationMode; label: string; desc: string }> = [
  { key: "random_no_repeat", label: "不连重随机", desc: "每次随机且不与上次相同" },
  { key: "round_robin", label: "顺序轮换", desc: "按列表顺序循环展示" },
  { key: "weighted", label: "按权重随机", desc: "权重越高展示概率越大" },
];

const toLocalInput = (iso: string | null) => {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
};

const fromLocalInput = (val: string): string | null => {
  if (!val.trim()) return null;
  const d = new Date(val);
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
};

function makeLocalId(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return `splash-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

function createEmptyItem(): SplashItem {
  return {
    id: makeLocalId(),
    enabled: true,
    title: null,
    mediaType: "image",
    imagePath: null,
    imageUrl: null,
    videoPath: null,
    videoUrl: null,
    posterPath: null,
    posterUrl: null,
    durationMs: 2500,
    videoPlayUntilEnd: true,
    videoMutedDefault: true,
    videoWifiOnly: true,
    skipEnabled: true,
    targetUrl: null,
    startsAt: null,
    endsAt: null,
    weight: 100,
  };
}

function normalizeClientConfig(raw: SplashConfig): SplashConfig {
  const items = Array.isArray(raw.items) ? raw.items : [];
  const nextItems = items.length > 0
    ? items.map((item) => ({
        ...item,
        id: item.id || makeLocalId(),
        enabled: item.enabled !== false,
        title: item.title ?? null,
        weight: Number.isFinite(Number(item.weight)) ? Number(item.weight) : 100,
        durationMs: Number.isFinite(Number(item.durationMs)) ? Number(item.durationMs) : 2500,
      }))
    : (raw.imagePath || raw.videoPath || raw.imageUrl || raw.videoUrl)
      ? [{
          id: "legacy-1",
          enabled: true,
          title: null,
          mediaType: raw.mediaType || "image",
          imagePath: raw.imagePath,
          imageUrl: raw.imageUrl,
          videoPath: raw.videoPath,
          videoUrl: raw.videoUrl,
          posterPath: raw.posterPath,
          posterUrl: raw.posterUrl,
          durationMs: raw.durationMs || 2500,
          videoPlayUntilEnd: raw.videoPlayUntilEnd !== false,
          videoMutedDefault: raw.videoMutedDefault !== false,
          videoWifiOnly: raw.videoWifiOnly !== false,
          skipEnabled: raw.skipEnabled !== false,
          targetUrl: raw.targetUrl,
          startsAt: raw.startsAt,
          endsAt: raw.endsAt,
          weight: 100,
        }]
      : [];
  return {
    ...raw,
    rotationMode: raw.rotationMode === "round_robin" || raw.rotationMode === "weighted" ? raw.rotationMode : "random_no_repeat",
    items: nextItems,
  };
}

async function extractVideoFirstFrame(file: File): Promise<Blob | null> {
  return new Promise((resolve) => {
    const url = URL.createObjectURL(file);
    const video = document.createElement("video");
    video.muted = true;
    video.playsInline = true;
    video.preload = "auto";
    video.src = url;
    const cleanup = () => URL.revokeObjectURL(url);
    const timer = window.setTimeout(() => { cleanup(); resolve(null); }, 6000);
    video.onloadeddata = () => {
      try {
        video.currentTime = 0.05;
      } catch {
        // ignore seek errors
      }
    };
    video.onseeked = () => {
      window.clearTimeout(timer);
      try {
        const w = video.videoWidth || 1080;
        const h = video.videoHeight || 1920;
        const canvas = document.createElement("canvas");
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext("2d");
        if (!ctx) { cleanup(); resolve(null); return; }
        ctx.drawImage(video, 0, 0, w, h);
        canvas.toBlob((blob) => { cleanup(); resolve(blob); }, "image/jpeg", 0.88);
      } catch {
        cleanup();
        resolve(null);
      }
    };
    video.onerror = () => { window.clearTimeout(timer); cleanup(); resolve(null); };
  });
}

export default function AdminAppSplash({ onNotice }: { onNotice?: (msg: string) => void }) {
  const [cfg, setCfg] = useState<SplashConfig | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [showSafeZone, setShowSafeZone] = useState(true);
  const [loading, setLoading] = useState(true);
  const [uploading, setUploading] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  useAdminToastSync(notice, error);

  const emitNotice = (msg: string) => {
    setNotice(msg);
    onNotice?.(msg);
  };

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const raw = (await cloudRequest("/api/v1/admin/app-splash")) as SplashConfig;
      const data = normalizeClientConfig(raw);
      setCfg(data);
      const firstId = data.items[0]?.id ?? null;
      setSelectedId((prev) => (prev && data.items.some((i) => i.id === prev) ? prev : firstId));
      setExpandedId((prev) => (prev && data.items.some((i) => i.id === prev) ? prev : firstId));
    } catch (e) {
      setError(userMessage(e, "开屏配置读取失败"));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const updateItem = (id: string, patch: Partial<SplashItem>) => {
    setCfg((curr) => {
      if (!curr) return curr;
      return {
        ...curr,
        items: curr.items.map((item) => (item.id === id ? { ...item, ...patch } : item)),
      };
    });
  };

  const togglePlatform = (item: SplashItem, platform: SplashPlatform) => {
    const existing = item.targeting?.platforms || [];
    const nextPlatforms = existing.includes(platform)
      ? existing.filter((p) => p !== platform)
      : [...existing, platform];
    const nextTargeting: SplashItemTargeting = { ...(item.targeting || {}) };
    if (nextPlatforms.length > 0) nextTargeting.platforms = nextPlatforms;
    else delete nextTargeting.platforms;
    updateItem(item.id, {
      targeting: Object.keys(nextTargeting).length > 0 ? nextTargeting : undefined,
    });
  };

  const addItem = () => {
    if (!cfg || cfg.items.length >= MAX_ITEMS) return;
    const item = createEmptyItem();
    setCfg({ ...cfg, items: [...cfg.items, item] });
    setSelectedId(item.id);
    setExpandedId(item.id);
  };

  const removeItem = (id: string) => {
    if (!cfg) return;
    const nextItems = cfg.items.filter((i) => i.id !== id);
    setCfg({ ...cfg, items: nextItems });
    if (selectedId === id) setSelectedId(nextItems[0]?.id ?? null);
    if (expandedId === id) setExpandedId(nextItems[0]?.id ?? null);
  };

  const moveItem = (index: number, delta: -1 | 1) => {
    if (!cfg) return;
    const target = index + delta;
    if (target < 0 || target >= cfg.items.length) return;
    const nextItems = [...cfg.items];
    const [moved] = nextItems.splice(index, 1);
    nextItems.splice(target, 0, moved);
    setCfg({ ...cfg, items: nextItems });
  };

  const uploadFile = async (file: File | Blob, kind: "image" | "video" | "poster", filename?: string) => {
    const fd = new FormData();
    fd.append("kind", kind);
    fd.append("file", file, filename || (file instanceof File ? file.name : `${kind}.jpg`));
    const res = await cloudFetch("/api/v1/admin/app-splash/upload", { method: "POST", body: fd });
    const json = await res.json();
    if (!res.ok) throw new Error(json.error || "上传失败");
    return json.data as { path: string; url: string; width: number | null; height: number | null; size: number };
  };

  const handleUploadImage = async (itemId: string, file: File | null) => {
    if (!file || !cfg) return;
    setUploading(`${itemId}:image`);
    setError("");
    try {
      const uploaded = await uploadFile(file, "image");
      updateItem(itemId, { mediaType: "image", imagePath: uploaded.path, imageUrl: uploaded.url });
      setSelectedId(itemId);
      emitNotice("开屏图片已上传并转为 WebP，点击保存配置后生效。");
    } catch (e) {
      setError(userMessage(e, "图片上传失败"));
    } finally {
      setUploading(null);
    }
  };

  const handleUploadVideo = async (item: SplashItem, file: File | null) => {
    if (!file || !cfg) return;
    setUploading(`${item.id}:video`);
    setError("");
    try {
      const [videoRes, frameBlob] = await Promise.all([
        uploadFile(file, "video"),
        extractVideoFirstFrame(file),
      ]);
      let posterPath = item.posterPath;
      let posterUrl = item.posterUrl;
      if (frameBlob) {
        try {
          const posterRes = await uploadFile(frameBlob, "poster", "splash-poster.jpg");
          posterPath = posterRes.path;
          posterUrl = posterRes.url;
        } catch {
          // ignore poster auto-extract failure
        }
      }
      updateItem(item.id, {
        mediaType: "video",
        videoPath: videoRes.path,
        videoUrl: videoRes.url,
        posterPath,
        posterUrl,
      });
      setSelectedId(item.id);
      emitNotice(frameBlob ? "开屏视频与首帧防黑屏封面已上传，点击保存后生效。" : "开屏视频已上传，建议补充首帧封面以消除解码黑屏。");
    } catch (e) {
      setError(userMessage(e, "视频上传失败"));
    } finally {
      setUploading(null);
    }
  };

  const handleUploadPoster = async (itemId: string, file: File | null) => {
    if (!file || !cfg) return;
    setUploading(`${itemId}:poster`);
    setError("");
    try {
      const uploaded = await uploadFile(file, "poster");
      updateItem(itemId, { posterPath: uploaded.path, posterUrl: uploaded.url });
      emitNotice("首帧封面图已更新，点击保存配置后生效。");
    } catch (e) {
      setError(userMessage(e, "首帧封面上传失败"));
    } finally {
      setUploading(null);
    }
  };

  const save = async () => {
    if (!cfg || saving) return;
    setSaving(true);
    setError("");
    setNotice("");
    try {
      const payloadItems = cfg.items.map((item) => ({
        id: item.id,
        enabled: item.enabled,
        title: item.title?.trim() || null,
        mediaType: item.mediaType,
        imagePath: item.imagePath,
        videoPath: item.videoPath,
        posterPath: item.posterPath,
        durationMs: Math.max(1000, Math.min(8000, Math.round(Number(item.durationMs) || 2500))),
        videoPlayUntilEnd: item.videoPlayUntilEnd,
        videoMutedDefault: item.videoMutedDefault,
        videoWifiOnly: item.videoWifiOnly,
        skipEnabled: item.skipEnabled,
        targetUrl: item.targetUrl?.trim() || null,
        startsAt: item.startsAt,
        endsAt: item.endsAt,
        weight: Math.max(1, Math.min(1000, Math.round(Number(item.weight) || 100))),
        targeting: item.targeting,
      }));
      const raw = (await cloudRequest(
        "/api/v1/admin/app-splash",
        {
          enabled: cfg.enabled,
          rotationMode: cfg.rotationMode,
          items: payloadItems,
          frequency: cfg.frequency,
          intervalHours: cfg.intervalHours,
        },
        "PATCH",
      )) as SplashConfig;
      const saved = normalizeClientConfig(raw);
      setCfg(saved);
      if (saved.items.length > 0 && (!selectedId || !saved.items.some((i) => i.id === selectedId))) {
        setSelectedId(saved.items[0].id);
      }
      emitNotice(`APP 开屏配置已保存（v${saved.version}，共 ${saved.items.length} 条素材），客户端下次打开自动生效。`);
    } catch (e) {
      setError(userMessage(e, "开屏配置保存失败"));
    } finally {
      setSaving(false);
    }
  };

  if (loading || !cfg) {
    return <p className="moderation-empty" style={{ marginTop: 16 }}>正在加载 APP 开屏配置…</p>;
  }

  const enabledCount = cfg.items.filter((i) => i.enabled && (i.mediaType === "video" ? i.videoUrl || i.videoPath : i.imageUrl || i.imagePath)).length;
  const previewIndex = Math.max(0, cfg.items.findIndex((i) => i.id === selectedId));
  const previewItem = cfg.items[previewIndex] || null;
  const activeMediaUrl = previewItem ? (previewItem.mediaType === "video" ? previewItem.videoUrl : previewItem.imageUrl) : null;

  return (
    <div className="ab-splash-grid">
      <div className="ab-card ab-splash-main">
        <div className="ab-splash-head">
          <div className="ab-splash-head__title">
            <h2>APP 自定义开屏管理（多素材轮播）</h2>
            <p className="ab-label">
              版本 v{cfg.version} · 已就绪 {enabledCount}/{cfg.items.length} 条 · 下次冷启动秒开生效
            </p>
          </div>
          <div className="ab-splash-head__actions">
            <span className={`ab-chip ${cfg.enabled ? "ok" : ""}`}>{cfg.enabled ? "已开启" : "已关闭"}</span>
            <button type="button" className="soft-button" onClick={() => void load()} disabled={loading} aria-label="刷新开屏配置">
              <RefreshCw size={14} />
            </button>
          </div>
        </div>

        <div className="ab-splash-toggle-row" onClick={() => setCfg({ ...cfg, enabled: !cfg.enabled })}>
          <div className="ab-switch-text">
            <strong>启用自定义开屏页</strong>
            <small>关闭时用户冷启动直接进入主页</small>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={cfg.enabled}
            className={`ab-switch${cfg.enabled ? " is-on" : ""}`}
            onClick={(e) => {
              e.stopPropagation();
              setCfg({ ...cfg, enabled: !cfg.enabled });
            }}
          >
            <i />
          </button>
        </div>

        <div className="ab-splash-block">
          <span className="ab-label">轮播策略</span>
          <div className="ab-segment ab-splash-seg ab-splash-seg-3" role="radiogroup" aria-label="开屏轮播策略">
            {ROTATION_LABELS.map((mode) => (
              <button
                key={mode.key}
                type="button"
                role="radio"
                aria-checked={cfg.rotationMode === mode.key}
                className={cfg.rotationMode === mode.key ? "active" : ""}
                title={mode.desc}
                onClick={() => setCfg({ ...cfg, rotationMode: mode.key })}
              >
                {mode.label}
              </button>
            ))}
          </div>
        </div>

        <div className="ab-splash-fields">
          <label className="ab-splash-field">
            <span>展示频控</span>
            <select
              value={cfg.frequency}
              onChange={(e) => setCfg({ ...cfg, frequency: e.target.value as SplashConfig["frequency"] })}
              className="ab-input"
            >
              <option value="every_cold_start">每次冷启动展示</option>
              <option value="daily">每日首次启动展示</option>
              <option value="interval_hours">按小时数间隔展示</option>
            </select>
          </label>
          {cfg.frequency === "interval_hours" ? (
            <label className="ab-splash-field">
              <span>间隔小时数（1–168）</span>
              <input
                type="number"
                min={1}
                max={168}
                value={cfg.intervalHours}
                onChange={(e) => setCfg({ ...cfg, intervalHours: Number(e.target.value) || 6 })}
                className="ab-input"
              />
            </label>
          ) : null}
        </div>

        <div className="ab-splash-block">
          <div className="ab-splash-subcard__head">
            <span className="ab-subcard-heading ab-label">
              开屏素材列表（{cfg.items.length}/{MAX_ITEMS}）
            </span>
            <button
              type="button"
              className="soft-button ab-splash-upload-btn"
              disabled={cfg.items.length >= MAX_ITEMS}
              onClick={addItem}
            >
              <Plus size={14} /> 新增一条
            </button>
          </div>

          {cfg.items.length === 0 ? (
            <div className="ab-splash-subcard" style={{ textAlign: "center", color: "var(--ab-ink-2)", fontSize: 13 }}>
              暂无开屏素材，点击右上角「新增一条」添加图片或视频。
            </div>
          ) : (
            <div className="ab-splash-items">
              {cfg.items.map((item, idx) => {
                const isExpanded = expandedId === item.id;
                const isSelected = previewItem?.id === item.id;
                const thumbUrl = item.mediaType === "video" ? (item.posterUrl || null) : item.imageUrl;
                const hasMedia = Boolean(item.mediaType === "video" ? (item.videoPath || item.videoUrl) : (item.imagePath || item.imageUrl));
                const platforms = item.targeting?.platforms || [];

                return (
                  <div
                    key={item.id}
                    className={`ab-splash-item${isSelected ? " is-selected" : ""}${!item.enabled ? " is-disabled" : ""}`}
                  >
                    <div
                      className="ab-splash-item__head"
                      onClick={() => {
                        setSelectedId(item.id);
                        setExpandedId(isExpanded ? null : item.id);
                      }}
                    >
                      <div className="ab-splash-item__thumb">
                        {thumbUrl ? (
                          <img src={thumbUrl} alt="" />
                        ) : item.mediaType === "video" ? (
                          <Film size={16} />
                        ) : (
                          <ImageIcon size={16} />
                        )}
                      </div>
                      <div className="ab-splash-item__meta">
                        <strong>
                          #{idx + 1} {item.title || (item.mediaType === "video" ? "视频开屏" : "图片开屏")}
                        </strong>
                        <small>
                          {item.mediaType === "video" ? "MP4" : "图片"} · {item.durationMs}ms · 权重 {item.weight}
                          {platforms.length > 0 ? ` · ${platforms.join("/")}` : " · 全端"}
                          {!hasMedia ? " · 待上传" : ""}
                        </small>
                      </div>
                      <div className="ab-splash-item__actions" onClick={(e) => e.stopPropagation()}>
                        <button
                          type="button"
                          role="switch"
                          aria-checked={item.enabled}
                          aria-label={item.enabled ? "停用此条" : "启用此条"}
                          className={`ab-switch${item.enabled ? " is-on" : ""}`}
                          onClick={() => updateItem(item.id, { enabled: !item.enabled })}
                        >
                          <i />
                        </button>
                        <button
                          type="button"
                          className="soft-button ab-splash-icon-btn"
                          aria-label="上移"
                          disabled={idx === 0}
                          onClick={() => moveItem(idx, -1)}
                        >
                          <ArrowUp size={13} />
                        </button>
                        <button
                          type="button"
                          className="soft-button ab-splash-icon-btn"
                          aria-label="下移"
                          disabled={idx === cfg.items.length - 1}
                          onClick={() => moveItem(idx, 1)}
                        >
                          <ArrowDown size={13} />
                        </button>
                        <button
                          type="button"
                          className="soft-button ab-splash-icon-btn"
                          aria-label="删除此条"
                          onClick={() => removeItem(item.id)}
                        >
                          <Trash2 size={13} />
                        </button>
                        <button
                          type="button"
                          className="soft-button ab-splash-icon-btn"
                          aria-label={isExpanded ? "收起配置" : "展开配置"}
                          onClick={() => {
                            setSelectedId(item.id);
                            setExpandedId(isExpanded ? null : item.id);
                          }}
                        >
                          {isExpanded ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
                        </button>
                      </div>
                    </div>

                    {isExpanded ? (
                      <div className="ab-splash-item__body">
                        <div className="ab-segment ab-splash-seg" role="radiogroup" aria-label="素材类型">
                          <button
                            type="button"
                            role="radio"
                            aria-checked={item.mediaType === "image"}
                            className={item.mediaType === "image" ? "active" : ""}
                            onClick={() => updateItem(item.id, { mediaType: "image" })}
                          >
                            <ImageIcon size={14} /> 图片开屏
                          </button>
                          <button
                            type="button"
                            role="radio"
                            aria-checked={item.mediaType === "video"}
                            className={item.mediaType === "video" ? "active" : ""}
                            onClick={() => updateItem(item.id, { mediaType: "video" })}
                          >
                            <Film size={14} /> 视频开屏
                          </button>
                        </div>

                        {item.mediaType === "image" ? (
                          <div className="ab-splash-subcard">
                            <div className="ab-splash-subcard__head">
                              <span className="ab-splash-subcard__title">开屏竖图（9:16 / 9:19.5，自动转 WebP）</span>
                              <div className="ab-splash-subcard__btns">
                                <label className="soft-button ab-splash-upload-btn">
                                  <Upload size={14} />
                                  {uploading === `${item.id}:image` ? "上传中…" : item.imageUrl ? "更换图片" : "上传图片"}
                                  <input
                                    type="file"
                                    accept="image/jpeg,image/png,image/webp"
                                    style={{ display: "none" }}
                                    disabled={Boolean(uploading)}
                                    onChange={(e) => { void handleUploadImage(item.id, e.target.files?.[0] || null); e.target.value = ""; }}
                                  />
                                </label>
                                {item.imagePath ? (
                                  <button
                                    type="button"
                                    className="soft-button"
                                    aria-label="删除开屏图片"
                                    onClick={() => updateItem(item.id, { imagePath: null, imageUrl: null })}
                                  >
                                    <Trash2 size={14} />
                                  </button>
                                ) : null}
                              </div>
                            </div>
                            <span className="ab-label ab-splash-path">
                              {item.imagePath ? `已绑定：${item.imagePath}` : "尚未上传图片"}
                            </span>
                          </div>
                        ) : (
                          <div className="ab-splash-subcard">
                            <div className="ab-splash-subcard__head">
                              <span className="ab-splash-subcard__title">开屏短视频（MP4 H.264，≤ 12MB）</span>
                              <div className="ab-splash-subcard__btns">
                                <label className="soft-button ab-splash-upload-btn">
                                  <Upload size={14} />
                                  {uploading === `${item.id}:video` ? "上传中…" : item.videoUrl ? "更换视频" : "上传 MP4"}
                                  <input
                                    type="file"
                                    accept="video/mp4"
                                    style={{ display: "none" }}
                                    disabled={Boolean(uploading)}
                                    onChange={(e) => { void handleUploadVideo(item, e.target.files?.[0] || null); e.target.value = ""; }}
                                  />
                                </label>
                                <label className="soft-button ab-splash-upload-btn">
                                  <ImageIcon size={14} />
                                  {uploading === `${item.id}:poster` ? "上传中…" : "替换首帧图"}
                                  <input
                                    type="file"
                                    accept="image/jpeg,image/png,image/webp"
                                    style={{ display: "none" }}
                                    disabled={Boolean(uploading)}
                                    onChange={(e) => { void handleUploadPoster(item.id, e.target.files?.[0] || null); e.target.value = ""; }}
                                  />
                                </label>
                                {item.videoPath ? (
                                  <button
                                    type="button"
                                    className="soft-button"
                                    aria-label="删除开屏视频"
                                    onClick={() => updateItem(item.id, { videoPath: null, videoUrl: null, posterPath: null, posterUrl: null })}
                                  >
                                    <Trash2 size={14} />
                                  </button>
                                ) : null}
                              </div>
                            </div>
                            <span className="ab-label ab-splash-path">
                              视频：{item.videoPath || "未上传"} · 首帧封面：{item.posterPath ? "已就绪" : "未生成"}
                            </span>
                            <div className="ab-splash-video-toggles">
                              <div className="ab-splash-toggle-row is-compact" onClick={() => updateItem(item.id, { videoPlayUntilEnd: !item.videoPlayUntilEnd })}>
                                <span className="ab-splash-toggle-label">播完自动进入主页</span>
                                <button
                                  type="button"
                                  role="switch"
                                  aria-checked={item.videoPlayUntilEnd}
                                  className={`ab-switch${item.videoPlayUntilEnd ? " is-on" : ""}`}
                                  onClick={(e) => { e.stopPropagation(); updateItem(item.id, { videoPlayUntilEnd: !item.videoPlayUntilEnd }); }}
                                >
                                  <i />
                                </button>
                              </div>
                              <div className="ab-splash-toggle-row is-compact" onClick={() => updateItem(item.id, { videoMutedDefault: !item.videoMutedDefault })}>
                                <span className="ab-splash-toggle-label">默认静音且不打断音乐</span>
                                <button
                                  type="button"
                                  role="switch"
                                  aria-checked={item.videoMutedDefault}
                                  className={`ab-switch${item.videoMutedDefault ? " is-on" : ""}`}
                                  onClick={(e) => { e.stopPropagation(); updateItem(item.id, { videoMutedDefault: !item.videoMutedDefault }); }}
                                >
                                  <i />
                                </button>
                              </div>
                              <div className="ab-splash-toggle-row is-compact" onClick={() => updateItem(item.id, { videoWifiOnly: !item.videoWifiOnly })}>
                                <span className="ab-splash-toggle-label">仅 Wi-Fi 后台静默预下载</span>
                                <button
                                  type="button"
                                  role="switch"
                                  aria-checked={item.videoWifiOnly}
                                  className={`ab-switch${item.videoWifiOnly ? " is-on" : ""}`}
                                  onClick={(e) => { e.stopPropagation(); updateItem(item.id, { videoWifiOnly: !item.videoWifiOnly }); }}
                                >
                                  <i />
                                </button>
                              </div>
                            </div>
                          </div>
                        )}

                        <div className="ab-splash-fields">
                          <label className="ab-splash-field">
                            <span>标题备注（选填，便于后台识别）</span>
                            <input
                              value={item.title || ""}
                              maxLength={60}
                              onChange={(e) => updateItem(item.id, { title: e.target.value || null })}
                              placeholder="例如：春节主题海报 / 新品视频"
                              className="ab-input"
                            />
                          </label>
                          <label className="ab-splash-field">
                            <span>跳转链接（选填，/开头或 HTTPS）</span>
                            <input
                              value={item.targetUrl || ""}
                              onChange={(e) => updateItem(item.id, { targetUrl: e.target.value })}
                              placeholder="留空则点击不跳转"
                              className="ab-input"
                            />
                          </label>
                          <label className="ab-splash-field">
                            <span>最长展示时长（毫秒，1000–8000）</span>
                            <input
                              type="number"
                              min={1000}
                              max={8000}
                              step={250}
                              value={item.durationMs}
                              onChange={(e) => updateItem(item.id, { durationMs: Number(e.target.value) || 2500 })}
                              className="ab-input"
                            />
                          </label>
                          <label className="ab-splash-field">
                            <span>轮播权重（1–1000，权重模式生效）</span>
                            <input
                              type="number"
                              min={1}
                              max={1000}
                              value={item.weight}
                              onChange={(e) => updateItem(item.id, { weight: Number(e.target.value) || 100 })}
                              className="ab-input"
                            />
                          </label>
                          <label className="ab-splash-field">
                            <span>定时上线（选填）</span>
                            <input
                              type="datetime-local"
                              value={toLocalInput(item.startsAt)}
                              onChange={(e) => updateItem(item.id, { startsAt: fromLocalInput(e.target.value) })}
                              className="ab-input"
                            />
                          </label>
                          <label className="ab-splash-field">
                            <span>定时下线（选填）</span>
                            <input
                              type="datetime-local"
                              value={toLocalInput(item.endsAt)}
                              onChange={(e) => updateItem(item.id, { endsAt: fromLocalInput(e.target.value) })}
                              className="ab-input"
                            />
                          </label>
                        </div>

                        <div className="ab-splash-targeting">
                          <span className="ab-label">投放端（不勾选则全端展示）</span>
                          <div className="ab-splash-platform-pills">
                            <button
                              type="button"
                              className={`soft-button${platforms.includes("native") ? " is-active-pill" : ""}`}
                              onClick={() => togglePlatform(item, "native")}
                            >
                              原生版 native
                            </button>
                            <button
                              type="button"
                              className={`soft-button${platforms.includes("lite") ? " is-active-pill" : ""}`}
                              onClick={() => togglePlatform(item, "lite")}
                            >
                              轻量版 lite
                            </button>
                          </div>
                        </div>

                        <div className="ab-splash-toggle-row is-compact" onClick={() => updateItem(item.id, { skipEnabled: !item.skipEnabled })}>
                          <span className="ab-splash-toggle-label">右上角显示「跳过」倒计时胶囊</span>
                          <button
                            type="button"
                            role="switch"
                            aria-checked={item.skipEnabled}
                            className={`ab-switch${item.skipEnabled ? " is-on" : ""}`}
                            onClick={(e) => { e.stopPropagation(); updateItem(item.id, { skipEnabled: !item.skipEnabled }); }}
                          >
                            <i />
                          </button>
                        </div>
                      </div>
                    ) : null}
                  </div>
                );
              })}
            </div>
          )}
        </div>

        <button type="button" className="primary-button full" disabled={saving || Boolean(uploading)} onClick={() => void save()}>
          <Save size={15} /> {saving ? "正在保存…" : "保存开屏配置"}
        </button>
      </div>

      <div className="ab-card ab-splash-preview">
        <div className="ab-splash-preview__head">
          <span className="ab-splash-preview__title">
            <Smartphone size={14} /> 9:19.5 手机实景预览
          </span>
          <div className="ab-splash-safe-toggle" onClick={() => setShowSafeZone((v) => !v)}>
            <button
              type="button"
              role="switch"
              aria-checked={showSafeZone}
              className={`ab-switch${showSafeZone ? " is-on" : ""}`}
              onClick={(e) => {
                e.stopPropagation();
                setShowSafeZone((v) => !v);
              }}
            >
              <i />
            </button>
            <span>安全区</span>
          </div>
        </div>

        {cfg.items.length > 1 ? (
          <div className="ab-splash-preview-nav">
            <button
              type="button"
              className="soft-button ab-splash-icon-btn"
              aria-label="上一条预览"
              onClick={() => setSelectedId(cfg.items[(previewIndex - 1 + cfg.items.length) % cfg.items.length].id)}
            >
              <ChevronLeft size={14} />
            </button>
            <span className="ab-label">
              {previewIndex + 1} / {cfg.items.length} · {previewItem?.title || (previewItem?.mediaType === "video" ? "视频" : "图片")}
            </span>
            <button
              type="button"
              className="soft-button ab-splash-icon-btn"
              aria-label="下一条预览"
              onClick={() => setSelectedId(cfg.items[(previewIndex + 1) % cfg.items.length].id)}
            >
              <ChevronRight size={14} />
            </button>
          </div>
        ) : null}

        <div className="ab-splash-phone">
          {previewItem && activeMediaUrl ? (
            previewItem.mediaType === "video" ? (
              <video
                key={activeMediaUrl}
                src={activeMediaUrl}
                poster={previewItem.posterUrl || undefined}
                muted
                loop
                autoPlay
                playsInline
                style={{ width: "100%", height: "100%", objectFit: "cover", display: "block" }}
              />
            ) : (
              <img
                src={activeMediaUrl}
                alt="开屏预览"
                style={{ width: "100%", height: "100%", objectFit: "cover", display: "block" }}
              />
            )
          ) : (
            <div style={{ width: "100%", height: "100%", display: "flex", alignItems: "center", justifyContent: "center", color: "rgba(255,255,255,0.45)", fontSize: 12, padding: 16, textAlign: "center" }}>
              {previewItem ? `上传${previewItem.mediaType === "video" ? "开屏视频" : "开屏图片"}后即可预览` : "新增开屏素材后即可预览全屏裁剪效果"}
            </div>
          )}

          {previewItem?.skipEnabled ? (
            <div
              style={{
                position: "absolute",
                top: 26,
                right: 12,
                padding: "4px 10px",
                borderRadius: 999,
                background: "rgba(0,0,0,0.48)",
                color: "#fff",
                fontSize: 11,
                backdropFilter: "blur(8px)",
                border: "1px solid rgba(255,255,255,0.18)",
              }}
            >
              跳过 {Math.max(1, Math.ceil(previewItem.durationMs / 1000))}s
            </div>
          ) : null}

          {showSafeZone ? (
            <>
              <div
                style={{
                  position: "absolute",
                  top: 0,
                  left: 0,
                  right: 0,
                  height: "10%",
                  borderBottom: "1px dashed rgba(250,204,21,0.75)",
                  background: "rgba(250,204,21,0.10)",
                  pointerEvents: "none",
                }}
              />
              <div
                style={{
                  position: "absolute",
                  bottom: 0,
                  left: 0,
                  right: 0,
                  height: "15%",
                  borderTop: "1px dashed rgba(250,204,21,0.75)",
                  background: "rgba(250,204,21,0.10)",
                  pointerEvents: "none",
                }}
              />
            </>
          ) : null}
        </div>
      </div>
    </div>
  );
}
