"use client";

import { FormEvent, useCallback, useEffect, useState } from "react";
import { useAdminToastSync } from "./admin/AdminUIKit";
import { cloudRequest } from "@/lib/cloud";
import ChoiceSelect from "./ChoiceSelect";

type Advertiser = { id: string; name: string };
type Invoice = {
  id: string; period_start: string; period_end: string;
  impressions: number; clicks: number; amount_cents: number;
  status: string; locked_at: string | null; exported_at: string | null; created_at: string;
  advertiser?: { name: string } | { name: string }[] | null;
};

const one = <T,>(v: T | T[] | null | undefined): T | null => (Array.isArray(v) ? v[0] ?? null : v ?? null);
const yuan = (cents: number) => `¥${(cents / 100).toFixed(2)}`;
const today = () => new Date().toISOString().slice(0, 10);
const monthAgo = () => new Date(Date.now() - 30 * 86400_000).toISOString().slice(0, 10);

export default function AdminAdsBilling() {
  const [invoices, setInvoices] = useState<Invoice[]>([]);
  const [advertisers, setAdvertisers] = useState<Advertiser[]>([]);
  const [advertiserId, setAdvertiserId] = useState("");
  const [periodStart, setPeriodStart] = useState(monthAgo());
  const [periodEnd, setPeriodEnd] = useState(today());
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  useAdminToastSync(notice, error);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    setError("");
    try {
      const [inv, adv] = await Promise.all([
        cloudRequest("/api/v1/admin/ads/invoices") as Promise<{ items: Invoice[] } | null>,
        cloudRequest("/api/v1/admin/ads/advertisers") as Promise<{ items: Advertiser[] } | null>,
      ]);
      setInvoices(inv?.items || []);
      setAdvertisers(adv?.items || []);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "结算数据加载失败");
    }
  }, []);

  useEffect(() => { void load(); }, [load]);

  const generate = async (e: FormEvent) => {
    e.preventDefault(); if (busy || !advertiserId) return; setBusy(true); setError(""); setNotice("");
    try {
      const result = await cloudRequest("/api/v1/admin/ads/invoices", { advertiserId, periodStart, periodEnd }) as { id: string; amount_cents: number } | null;
      setNotice(`结算单已生成，金额 ${yuan(result?.amount_cents ?? 0)}（draft，锁定前可重新生成）`);
      await load();
    } catch (cause) { setError(cause instanceof Error ? cause.message : "结算单生成失败"); } finally { setBusy(false); }
  };

  const lock = async (id: string) => {
    setError(""); setNotice("");
    try { await cloudRequest("/api/v1/admin/ads/invoices", { id }, "PATCH"); setNotice("结算单已锁定，该周期不再接受明细变更"); await load(); }
    catch (cause) { setError(cause instanceof Error ? cause.message : "锁定失败"); }
  };

  const exportCsv = async (id: string) => {
    setError("");
    try {
      // 走浏览器直接下载（带鉴权 cookie / token 由 cloudRequest 完成不了附件下载，使用临时 a 标签）
      const a = document.createElement("a");
      a.href = `/api/v1/admin/ads/invoices?export=${id}`;
      a.download = "";
      document.body.appendChild(a);
      a.click();
      a.remove();
    } catch (cause) { setError(cause instanceof Error ? cause.message : "导出失败"); }
  };

  return (
    <div className="membership-admin-panel">
      {error ? <p className="membership-admin-error" role="alert">{error}</p> : null}
      {notice ? <p className="membership-admin-notice">{notice}</p> : null}

      <section>
        <h3>生成结算单</h3>
        <form className="membership-admin-form" onSubmit={generate}>
          <ChoiceSelect label="广告主" value={advertiserId} onChange={setAdvertiserId} placeholder="选择广告主" options={[{value:"",label:"选择广告主"},...advertisers.map((a) => ({value:a.id,label:a.name}))]}/>
          <input type="date" value={periodStart} onChange={(e) => setPeriodStart(e.target.value)} required />
          <input type="date" value={periodEnd} onChange={(e) => setPeriodEnd(e.target.value)} required />
          <button type="submit" disabled={busy}>生成 draft</button>
        </form>
      </section>

      <section>
        <h3>结算单列表</h3>
        {invoices.length ? (
          <ul>
            {invoices.map((inv) => (
              <li key={inv.id}>
                {one(inv.advertiser)?.name || "—"} · {inv.period_start} ~ {inv.period_end} · 曝光 {inv.impressions} · 点击 {inv.clicks} · {yuan(inv.amount_cents)} · {inv.status}
                {inv.status === "draft" ? <button type="button" onClick={() => void lock(inv.id)}>锁定</button> : null}
                <button type="button" onClick={() => void exportCsv(inv.id)}>导出 CSV</button>
              </li>
            ))}
          </ul>
        ) : <p className="membership-admin-empty">还没有数据</p>}
      </section>
    </div>
  );
}
