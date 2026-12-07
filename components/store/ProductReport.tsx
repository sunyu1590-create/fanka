"use client";

import { useRef, useState } from "react";
import { Flag, ImagePlus, Loader2, X } from "lucide-react";
import { cloudFetch } from "@/lib/cloud";
import ChoiceSelect from "@/components/ChoiceSelect";

const REASONS = [
  ["misleading", "描述不实"], ["infringement", "疑似侵权"], ["unsafe", "安全风险"], ["scam", "疑似欺诈"], ["other", "其他问题"],
] as const;

export default function ProductReport({ productId, accountId, onLogin, onNotice }: {
  productId: string; accountId: string | null; onLogin: () => void; onNotice: (message: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState<(typeof REASONS)[number][0]>("other");
  const [body, setBody] = useState("");
  const [evidence, setEvidence] = useState<Array<{ path: string; name: string }>>([]);
  const [uploading, setUploading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const fileRef = useRef<HTMLInputElement>(null);

  const uploadEvidence = async (files: FileList | null) => {
    if (!files?.length) return;
    const selected = Array.from(files).slice(0, Math.max(0, 4 - evidence.length));
    if (!selected.length) { setError("最多上传 4 张图片。"); return; }
    setUploading(true);
    setError("");
    const uploaded: Array<{ path: string; name: string }> = [];
    try {
      for (const file of selected) {
        if (!(["image/jpeg", "image/png", "image/webp"].includes(file.type)) || file.size > 4 * 1024 * 1024) {
          throw new Error("凭证仅支持 4MB 以内的 JPG、PNG 或 WebP 图片");
        }
        const form = new FormData();
        form.set("purpose", "report");
        form.set("file", file);
        const response = await cloudFetch("/api/v1/store/upload", { method: "POST", body: form });
        const result = await response.json().catch(() => null) as { data?: { path?: string; name?: string }; error?: string } | null;
        if (!response.ok || !result?.data?.path) throw new Error(result?.error || "图片上传失败，请重试");
        uploaded.push({ path: result.data.path, name: result.data.name || file.name });
      }
      setEvidence((current) => [...current, ...uploaded].slice(0, 4));
    } catch (cause) {
      await Promise.all(uploaded.map((item) => cloudFetch("/api/v1/store", {
        method: "POST", headers: { "content-type": "application/json" },
        body: JSON.stringify({ action: "report_evidence_delete", path: item.path }),
      }).catch(() => null)));
      setError(cause instanceof Error ? cause.message : "图片上传失败，请重试");
    } finally {
      setUploading(false);
      if (fileRef.current) fileRef.current.value = "";
    }
  };

  const discardEvidence = () => {
    if (uploading || busy) { setError("操作完成前请稍候。"); return; }
    setOpen(false);
    const discarded = evidence;
    setEvidence([]);
    void Promise.all(discarded.map((item) => cloudFetch("/api/v1/store", {
      method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify({ action: "report_evidence_delete", path: item.path }),
    }).catch(() => null)));
  };

  const removeEvidence = async (path: string) => {
    try {
      const response = await cloudFetch("/api/v1/store", {
        method: "POST", headers: { "content-type": "application/json" },
        body: JSON.stringify({ action: "report_evidence_delete", path }),
      });
      if (!response.ok) throw new Error("移除图片失败，请重试");
      setEvidence((current) => current.filter((item) => item.path !== path));
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "移除图片失败，请重试");
    }
  };

  const submit = async () => {
    if (!accountId) { onLogin(); return; }
    if (body.trim().length < 3) { setError("请补充至少 3 个字的说明。"); return; }
    setBusy(true);
    setError("");
    try {
      const response = await cloudFetch("/api/v1/store", {
        method: "POST", headers: { "content-type": "application/json" },
        body: JSON.stringify({ action: "product_report", productId, reason, body: body.trim(), evidencePaths: evidence.map((item) => item.path) }),
      });
      const result = await response.json().catch(() => null) as { data?: { report?: { id: string } }; error?: string } | null;
      if (!response.ok || !result?.data?.report) throw new Error(result?.error || "举报提交失败，请稍后重试");
      setOpen(false);
      setBody("");
      setEvidence([]);
      onNotice("举报已提交，管理员会进行核查");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "举报提交失败，请稍后重试");
    } finally {
      setBusy(false);
    }
  };

  return <>
    <button type="button" aria-label="举报商品" onClick={() => accountId ? setOpen(true) : onLogin()}><Flag size={17} /></button>
    {open && <div className="store-dialog-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) discardEvidence(); }}>
      <section className="store-dialog store-report-dialog" role="dialog" aria-modal="true" aria-labelledby="store-report-title">
        <header><h2 id="store-report-title">举报商品</h2><button type="button" aria-label="关闭" onClick={discardEvidence}><X size={17} /></button></header>
        <ChoiceSelect label="问题类型" value={reason} onChange={(value) => setReason(value as (typeof REASONS)[number][0])} options={REASONS.map(([value, label]) => ({ value, label }))} />
        <label>问题说明<textarea value={body} onChange={(event) => setBody(event.target.value)} rows={4} maxLength={1000} placeholder="请提供可以核查的事实，3–1000 字" /></label>
        <div className="store-report-evidence">
          <input ref={fileRef} type="file" accept="image/jpeg,image/png,image/webp" multiple hidden onChange={(event) => void uploadEvidence(event.currentTarget.files)} />
          <button type="button" disabled={uploading || evidence.length >= 4} onClick={() => fileRef.current?.click()}>{uploading ? <Loader2 size={14} className="spin" /> : <ImagePlus size={14} />}添加图片（可选）{evidence.length ? ` · ${evidence.length}/4` : ""}</button>
          {evidence.map((item) => <span key={item.path}>{item.name}<button type="button" aria-label={`移除${item.name}`} disabled={uploading} onClick={() => void removeEvidence(item.path)}><X size={12} /></button></span>)}
        </div>
        {error && <p role="alert" className="store-form-error">{error}</p>}
        <footer><button type="button" onClick={discardEvidence}>取消</button><button type="button" className="primary" disabled={busy || uploading || body.trim().length < 3} onClick={() => void submit()}>{busy ? <Loader2 size={15} className="spin" /> : null}提交举报</button></footer>
      </section>
    </div>}
  </>;
}
