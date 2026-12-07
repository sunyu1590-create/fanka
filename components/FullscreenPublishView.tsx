"use client";

import { useEffect } from "react";
import { Check, Clock3, RefreshCw, X } from "lucide-react";
import {
  PUBLISH_STATUS_LABEL,
  type PublishTask,
  type PublishTaskStatus,
} from "@/lib/publish-task-manager";
import { subscribeNativeEvent } from "@/lib/native-bridge";

const STAGES = ["内容检查", "资源处理", "作品提交"] as const;

function stageIndex(status: PublishTaskStatus) {
  if (["draft_snapshot_saved", "task_created"].includes(status)) return 0;
  if (["waiting_for_media", "uploading_media", "verifying_media"].includes(status)) return 1;
  return 2;
}

function measuredPercent(task: PublishTask): number | null {
  if (task.status !== "uploading_media" && task.status !== "waiting_for_media") return null;
  if (task.media.totalBytes > 0) {
    return Math.min(99, Math.max(0, Math.round((task.media.sentBytes / task.media.totalBytes) * 100)));
  }
  if (task.media.total > 0) {
    return Math.min(99, Math.max(0, Math.round((task.media.ready / task.media.total) * 100)));
  }
  return null;
}

function formatBytes(bytes: number) {
  if (bytes >= 1024 * 1024) return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
  if (bytes >= 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${Math.max(0, bytes)} B`;
}

function isSettled(task: PublishTask) {
  return ["published", "waiting_for_human_review", "failed", "rejected", "cancelled"].includes(task.status);
}

export default function FullscreenPublishView({
  task,
  isNativeApp,
  onReturnToEdit,
  onRetry,
  onViewPost,
  onClose,
}: {
  task: PublishTask;
  isNativeApp: boolean;
  onReturnToEdit: (task: PublishTask) => void;
  onRetry: (task: PublishTask) => void;
  onViewPost: (task: PublishTask) => void;
  onClose: () => void;
}) {
  const settled = isSettled(task);
  const success = task.status === "published";
  const pendingReview = task.status === "waiting_for_human_review";
  const rejected = task.status === "rejected";
  const failed = task.status === "failed" || task.status === "cancelled";
  const index = stageIndex(task.status);
  const percent = measuredPercent(task);
  const completedSegments = percent === null
    ? index * 8
    : Math.min(23, index * 8 + Math.floor((percent / 100) * 8));

  // Publishing stays in the foreground. A system back event is consumed while the
  // server task is active; it never offers a misleading “continue in background” action.
  useEffect(() => {
    if (!isNativeApp || settled) return;
    return subscribeNativeEvent("system.back", () => true);
  }, [isNativeApp, settled]);

  if (settled) {
    const title = success ? "作品发布成功"
      : pendingReview ? "已提交审核"
        : rejected ? "审核未通过"
          : task.status === "cancelled" ? "发布已取消" : "发布未完成";
    const description = success ? "作品已由服务端确认公开发布。"
      : pendingReview ? "作品已进入人工审核队列，审核结果将通过通知告知。"
        : task.error || (rejected ? "请查看审核意见，修改后重新提交。" : "草稿与已上传资源已保留，可以安全重试。");
    return (
      <div className={`fp-overlay is-result${failed || rejected ? " is-error" : ""}`} role="dialog" aria-modal="true" aria-label="发布结果">
        <header className="fp-header fp-result-header"><span className="fp-brand">HEIKA · 发布结果</span></header>
        <main className="fp-result">
          <div className={`fp-result-icon${success ? " is-success" : pendingReview ? " is-pending" : failed || rejected ? " is-error" : ""}`} aria-hidden="true">
            {success ? <Check size={28} /> : pendingReview ? <Clock3 size={27} /> : <X size={27} />}
          </div>
          <p className="fp-result-kicker">{PUBLISH_STATUS_LABEL[task.status]}</p>
          <h1>{title}</h1>
          <p className="fp-result-description">{description}</p>
          <div className="fp-result-actions">
            <button type="button" className="primary-button" onClick={onClose}>完成</button>
            {success && <button type="button" className="soft-button" onClick={() => onViewPost(task)}>查看我的作品</button>}
            {failed && <button type="button" className="soft-button" onClick={() => onRetry(task)}><RefreshCw size={14} /> 重试发布</button>}
            {(failed || rejected) && <button type="button" className="text-button" onClick={() => onReturnToEdit(task)}>返回编辑</button>}
          </div>
        </main>
      </div>
    );
  }

  const detail = task.status === "uploading_media" && task.media.total > 0
    ? task.media.totalBytes > 0
      ? `${formatBytes(task.media.sentBytes)} / ${formatBytes(task.media.totalBytes)}${task.speedBps > 0 ? ` · ${formatBytes(task.speedBps)}/s` : ""}`
      : `已处理 ${task.media.ready} / ${task.media.total} 项资源`
    : task.steps[task.steps.length - 1]?.label || "正在处理当前阶段";

  return (
    <div className="fp-overlay" role="dialog" aria-modal="true" aria-label="发布进度">
      <header className="fp-header fp-progress-header">
        <span className="fp-brand">HEIKA · 发布任务</span>
        <span className="fp-live-state">前台处理中</span>
      </header>
      <main className="fp-progress-main">
        <div className="fp-progress-content">
          <p className="fp-progress-eyebrow">{task.snapshot?.channel === "ai" ? "AI 空间" : "社区作品"}</p>
          <h1 className="fp-progress-title">{task.title || "未命名作品"}</h1>
          <p className="fp-progress-current">{STAGES[index]}</p>
          <div className={`fp-segment-track${percent === null ? " is-indeterminate" : ""}`} role="progressbar" aria-label={STAGES[index]} aria-valuemin={percent === null ? undefined : 0} aria-valuemax={percent === null ? undefined : 100} aria-valuenow={percent ?? undefined}>
            {Array.from({ length: 24 }, (_, segment) => (
              <i key={segment} className={segment < completedSegments ? "is-complete" : segment === completedSegments && percent === null ? "is-current" : ""} />
            ))}
          </div>
          <div className="fp-progress-reading">
            <strong>{percent === null ? `${String(index + 1).padStart(2, "0")} / 03` : `${percent}%`}</strong>
            <span>{detail}</span>
          </div>
          <ol className="fp-stage-list" aria-label="发布阶段">
            {STAGES.map((label, stage) => (
              <li key={label} className={stage < index ? "is-done" : stage === index ? "is-active" : ""}>
                <i aria-hidden="true">{stage < index ? <Check size={12} /> : String(stage + 1).padStart(2, "0")}</i>
                <span>{label}</span>
              </li>
            ))}
          </ol>
          <p className="fp-progress-note">请保持页面打开，等待服务端确认；系统意外中断后会保留草稿并在下次进入时核对结果。</p>
        </div>
      </main>
    </div>
  );
}
