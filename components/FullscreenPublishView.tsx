"use client";

import { useEffect, useMemo, useState } from "react";
import { ArrowLeft, Check, CheckCircle2, Clock, RefreshCw, XCircle } from "lucide-react";
import {
  PUBLISH_STATUS_LABEL,
  type PublishTask,
  type PublishTaskStatus,
} from "@/lib/publish-task-manager";
import { subscribeNativeEvent } from "@/lib/native-bridge";
import { confirmInApp } from "@/lib/in-app-dialog";

type StageStep = {
  id: string;
  label: string;
  matches: PublishTaskStatus[];
};

const ORDERED_STAGES: StageStep[] = [
  { id: "preflight", label: "作品预检", matches: ["draft_snapshot_saved", "task_created"] },
  { id: "upload", label: "图片和附件上传", matches: ["waiting_for_media", "uploading_media"] },
  { id: "parse", label: "正文及资源结构解析", matches: ["verifying_media"] },
  { id: "classify", label: "AI 分类", matches: ["ai_classifying"] },
  { id: "review", label: "内容安全审核", matches: ["ai_reviewing", "waiting_for_human_review"] },
  { id: "commit", label: "作品及关联资源提交", matches: ["submitting_content", "publishing"] },
  { id: "done", label: "任务完成", matches: ["published"] },
];

function stageIndexOf(status: PublishTaskStatus): number {
  const idx = ORDERED_STAGES.findIndex((s) => s.matches.includes(status));
  return idx >= 0 ? idx : 0;
}

function verifiablePercent(task: PublishTask): number | null {
  if (task.status === "published" || task.status === "waiting_for_human_review") return 100;
  if (task.status === "uploading_media" || task.status === "waiting_for_media") {
    if (task.media.totalBytes > 0) {
      return Math.min(99, Math.max(0, Math.round((task.media.sentBytes / task.media.totalBytes) * 100)));
    }
    if (task.media.total > 0) {
      return Math.min(99, Math.max(0, Math.round((task.media.ready / task.media.total) * 100)));
    }
  }
  return null;
}

