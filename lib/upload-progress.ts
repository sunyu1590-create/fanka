/** 私聊上传进度：进度条百分比、瞬时速度与预计剩余时间（网页端与 APP 端口径一致）。 */

export type UploadProgressSnapshot = {
  /** 已上传字节 */
  loaded: number;
  /** 总字节 */
  total: number;
  /** 进度百分比 0-100 */
  percent: number;
  /** 瞬时速度（字节/秒） */
  speed: number;
  /** 预计剩余秒数 */
  eta: number;
};

export function formatUploadBytes(bytes: number): string {
  const value = Number(bytes) || 0;
  if (value <= 0) return "0 B";
  if (value < 1024) return `${value} B`;
  if (value < 1024 * 1024) return `${(value / 1024).toFixed(1)} KB`;
  return `${(value / 1024 / 1024).toFixed(1)} MB`;
}

export function formatUploadSpeed(bytesPerSecond: number): string {
  const value = Number(bytesPerSecond) || 0;
  if (!Number.isFinite(value) || value <= 0) return "计算中";
  if (value < 1024) return `${Math.round(value)} B/s`;
  if (value < 1024 * 1024) return `${(value / 1024).toFixed(0)} KB/s`;
  return `${(value / 1024 / 1024).toFixed(1)} MB/s`;
}

export function formatUploadEta(seconds: number): string {
  const value = Number(seconds) || 0;
  if (!Number.isFinite(value) || value <= 0) return "即将完成";
  if (value < 1) return "即将完成";
  if (value < 60) return `剩余 ${Math.ceil(value)} 秒`;
  const minutes = Math.floor(value / 60);
  const rest = Math.ceil(value % 60);
  return `剩余 ${minutes} 分 ${rest} 秒`;
}

/**
 * 上传速度采样器：用最近数秒窗口的平均速度，避免瞬时抖动导致速度与剩余时间来回跳。
 */
export class UploadSpeedMeter {
  private samples: Array<{ t: number; loaded: number }> = [];

  constructor(private readonly windowMs = 3000) {}

  update(loaded: number, total: number, now = Date.now()): UploadProgressSnapshot {
    const safeLoaded = Math.max(0, Number(loaded) || 0);
    const safeTotal = Math.max(0, Number(total) || 0);
    this.samples.push({ t: now, loaded: safeLoaded });
    while (this.samples.length > 2 && now - this.samples[0].t > this.windowMs) this.samples.shift();
    const first = this.samples[0];
    const last = this.samples[this.samples.length - 1];
    const seconds = Math.max(0.001, (last.t - first.t) / 1000);
    const speed = Math.max(0, (last.loaded - first.loaded) / seconds);
    const remain = Math.max(0, safeTotal - safeLoaded);
    const eta = speed > 512 ? remain / speed : 0;
    const percent = safeTotal > 0 ? Math.min(100, Math.max(0, Math.round((safeLoaded / safeTotal) * 100))) : 0;
    return { loaded: safeLoaded, total: safeTotal, percent, speed, eta };
  }

  reset() {
    this.samples = [];
  }
}
