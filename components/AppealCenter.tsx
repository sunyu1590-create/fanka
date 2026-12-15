"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { AlertCircle, Send, PenLine } from "lucide-react";
import { cloudRequest } from "@/lib/cloud";
import ChoiceSelect from "./ChoiceSelect";

type RejectionIssue = { quote?: string; problem?: string; fix?: string };
type Rejection = { reason: string; revisionSample: string; issues: RejectionIssue[]; qualityScore?: number | null; createdAt?: string };
type AppealTarget = { type: string; id: string; title: string; reason: string; channel?: string; canResubmit?: boolean; rejection?: Rejection };
type Appeal = { id: string; target_type: string; target_id: string; target_title: string; reason: string; status: "open" | "accepted" | "rejected"; review_note: string | null; created_at: string; handled_at: string | null };
type MyReport = { id: string; targetType: string; targetTitle: string; reason: string; status: "open" | "resolved" | "dismissed"; createdAt: string; reviewNote: string | null; reviewedAt: string | null };
const labels: Record<string, string> = { content: "作品下架", comment: "评论隐藏", report: "举报处理", account: "账号限制" };

export default function AppealCenter({ accountId, onLogin, onNotice }: { accountId: string | null; onLogin: () => void; onNotice: (message: string) => void }) {
  const [targets, setTargets] = useState<AppealTarget[]>([]);
  const [appeals, setAppeals] = useState<Appeal[]>([]);
  const [reports, setReports] = useState<MyReport[]>([]);
  const [selected, setSelected] = useState("");
  const [reason, setReason] = useState("");
  const [loading, setLoading] = useState(false);
  const [sending, setSending] = useState(false);
  const [editing, setEditing] = useState<{ id: string; title: string; body: string; loading: boolean; saving: boolean } | null>(null);
  const noticeRef = useRef(onNotice);
  useEffect(() => { noticeRef.current = onNotice; }, [onNotice]);
  const load = useCallback(async () => {
    if (!accountId) return;
    setLoading(true);
    try {
      const [result, myReports] = await Promise.all([
        cloudRequest("/api/v1/appeals") as Promise<{ targets: AppealTarget[]; items: Appeal[] }>,
        cloudRequest("/api/v1/reports").catch(() => ({ items: [] })) as Promise<{ items?: MyReport[] }>,
      ]);
      setTargets(result.targets || []);
      setAppeals(result.items || []);
      setReports(myReports.items || []);
    } catch (error) { noticeRef.current(error instanceof Error ? error.message : "申诉记录加载失败"); }
    finally { setLoading(false); }
  }, [accountId]);
  useEffect(() => { void load(); }, [load]);

  const submitAppeal = async () => {
    if (!accountId) { onLogin(); return; }
    const target = targets.find((item) => `${item.type}:${item.id}` === selected);
    if (!target || reason.trim().length < 3) { onNotice("请选择申诉事项并填写至少 3 个字的说明"); return; }
    setSending(true);
    try {
      await cloudRequest("/api/v1/appeals", { target_type: target.type, target_id: target.id, reason: reason.trim() });
      setReason(""); setSelected(""); onNotice("申诉已提交，处理结果会显示在这里"); await load();
    } catch (error) { onNotice(error instanceof Error ? error.message : "申诉提交失败"); }
    finally { setSending(false); }
  };

  const beginResubmit = async (target: AppealTarget) => {
    if (editing?.id === target.id) { setEditing(null); return; }
    setEditing({ id: target.id, title: target.title.replace(/^作品：/, ""), body: "", loading: true, saving: false });
    try {
      const detail = await cloudRequest(`/api/v1/posts/${target.id}`) as { title?: string; body?: string } | null;
      if (detail) setEditing((current) => current && current.id === target.id ? { ...current, title: detail.title || current.title, body: detail.body || "", loading: false } : current);
      else setEditing((current) => current && current.id === target.id ? { ...current, loading: false } : current);
    } catch (error) {
      noticeRef.current(error instanceof Error ? error.message : "原作品内容读取失败");
      setEditing(null);
    }
  };
  const submitResubmit = async () => {
    if (!editing) return;
    if (editing.title.trim().length < 1 || editing.body.trim().length < 1) { onNotice("请补充标题与正文后再重提"); return; }
    setEditing((current) => current ? { ...current, saving: true } : current);
    try {
      await cloudRequest(`/api/v1/posts/${editing.id}/resubmit`, { title: editing.title.trim(), body: editing.body.trim() });
      onNotice("已修改并提交重提，本次仅做安全审核，通过后自动恢复公开");
      setEditing(null);
      await load();
    } catch (error) {
      onNotice(error instanceof Error ? error.message : "修改重提失败");
      setEditing((current) => current ? { ...current, saving: false } : current);
    }
  };

  const rejectedTargets = targets.filter((target) => target.rejection);
  const selectable = targets;
  return <section className="appeal-center" aria-label="申诉中心">
    <div className="appeal-center-heading"><span><AlertCircle size={17}/></span><div><strong>申诉中心</strong><small>对 AI 质量驳回提交人工复核，或按驳回意见与范文修改后重提</small></div></div>

    {rejectedTargets.length > 0 && <div className="appeal-rejected-list">
      {rejectedTargets.map((target) => {
        const rejection = target.rejection!;
        const openAppeal = appeals.some((item) => item.target_type === "content" && item.target_id === target.id && item.status === "open");
        return <article className="appeal-rejection-card" key={target.id}>
          <header>
            <strong>{target.title}</strong>
            {typeof rejection.qualityScore === "number" && <span className="appeal-score">质量分 {rejection.qualityScore}</span>}
          </header>
          <div className="appeal-rejection-block">
            <h4>AI 驳回意见</h4>
            <p>{rejection.reason}</p>
          </div>
          {rejection.issues?.length ? <div className="appeal-rejection-block">
            <h4>具体问题</h4>
            <ul>{rejection.issues.map((issue, index) => <li key={index}>
              {issue.quote && <q>{issue.quote}</q>}
              {issue.problem && <span>{issue.problem}</span>}
              {issue.fix && <em>建议：{issue.fix}</em>}
            </li>)}</ul>
          </div> : null}
          <div className="appeal-rejection-block">
            <h4>修改范文（保留你的原意，可参考后重写）</h4>
            <pre>{rejection.revisionSample}</pre>
          </div>
          <div className="appeal-rejection-actions">
            <button type="button" className="soft-button" disabled={openAppeal} onClick={() => { setSelected(`content:${target.id}`); setReason(""); document.querySelector(".appeal-form textarea")?.scrollIntoView({ behavior: "smooth", block: "center" }); }}>
              {openAppeal ? "申诉复核中" : "对驳回意见申诉"}
            </button>
            <button type="button" className="primary-button" disabled={openAppeal} onClick={() => void beginResubmit(target)}>
              <PenLine size={14}/>{editing?.id === target.id ? "收起编辑" : "修改后重提"}
            </button>
          </div>
          {editing?.id === target.id && <div className="appeal-resubmit-editor">
            <p>同一作品仅可被质量驳回一次；修改重提后只做安全审核，通过即自动恢复公开。</p>
            {editing.loading ? <p>正在读取原作品…</p> : <>
              <label>标题<input value={editing.title} maxLength={80} onChange={(event) => setEditing((current) => current ? { ...current, title: event.target.value } : current)} /></label>
              <label>正文<textarea rows={10} maxLength={5000} value={editing.body} onChange={(event) => setEditing((current) => current ? { ...current, body: event.target.value } : current)} /></label>
              <button type="button" className="primary-button" disabled={editing.saving} onClick={() => void submitResubmit()}>{editing.saving ? "提交中…" : "提交修改重提"}</button>
            </>}
          </div>}
        </article>;
      })}
    </div>}

    {selectable.length ? <div className="appeal-form"><label>选择申诉事项<ChoiceSelect label="选择申诉事项" value={selected} onChange={setSelected} placeholder="请选择一项" options={[{value:"",label:"请选择一项"},...selectable.map((target) => ({value:`${target.type}:${target.id}`,label:`${labels[target.type] || "事项"} · ${target.title}`}))]}/></label>{selected && <p>{selectable.find((target) => `${target.type}:${target.id}` === selected)?.reason}</p>}<label>申诉说明<textarea maxLength={1000} rows={4} value={reason} onChange={(event) => setReason(event.target.value)} placeholder="说明你希望人工复核的原因与相关背景"/></label><button type="button" className="primary-button" disabled={sending || reason.trim().length < 3 || !selected} onClick={() => void submitAppeal()}><Send size={15}/>{sending ? "提交中…" : "提交申诉"}</button></div> : <p className="appeal-empty">{loading ? "正在读取可申诉事项…" : "当前没有可申诉的处理事项。"}</p>}

    <div className="appeal-history"><h3>我的举报</h3>{reports.length ? reports.map((report) => <article key={report.id}><div><strong>{report.targetType === "comment" ? "评论举报" : "内容举报"} · {report.targetTitle}</strong><small>{new Date(report.createdAt).toLocaleString("zh-CN")} · {report.status === "open" ? "待处理" : report.status === "resolved" ? "已处理" : "已驳回"}</small></div><p>{report.reason}</p>{report.reviewNote && <aside>处理结果：{report.reviewNote}{report.reviewedAt ? ` · ${new Date(report.reviewedAt).toLocaleString("zh-CN")}` : ""}</aside>}</article>) : !loading && <p className="appeal-empty">还没有提交过举报。</p>}</div>

    <div className="appeal-history"><h3>申诉记录</h3>{appeals.length ? appeals.map((appeal) => <article key={appeal.id}><div><strong>{labels[appeal.target_type] || "事项"} · {appeal.target_title}</strong><small>{new Date(appeal.created_at).toLocaleString("zh-CN")} · {appeal.status === "open" ? "待复核" : appeal.status === "accepted" ? "申诉通过" : "申诉未通过"}</small></div><p>{appeal.reason}</p>{appeal.review_note && <aside>{appeal.review_note}{appeal.handled_at ? ` · ${new Date(appeal.handled_at).toLocaleString("zh-CN")}` : ""}</aside>}</article>) : !loading && <p className="appeal-empty">还没有提交过申诉。</p>}</div>
  </section>;
}
