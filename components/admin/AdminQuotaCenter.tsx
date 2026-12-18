"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import { useAdminToastSync } from "./AdminUIKit";
import { RefreshCw, ShieldCheck, Sliders } from "lucide-react";
import { cloudRequest } from "@/lib/cloud";
import ChoiceSelect from "../ChoiceSelect";

type QuotaPolicy = {
  policy_key: string;
  scope: string;
  label: string;
  unit: string;
  reset_period: string;
  default_free: number | null;
  default_plus: number | null;
  default_pro: number | null;
  admin_exempt: boolean;
  version: number;
  updated_at: string;
};

type QuotaOverride = {
  id: string;
  user_id: string;
  policy_key: string;
  custom_limit: number;
  expires_at: string | null;
  reason: string;
  created_at: string;
};

type QuotaAudit = {
  id: string;
  policy_key: string;
  target_user_id: string | null;
  previous_value: Record<string, unknown> | null;
  next_value: Record<string, unknown> | null;
  reason: string;
  created_at: string;
};

const PERIOD_LABEL: Record<string, string> = {
  daily_bj: "每日零点（北京时间）",
  rolling_1h: "滚动 1 小时",
  per_post: "单篇作品",
  per_file: "单个文件",
  total: "账户总量",
};

function PolicyEditor({ policy, onSaved }: { policy: QuotaPolicy; onSaved: (msg: string) => void }) {
  const [freeVal, setFreeVal] = useState(policy.default_free === null ? "" : String(policy.default_free));
  const [plusVal, setPlusVal] = useState(policy.default_plus === null ? "" : String(policy.default_plus));
  const [proVal, setProVal] = useState(policy.default_pro === null ? "" : String(policy.default_pro));
  const [adminExempt, setAdminExempt] = useState(policy.admin_exempt);
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");

  useEffect(() => {
    setFreeVal(policy.default_free === null ? "" : String(policy.default_free));
    setPlusVal(policy.default_plus === null ? "" : String(policy.default_plus));
    setProVal(policy.default_pro === null ? "" : String(policy.default_pro));
    setAdminExempt(policy.admin_exempt);
  }, [policy]);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (busy || reason.trim().length < 3) return;
    setBusy(true);
    setErr("");
    try {
      await cloudRequest("/api/v1/admin/quotas", {
        policyKey: policy.policy_key,
        default_free: freeVal.trim() === "" ? null : Number(freeVal),
        default_plus: plusVal.trim() === "" ? null : Number(plusVal),
        default_pro: proVal.trim() === "" ? null : Number(proVal),
        admin_exempt: adminExempt,
        reason: reason.trim(),
      }, "PATCH");
      setReason("");
      onSaved(`已更新「${policy.label}」策略（v${policy.version + 1}）`);
    } catch (error) {
      setErr(error instanceof Error ? error.message : "策略更新失败");
    } finally {
      setBusy(false);
    }
  };

  return (
    <form className="admin-quota-card" onSubmit={(e) => void submit(e)}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
        <strong>{policy.label}</strong>
        <small style={{ color: "var(--muted)" }}>v{policy.version} · {policy.unit}</small>
      </div>
      <small style={{ color: "var(--muted)" }}>
        作用域：{policy.scope} · 周期：{PERIOD_LABEL[policy.reset_period] || policy.reset_period}
      </small>
      <div className="admin-quota-inputs">
        <label>
          <small>Free</small>
          <input type="number" min={0} value={freeVal} onChange={(e) => setFreeVal(e.target.value)} />
        </label>
        <label>
          <small>Plus</small>
          <input type="number" min={0} value={plusVal} onChange={(e) => setPlusVal(e.target.value)} />
        </label>
        <label>
          <small>Pro</small>
          <input type="number" min={0} value={proVal} onChange={(e) => setProVal(e.target.value)} />
        </label>
      </div>
      <label style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 12 }}>
        <input type="checkbox" checked={adminExempt} onChange={(e) => setAdminExempt(e.target.checked)} />
        超级管理员无限豁免
      </label>
      <input
        required
        minLength={3}
        maxLength={500}
        value={reason}
        onChange={(e) => setReason(e.target.value)}
        placeholder="变更原因（至少 3 个字）"
      />
      <button type="submit" className="soft-button" disabled={busy || reason.trim().length < 3}>
        {busy ? "保存中…" : "保存规则"}
      </button>
      {err && <small role="alert" style={{ color: "#c44343" }}>{err}</small>}
    </form>
  );
}

