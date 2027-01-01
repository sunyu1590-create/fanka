"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import {
  AlertTriangle,
  Check,
  Copy,
  Download,
  Eye,
  RefreshCw,
  RotateCcw,
  Search,
  ShieldCheck,
  X,
  XCircle,
} from "lucide-react";
import { cloudFetch, cloudRequest } from "@/lib/cloud";
import { confirmInApp } from "@/lib/in-app-dialog";

type AlipayStats = {
  todayRevenueCents: number;
  monthRevenueCents: number;
  totalRevenueCents: number;
  refundedCents: number;
  paidCount: number;
  pendingCount: number;
  closedCount: number;
  issueCount: number;
};

type AlipayOrderItem = {
  out_trade_no: string;
  trade_no: string | null;
  user_id: string;
  user_nickname: string;
  user_current_tier: string;
  tier: "plus" | "pro";
  duration_days: number;
  amount_cents: number;
  refunded_cents: number;
  currency: string;
  subject: string;
  app_id: string;
  environment: "sandbox" | "production";
  status: "pending" | "paid" | "closed" | "refunded";
  trade_status: string | null;
  paid_at: string | null;
  closed_at: string | null;
  last_queried_at: string | null;
  last_error: string | null;
  created_at: string;
  updated_at: string;
};

type NotifyEventRow = {
  id: number;
  notify_id: string;
  out_trade_no: string;
  trade_no: string | null;
  trade_status: string | null;
  event_kind: string;
  raw_params: Record<string, unknown>;
  received_at: string;
};

type RefundRow = {
  out_request_no: string;
  out_trade_no: string;
  trade_no: string | null;
  refund_amount_cents: number;
  refund_fee_cents: number | null;
  refund_reason: string | null;
  fund_change: string | null;
  status: "pending" | "success" | "failed";
  requested_by: string | null;
  last_queried_at: string | null;
  last_error: string | null;
  created_at: string;
  updated_at: string;
};

type OrderDetailPayload = {
  order: AlipayOrderItem;
  profile: { id: string; nickname: string | null; membership_tier: string | null } | null;
  notifyEvents: NotifyEventRow[];
  refunds: RefundRow[];
};

