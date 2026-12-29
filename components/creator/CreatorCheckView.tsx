"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  ArrowUpRight,
  CheckCircle2,
  Info,
  RefreshCw,
  ShieldCheck,
  XCircle,
} from "lucide-react";
import { cloudRequest } from "@/lib/cloud";
import type {
  CreatorAccountCheckData,
  CreatorCheckItem,
  CreatorPrecheckData,
} from "./types";

function StatusIcon({ status }: { status: string }) {
  if (status === "pass" || status === "ok") {
    return <CheckCircle2 size={17} strokeWidth={2} className="cc-status-pass" />;
  }
  if (status === "warn" || status === "warning") {
    return <AlertTriangle size={17} strokeWidth={2} className="cc-status-warn" />;
  }
  if (status === "fail" || status === "error") {
    return <XCircle size={17} strokeWidth={2} className="cc-status-fail" />;
  }
  return <Info size={17} strokeWidth={2} className="cc-status-info" />;
}

function ScoreRing({ score, label }: { score: number; label: string }) {
  const clamped = Math.max(0, Math.min(100, Number.isFinite(score) ? score : 0));
  const r = 42;
  const c = 2 * Math.PI * r;
  const offset = c * (1 - clamped / 100);
  const tone = clamped >= 80 ? "pass" : clamped >= 60 ? "warn" : "fail";

  return (
    <div className={`cc-score-ring is-${tone}`}>
      <svg viewBox="0 0 100 100" aria-hidden="true">
        <circle cx="50" cy="50" r={r} className="cc-ring-track" />
        <circle
          cx="50"
          cy="50"
          r={r}
          className="cc-ring-value"
          strokeDasharray={c}
          strokeDashoffset={offset}
        />
      </svg>
      <div className="cc-ring-center">
        <strong>{Math.round(clamped)}</strong>
        <span>{label}</span>
      </div>
    </div>
  );
}

function CheckList({ checks }: { checks: CreatorCheckItem[] }) {
  if (checks.length === 0) {
    return <div className="cc-empty-inline">暂无检测项结果。</div>;
  }
  return (
    <div className="cc-check-list">
      {checks.map((item) => (
        <div key={item.id} className="cc-check-row">
          <div className="cc-check-icon">
            <StatusIcon status={item.status} />
          </div>
          <div className="cc-check-copy">
            <div className="cc-check-title">
              <b>{item.title}</b>
              {item.category ? <span className="cc-badge cc-badge-blue">{item.category}</span> : null}
            </div>
            <p>{item.detail}</p>
          </div>
          {item.actionHref && item.actionLabel ? (
            <Link href={item.actionHref} className="cc-btn cc-btn-ghost cc-btn-sm">
              {item.actionLabel}
              <ArrowUpRight size={13} strokeWidth={1.9} />
            </Link>
          ) : null}
        </div>
      ))}
    </div>
  );
}

