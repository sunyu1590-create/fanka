"use client";
import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { ArrowLeft, ArrowRight, Check, Clock3, Copy, Lock, ReceiptText, RefreshCw, ShieldCheck, TicketCheck } from "lucide-react";
import { cloudRequest } from "@/lib/cloud";
import { browserDb } from "@/lib/browser-db";
import { ALIPAY_CHECKOUT_ENABLED, MEMBERSHIP_SERVICE_PAUSED } from "@/lib/membership-plans";

type OrderItem = {
  source: "afdian" | "code" | "alipay";
  id: string;
  reference: string | null;
  tier: string;
  durationDays: number;
  amountCents: number | null;
  currency: string | null;
  status: string;
  statusLabel: string;
  detail: string | null;
  startsAt: string | null;
  expiresAt: string | null;
  createdAt: string;
};

const tierLabel = (tier: string) => tier === "pro" ? "Pro" : tier === "plus" ? "Plus" : "Free";
const dateLabel = (value: string | null) => value ? new Date(value).toLocaleDateString("zh-CN", { year: "numeric", month: "long", day: "numeric" }) : "—";
const sourceLabel = (source: OrderItem["source"]) => source === "alipay" ? "支付宝" : source === "afdian" ? "爱发电" : "卡密兑换";

export default function MembershipOrdersPage() {
  const [state, setState] = useState<"loading" | "guest" | "ready" | "error">("loading");
  const [items, setItems] = useState<OrderItem[]>([]);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busyId, setBusyId] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const load = useCallback(async () => {
    setState("loading"); setError("");
    try {
      const db = await browserDb();
      const { data } = await db.auth.getSession();
      if (!data.session) { setState("guest"); return; }
      const result = await cloudRequest("/api/v1/membership/orders") as { items?: OrderItem[] } | null;
      if (!result) throw new Error("登录状态已失效，请重新登录");
      setItems(result.items || []);
      setState("ready");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "订单记录暂时读取不到");
      setState("error");
    }
  }, []);

  useEffect(() => { void load(); }, [load]);

  const copyReference = useCallback(async (id: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      window.setTimeout(() => setCopiedId((prev) => (prev === id ? null : prev)), 1800);
    } catch {
      /* 忽略剪贴板受限环境 */
    }
  }, []);

  const syncOrder = useCallback(async (outTradeNo: string) => {
    setBusyId(outTradeNo);
    setNotice("");
    setError("");
    try {
      const res = await cloudRequest(
        `/api/v1/membership/alipay/status?outTradeNo=${encodeURIComponent(outTradeNo)}&sync=1`,
      ) as { businessState?: string; status?: string; message?: string | null };
      if (res.businessState === "PAID" || res.status === "paid") {
        setNotice(`订单 ${outTradeNo} 已确认支付，会员权益已自动生效。`);
      } else if (res.businessState === "CLOSED" || res.status === "closed") {
        setNotice(`订单 ${outTradeNo} 已关闭。`);
      } else {
        setNotice(res.message || `订单 ${outTradeNo} 仍待支付，如已付款请稍候片刻再查。`);
      }
      await load();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "同步状态失败，请稍后重试");
    } finally {
      setBusyId(null);
    }
  }, [load]);

  const closeOrder = useCallback(async (outTradeNo: string) => {
    setBusyId(outTradeNo);
    setNotice("");
    setError("");
    try {
      await cloudRequest("/api/v1/membership/alipay/close", { outTradeNo });
      setNotice(`订单 ${outTradeNo} 已关闭。`);
      await load();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "关闭订单失败，请稍后重试");
      await load();
    } finally {
      setBusyId(null);
    }
  }, [load]);

  return <main className="page membership-orders-page">
    <Link href="/membership" className="membership-route-back"><ArrowLeft size={17}/>会员与支持</Link>
    <header className="membership-orders-heading">
      <h1><ReceiptText size={24}/>订单记录</h1>
    </header>

    {state === "loading" && <p className="membership-auth-state">正在读取订单记录…</p>}

    {state === "guest" && <section className="membership-login-required">
      <ShieldCheck size={22}/><strong>登录后查看</strong>
      <p>订单记录绑定到当前黑卡账号。请先返回黑卡完成登录，再查看。</p>
      <Link href="/">返回黑卡 <ArrowRight size={15}/></Link>
    </section>}

    {state === "error" && <section className="membership-login-required" role="alert">
      <ShieldCheck size={22}/><strong>订单暂时读取不到</strong>
      <p>{error}</p>
      <button type="button" className="membership-submit" onClick={() => void load()}><RefreshCw size={15}/>重试</button>
    </section>}

    {notice && <p className="heika-alipay-order-notice" role="status">{notice}</p>}
    {state === "ready" && error && <p className="heika-membership-error" role="alert">{error}</p>}

    {state === "ready" && (items.length ? <div className="membership-history-list membership-orders-list">
      {items.map((item) => <article key={item.id} className={`membership-order-item membership-order-${item.source} is-status-${item.status}`}>
        <div>
          <strong>{tierLabel(item.tier)} · {item.durationDays} 天</strong>
          <span className={`heika-order-status-pill is-${item.status}`}>{sourceLabel(item.source)} · {item.statusLabel}</span>
        </div>
        <small><Clock3 size={13}/>{dateLabel(item.createdAt)}</small>
        <p className="heika-order-meta-line">
          <span>
            {item.amountCents !== null ? `金额 ¥${(item.amountCents / 100).toFixed(2)} · ` : ""}
            {item.source === "code"
              ? (item.status === "queued" ? `预计于 ${dateLabel(item.startsAt)} 开始，至 ${dateLabel(item.expiresAt)}` : `${dateLabel(item.startsAt)} — ${dateLabel(item.expiresAt)}`)
              : (item.reference ? `订单号 ${item.reference}` : "待管理员登记核验")}
          </span>
          {item.reference && (
            <button type="button" className="heika-alipay-copy-btn" onClick={() => void copyReference(item.id, item.reference!)}>
              {copiedId === item.id ? <><Check size={12}/>已复制</> : <><Copy size={12}/>复制</>}
            </button>
          )}
        </p>
        {item.detail && <p className="membership-order-detail">{item.detail}</p>}
        {item.source === "alipay" && item.status === "pending" && (
          <div className="heika-order-actions">
            <button type="button" className="heika-alipay-primary-btn is-sm" disabled={busyId === item.id} onClick={() => void syncOrder(item.id)}>
              <RefreshCw size={13} className={busyId === item.id ? "is-spinning" : ""}/>
              {busyId === item.id ? "核对中…" : "同步支付状态"}
            </button>
            <button type="button" className="heika-alipay-ghost-btn is-sm" disabled={busyId === item.id} onClick={() => void closeOrder(item.id)}>
              关闭订单
            </button>
          </div>
        )}
        {item.source === "code" && <small className="membership-order-tag"><TicketCheck size={12}/>卡密</small>}
      </article>)}
    </div> : <section className="membership-login-required">
      <ReceiptText size={22}/><strong>还没有订单记录</strong>
      <p>{ALIPAY_CHECKOUT_ENABLED ? "通过支付宝开通 Plus / Pro 会员后，订单与支付状态会出现在这里。" : "完成一次爱发电赞助或卡密兑换后，记录会出现在这里。"}</p>
      {ALIPAY_CHECKOUT_ENABLED ? (
        <Link href="/membership">前往会员中心开通 <ArrowRight size={15}/></Link>
      ) : MEMBERSHIP_SERVICE_PAUSED ? (
        <button type="button" className="heika-membership-locked-btn" disabled aria-disabled="true"><Lock size={14}/>暂停兑换</button>
      ) : (
        <Link href="/membership/redeem">去兑换激活码 <ArrowRight size={15}/></Link>
      )}
    </section>)}
  </main>;
}
