"use client";

import { useCallback, useEffect, useState } from "react";
import { cloudRequest } from "@/lib/cloud";
import { promptInApp } from "@/lib/in-app-dialog";
import { useAdminToastSync, fmtTime } from "./AdminUIKit";

type AudioConsentRow = {
  id: string;
  authorName: string;
  postTitle: string | null;
  postClientId: number | null;
  original_filename: string | null;
  duration_sec: number | null;
  original_bytes: number | null;
  compressed_bytes: number | null;
  consent_text: string;
  terms_version: string;
  status: "active" | "taken_down";
  takedown_reason: string | null;
  created_at: string;
  audioUrl: string;
};

const mb = (n: number | null) => (n && n > 0 ? `${(n / 1048576).toFixed(1)} MB` : "—");

export default function AdminAudioConsents() {
  const [items, setItems] = useState<AudioConsentRow[]>([]);
  const [filter, setFilter] = useState<"all" | "active" | "taken_down">("all");
  const [loading, setLoading] = useState(true);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  useAdminToastSync(notice, error);

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const qs = filter === "all" ? "" : `?status=${filter}`;
      const res = await cloudRequest(`/api/v1/admin/audio-consents${qs}`) as { items?: AudioConsentRow[] } | null;
      setItems(Array.isArray(res?.items) ? res.items : []);
    } catch (e) {
      setError(e instanceof Error ? e.message : "加载音频版权记录失败");
    } finally {
      setLoading(false);
    }
  }, [filter]);

  useEffect(() => { void load(); }, [load]);

  const act = async (row: AudioConsentRow, action: "takedown" | "restore") => {
    setNotice("");
    setError("");
    let reason = "";
    if (action === "takedown") {
      const r = await promptInApp("下架原因（仅关闭背景音乐，不影响文章正文）", "收到版权投诉", { title: "下架背景音乐", confirmLabel: "确认下架" });
      if (r === null) return;
      reason = r;
    }
    try {
      await cloudRequest("/api/v1/admin/audio-consents", { id: row.id, action, reason }, "PATCH");
      setNotice(action === "takedown" ? "已单独下架该背景音乐（正文保留）" : "已恢复背景音乐");
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : "操作失败");
    }
  };

  return (
    <div className="membership-admin-panel">
      <section>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12, flexWrap: "wrap" }}>
          <h3>音频版权与背景音乐留痕</h3>
          <div className="mine-privacy-pills" role="group" aria-label="状态筛选">
            {([
              ["all", "全部"],
              ["active", "生效中"],
              ["taken_down", "已下架"],
            ] as const).map(([key, label]) => (
              <button key={key} type="button" className={filter === key ? "is-active" : ""} onClick={() => setFilter(key)}>{label}</button>
            ))}
          </div>
        </div>
        {loading ? (
          <p className="membership-admin-empty">正在读取音频记录…</p>
        ) : items.length === 0 ? (
          <p className="membership-admin-empty">暂无用户上传的背景音乐记录。</p>
        ) : (
          <div className="sc-tablewrap">
            <table className="membership-admin-table sc-table">
              <thead>
                <tr>
                  <th>文件 / 作品</th>
                  <th>上传者</th>
                  <th>体积（原 → 压制）</th>
                  <th>时长</th>
                  <th>版权签署</th>
                  <th>状态</th>
                  <th>操作</th>
                </tr>
              </thead>
              <tbody>
                {items.map((row) => (
                  <tr key={row.id}>
                    <td>
                      <strong>{row.original_filename || "音频文件"}</strong>
                      {row.postTitle && <div style={{ fontSize: 12, opacity: 0.72 }}>《{row.postTitle}》</div>}
                    </td>
                    <td>{row.authorName}</td>
                    <td>{mb(row.original_bytes)} → {mb(row.compressed_bytes)}</td>
                    <td>{row.duration_sec ? `${Math.floor(row.duration_sec / 60)}:${String(row.duration_sec % 60).padStart(2, "0")}` : "—"}</td>
                    <td>
                      <div>「{row.consent_text}」</div>
                      <small style={{ opacity: 0.7 }}>{row.terms_version} · {fmtTime(row.created_at)}</small>
                    </td>
                    <td>
                      <span className={`ab-chip ${row.status === "active" ? "ok" : ""}`}>
                        {row.status === "active" ? "生效中" : "已下架"}
                      </span>
                    </td>
                    <td>
                      {row.status === "active" ? (
                        <button type="button" className="ab-chip" onClick={() => void act(row, "takedown")}>仅下架音乐</button>
                      ) : (
                        <button type="button" className="ab-chip ok" onClick={() => void act(row, "restore")}>恢复</button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