export default function CreatorCheckView() {
  const [accountCheck, setAccountCheck] = useState<CreatorAccountCheckData | null>(null);
  const [loadingAccount, setLoadingAccount] = useState(true);
  const [accountError, setAccountError] = useState<string | null>(null);

  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [tagsText, setTagsText] = useState("");
  const [hasCover, setHasCover] = useState(true);
  const [isVideo, setIsVideo] = useState(false);
  const [checkingPost, setCheckingPost] = useState(false);
  const [precheckError, setPrecheckError] = useState<string | null>(null);
  const [precheckResult, setPrecheckResult] = useState<CreatorPrecheckData | null>(null);

  const loadAccountCheck = async () => {
    setLoadingAccount(true);
    setAccountError(null);
    try {
      const res = (await cloudRequest("/api/v1/creator/check")) as CreatorAccountCheckData | null;
      setAccountCheck(res);
    } catch (err) {
      setAccountError(err instanceof Error ? err.message : "账号检测失败，请稍后重试");
    } finally {
      setLoadingAccount(false);
    }
  };

  useEffect(() => {
    loadAccountCheck();
  }, []);

  const handleRunPrecheck = async (event: React.FormEvent) => {
    event.preventDefault();
    setCheckingPost(true);
    setPrecheckError(null);
    try {
      const tags = tagsText
        .split(/[\s,，#]+/)
        .map((t) => t.trim())
        .filter(Boolean);
      const res = (await cloudRequest(
        "/api/v1/creator/check",
        { title: title.trim(), body: body.trim(), tags, hasCover, isVideo },
        "POST",
      )) as CreatorPrecheckData | null;
      setPrecheckResult(res);
    } catch (err) {
      setPrecheckError(err instanceof Error ? err.message : "发布前检测失败");
    } finally {
      setCheckingPost(false);
    }
  };

  return (
    <div className="cc-view cc-stack">
      <section className="cc-card">
        <div className="cc-card-head">
          <div>
            <h2 className="cc-card-title">账号健康检测</h2>
            <p className="cc-card-sub">从账号状态、安全配置与近期内容规范维度评估</p>
          </div>
          <button
            type="button"
            className="cc-btn cc-btn-ghost cc-btn-sm"
            disabled={loadingAccount}
            onClick={loadAccountCheck}
          >
            <RefreshCw size={14} strokeWidth={1.9} className={loadingAccount ? "cc-spin" : undefined} />
            重新检测
          </button>
        </div>

        {accountError ? <div className="cc-alert is-danger">{accountError}</div> : null}

        {loadingAccount && !accountCheck ? (
          <div className="cc-skeleton-card" style={{ height: 140 }} />
        ) : accountCheck ? (
          <div className="cc-health-layout">
            <div className="cc-health-summary">
              <ScoreRing score={accountCheck.score} label={accountCheck.status || "健康分"} />
              <p>{accountCheck.summary}</p>
              <Link href="/support" className="cc-inline-link is-blue">
                遇到异常？前往安全与申诉
              </Link>
            </div>
            <div className="cc-health-checks">
              <CheckList checks={accountCheck.checks ?? []} />
            </div>
          </div>
        ) : null}
      </section>

      <section className="cc-card">
        <div className="cc-card-head">
          <div>
            <h2 className="cc-card-title">发布前规则自检</h2>
            <p className="cc-card-sub">基于标题、正文、标签与媒体要素进行本地规则预检（不代表最终审核结果）</p>
          </div>
          <span className="cc-badge cc-badge-green">
            <ShieldCheck size={12} strokeWidth={2} />
            实时检测
          </span>
        </div>

        <form className="cc-precheck-form" onSubmit={handleRunPrecheck}>
          <div className="cc-field">
            <label htmlFor="cc-check-title">作品标题</label>
            <input
              id="cc-check-title"
              type="text"
              placeholder="输入拟发布的作品标题"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
            />
          </div>

          <div className="cc-field">
            <label htmlFor="cc-check-body">正文内容</label>
            <textarea
              id="cc-check-body"
              rows={5}
              placeholder="粘贴或输入正文，检测可读性、信息密度与合规风险词"
              value={body}
              onChange={(e) => setBody(e.target.value)}
            />
          </div>

          <div className="cc-field-grid">
            <div className="cc-field">
              <label htmlFor="cc-check-tags">话题标签（空格或逗号分隔）</label>
              <input
                id="cc-check-tags"
                type="text"
                placeholder="例如：摄影, 胶片, 随笔"
                value={tagsText}
                onChange={(e) => setTagsText(e.target.value)}
              />
            </div>

            <div className="cc-field">
              <label>内容形态</label>
              <div className="cc-toggle-group">
                <button
                  type="button"
                  className={`cc-chip${!isVideo ? " is-active" : ""}`}
                  onClick={() => setIsVideo(false)}
                >
                  图文卡片
                </button>
                <button
                  type="button"
                  className={`cc-chip${isVideo ? " is-active" : ""}`}
                  onClick={() => setIsVideo(true)}
                >
                  视频内容
                </button>
                <button
                  type="button"
                  className={`cc-chip${hasCover ? " is-active" : ""}`}
                  onClick={() => setHasCover((prev) => !prev)}
                >
                  {hasCover ? "已含封面" : "暂无封面"}
                </button>
              </div>
            </div>
          </div>

          <div className="cc-form-actions">
            <button type="submit" className="cc-btn cc-btn-rose" disabled={checkingPost}>
              {checkingPost ? "检测中..." : "开始检测"}
            </button>
            <button
              type="button"
              className="cc-btn cc-btn-ghost"
              onClick={() => {
                setTitle("");
                setBody("");
                setTagsText("");
                setHasCover(true);
                setIsVideo(false);
                setPrecheckResult(null);
                setPrecheckError(null);
              }}
            >
              清空内容
            </button>
          </div>
        </form>

        {precheckError ? <div className="cc-alert is-danger" style={{ marginTop: 14 }}>{precheckError}</div> : null}

        {precheckResult ? (
          <div className="cc-precheck-result">
            <div className="cc-precheck-result-head">
              <ScoreRing score={precheckResult.score} label={precheckResult.level || "预检分"} />
              <div>
                <h3>预检建议</h3>
                <p>根据以下条目优化后，内容更容易被读者完整阅读并进入推荐池。</p>
              </div>
            </div>
            <CheckList checks={precheckResult.checks ?? []} />
          </div>
        ) : null}
      </section>
    </div>
  );
}
