"use client";

import { useCallback, useEffect, useState } from "react";
import { Check, ChevronDown, ChevronUp, GitCommitHorizontal, MessageSquarePlus, X } from "lucide-react";
import { cloudRequest } from "@/lib/cloud";

type ChangelogItem = {
  id: string;
  version_label: string;
  summary: string;
  created_at: string;
};

type ErrataItem = {
  id: string;
  kind: "outdated" | "broken_link" | "typo" | "supplement";
  note: string;
  status: "pending" | "accepted" | "dismissed";
  created_at: string;
  profiles?: { nickname?: string } | null;
};

const KIND_LABELS: Record<ErrataItem["kind"], string> = {
  outdated: "内容过期",
  broken_link: "链接失效",
  typo: "错别字",
  supplement: "经验补充",
};

export default function PostChangelogErrata({
  postId,
  onNotice,
}: {
  postId: string;
  onNotice?: (text: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const [changelogs, setChangelogs] = useState<ChangelogItem[]>([]);
  const [errata, setErrata] = useState<ErrataItem[]>([]);
  const [isAuthor, setIsAuthor] = useState(false);
  const [busy, setBusy] = useState(false);

  const [showLogForm, setShowLogForm] = useState(false);
  const [logVersion, setLogVersion] = useState("更新");
  const [logSummary, setLogSummary] = useState("");

  const [showErrataForm, setShowErrataForm] = useState(false);
  const [errataKind, setErrataKind] = useState<ErrataItem["kind"]>("supplement");
  const [errataNote, setErrataNote] = useState("");

  const loadAll = useCallback(async () => {
    if (!postId) return;
    try {
      const [cRes, eRes] = await Promise.all([
        cloudRequest(`/api/v1/posts/${encodeURIComponent(postId)}/changelog`) as Promise<{ items?: ChangelogItem[] }>,
        cloudRequest(`/api/v1/posts/${encodeURIComponent(postId)}/errata`) as Promise<{ items?: ErrataItem[]; isAuthor?: boolean }>,
      ]);
      setChangelogs(Array.isArray(cRes.items) ? cRes.items : []);
      setErrata(Array.isArray(eRes.items) ? eRes.items : []);
      setIsAuthor(Boolean(eRes.isAuthor));
      setLoaded(true);
    } catch {
      setLoaded(true);
    }
  }, [postId]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const submitChangelog = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy || logSummary.trim().length < 2) return;
    setBusy(true);
    try {
      await cloudRequest(`/api/v1/posts/${encodeURIComponent(postId)}/changelog`, {
        versionLabel: logVersion.trim() || "更新",
        summary: logSummary.trim(),
      });
      setLogSummary("");
      setShowLogForm(false);
      onNotice?.("已发布更新记录");
      await loadAll();
    } catch (err) {
      onNotice?.(err instanceof Error ? err.message : "提交失败");
    } finally {
      setBusy(false);
    }
  };

  const submitErrata = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy || errataNote.trim().length < 3) return;
    setBusy(true);
    try {
      await cloudRequest(`/api/v1/posts/${encodeURIComponent(postId)}/errata`, {
        kind: errataKind,
        note: errataNote.trim(),
      });
      setErrataNote("");
      setShowErrataForm(false);
      onNotice?.("已提交勘误/补充，等待作者确认");
      await loadAll();
    } catch (err) {
      onNotice?.(err instanceof Error ? err.message : "请先登录后再提交");
    } finally {
      setBusy(false);
    }
  };

  const resolveErrata = async (errataId: string, status: "accepted" | "dismissed") => {
    if (busy) return;
    setBusy(true);
    try {
      await cloudRequest(
        `/api/v1/posts/${encodeURIComponent(postId)}/errata`,
        { errataId, status },
        "PATCH",
      );
      onNotice?.(status === "accepted" ? "已采纳并通知贡献者" : "已忽略该条建议");
      await loadAll();
    } catch (err) {
      onNotice?.(err instanceof Error ? err.message : "操作失败");
    } finally {
      setBusy(false);
    }
  };

  const pendingCount = errata.filter((item) => item.status === "pending").length;
  const acceptedCount = errata.filter((item) => item.status === "accepted").length;

  return (
    <section
      className="hk-changelog-box"
      style={{
        marginTop: 14,
        borderRadius: 12,
        border: "1px solid var(--line, rgba(255,255,255,.1))",
        background: "var(--surface, rgba(255,255,255,.03))",
        overflow: "hidden",
      }}
    >
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        style={{
          width: "100%",
          minHeight: 42,
          padding: "0 14px",
          border: 0,
          background: "transparent",
          color: "var(--ink)",
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          fontSize: 13,
          cursor: "pointer",
        }}
      >
        <span style={{ display: "inline-flex", alignItems: "center", gap: 8 }}>
          <GitCommitHorizontal size={15} />
          <strong>更新记录</strong>
          <small style={{ opacity: 0.7 }}>
            {loaded ? `${changelogs.length} 条 · 采纳 ${acceptedCount}${isAuthor && pendingCount > 0 ? ` · 待处理 ${pendingCount}` : ""}` : "加载中…"}
          </small>
        </span>
        {open ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
      </button>

      {open && (
        <div className="hk-jelly-expand" style={{ padding: "0 14px 14px", display: "grid", gap: 10 }}>
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            {isAuthor && (
              <button type="button" className="soft-button" onClick={() => setShowLogForm((v) => !v)}>
                {showLogForm ? "收起" : "记录一次更新"}
              </button>
            )}
            <button type="button" className="soft-button" onClick={() => setShowErrataForm((v) => !v)}>
              <MessageSquarePlus size={14} style={{ marginRight: 4 }} />
              {showErrataForm ? "收起" : "勘误 / 补充"}
            </button>
          </div>

          {showLogForm && (
            <form onSubmit={(e) => void submitChangelog(e)} style={{ display: "grid", gap: 8 }}>
              <input
                type="text"
                value={logVersion}
                onChange={(e) => setLogVersion(e.target.value)}
                placeholder="版本标签（如 v2 / 12.21）"
                maxLength={24}
                style={{ padding: "8px 10px", borderRadius: 8, border: "1px solid var(--line)", background: "transparent", color: "var(--ink)" }}
              />
              <textarea
                rows={2}
                value={logSummary}
                onChange={(e) => setLogSummary(e.target.value)}
                placeholder="简要说明本次更新了什么…"
                maxLength={400}
                style={{ padding: "8px 10px", borderRadius: 8, border: "1px solid var(--line)", background: "transparent", color: "var(--ink)" }}
              />
              <button type="submit" className="primary-button" disabled={busy || logSummary.trim().length < 2}>
                发布更新记录
              </button>
            </form>
          )}

          {showErrataForm && (
            <form onSubmit={(e) => void submitErrata(e)} style={{ display: "grid", gap: 8 }}>
              <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                {(Object.keys(KIND_LABELS) as ErrataItem["kind"][]).map((k) => (
                  <button
                    key={k}
                    type="button"
                    className={`apps-filter-chip${errataKind === k ? " is-active" : ""}`}
                    onClick={() => setErrataKind(k)}
                  >
                    {KIND_LABELS[k]}
                  </button>
                ))}
              </div>
              <textarea
                rows={2}
                value={errataNote}
                onChange={(e) => setErrataNote(e.target.value)}
                placeholder="描述过期内容、失效链接或补充经验…"
                maxLength={500}
                style={{ padding: "8px 10px", borderRadius: 8, border: "1px solid var(--line)", background: "transparent", color: "var(--ink)" }}
              />
              <button type="submit" className="primary-button" disabled={busy || errataNote.trim().length < 3}>
                提交给作者
              </button>
            </form>
          )}

          {changelogs.length > 0 && (
            <div style={{ display: "grid", gap: 6 }}>
              {changelogs.map((item) => (
                <div key={item.id} style={{ fontSize: 12.5, padding: "8px 10px", borderRadius: 8, background: "rgba(255,255,255,.03)", border: "1px solid var(--line)" }}>
                  <div style={{ display: "flex", justifyContent: "space-between", opacity: 0.72, marginBottom: 2 }}>
                    <strong>{item.version_label}</strong>
                    <span>{new Date(item.created_at).toLocaleDateString("zh-CN")}</span>
                  </div>
                  <div>{item.summary}</div>
                </div>
              ))}
            </div>
          )}

          {errata.length > 0 && (
            <div style={{ display: "grid", gap: 6 }}>
              {errata.map((item) => (
                <div key={item.id} style={{ fontSize: 12.5, padding: "8px 10px", borderRadius: 8, background: "rgba(255,255,255,.03)", border: "1px solid var(--line)" }}>
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, marginBottom: 3 }}>
                    <span style={{ opacity: 0.8 }}>
                      {KIND_LABELS[item.kind]} · {item.profiles?.nickname || "读者"}
                    </span>
                    <span style={{ fontSize: 11, opacity: 0.7 }}>
                      {item.status === "accepted" ? "已采纳贡献" : item.status === "pending" ? "待作者确认" : "已忽略"}
                    </span>
                  </div>
                  <div>{item.note}</div>
                  {isAuthor && item.status === "pending" && (
                    <div style={{ display: "flex", gap: 8, marginTop: 6 }}>
                      <button type="button" className="soft-button" disabled={busy} onClick={() => void resolveErrata(item.id, "accepted")}>
                        <Check size={13} /> 采纳
                      </button>
                      <button type="button" className="soft-button" disabled={busy} onClick={() => void resolveErrata(item.id, "dismissed")}>
                        <X size={13} /> 忽略
                      </button>
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}

          {changelogs.length === 0 && errata.length === 0 && !showLogForm && !showErrataForm && (
            <div style={{ fontSize: 12, opacity: 0.6 }}>暂无更新记录或勘误建议</div>
          )}
        </div>
      )}
    </section>
  );
}