export default function AdminQuotaCenter() {
  const [policies, setPolicies] = useState<QuotaPolicy[]>([]);
  const [overrides, setOverrides] = useState<QuotaOverride[]>([]);
  const [audits, setAudits] = useState<QuotaAudit[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  useAdminToastSync(notice, error);

  const [ovUserId, setOvUserId] = useState("");
  const [ovPolicy, setOvPolicy] = useState("daily_attachment");
  const [ovLimit, setOvLimit] = useState("50");
  const [ovExpires, setOvExpires] = useState("");
  const [ovReason, setOvReason] = useState("");
  const [ovBusy, setOvBusy] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const data = await cloudRequest("/api/v1/admin/quotas") as {
        policies: QuotaPolicy[];
        overrides: QuotaOverride[];
        audits: QuotaAudit[];
      } | null;
      if (!data) throw new Error("额度策略加载失败");
      setPolicies(data.policies || []);
      setOverrides(data.overrides || []);
      setAudits(data.audits || []);
    } catch (e) {
      setError(e instanceof Error ? e.message : "额度策略加载失败");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const createOverride = async (e: FormEvent) => {
    e.preventDefault();
    if (ovBusy) return;
    setOvBusy(true);
    setError("");
    setNotice("");
    try {
      await cloudRequest("/api/v1/admin/quotas", {
        userId: ovUserId.trim(),
        policyKey: ovPolicy,
        customLimit: Number(ovLimit),
        expiresAt: ovExpires.trim() ? new Date(ovExpires).toISOString() : null,
        reason: ovReason.trim(),
      }, "POST");
      setOvUserId("");
      setOvReason("");
      setNotice("已创建用户自定义额度调整并记录审计日志");
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : "创建额度调整失败");
    } finally {
      setOvBusy(false);
    }
  };

  const revokeOverride = async (id: string) => {
    setError("");
    try {
      await cloudRequest(`/api/v1/admin/quotas?id=${encodeURIComponent(id)}`, undefined, "DELETE");
      setNotice("已撤销自定义额度调整");
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : "撤销失败");
    }
  };

  return (
    <div className="admin-users-wb">
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12 }}>
        <div>
          <h2 style={{ margin: 0, fontSize: 16, display: "flex", alignItems: "center", gap: 6 }}>
            <Sliders size={16} /> 统一额度与权益管理中心
          </h2>
          <small style={{ color: "var(--muted)" }}>
            业务额度、基础设施限流、AI 成本预算与附件安全校验分离建模；超级管理员默认享受业务额度无限豁免。
          </small>
        </div>
        <button type="button" className="soft-button" onClick={() => void load()} disabled={loading}>
          <RefreshCw size={14} /> 刷新
        </button>
      </div>

      {error && <p className="moderation-feedback error" role="alert">{error}</p>}
      {notice && <p className="moderation-feedback" role="status">{notice}</p>}

      {loading && !policies.length ? (
        <p className="moderation-empty">正在加载额度策略…</p>
      ) : (
        <>
          <div className="admin-quota-grid">
            {policies.map((policy) => (
              <PolicyEditor
                key={policy.policy_key}
                policy={policy}
                onSaved={(msg) => {
                  setNotice(msg);
                  void load();
                }}
              />
            ))}
          </div>

          <section className="admin-user-detail-section">
            <h3><ShieldCheck size={15} /> 指定用户临时额度调整</h3>
            <form onSubmit={(e) => void createOverride(e)} style={{ display: "grid", gap: 8 }}>
              <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))", gap: 8 }}>
                <input
                  required
                  value={ovUserId}
                  onChange={(e) => setOvUserId(e.target.value)}
                  placeholder="目标用户 UUID"
                />
                <ChoiceSelect
                  label="调整策略"
                  value={ovPolicy}
                  onChange={setOvPolicy}
                  options={policies.map((p) => ({ value: p.policy_key, label: p.label }))}
                />
                <input
                  required
                  type="number"
                  min={0}
                  value={ovLimit}
                  onChange={(e) => setOvLimit(e.target.value)}
                  placeholder="自定义额度值"
                />
                <input
                  type="datetime-local"
                  value={ovExpires}
                  onChange={(e) => setOvExpires(e.target.value)}
                  aria-label="过期时间（可选）"
                />
              </div>
              <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                <input
                  style={{ flex: 1, minWidth: 200 }}
                  required
                  minLength={3}
                  maxLength={500}
                  value={ovReason}
                  onChange={(e) => setOvReason(e.target.value)}
                  placeholder="填写调整原因（必填，3–500 字）"
                />
                <button type="submit" className="primary-button" disabled={ovBusy}>
                  {ovBusy ? "保存中…" : "应用调整"}
                </button>
              </div>
            </form>

            {overrides.length > 0 && (
              <div style={{ display: "grid", gap: 6, marginTop: 8 }}>
                {overrides.map((ov) => (
                  <div key={ov.id} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, fontSize: 12, padding: "6px 0", borderTop: "1px solid var(--line)" }}>
                    <span>
                      <strong>{ov.policy_key}</strong> → {ov.custom_limit} · 用户 {ov.user_id.slice(0, 8)}… · {ov.reason}
                      {ov.expires_at ? ` · 截至 ${new Date(ov.expires_at).toLocaleString("zh-CN")}` : " · 长期"}
                    </span>
                    <button type="button" className="soft-button" onClick={() => void revokeOverride(ov.id)}>
                      撤销
                    </button>
                  </div>
                ))}
              </div>
            )}
          </section>

          {audits.length > 0 && (
            <details className="admin-user-detail-section">
              <summary style={{ cursor: "pointer", fontWeight: 600, fontSize: 13 }}>
                查看最近额度策略变更记录（{audits.length} 条）
              </summary>
              <div style={{ display: "grid", gap: 6, marginTop: 8, fontSize: 12, color: "var(--muted)" }}>
                {audits.map((a) => (
                  <div key={a.id} style={{ borderTop: "1px solid var(--line)", paddingTop: 6 }}>
                    <strong>{a.policy_key}</strong> · {a.reason} · {new Date(a.created_at).toLocaleString("zh-CN")}
                  </div>
                ))}
              </div>
            </details>
          )}
        </>
      )}
    </div>
  );
}
