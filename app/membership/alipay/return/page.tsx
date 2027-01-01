"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { ArrowLeft, Check, CheckCircle2, Clock3, Copy, ReceiptText, RefreshCw, ShieldCheck, XCircle } from "lucide-react";
import { cloudRequest } from "@/lib/cloud";
import { browserDb } from "@/lib/browser-db";

type OrderStatusPayload = {
  outTradeNo: string;
  tradeNo: string | null;
  tier: "plus" | "pro";
  durationDays: number;
  totalAmount: string;
  status: "pending" | "paid" | "closed" | "refunded";
  businessState: "PAID" | "PENDING_PAYMENT" | "CLOSED" | "UNKNOWN";
  environment: "sandbox" | "production";
  paidAt: string | null;
  message: string | null;
};

const POLL_DELAYS_MS = [2000, 3000, 4000, 5000, 5000, 5000, 5000];
const MAX_AUTO_ATTEMPTS = POLL_DELAYS_MS.length + 1;
const tierLabel = (tier: string) => (tier === "pro" ? "Pro" : "Plus");
const formatDateTime = (value: string | null) =>
  value ? new Date(value).toLocaleString("zh-CN", { year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit" }) : null;

export default function AlipayReturnPage() {
  const [outTradeNo, setOutTradeNo] = useState("");
  const [embedded, setEmbedded] = useState(false);
  const [hasSession, setHasSession] = useState<boolean | null>(null);
  const [loading, setLoading] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [autoPollingDone, setAutoPollingDone] = useState(false);
  const [order, setOrder] = useState<OrderStatusPayload | null>(null);
  const [error, setError] = useState("");
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const timerRef = useRef<number | null>(null);

  const stopTimer = useCallback(() => {
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
  }, []);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const id = (params.get("out_trade_no") || params.get("outTradeNo") || "").trim();
    setOutTradeNo(id);
    setEmbedded(params.get("app") === "1");
    let active = true;
    void browserDb()
      .then(async (db) => {
        const { data } = await db.auth.getSession();
        if (active) setHasSession(Boolean(data.session?.user.id));
      })
      .catch(() => {
        if (active) setHasSession(false);
      });
    return () => {
      active = false;
      stopTimer();
    };
  }, [stopTimer]);

  const checkStatus = useCallback(async (orderId: string, currentAttempt: number, allowAutoRetry: boolean) => {
    if (!orderId) return;
    stopTimer();
    setLoading(true);
    setError("");
    setAttempt(currentAttempt);
    try {
      const data = (await cloudRequest(
        `/api/v1/membership/alipay/status?outTradeNo=${encodeURIComponent(orderId)}&sync=1`,
      )) as OrderStatusPayload;
      setOrder(data);
      const settled =
        data.businessState === "PAID"
        || data.businessState === "CLOSED"
        || data.status === "paid"
        || data.status === "closed"
        || data.status === "refunded";
      if (settled) {
        setAutoPollingDone(true);
        return;
      }
      if (allowAutoRetry && currentAttempt < MAX_AUTO_ATTEMPTS) {
        const delay = POLL_DELAYS_MS[currentAttempt - 1] ?? 5000;
        timerRef.current = window.setTimeout(() => {
          void checkStatus(orderId, currentAttempt + 1, true);
        }, delay);
      } else {
        setAutoPollingDone(true);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "暂时无法查询订单状态，请稍后重试");
      setAutoPollingDone(true);
    } finally {
      setLoading(false);
    }
  }, [stopTimer]);

  useEffect(() => {
    if (!outTradeNo || hasSession !== true) return;
    setAutoPollingDone(false);
    void checkStatus(outTradeNo, 1, true);
  }, [checkStatus, hasSession, outTradeNo]);

  const copyText = useCallback(async (key: string, value: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedKey(key);
      window.setTimeout(() => setCopiedKey((prev) => (prev === key ? null : prev)), 1800);
    } catch {
      /* 忽略剪贴板受限环境 */
    }
  }, []);

  // 同步回跳参数仅作为页面提示，不直接判定付款成功；统一以服务端交易查询或验签通知结果为准。
  const isPaid = order?.businessState === "PAID" || order?.status === "paid" || order?.status === "refunded";
  const isClosed = order?.businessState === "CLOSED" || order?.status === "closed";

  return (
    <main className={`page membership-route-page${embedded ? " is-app-embed" : ""}`}>
      {!embedded && (
        <Link href="/membership" className="membership-route-back">
          <ArrowLeft size={17} />
          返回会员中心
        </Link>
      )}

      <section className="heika-membership hm-panel heika-alipay-return-card">
        {!outTradeNo ? (
          <div className="heika-alipay-return-body">
            <div className="heika-alipay-return-head is-pending">
              <Clock3 size={24} />
              <h2>支付宝付款结果</h2>
            </div>
            <p className="heika-alipay-return-desc">
              当前页面未携带订单编号。如果你刚刚完成付款，请前往订单记录查看最新状态。
            </p>
            <div className="heika-alipay-return-actions">
              <Link href="/membership/orders" className="heika-alipay-primary-btn">
                <ReceiptText size={15} />查看订单记录
              </Link>
              <Link href="/membership" className="heika-alipay-ghost-btn">
                返回会员中心
              </Link>
            </div>
          </div>
        ) : hasSession === false ? (
          <div className="heika-alipay-return-body">
            <div className="heika-alipay-return-head is-pending">
              <ShieldCheck size={24} />
              <h2>登录后确认支付结果</h2>
            </div>
            <p className="heika-alipay-return-desc">
              订单号：<code className="heika-alipay-order-code">{outTradeNo}</code>。支付完成后请登录你的黑卡账号，由服务端安全核验并显示最新会员状态。
            </p>
            <div className="heika-alipay-return-actions">
              <Link href="/" className="heika-alipay-primary-btn">返回登录</Link>
              <Link href="/membership/orders" className="heika-alipay-ghost-btn">订单记录</Link>
            </div>
          </div>
        ) : isPaid && order ? (
          <div className="heika-alipay-return-body">
            <div className="heika-alipay-return-head is-paid">
              <CheckCircle2 size={28} />
              <div>
                <h2>{order.status === "refunded" ? "订单已退款" : "支付成功，会员已生效"}</h2>
                <p>黑卡 {tierLabel(order.tier)} 会员（{order.durationDays} 天）已完成服务端验签核对。</p>
              </div>
            </div>
            <dl className="heika-alipay-return-meta">
              <dt>实付金额</dt>
              <dd className="is-amount">¥{order.totalAmount}</dd>
              <dt>商户订单号</dt>
              <dd>
                <code>{order.outTradeNo}</code>
                <button type="button" className="heika-alipay-copy-btn" onClick={() => void copyText("out", order.outTradeNo)}>
                  {copiedKey === "out" ? <><Check size={12} />已复制</> : <><Copy size={12} />复制</>}
                </button>
              </dd>
              {order.tradeNo ? (
                <>
                  <dt>支付宝交易号</dt>
                  <dd>
                    <code>{order.tradeNo}</code>
                    <button type="button" className="heika-alipay-copy-btn" onClick={() => void copyText("trade", order.tradeNo!)}>
                      {copiedKey === "trade" ? <><Check size={12} />已复制</> : <><Copy size={12} />复制</>}
                    </button>
                  </dd>
                </>
              ) : null}
              {formatDateTime(order.paidAt) ? (
                <>
                  <dt>支付时间</dt>
                  <dd>{formatDateTime(order.paidAt)}</dd>
                </>
              ) : null}
            </dl>
            <div className="heika-alipay-return-actions">
              <Link href="/membership" className="heika-alipay-primary-btn">
                返回会员中心
              </Link>
              <Link href="/membership/orders" className="heika-alipay-ghost-btn">
                <ReceiptText size={15} />查看订单记录
              </Link>
            </div>
          </div>
        ) : isClosed && order ? (
          <div className="heika-alipay-return-body">
            <div className="heika-alipay-return-head is-closed">
              <XCircle size={26} />
              <div>
                <h2>交易已关闭</h2>
                <p>如需开通黑卡会员，可返回会员中心重新发起付款。</p>
              </div>
            </div>
            <p className="heika-alipay-return-desc">
              订单号：<code className="heika-alipay-order-code">{order.outTradeNo}</code>
            </p>
            <div className="heika-alipay-return-actions">
              <Link href="/membership" className="heika-alipay-primary-btn">
                重新选择方案
              </Link>
              <Link href="/membership/orders" className="heika-alipay-ghost-btn">
                查看订单记录
              </Link>
            </div>
          </div>
        ) : (
          <div className="heika-alipay-return-body">
            <div className="heika-alipay-return-head is-pending">
              <RefreshCw size={24} className={loading || !autoPollingDone ? "is-spinning" : ""} />
              <div>
                <h2>正在确认支付结果</h2>
                <p>
                  {!autoPollingDone
                    ? `正在自动与支付宝核对（第 ${Math.max(1, attempt)}/${MAX_AUTO_ATTEMPTS} 次）…`
                    : "如已完成付款，通知通常会在几秒内同步，你也可以点击下方按钮重新查询。"}
                </p>
              </div>
            </div>
            <p className="heika-alipay-return-desc">
              订单号：<code className="heika-alipay-order-code">{outTradeNo}</code>
              <button type="button" className="heika-alipay-copy-btn" onClick={() => void copyText("pending", outTradeNo)}>
                {copiedKey === "pending" ? <><Check size={12} />已复制</> : <><Copy size={12} />复制</>}
              </button>
            </p>
            {error ? (
              <p className="heika-membership-error" role="alert">{error}</p>
            ) : order?.message ? (
              <p className="heika-alipay-return-note">{order.message}</p>
            ) : null}
            <div className="heika-alipay-return-actions">
              <button
                type="button"
                className="heika-alipay-primary-btn"
                onClick={() => {
                  setAutoPollingDone(false);
                  void checkStatus(outTradeNo, 1, true);
                }}
                disabled={loading}
              >
                <RefreshCw size={15} className={loading ? "is-spinning" : ""} />
                {loading ? "核对中…" : "重新查询状态"}
              </button>
              <Link href="/membership/orders" className="heika-alipay-ghost-btn">
                <ReceiptText size={15} />订单记录
              </Link>
              <Link href="/membership" className="heika-alipay-ghost-btn">
                返回会员中心
              </Link>
            </div>
          </div>
        )}
      </section>
    </main>
  );
}