export default function FullscreenPublishView({
  task,
  isNativeApp,
  backgroundAllowed,
  onContinueBackground,
  onCancelTask,
  onReturnToEdit,
  onRetry,
  onViewPost,
  onClose,
}: {
  task: PublishTask;
  isNativeApp: boolean;
  backgroundAllowed: boolean;
  onContinueBackground: () => void;
  onCancelTask: (taskKey: string) => void;
  onReturnToEdit: (task: PublishTask) => void;
  onRetry: (task: PublishTask) => void;
  onViewPost: (task: PublishTask) => void;
  onClose: () => void;
}) {
  const [cancelling, setCancelling] = useState(false);

  const isTerminal = ["published", "waiting_for_human_review", "failed", "rejected", "cancelled"].includes(task.status);
  const isSuccess = task.status === "published";
  const isPendingReview = task.status === "waiting_for_human_review";
  const isError = task.status === "failed" || task.status === "rejected";
  const canCancelLocally = ["draft_snapshot_saved", "task_created", "waiting_for_media", "uploading_media"].includes(task.status);

  const percent = useMemo(() => verifiablePercent(task), [task]);
  const activeStageIdx = useMemo(() => stageIndexOf(task.status), [task.status]);

  const handleBack = async () => {
    if (isTerminal) {
      onClose();
      return;
    }
    if (canCancelLocally) {
      const ok = await confirmInApp("作品尚未提交到服务端，取消后将保留您的编辑内容与本地草稿。", {
        title: "取消当前发布？",
        confirmLabel: "确认取消并返回",
        cancelLabel: "继续等待",
      });
      if (ok) {
        setCancelling(true);
        onCancelTask(task.taskKey);
      }
      return;
    }
    // 已经提交服务端：不得假装取消，提示实际状态。
    await confirmInApp(`当前处于「${PUBLISH_STATUS_LABEL[task.status]}」阶段，服务端会继续完成后续处理，无法在本地直接撤销。`, {
      title: "内容已提交服务端处理",
      confirmLabel: "留在此页查看",
      cancelLabel: "知道了",
    });
  };

  useEffect(() => {
    if (!isNativeApp) return;
    return subscribeNativeEvent("system.back", () => {
      void handleBack();
      return true;
    });
  });

  const radius = 62;
  const circumference = 2 * Math.PI * radius;
  const dashOffset = percent !== null ? circumference * (1 - percent / 100) : circumference * 0.25;

  const subtitle = (() => {
    if (isSuccess) return "您的作品已通过校验并公开发布。";
    if (isPendingReview) return "内容已安全提交至人工审核队列，审核完成后将通过通知告知您。";
    if (isError) return task.error || "发布未能完成，您的草稿与已上传资源已保留。";
    if (task.status === "cancelled") return "已取消本次发布，本地草稿已完整保留。";
    if (task.status === "uploading_media" && task.media.total > 0) {
      return `正在上传媒体资源（${task.media.ready}/${task.media.total}），请保持网络连接。`;
    }
    return task.steps[task.steps.length - 1]?.label || "正在处理当前阶段，请稍候…";
  })();

  return (
    <div className="fp-overlay" role="dialog" aria-modal="true" aria-label="发布进度">
      <header className="fp-header">
        <button type="button" className="fp-back-btn" onClick={() => void handleBack()} disabled={cancelling}>
          <ArrowLeft size={16} />
          <span>{isTerminal ? "返回" : canCancelLocally ? "取消" : "状态说明"}</span>
        </button>
        <span className="fp-brand">HEIKA · 发布任务</span>
        <span style={{ width: 56 }} aria-hidden="true" />
      </header>

      <main className="fp-main">
        <div className="fp-ring-wrap">
          <svg
            className={`fp-ring-svg${percent === null && !isTerminal ? " is-indeterminate" : ""}${isSuccess || isPendingReview ? " is-success" : ""}${isError ? " is-error" : ""}`}
            viewBox="0 0 148 148"
            aria-hidden="true"
          >
            <circle cx="74" cy="74" r={radius + 7} className="fp-ring-orbit" />
            <circle cx="74" cy="74" r={radius} className="fp-ring-track" />
            <circle
              cx="74"
              cy="74"
              r={radius}
              className="fp-ring-value"
              strokeDasharray={circumference}
              strokeDashoffset={dashOffset}
            />
          </svg>
          <div className={`fp-ring-center${isTerminal ? " is-terminal" : ""}`}>
            {isSuccess ? (
              <CheckCircle2 size={42} color="#2f9e66" />
            ) : isPendingReview ? (
              <Clock size={40} color="#2f9e66" />
            ) : isError ? (
              <XCircle size={42} color="#c44343" />
            ) : percent !== null ? (
              <span>{percent}%</span>
            ) : (
              <span style={{ fontSize: 15, fontWeight: 600 }}>
                {activeStageIdx + 1}/{ORDERED_STAGES.length}
              </span>
            )}
          </div>
        </div>

        <div className="fp-stage-head">
          <h2>{PUBLISH_STATUS_LABEL[task.status]}</h2>
          <p>{subtitle}</p>
        </div>

        {isError && task.error && (
          <div className="fp-error-box" role="alert">
            {task.error}
          </div>
        )}

        <ol className="fp-stages" aria-label="发布阶段进度">
          {ORDERED_STAGES.map((stage, index) => {
            const done = isSuccess || (isPendingReview && index <= 4) || (!isError && index < activeStageIdx);
            const active = !isTerminal && index === activeStageIdx;
            return (
              <li
                key={stage.id}
                className={`fp-stage-item${done ? " is-done" : ""}${active ? " is-active" : ""}`}
              >
                <span className="fp-stage-dot" aria-hidden="true">
                  {done ? <Check size={11} /> : index + 1}
                </span>
                <span>{stage.label}</span>
              </li>
            );
          })}
        </ol>
      </main>

      <footer className="fp-footer">
        {!isTerminal && !isNativeApp && (
          <>
            {!backgroundAllowed && (
              <p className="fp-bg-hint">
                正在上传本地图片或附件，暂不可转入后台，避免离开页面中断传输。
              </p>
            )}
            <button
              type="button"
              className="soft-button"
              disabled={!backgroundAllowed}
              onClick={onContinueBackground}
            >
              后台继续发布
            </button>
          </>
        )}

        {isSuccess && (
          <>
            <button type="button" className="primary-button" onClick={() => onViewPost(task)}>
              查看作品
            </button>
            <button type="button" className="soft-button" onClick={onClose}>
              返回浏览
            </button>
          </>
        )}

        {isPendingReview && (
          <button type="button" className="primary-button" onClick={onClose}>
            知道了，返回浏览
          </button>
        )}

        {(isError || task.status === "cancelled") && (
          <>
            <button type="button" className="soft-button" onClick={() => onReturnToEdit(task)}>
              返回编辑
            </button>
            {task.status !== "cancelled" && (
              <button type="button" className="primary-button" onClick={() => onRetry(task)}>
                <RefreshCw size={14} /> 重试发布
              </button>
            )}
          </>
        )}
      </footer>
    </div>
  );
}