const yuan = (cents: number) => `¥${(Number(cents || 0) / 100).toLocaleString("zh-CN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const tierText = (tier: string) => (tier === "pro" ? "Pro" : tier === "plus" ? "Plus" : "Free");
const statusText = (status: string) =>
  status === "paid"
    ? "已支付"
    : status === "pending"
      ? "待支付"
      : status === "closed"
        ? "已关闭"
        : status === "refunded"
          ? "已退款"
          : status;
const refundStatusText = (status: string) =>
  status === "success" ? "退款成功" : status === "failed" ? "退款失败" : "处理中";
const eventKindText = (kind: string) =>
  kind === "payment" ? "支付通知" : kind === "refund" ? "退款通知" : kind === "close" ? "关单通知" : "其他";
const fmtTime = (value: string | null) =>
  value
    ? new Date(value).toLocaleString("zh-CN", {
        timeZone: "Asia/Shanghai",
        year: "numeric",
        month: "2-digit",
        day: "2-digit",
        hour: "2-digit",
        minute: "2-digit",
      })
    : "—";

type StatusFilter = "all" | "paid" | "pending" | "closed" | "refunded" | "issue";

const STATUS_TABS: Array<{ key: StatusFilter; label: string }> = [
  { key: "all", label: "全部" },
  { key: "paid", label: "已支付" },
  { key: "pending", label: "待支付" },
  { key: "closed", label: "已关闭" },
  { key: "refunded", label: "已退款" },
  { key: "issue", label: "异常" },
];

export default function AdminAlipayOrders({ onNotify }: { onNotify?: (message: string, isError?: boolean) => void }) {
  const [stats, setStats] = useState<AlipayStats | null>(null);
  const [items, setItems] = useState<AlipayOrderItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("all");
  const [tierFilter, setTierFilter] = useState<"all" | "plus" | "pro">("all");
  const [queryInput, setQueryInput] = useState("");
  const [activeQuery, setActiveQuery] = useState("");
  const [fromDate, setFromDate] = useState("");
  const [toDate, setToDate] = useState("");
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [exporting, setExporting] = useState(false);

  const [detail, setDetail] = useState<OrderDetailPayload | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);

  const [refundTarget, setRefundTarget] = useState<AlipayOrderItem | null>(null);
  const [refundYuan, setRefundYuan] = useState("");
  const [refundReason, setRefundReason] = useState("");
  const [refundBusy, setRefundBusy] = useState(false);
  const [refundError, setRefundError] = useState("");

  const notify = useCallback(
    (msg: string, isError = false) => {
      if (isError) setError(msg);
      else setError("");
      onNotify?.(msg, isError);
    },
    [onNotify],
  );

  const buildQueryParams = useCallback(
    (overrides?: { exportCsv?: boolean }) => {
      const qs = new URLSearchParams();
      if (statusFilter === "issue") qs.set("issueOnly", "1");
      else if (statusFilter !== "all") qs.set("status", statusFilter);
      if (tierFilter !== "all") qs.set("tier", tierFilter);
      if (activeQuery.trim()) qs.set("q", activeQuery.trim());
      if (fromDate) qs.set("from", fromDate);
      if (toDate) qs.set("to", toDate);
      if (overrides?.exportCsv) qs.set("export", "csv");
      else qs.set("limit", "100");
      return qs.toString();
    },
    [activeQuery, fromDate, statusFilter, tierFilter, toDate],
  );

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const res = (await cloudRequest(`/api/v1/admin/membership/alipay?${buildQueryParams()}`)) as {
        stats: AlipayStats;
        items: AlipayOrderItem[];
      } | null;
      if (!res) throw new Error("管理员会话已失效");
      setStats(res.stats);
      setItems(res.items || []);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "支付宝订单加载失败");
    } finally {
      setLoading(false);
    }
  }, [buildQueryParams]);

  useEffect(() => {
    void load();
  }, [load]);

  const copyText = useCallback(async (key: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      window.setTimeout(() => setCopiedKey((prev) => (prev === key ? null : prev)), 1600);
    } catch {
      /* 忽略受限剪贴板 */
    }
  }, []);

  const openDetail = useCallback(async (outTradeNo: string) => {
    setDetailLoading(true);
    try {
      const data = (await cloudRequest(`/api/v1/admin/membership/alipay/${encodeURIComponent(outTradeNo)}`)) as OrderDetailPayload | null;
      if (!data) throw new Error("管理员会话已失效");
      setDetail(data);
    } catch (cause) {
      notify(cause instanceof Error ? cause.message : "读取订单详情失败", true);
    } finally {
      setDetailLoading(false);
    }
  }, [notify]);

  const syncOrder = useCallback(async (outTradeNo: string) => {
    setBusyKey(`sync:${outTradeNo}`);
    try {
      const res = (await cloudRequest(`/api/v1/admin/membership/alipay/${encodeURIComponent(outTradeNo)}`, {
        action: "sync",
      })) as { businessState?: string; queryMessage?: string | null };
      const label =
        res.businessState === "PAID"
          ? "已支付（权益已同步）"
          : res.businessState === "CLOSED"
            ? "已关闭"
            : res.queryMessage || "仍待支付";
      notify(`订单 ${outTradeNo} 核对完成：${label}`);
      await load();
      if (detail?.order.out_trade_no === outTradeNo) await openDetail(outTradeNo);
    } catch (cause) {
      notify(cause instanceof Error ? cause.message : "查单同步失败", true);
    } finally {
      setBusyKey(null);
    }
  }, [detail, load, notify, openDetail]);

  const closeOrder = useCallback(async (outTradeNo: string) => {
    const ok = await confirmInApp(
      `确认关闭未支付订单 ${outTradeNo} 吗？关闭前系统会自动再核对一次支付状态。`,
      {
        title: "关闭未支付订单",
        confirmLabel: "确认关单",
        cancelLabel: "取消",
        danger: true,
      },
    );
    if (!ok) return;
    setBusyKey(`close:${outTradeNo}`);
    try {
      await cloudRequest(`/api/v1/admin/membership/alipay/${encodeURIComponent(outTradeNo)}`, {
        action: "close",
      });
      notify(`订单 ${outTradeNo} 已关闭`);
      await load();
      if (detail?.order.out_trade_no === outTradeNo) await openDetail(outTradeNo);
    } catch (cause) {
      notify(cause instanceof Error ? cause.message : "关闭订单失败", true);
      await load();
    } finally {
      setBusyKey(null);
    }
  }, [detail, load, notify, openDetail]);

  const openRefundModal = (item: AlipayOrderItem) => {
    const remaining = Math.max(0, item.amount_cents - item.refunded_cents);
    setRefundTarget(item);
    setRefundYuan((remaining / 100).toFixed(2));
    setRefundReason("");
    setRefundError("");
  };

  const submitRefund = async (event: FormEvent) => {
    event.preventDefault();
    if (!refundTarget || refundBusy) return;
    const remaining = Math.max(0, refundTarget.amount_cents - refundTarget.refunded_cents);
    const parsed = Number(refundYuan.trim());
    if (!Number.isFinite(parsed) || parsed <= 0) {
      setRefundError("请输入有效的退款金额（元）");
      return;
    }
    const cents = Math.round(parsed * 100);
    if (cents <= 0 || cents > remaining) {
      setRefundError(`退款金额须在 ¥0.01 至 ${yuan(remaining)} 之间`);
      return;
    }
    const reason = refundReason.trim();
    if (reason.length < 2) {
      setRefundError("请填写至少 2 个字的退款原因");
      return;
    }
    setRefundBusy(true);
    setRefundError("");
    try {
      const res = (await cloudRequest("/api/v1/membership/alipay/refund", {
        outTradeNo: refundTarget.out_trade_no,
        refundAmountCents: cents,
        refundReason: reason,
      })) as { status?: string; outRequestNo?: string };
      notify(`退款请求已提交（${res.outRequestNo || ""}）：${res.status || "处理中"}`);
      const targetNo = refundTarget.out_trade_no;
      setRefundTarget(null);
      await load();
      if (detail?.order.out_trade_no === targetNo) await openDetail(targetNo);
    } catch (cause) {
      setRefundError(cause instanceof Error ? cause.message : "发起退款失败");
    } finally {
      setRefundBusy(false);
    }
  };

  const queryRefund = async (refund: RefundRow) => {
    setBusyKey(`refundq:${refund.out_request_no}`);
    try {
      const res = (await cloudRequest("/api/v1/membership/alipay/refund/query", {
        outTradeNo: refund.out_trade_no,
        tradeNo: refund.trade_no || undefined,
        outRequestNo: refund.out_request_no,
      })) as { refundStatus?: string };
      notify(`退款 ${refund.out_request_no} 最新状态：${res.refundStatus || "已刷新"}`);
      await load();
      await openDetail(refund.out_trade_no);
    } catch (cause) {
      notify(cause instanceof Error ? cause.message : "查询退款失败", true);
    } finally {
      setBusyKey(null);
    }
  };

  const exportCsv = async () => {
    setExporting(true);
    try {
      const res = await cloudFetch(`/api/v1/admin/membership/alipay?${buildQueryParams({ exportCsv: true })}`);
      if (!res.ok) {
        const payload = (await res.json().catch(() => ({}))) as { error?: string };
        throw new Error(payload.error || "导出 CSV 失败");
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `heika-alipay-orders-${new Date().toISOString().slice(0, 10)}.csv`;
      a.click();
      URL.revokeObjectURL(url);
      notify("CSV 账单已开始下载");
    } catch (cause) {
      notify(cause instanceof Error ? cause.message : "导出失败", true);
    } finally {
      setExporting(false);
    }
  };

  return (
    <section className="membership-admin-panel ap-alipay-panel" aria-label="支付宝订单与对账">
      <div className="ap-alipay-head">
        <div>
          <h2><ShieldCheck size={16} /> 支付宝正式订单</h2>
          <p className="membership-admin-muted">支持查单补单、关单、退款、查看异步回调日志与导出 CSV 账单（北京时间统计）。</p>
        </div>
        <div className="ap-alipay-head-actions">
          <button type="button" className="soft-button" onClick={() => void exportCsv()} disabled={exporting || loading}>
            <Download size={14} />{exporting ? "导出中…" : "导出 CSV"}
          </button>
          <button type="button" className="soft-button" onClick={() => void load()} disabled={loading}>
            <RefreshCw size={14} className={loading ? "is-spinning" : ""} />刷新
          </button>
        </div>
      </div>

      {stats && (
        <div className="ap-alipay-kpis">
          <div className="ap-alipay-kpi">
            <span>今日净收入</span>
            <strong className="ap-mono">{yuan(stats.todayRevenueCents)}</strong>
          </div>
          <div className="ap-alipay-kpi">
            <span>本月净收入</span>
            <strong className="ap-mono">{yuan(stats.monthRevenueCents)}</strong>
          </div>
          <div className="ap-alipay-kpi">
            <span>累计净收入</span>
            <strong className="ap-mono">{yuan(stats.totalRevenueCents)}</strong>
          </div>
          <div className="ap-alipay-kpi">
            <span>已支付单数</span>
            <strong className="ap-mono">{stats.paidCount}</strong>
          </div>
          <div className="ap-alipay-kpi">
            <span>待支付 / 已关</span>
            <strong className="ap-mono">{stats.pendingCount} / {stats.closedCount}</strong>
          </div>
          <div className={`ap-alipay-kpi${stats.issueCount > 0 ? " is-warn" : ""}`}>
            <span>累计退款 / 异常</span>
            <strong className="ap-mono">{yuan(stats.refundedCents)} · {stats.issueCount}</strong>
          </div>
        </div>
      )}

      <div className="ap-alipay-filters">
        <div className="ap-alipay-status-tabs" role="tablist" aria-label="订单状态筛选">
          {STATUS_TABS.map((tab) => (
            <button
              key={tab.key}
              type="button"
              role="tab"
              aria-selected={statusFilter === tab.key}
              className={`ap-alipay-tab${statusFilter === tab.key ? " is-active" : ""}`}
              onClick={() => setStatusFilter(tab.key)}
            >
              {tab.label}
              {tab.key === "issue" && stats && stats.issueCount > 0 ? <em>{stats.issueCount}</em> : null}
            </button>
          ))}
        </div>

        <form
          className="ap-alipay-search-row"
          onSubmit={(event) => {
            event.preventDefault();
            setActiveQuery(queryInput.trim());
          }}
        >
          <input
            value={queryInput}
            onChange={(event) => setQueryInput(event.target.value)}
            placeholder="搜商户单号 / 支付宝交易号 / 昵称 / 用户 UUID"
            aria-label="搜索支付宝订单"
          />
          <select
            value={tierFilter}
            onChange={(event) => setTierFilter(event.target.value as "all" | "plus" | "pro")}
            aria-label="筛选套餐"
          >
            <option value="all">全部套餐</option>
            <option value="plus">Plus</option>
            <option value="pro">Pro</option>
          </select>
          <input type="date" value={fromDate} onChange={(event) => setFromDate(event.target.value)} aria-label="开始日期" />
          <input type="date" value={toDate} onChange={(event) => setToDate(event.target.value)} aria-label="结束日期" />
          <button type="submit" className="soft-button"><Search size={14} />筛选</button>
          {(activeQuery || fromDate || toDate || tierFilter !== "all" || statusFilter !== "all") && (
            <button
              type="button"
              className="soft-button"
              onClick={() => {
                setQueryInput("");
                setActiveQuery("");
                setFromDate("");
                setToDate("");
                setTierFilter("all");
                setStatusFilter("all");
              }}
            >
              重置
            </button>
          )}
        </form>
      </div>

      {error && <p className="ap-alipay-error" role="alert">{error}</p>}

      {loading && !items.length ? (
        <p className="moderation-empty">正在读取支付宝订单…</p>
      ) : !items.length ? (
        <p className="moderation-empty">当前筛选条件下没有支付宝订单。</p>
      ) : (
        <div className="ap-alipay-table-wrap">
          <table className="ap-alipay-table">
            <thead>
              <tr>
                <th>商户单号 / 交易号</th>
                <th>用户</th>
                <th>套餐</th>
                <th>金额</th>
                <th>状态</th>
                <th>时间（北京）</th>
                <th>操作</th>
              </tr>
            </thead>
            <tbody>
              {items.map((item) => {
                const remaining = Math.max(0, item.amount_cents - item.refunded_cents);
                const canRefund = (item.status === "paid" || item.status === "refunded") && remaining > 0;
                return (
                  <tr key={item.out_trade_no}>
                    <td>
                      <div className="ap-alipay-order-no">
                        <code className="ap-mono">{item.out_trade_no}</code>
                        <button type="button" className="ap-alipay-icon-btn" aria-label="复制商户订单号" onClick={() => void copyText(item.out_trade_no, item.out_trade_no)}>
                          {copiedKey === item.out_trade_no ? <Check size={12} /> : <Copy size={12} />}
                        </button>
                      </div>
                      {item.trade_no ? <small className="ap-mono ap-alipay-sub">支付宝 {item.trade_no}</small> : null}
                      {item.last_error ? (
                        <small className="ap-alipay-sub is-err"><AlertTriangle size={11} /> {item.last_error}</small>
                      ) : null}
                    </td>
                    <td>
                      <strong>{item.user_nickname}</strong>
                      <small className="ap-mono ap-alipay-sub">{item.user_id.slice(0, 8)}…</small>
                    </td>
                    <td>{tierText(item.tier)} · {item.duration_days}天</td>
                    <td className="ap-mono">
                      <strong>{yuan(item.amount_cents)}</strong>
                      {item.refunded_cents > 0 ? <small className="ap-alipay-sub is-warn">已退 {yuan(item.refunded_cents)}</small> : null}
                    </td>
                    <td>
                      <span className={`ap-alipay-pill is-${item.status}`}>{statusText(item.status)}</span>
                      {item.environment === "sandbox" ? <small className="ap-alipay-sub">沙箱</small> : null}
                    </td>
                    <td>
                      <span className="ap-mono">{fmtTime(item.created_at)}</span>
                      {item.paid_at ? <small className="ap-mono ap-alipay-sub">付 {fmtTime(item.paid_at)}</small> : null}
                    </td>
                    <td>
                      <div className="ap-alipay-actions">
                        <button type="button" onClick={() => void openDetail(item.out_trade_no)} disabled={detailLoading}>
                          <Eye size={12} />详情
                        </button>
                        {item.status === "pending" && (
                          <>
                            <button type="button" onClick={() => void syncOrder(item.out_trade_no)} disabled={busyKey === `sync:${item.out_trade_no}`}>
                              <RefreshCw size={12} />{busyKey === `sync:${item.out_trade_no}` ? "查单中" : "同步"}
                            </button>
                            <button type="button" className="is-danger" onClick={() => void closeOrder(item.out_trade_no)} disabled={busyKey === `close:${item.out_trade_no}`}>
                              <XCircle size={12} />关单
                            </button>
                          </>
                        )}
                        {canRefund && (
                          <button type="button" className="is-danger" onClick={() => openRefundModal(item)}>
                            <RotateCcw size={12} />退款
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {detail && (
        <div
          className="ap-alipay-modal-backdrop"
          role="presentation"
          onClick={(event) => {
            if (event.target === event.currentTarget) setDetail(null);
          }}
        >
          <div className="ap-alipay-modal is-wide" role="dialog" aria-modal="true" aria-label="支付宝订单详情">
            <div className="ap-alipay-modal-head">
              <div>
                <h3>订单详情 · <span className="ap-mono">{detail.order.out_trade_no}</span></h3>
                <small>{detail.order.subject} · {detail.order.environment === "production" ? "生产环境" : "沙箱环境"}</small>
              </div>
              <button type="button" className="ap-alipay-icon-btn" aria-label="关闭详情" onClick={() => setDetail(null)}>
                <X size={16} />
              </button>
            </div>

            <div className="ap-alipay-detail-grid">
              <div><span>订单状态</span><strong className={`ap-alipay-pill is-${detail.order.status}`}>{statusText(detail.order.status)}</strong></div>
              <div><span>支付宝交易号</span><strong className="ap-mono">{detail.order.trade_no || "—"}</strong></div>
              <div><span>购买用户</span><strong>{detail.profile?.nickname || "探索者"} ({detail.order.user_id.slice(0, 8)}…)</strong></div>
              <div><span>金额 / 已退</span><strong className="ap-mono">{yuan(detail.order.amount_cents)} / {yuan(detail.order.refunded_cents)}</strong></div>
              <div><span>下单时间</span><strong className="ap-mono">{fmtTime(detail.order.created_at)}</strong></div>
              <div><span>支付时间</span><strong className="ap-mono">{fmtTime(detail.order.paid_at)}</strong></div>
            </div>

            {detail.order.last_error ? (
              <p className="ap-alipay-error" role="alert"><AlertTriangle size={13} /> 最近异常：{detail.order.last_error}</p>
            ) : null}

            <div className="ap-alipay-detail-actions">
              {detail.order.status === "pending" && (
                <>
                  <button type="button" className="soft-button" onClick={() => void syncOrder(detail.order.out_trade_no)} disabled={busyKey === `sync:${detail.order.out_trade_no}`}>
                    <RefreshCw size={13} />同步查单
                  </button>
                  <button type="button" className="soft-button" onClick={() => void closeOrder(detail.order.out_trade_no)} disabled={busyKey === `close:${detail.order.out_trade_no}`}>
                    <XCircle size={13} />关闭订单
                  </button>
                </>
              )}
              {(detail.order.status === "paid" || detail.order.status === "refunded") && detail.order.amount_cents > detail.order.refunded_cents && (
                <button type="button" className="soft-button" onClick={() => openRefundModal(detail.order)}>
                  <RotateCcw size={13} />发起退款
                </button>
              )}
            </div>

            <div className="ap-alipay-log-section">
              <h4>退款记录（{detail.refunds.length}）</h4>
              {!detail.refunds.length ? (
                <p className="membership-admin-muted">暂无退款记录。</p>
              ) : (
                <div className="ap-alipay-log-list">
                  {detail.refunds.map((ref) => (
                    <div key={ref.out_request_no} className="ap-alipay-log-row">
                      <div>
                        <strong className="ap-mono">{ref.out_request_no}</strong>
                        <span className={`ap-alipay-pill is-${ref.status === "success" ? "paid" : ref.status === "failed" ? "closed" : "pending"}`}>
                          {refundStatusText(ref.status)}
                        </span>
                        <span className="ap-mono">{yuan(ref.refund_amount_cents)}</span>
                      </div>
                      <small>{ref.refund_reason || "—"} · {fmtTime(ref.created_at)}{ref.last_error ? ` · 错误：${ref.last_error}` : ""}</small>
                      {ref.status !== "success" && (
                        <button type="button" className="soft-button" disabled={busyKey === `refundq:${ref.out_request_no}`} onClick={() => void queryRefund(ref)}>
                          <RefreshCw size={12} />查询退款结果
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="ap-alipay-log-section">
              <h4>异步回调日志（{detail.notifyEvents.length}）</h4>
              {!detail.notifyEvents.length ? (
                <p className="membership-admin-muted">尚未收到支付宝异步通知（如已支付，可能是回跳查单率先入账）。</p>
              ) : (
                <div className="ap-alipay-log-list">
                  {detail.notifyEvents.map((ev) => (
                    <details key={ev.id} className="ap-alipay-log-row">
                      <summary>
                        <span>{eventKindText(ev.event_kind)}</span>
                        <code className="ap-mono">{ev.trade_status || "—"}</code>
                        <small className="ap-mono">{fmtTime(ev.received_at)}</small>
                      </summary>
                      <small className="ap-mono">notify_id: {ev.notify_id}</small>
                      <pre className="ap-alipay-json">{JSON.stringify(ev.raw_params, null, 2)}</pre>
                    </details>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {refundTarget && (
        <div
          className="ap-alipay-modal-backdrop"
          role="presentation"
          onClick={(event) => {
            if (event.target === event.currentTarget && !refundBusy) setRefundTarget(null);
          }}
        >
          <form className="ap-alipay-modal" role="dialog" aria-modal="true" aria-label="发起支付宝退款" onSubmit={(event) => void submitRefund(event)}>
            <div className="ap-alipay-modal-head">
              <div>
                <h3>发起支付宝退款</h3>
                <small className="ap-mono">{refundTarget.out_trade_no} · {tierText(refundTarget.tier)}</small>
              </div>
              <button type="button" className="ap-alipay-icon-btn" aria-label="关闭退款弹窗" disabled={refundBusy} onClick={() => setRefundTarget(null)}>
                <X size={16} />
              </button>
            </div>
            <p className="ap-alipay-note">
              可退余额：<strong>{yuan(Math.max(0, refundTarget.amount_cents - refundTarget.refunded_cents))}</strong>。
              退款仅退回资金并写入退款流水，不会自动扣减账号会员天数；如需收回权益，请在下方「查询与调整会员」单独处理。
            </p>
            <label className="ap-alipay-field">
              退款金额（元）
              <div className="ap-alipay-amount-row">
                <input
                  type="number"
                  step="0.01"
                  min="0.01"
                  max={((refundTarget.amount_cents - refundTarget.refunded_cents) / 100).toFixed(2)}
                  required
                  value={refundYuan}
                  onChange={(event) => setRefundYuan(event.target.value)}
                />
                <button
                  type="button"
                  className="soft-button"
                  onClick={() => setRefundYuan((Math.max(0, refundTarget.amount_cents - refundTarget.refunded_cents) / 100).toFixed(2))}
                >
                  全额
                </button>
              </div>
            </label>
            <label className="ap-alipay-field">
              退款原因
              <input
                type="text"
                minLength={2}
                maxLength={120}
                required
                value={refundReason}
                onChange={(event) => setRefundReason(event.target.value)}
                placeholder="例如：用户重复购买 / 申请退订"
              />
            </label>
            {refundError ? <p className="ap-alipay-error" role="alert">{refundError}</p> : null}
            <div className="ap-alipay-detail-actions">
              <button type="submit" className="ap-alipay-btn-danger" disabled={refundBusy}>
                {refundBusy ? "提交中…" : "确认向支付宝发起退款"}
              </button>
              <button type="button" className="soft-button" disabled={refundBusy} onClick={() => setRefundTarget(null)}>
                取消
              </button>
            </div>
          </form>
        </div>
      )}
    </section>
  );
}
