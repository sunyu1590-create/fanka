"use client";
import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { ArrowLeft, ArrowRight, Clock3, ReceiptText, RefreshCw, ShieldCheck, TicketCheck } from "lucide-react";
import { cloudRequest } from "@/lib/cloud";
import { browserDb } from "@/lib/browser-db";

type OrderItem = {
  source: "afdian" | "code";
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
const sourceLabel = (source: OrderItem["source"]) => source === "afdian" ? "爱发电" : "卡密兑换";

export default function MembershipOrdersPage() {
  const [state, setState] = useState<"loading" | "guest" | "ready" | "error">("loading");
  const [items, setItems] = useState<OrderItem[]>([]);
  const [error, setError] = useState("");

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

  return <main className="page membership-orders-page">
    <Link href="/membership" className="membership-route-back"><ArrowLeft size={17}/>会员与支持</Link>
    <header className="membership-orders-heading">
      <h1><ReceiptText size={24}/>订单记录</h1>
      <p>爱发电订单与卡密兑换记录，按时间倒序展示。</p>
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

    {state === "ready" && (items.length ? <div className="membership-history-list membership-orders-list">
      {items.map((item) => <article key={item.id} className={`membership-order-item membership-order-${item.source}`}>
        <div>
          <strong>{tierLabel(item.tier)} · {item.durationDays} 天</strong>
          <span>{sourceLabel(item.source)} · {item.statusLabel}</span>
        </div>
        <small><Clock3 size={13}/>{dateLabel(item.createdAt)}</small>
        <p>
          {item.amountCents !== null ? `金额 ¥${(item.amountCents / 100).toFixed(2)} · ` : ""}
          {item.source === "code"
            ? (item.status === "queued" ? `预计于 ${dateLabel(item.startsAt)} 开始，至 ${dateLabel(item.expiresAt)}` : `${dateLabel(item.startsAt)} — ${dateLabel(item.expiresAt)}`)
            : (item.reference ? `订单号 ${item.reference}` : "待管理员登记核验")}
        </p>
        {item.detail && <p className="membership-order-detail">{item.detail}</p>}
        {item.source === "code" && <small className="membership-order-tag"><TicketCheck size={12}/>卡密</small>}
      </article>)}
    </div> : <section className="membership-login-required">
      <ReceiptText size={22}/><strong>还没有订单记录</strong>
      <p>完成一次爱发电赞助或卡密兑换后，记录会出现在这里。</p>
      <Link href="/membership/redeem">去兑换激活码 <ArrowRight size={15}/></Link>
    </section>)}
  </main>;
}
