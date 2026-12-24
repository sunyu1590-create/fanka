"use client";

import { useCallback, useEffect, useState } from "react";
import { Film, Image as ImageIcon, RefreshCw, Save, Smartphone, Trash2, Upload } from "lucide-react";
import { cloudFetch, cloudRequest } from "@/lib/cloud";
import { userMessage } from "@/lib/user-message";
import { useAdminToastSync } from "./AdminUIKit";

type SplashConfig = {
  enabled: boolean;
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

const toLocalInput = (iso: string | null) => {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
};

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
  const [startsInput, setStartsInput] = useState("");
  const [endsInput, setEndsInput] = useState("");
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
      const data = (await cloudRequest("/api/v1/admin/app-splash")) as SplashConfig;
      setCfg(data);
      setStartsInput(toLocalInput(data.startsAt));
      setEndsInput(toLocalInput(data.endsAt));
    } catch (e) {
      setError(userMessage(e, "开屏配置读取失败"));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const uploadFile = async (file: File | Blob, kind: "image" | "video" | "poster", filename?: string) => {
    const fd = new FormData();
    fd.append("kind", kind);
    fd.append("file", file, filename || (file instanceof File ? file.name : `${kind}.jpg`));
    const res = await cloudFetch("/api/v1/admin/app-splash/upload", { method: "POST", body: fd });
    const json = await res.json();
    if (!res.ok) throw new Error(json.error || "上传失败");
    return json.data as { path: string; url: string; width: number | null; height: number | null; size: number };
  };

  const handleUploadImage = async (file: File | null) => {
    if (!file || !cfg) return;
    setUploading("image");
    setError("");
    try {
      const uploaded = await uploadFile(file, "image");
      setCfg({ ...cfg, mediaType: "image", imagePath: uploaded.path, imageUrl: uploaded.url });
      emitNotice("开屏图片已上传并转为 WebP，点击保存配置后生效。");
    } catch (e) {
      setError(userMessage(e, "图片上传失败"));
    } finally {
      setUploading(null);
    }
  };

  const handleUploadVideo = async (file: File | null) => {
    if (!file || !cfg) return;
    setUploading("video");
    setError("");
    try {
      const [videoRes, frameBlob] = await Promise.all([
        uploadFile(file, "video"),
        extractVideoFirstFrame(file),
      ]);
      let posterPath = cfg.posterPath;
      let posterUrl = cfg.posterUrl;
      if (frameBlob) {
        try {
          const posterRes = await uploadFile(frameBlob, "poster", "splash-poster.jpg");
          posterPath = posterRes.path;
          posterUrl = posterRes.url;
        } catch {
          // ignore poster auto-extract failure
        }
      }
      setCfg({
        ...cfg,
        mediaType: "video",
        videoPath: videoRes.path,
        videoUrl: videoRes.url,
        posterPath,
        posterUrl,
      });
      emitNotice(frameBlob ? "开屏视频与首帧防黑屏封面已上传，点击保存后生效。" : "开屏视频已上传，建议补充首帧封面以消除解码黑屏。");
    } catch (e) {
      setError(userMessage(e, "视频上传失败"));
    } finally {
      setUploading(null);
    }
  };

  const handleUploadPoster = async (file: File | null) => {
    if (!file || !cfg) return;
    setUploading("poster");
    setError("");
    try {
      const uploaded = await uploadFile(file, "poster");
      setCfg({ ...cfg, posterPath: uploaded.path, posterUrl: uploaded.url });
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
      const saved = (await cloudRequest(
        "/api/v1/admin/app-splash",
        {
          enabled: cfg.enabled,
          mediaType: cfg.mediaType,
          imagePath: cfg.imagePath,
          videoPath: cfg.videoPath,
          posterPath: cfg.posterPath,
          durationMs: cfg.durationMs,
          videoPlayUntilEnd: cfg.videoPlayUntilEnd,
          videoMutedDefault: cfg.videoMutedDefault,
          videoWifiOnly: cfg.videoWifiOnly,
          skipEnabled: cfg.skipEnabled,
          frequency: cfg.frequency,
          intervalHours: cfg.intervalHours,
          startsAt: startsInput ? new Date(startsInput).toISOString() : null,
          endsAt: endsInput ? new Date(endsInput).toISOString() : null,
          targetUrl: cfg.targetUrl?.trim() || null,
        },
        "PATCH",
      )) as SplashConfig;
      setCfg(saved);
      setStartsInput(toLocalInput(saved.startsAt));
      setEndsInput(toLocalInput(saved.endsAt));
      emitNotice(`APP 开屏配置已保存（v${saved.version}），客户端下次打开将自动生效。`);
    } catch (e) {
      setError(userMessage(e, "开屏配置保存失败"));
    } finally {
      setSaving(false);
    }
  };

  if (loading || !cfg) {
    return <p className="moderation-empty" style={{ marginTop: 16 }}>正在加载 APP 开屏配置…</p>;
  }

  const activeMediaUrl = cfg.mediaType === "video" ? cfg.videoUrl : cfg.imageUrl;

  return (
    <div className="ab-splash-grid">
      <div className="ab-card ab-splash-main">
        <div className="ab-splash-head">
          <div className="ab-splash-head__title">
            <h2>APP 自定义开屏管理</h2>
            <p className="ab-label">
              版本 v{cfg.version} · 下次冷启动秒开生效，底层主页并行预加载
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
          <span className="ab-label">素材类型（二选一互斥）</span>
          <div className="ab-segment ab-splash-seg" role="radiogroup" aria-label="开屏素材类型">
            <button
              type="button"
              role="radio"
              aria-checked={cfg.mediaType === "image"}
              className={cfg.mediaType === "image" ? "active" : ""}
              onClick={() => setCfg({ ...cfg, mediaType: "image" })}
            >
              <ImageIcon size={14} /> 图片开屏
            </button>
            <button
              type="button"
              role="radio"
              aria-checked={cfg.mediaType === "video"}
              className={cfg.mediaType === "video" ? "active" : ""}
              onClick={() => setCfg({ ...cfg, mediaType: "video" })}
            >
              <Film size={14} /> 视频开屏
            </button>
          </div>
        </div>

        {cfg.mediaType === "image" ? (
          <div className="ab-splash-subcard">
            <div className="ab-splash-subcard__head">
              <span className="ab-splash-subcard__title">开屏竖图（推荐 9:16 或 9:19.5，自动转 WebP）</span>
              <div className="ab-splash-subcard__btns">
                <label className="soft-button ab-splash-upload-btn">
                  <Upload size={14} />
                  {uploading === "image" ? "上传中…" : cfg.imageUrl ? "更换图片" : "上传图片"}
                  <input
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    style={{ display: "none" }}
                    disabled={Boolean(uploading)}
                    onChange={(e) => { void handleUploadImage(e.target.files?.[0] || null); e.target.value = ""; }}
                  />
                </label>
                {cfg.imagePath ? (
                  <button
                    type="button"
                    className="soft-button"
                    aria-label="删除开屏图片"
                    onClick={() => setCfg({ ...cfg, imagePath: null, imageUrl: null })}
                  >
                    <Trash2 size={14} />
                  </button>
                ) : null}
              </div>
            </div>
            {cfg.imagePath ? <span className="ab-label ab-splash-path">已绑定：{cfg.imagePath}</span> : <span className="ab-label">尚未上传图片</span>}
          </div>
        ) : (
          <div className="ab-splash-subcard">
            <div className="ab-splash-subcard__head">
              <span className="ab-splash-subcard__title">开屏短视频（MP4 H.264，≤ 12MB，2–5 秒最佳）</span>
              <div className="ab-splash-subcard__btns">
                <label className="soft-button ab-splash-upload-btn">
                  <Upload size={14} />
                  {uploading === "video" ? "上传中…" : cfg.videoUrl ? "更换视频" : "上传 MP4"}
                  <input
                    type="file"
                    accept="video/mp4"
                    style={{ display: "none" }}
                    disabled={Boolean(uploading)}
                    onChange={(e) => { void handleUploadVideo(e.target.files?.[0] || null); e.target.value = ""; }}
                  />
                </label>
                <label className="soft-button ab-splash-upload-btn">
                  <ImageIcon size={14} />
                  {uploading === "poster" ? "上传中…" : "替换首帧图"}
                  <input
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    style={{ display: "none" }}
                    disabled={Boolean(uploading)}
                    onChange={(e) => { void handleUploadPoster(e.target.files?.[0] || null); e.target.value = ""; }}
                  />
                </label>
                {cfg.videoPath ? (
                  <button
                    type="button"
                    className="soft-button"
                    aria-label="删除开屏视频"
                    onClick={() => setCfg({ ...cfg, videoPath: null, videoUrl: null, posterPath: null, posterUrl: null })}
                  >
                    <Trash2 size={14} />
                  </button>
                ) : null}
              </div>
            </div>
            <span className="ab-label ab-splash-path">
              视频：{cfg.videoPath || "未上传"} · 首帧防黑屏封面：{cfg.posterPath ? "已就绪" : "未生成"}
            </span>
            <div className="ab-splash-video-toggles">
              <div className="ab-splash-toggle-row is-compact" onClick={() => setCfg({ ...cfg, videoPlayUntilEnd: !cfg.videoPlayUntilEnd })}>
                <span className="ab-splash-toggle-label">播完自动进入主页</span>
                <button
                  type="button"
                  role="switch"
                  aria-checked={cfg.videoPlayUntilEnd}
                  className={`ab-switch${cfg.videoPlayUntilEnd ? " is-on" : ""}`}
                  onClick={(e) => { e.stopPropagation(); setCfg({ ...cfg, videoPlayUntilEnd: !cfg.videoPlayUntilEnd }); }}
                >
                  <i />
                </button>
              </div>
              <div className="ab-splash-toggle-row is-compact" onClick={() => setCfg({ ...cfg, videoMutedDefault: !cfg.videoMutedDefault })}>
                <span className="ab-splash-toggle-label">默认静音且不打断音乐</span>
                <button
                  type="button"
                  role="switch"
                  aria-checked={cfg.videoMutedDefault}
                  className={`ab-switch${cfg.videoMutedDefault ? " is-on" : ""}`}
                  onClick={(e) => { e.stopPropagation(); setCfg({ ...cfg, videoMutedDefault: !cfg.videoMutedDefault }); }}
                >
                  <i />
                </button>
              </div>
              <div className="ab-splash-toggle-row is-compact" onClick={() => setCfg({ ...cfg, videoWifiOnly: !cfg.videoWifiOnly })}>
                <span className="ab-splash-toggle-label">仅 Wi-Fi 后台静默预下载</span>
                <button
                  type="button"
                  role="switch"
                  aria-checked={cfg.videoWifiOnly}
                  className={`ab-switch${cfg.videoWifiOnly ? " is-on" : ""}`}
                  onClick={(e) => { e.stopPropagation(); setCfg({ ...cfg, videoWifiOnly: !cfg.videoWifiOnly }); }}
                >
                  <i />
                </button>
              </div>
            </div>
          </div>
        )}

        <div className="ab-splash-fields">
          <label className="ab-splash-field">
            <span>最长展示时长（毫秒，1000–8000）</span>
            <input
              type="number"
              min={1000}
              max={8000}
              step={250}
              value={cfg.durationMs}
              onChange={(e) => setCfg({ ...cfg, durationMs: Number(e.target.value) || 2500 })}
              className="ab-input"
            />
          </label>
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
          <label className="ab-splash-field">
            <span>点击跳转目标（选填，支持 /p/编号、/apps/slug 或 HTTPS）</span>
            <input
              value={cfg.targetUrl || ""}
              onChange={(e) => setCfg({ ...cfg, targetUrl: e.target.value })}
              placeholder="留空则点击不跳转"
              className="ab-input"
            />
          </label>
          <label className="ab-splash-field">
            <span>定时上线（选填）</span>
            <input
              type="datetime-local"
              value={startsInput}
              onChange={(e) => setStartsInput(e.target.value)}
              className="ab-input"
            />
          </label>
          <label className="ab-splash-field">
            <span>定时下线（选填）</span>
            <input
              type="datetime-local"
              value={endsInput}
              onChange={(e) => setEndsInput(e.target.value)}
              className="ab-input"
            />
          </label>
        </div>

        <div className="ab-splash-toggle-row" onClick={() => setCfg({ ...cfg, skipEnabled: !cfg.skipEnabled })}>
          <div className="ab-switch-text">
            <strong>右上角显示「跳过」倒计时胶囊</strong>
            <small>允许用户在开屏期间手动跳过</small>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={cfg.skipEnabled}
            className={`ab-switch${cfg.skipEnabled ? " is-on" : ""}`}
            onClick={(e) => {
              e.stopPropagation();
              setCfg({ ...cfg, skipEnabled: !cfg.skipEnabled });
            }}
          >
            <i />
          </button>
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

        <div className="ab-splash-phone">
          {activeMediaUrl ? (
            cfg.mediaType === "video" ? (
              <video
                key={activeMediaUrl}
                src={activeMediaUrl}
                poster={cfg.posterUrl || undefined}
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
              上传{cfg.mediaType === "video" ? "开屏视频" : "开屏图片"}后即可预览全屏裁剪效果
            </div>
          )}

          {cfg.skipEnabled ? (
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
              跳过 {Math.max(1, Math.ceil(cfg.durationMs / 1000))}s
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
