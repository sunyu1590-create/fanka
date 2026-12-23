"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { Check, Loader2, RefreshCw, X } from "lucide-react";
import { cloudRequest } from "@/lib/cloud";
import { ensureReauth } from "@/lib/reauth-client";
import { confirmInApp, promptInApp } from "@/lib/in-app-dialog";
import { parseYuanToCents, StoreCurrencyError } from "@/lib/store-currency";
import ChoiceSelect from "../ChoiceSelect";

type Row = Record<string, unknown>;
type Payload = Record<string, unknown>;

const TABS: Array<{ key: string; label: string }> = [
  { key: "store-overview", label: "经营总览" },
  { key: "store-products", label: "商品审核" },
  { key: "store-orders", label: "订单" },
  { key: "store-recharges", label: "充值审核" },
  { key: "store-refunds", label: "退款" },
  { key: "store-reviews", label: "商品评价" },
  { key: "store-reports", label: "商品举报" },
  { key: "store-creators", label: "创作者" },
  { key: "store-withdrawals", label: "提现审核" },
  { key: "store-channels", label: "支付配置" },
  { key: "store-settings", label: "结算规则" },
  { key: "store-reconcile", label: "对账" },
  { key: "store-audit", label: "资金审计" },
];

const STATUS: Record<string, string> = {
  pending: "待处理", approved: "已通过", rejected: "已拒绝", submitted: "待核实", need_more: "需补充",
  amount_mismatch: "金额不符", approved_recharge: "已入账", canceled: "已取消", expired: "已过期",
  paid: "已付款", refunded: "已退款", completed: "已完成", refunding: "退款中", delivering: "交付中",
  delivered: "已交付", delivery_failed: "交付失败", on_sale: "在售", off_sale: "已下架", draft: "草稿",
  pending_review: "待审核", paying: "付款中", failed: "付款失败", unknown: "结果未知", frozen: "已冻结",
  visible: "已公开", hidden: "已隐藏", reviewing: "处理中", resolved: "已处理", dismissed: "已驳回", partially_refunded: "部分退款",
};
const REFUND_TYPES: Record<string, string> = { refund: "退款", delivery_issue: "交付问题", billing_issue: "计费问题", other: "其他售后" };

const SETTING_API_KEYS: Record<string, string> = {
  mode: "mode",
  realFundsEnabled: "real_funds_enabled",
  pointsPerYuan: "points_per_yuan",
  exchangeVersion: "exchange_version",
  platformFeeBps: "platform_fee_bps",
  settlementDays: "settlement_days",
  minWithdrawPoints: "min_withdraw_points",
  minRechargeCents: "min_recharge_cents",
  maxRechargeCents: "max_recharge_cents",
};

function num(value: unknown) {
  const parsed = Number(value || 0);
  return Number.isFinite(parsed) ? parsed : 0;
}
function date(value: unknown) {
  if (typeof value !== "string") return "";
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? "" : parsed.toLocaleString("zh-CN", { month: "numeric", day: "numeric", hour: "2-digit", minute: "2-digit" });
}
function label(value: unknown) {
  const key = String(value || "");
  return STATUS[key] || key || "—";
}

export default function AdminStore({ view, onNotice, onNavigate }: {
  view: string;
  onNotice: (message: string) => void;
  onNavigate: (section: string) => void;
}) {
  const [data, setData] = useState<Payload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [, setBusy] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [query, setQuery] = useState("");

  const kind = useMemo(() => view.replace(/^store-/, ""), [view]);
  const configuredSettings = (data?.settings as Row) || {};

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const params = new URLSearchParams({ view: kind === "overview" ? "overview" : kind });
      if (["products", "orders", "recharges", "reviews", "reports"].includes(kind) && statusFilter !== "all") params.set("status", statusFilter);
      if (["products", "orders"].includes(kind) && query.trim()) params.set("q", query.trim());
      const result = await cloudRequest(`/api/v1/admin/store?${params.toString()}`) as Payload;
      setData(result);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "读取商城数据失败");
      setData(null);
    } finally {
      setLoading(false);
    }
  }, [kind, statusFilter, query]);

  useEffect(() => { void load(); }, [load]);

  const ensure = async (action: string, body: Payload, funds = false) => {
    setBusy(action);
    setError("");
    try {
      const headers = funds ? { "x-heika-reauth": await ensureReauth() } : undefined;
      await cloudRequest("/api/v1/admin/store", { action, ...body }, "POST", headers);
      await load();
      onNotice("操作已完成");
      return true;
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "操作失败");
      return false;
    } finally {
      setBusy("");
    }
  };

  const reviewProduct = async (row: Row, approve: boolean) => {
    const note = await promptInApp(approve ? "填写通过说明（至少 2 个字）" : "填写驳回原因（至少 2 个字）", "", { title: approve ? "通过商品审核" : "驳回商品", confirmLabel: approve ? "通过并上架" : "驳回" });
    if (!note || note.trim().length < 2) return;
    await ensure("product_review", { id: row.id, decision: approve ? "approve" : "reject", note: note.trim() });
  };

  const reviewRecharge = async (row: Row, decision: string) => {
    const note = await promptInApp("填写核实说明（至少 2 个字，记录实际到账依据）", "", { title: "充值审核", confirmLabel: "提交" });
    if (!note || note.trim().length < 2) return;
    if (decision === "approve") {
      const ok = await confirmInApp(`确认已通过真实渠道账单核实：${row.user} 到账 ¥${(num(row.amount_cents) / 100).toFixed(2)}，将入账 ${row.points} 黑卡币。`, { title: "确认入账", confirmLabel: "确认入账" });
      if (!ok) return;
    }
    await ensure("recharge_review", { id: row.id, decision, note: note.trim() }, true);
  };

  const reviewRefund = async (row: Row, approve: boolean) => {
    const note = await promptInApp("填写退款处理说明", "", { title: approve ? "通过退款" : "拒绝退款", confirmLabel: "提交" });
    if (!note || note.trim().length < 2) return;
    await ensure("refund_review", { id: row.id, decision: approve ? "approve" : "reject", note: note.trim() }, true);
  };

  const moderateReview = async (row: Row, visible: boolean) => {
    const note = await promptInApp("填写处理说明（至少 2 个字）", "", { title: visible ? "公开商品评价" : "隐藏商品评价", confirmLabel: "提交" });
    if (!note || note.trim().length < 2) return;
    await ensure("product_review_moderate", { id: row.id, decision: visible ? "visible" : "hidden", note: note.trim() });
  };

  const resolveReport = async (row: Row, decision: "reviewing" | "resolved" | "dismissed") => {
    const note = await promptInApp("填写审核结论（至少 2 个字）", "", { title: "处理商品举报", confirmLabel: "提交" });
    if (!note || note.trim().length < 2) return;
    await ensure("product_report_resolve", { id: row.id, decision, note: note.trim() });
  };

  const reviewWithdrawal = async (row: Row, decision: string) => {
    const note = await promptInApp("填写处理说明", "", { title: "提现处理", confirmLabel: "提交" });
    if (!note || note.trim().length < 2) return;
    let txn: string | null = null;
    if (decision === "paid") {
      txn = await promptInApp("填写真实付款交易号（至少 3 个字符）", "", { title: "确认已付款", confirmLabel: "确认结算" });
      if (!txn || txn.trim().length < 3) return;
    }
    await ensure("withdrawal_review", { id: row.id, decision, note: note.trim(), txn }, true);
  };

  const manualRecharge = async () => {
    const uid = await promptInApp("输入用户 UID（完整 UUID）", "", { title: "人工充值", confirmLabel: "下一步" });
    if (!uid) return;
    const amount = await promptInApp("输入实际到账人民币金额（元）", "", { title: "人工充值", confirmLabel: "下一步" });
    if (!amount || !Number(amount)) return;
    let amountCents: number;
    try {
      amountCents = parseYuanToCents(amount);
    } catch (cause) {
      onNotice(cause instanceof StoreCurrencyError ? cause.message : "请输入有效金额");
      return;
    }
    const channel = await promptInApp("输入收款渠道（如 微信经营账户）", "", { title: "人工充值", confirmLabel: "下一步" });
    if (!channel) return;
    const txn = await promptInApp("输入外部交易号（必须唯一）", "", { title: "人工充值", confirmLabel: "下一步" });
    if (!txn) return;
    const reason = await promptInApp("填写补录原因（将写入审计）", "", { title: "人工充值", confirmLabel: "确认入账" });
    if (!reason) return;
    await ensure("manual_recharge", { userId: uid.trim(), amountCents, channel: channel.trim(), externalTxnId: txn.trim(), reason: reason.trim() }, true);
  };

  const saveSetting = async (key: string, current: unknown, type: "number" | "boolean" | "text") => {
    let next: unknown;
    if (type === "boolean") next = !Boolean(current);
    else {
      const raw = await promptInApp(`修改 ${key}`, String(current ?? ""), { title: "商城配置", confirmLabel: "保存" });
      if (raw === null) return;
      next = type === "number" ? Number(raw) : raw;
    }
    await ensure("settings_update", { key: SETTING_API_KEYS[key] || key, value: next }, true);
  };

  const saveChannel = async (row?: Row) => {
    const name = await promptInApp("渠道名称", String(row?.name || ""), { title: "支付渠道", confirmLabel: "下一步" });
    if (!name) return;
    const accountInfo = await promptInApp("收款账户显示信息（不要填写个人赞赏码）", String(row?.account_info || ""), { title: "支付渠道", confirmLabel: "下一步" });
    if (accountInfo === null) return;
    const instructions = await promptInApp("付款说明", String(row?.instructions || ""), { title: "支付渠道", confirmLabel: "下一步" });
    if (instructions === null) return;
    const minCents = Number(row?.min_cents || 500), maxCents = Number(row?.max_cents || 100000);
    await ensure("channel_save", { id: row?.id, name, kind: row?.kind || "wechat", accountInfo, instructions, minCents, maxCents, active: row ? Boolean(row.active) : false, sort: Number(row?.sort || 0), qrPath: row?.qr_path || null });
  };

  const overview = data as { metrics?: Record<string, unknown>; days?: Array<{ date: string; orders: number; points: number; cashCents: number }>; recentOrders?: Array<Row>; notice?: string } | null;

  return (
    <div className="ab-store">
      <nav className="store-admin-tabs" aria-label="商城运营子页面">
        {TABS.map((tab) => <button type="button" key={tab.key} className={view === tab.key ? "active" : ""} onClick={() => onNavigate(tab.key)}>{tab.label}</button>)}
      </nav>

      {error && <p className="moderation-feedback error" role="alert">{error}</p>}
      {loading && !data ? <p className="moderation-empty"><Loader2 size={16} className="spin"/> 正在读取商城数据…</p> : null}

      {!loading && kind === "overview" && overview?.metrics && (() => {
        const m = overview.metrics;
        const maxDayOrders = Math.max(1, ...(overview.days || []).map((item) => item.orders));
        const maxDayPoints = Math.max(1, ...(overview.days || []).map((item) => item.points));
        const todoCards: Array<{ title: string; value: number; target: string }> = [
          { title: "待审核充值", value: num(m.pendingRecharges), target: "store-recharges" },
          { title: "待处理退款", value: num(m.pendingRefunds), target: "store-refunds" },
          { title: "待核商品举报", value: num(m.pendingStoreReports), target: "store-reports" },
          { title: "待处理提现", value: num(m.pendingWithdrawals), target: "store-withdrawals" },
        ];
        return (
          <div className="store-admin-overview-stack">
            <section className="store-admin-group">
              <div className="store-admin-group__head">
                <h3>交易与充值</h3>
                <span>近 7 日实时口径</span>
              </div>
              <div className="store-admin-metrics">
                {[
                  ["7 日订单", `${num(m.orders7d)} 单`],
                  ["7 日消费黑卡币", num(m.revenuePoints).toLocaleString("zh-CN")],
                  ["已确认充值", `¥${(num(m.cashCents) / 100).toFixed(2)}`],
                  ["充值黑卡币", num(m.rechargePoints).toLocaleString("zh-CN")],
                ].map(([title, value]) => (
                  <div key={String(title)} className="store-kpi-card">
                    <span>{title}</span>
                    <strong>{value}</strong>
                  </div>
                ))}
              </div>
            </section>

            <section className="store-admin-group">
              <div className="store-admin-group__head">
                <h3>黑卡币与结算</h3>
                <span>商城通用币 / 应用黑卡币分账</span>
              </div>
              <div className="store-admin-metrics">
                {[
                  ["购物黑卡币余额", num(m.totalLiability).toLocaleString("zh-CN")],
                  ["应用黑卡币（赠送）", num(m.walletGift).toLocaleString("zh-CN")],
                  ["待结算收益", num((m.earnings as Row)?.pending).toLocaleString("zh-CN")],
                  ["可结算收益", num((m.earnings as Row)?.available).toLocaleString("zh-CN")],
                  ["待付款黑卡币", num(m.pendingWithdrawalPoints).toLocaleString("zh-CN")],
                ].map(([title, value]) => (
                  <div key={String(title)} className="store-kpi-card">
                    <span>{title}</span>
                    <strong>{value}</strong>
                  </div>
                ))}
              </div>
            </section>

            <section className="store-admin-group">
              <div className="store-admin-group__head">
                <h3>待办处理队列</h3>
                <span>点击卡片直达处理</span>
              </div>
              <div className="store-admin-metrics">
                {todoCards.map((item) => (
                  <button
                    key={item.title}
                    type="button"
                    className={`store-kpi-card is-action${item.value > 0 ? " is-alert" : ""}`}
                    onClick={() => onNavigate(item.target)}
                  >
                    <span>{item.title}</span>
                    <strong>{item.value}</strong>
                  </button>
                ))}
              </div>
            </section>

            {overview.notice ? <div className="store-admin-note">{String(overview.notice)}</div> : null}

            <section className="store-admin-group">
              <div className="store-admin-group__head">
                <h3>最近 7 天走势</h3>
                <span>订单数 · 消费黑卡币</span>
              </div>
              <div className="store-admin-days-list">
                {(overview.days || []).map((day) => {
                  const pct = day.points > 0
                    ? Math.max(6, Math.round((day.points / maxDayPoints) * 100))
                    : day.orders > 0
                      ? Math.max(6, Math.round((day.orders / maxDayOrders) * 100))
                      : 0;
                  return (
                    <div key={day.date} className="store-day-row">
                      <span className="store-day-row__date">{day.date.slice(5)}</span>
                      <div className="store-day-row__track">
                        <i style={{ width: `${pct}%` }} />
                      </div>
                      <strong className="store-day-row__val">{day.orders} 单 · {day.points.toLocaleString("zh-CN")} 币</strong>
                    </div>
                  );
                })}
              </div>
            </section>

            <section className="store-admin-group">
              <div className="store-admin-group__head">
                <h3>最近订单</h3>
                <span>{(overview.recentOrders || []).length} 条记录</span>
              </div>
              {(overview.recentOrders || []).length ? (
                <div className="sc-tablewrap"><table className="sc-table"><thead><tr><th>订单</th><th>买家</th><th>状态</th><th>黑卡币</th><th>时间</th></tr></thead><tbody>
                  {(overview.recentOrders || []).map((row) => <tr key={String(row.id)}><td>{String(row.id).slice(0, 8)}</td><td>{String(row.buyer || "")}</td><td>{label(row.status)}</td><td>{num(row.points)}</td><td>{date(row.createdAt)}</td></tr>)}
                </tbody></table></div>
              ) : (
                <p className="moderation-empty">还没有订单。</p>
              )}
            </section>
          </div>
        );
      })()}

      {!loading && kind === "products" && (
        <>
          <div className="store-admin-filters">
            <ChoiceSelect label="商品状态" value={statusFilter} onChange={setStatusFilter} options={[{value:"all",label:"全部状态"},{value:"pending",label:"待审核"},{value:"on_sale",label:"在售"},{value:"off_sale",label:"已下架"},{value:"rejected",label:"已驳回"},{value:"draft",label:"草稿"}]}/>
            <input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="搜索商品标题"/><button type="button" onClick={() => void load()}>刷新</button>
          </div>
          <div className="sc-tablewrap"><table className="sc-table"><thead><tr><th>商品</th><th>创作者</th><th>黑卡币</th><th>状态</th><th>精选</th><th>操作</th></tr></thead><tbody>
            {((data?.items as Row[]) || []).map((row) => <tr key={String(row.id)}>
              <td>{String(row.title)}<br/><small>{String(row.id).slice(0, 8)}</small></td>
              <td>{String(row.creator || "")}</td><td>{num(row.price_points)}</td><td>{label(row.status)}</td>
              <td><button type="button" className="sc-btn" onClick={() => void ensure("product_feature", { id: row.id, value: !row.featured })}>{row.featured ? "取消精选" : "设为精选"}</button></td>
              <td className="store-admin-actions">
                {row.status === "pending" && <><button type="button" className="sc-btn primary" onClick={() => void reviewProduct(row, true)}><Check size={12}/>通过</button><button type="button" className="sc-btn" onClick={() => void reviewProduct(row, false)}><X size={12}/>驳回</button></>}
              </td>
            </tr>)}
          </tbody></table></div>
          {!((data?.items as Row[]) || []).length && <p className="moderation-empty">没有符合条件的商品。</p>}
        </>
      )}

      {!loading && kind === "orders" && (
        <>
          <div className="store-admin-filters"><ChoiceSelect label="订单状态" value={statusFilter} onChange={setStatusFilter} options={[{value:"all",label:"全部状态"},{value:"paid",label:"已支付"},{value:"delivered",label:"已交付"},{value:"refunding",label:"退款中"},{value:"refunded",label:"已退款"}]}/><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="搜索订单号"/><button type="button" onClick={() => void load()}>刷新</button></div>
          <div className="sc-tablewrap"><table className="sc-table"><thead><tr><th>订单号</th><th>买家</th><th>商品</th><th>黑卡币</th><th>状态</th><th>时间</th></tr></thead><tbody>
            {((data?.items as Row[]) || []).map((row) => <tr key={String(row.id)}>
              <td>{String(row.order_no)}</td><td>{String(row.buyer || "")}</td>
              <td>{((row.items as Row[]) || []).map((item) => String(item.title)).join("、")}</td>
              <td>{num(row.total_points)}</td><td>{label(row.status)}</td><td>{date(row.created_at)}</td>
            </tr>)}
          </tbody></table></div>
          {!((data?.items as Row[]) || []).length && <p className="moderation-empty">没有订单。</p>}
        </>
      )}

      {!loading && kind === "recharges" && (
        <>
          <div className="store-admin-filters"><ChoiceSelect label="充值状态" value={statusFilter} onChange={setStatusFilter} options={[{value:"all",label:"全部状态"},{value:"submitted",label:"待核实"},{value:"approved",label:"已入账"},{value:"need_more",label:"需补充"},{value:"rejected",label:"已拒绝"}]}/>
            <button type="button" className="sc-btn" onClick={() => void manualRecharge()}>人工补录充值</button></div>
          <div className="sc-tablewrap"><table className="sc-table"><thead><tr><th>充值单</th><th>用户</th><th>金额</th><th>黑卡币</th><th>交易号</th><th>状态</th><th>凭证</th><th>操作</th></tr></thead><tbody>
            {((data?.items as Row[]) || []).map((row) => <tr key={String(row.id)}>
              <td>{String(row.order_no)}<br/><small>{String(row.id).slice(0, 8)}</small></td>
              <td>{String(row.user || "")}<br/><small>{String(row.uid || "").slice(0, 8)}</small></td>
              <td>¥{(num(row.amount_cents) / 100).toFixed(2)}</td><td>{num(row.points)}</td>
              <td>{String(row.external_txn_id || "—")}</td><td>{label(row.status)}</td>
              <td>{row.proofUrl ? <a href={String(row.proofUrl)} target="_blank" rel="noreferrer">查看</a> : "—"}</td>
              <td className="store-admin-actions">
                {["submitted", "need_more"].includes(String(row.status)) && <><button type="button" className="sc-btn primary" onClick={() => void reviewRecharge(row, "approve")}>确认入账</button><button type="button" className="sc-btn" onClick={() => void reviewRecharge(row, "reject")}>拒绝</button><button type="button" className="sc-btn" onClick={() => void reviewRecharge(row, "amount_mismatch")}>金额不符</button></>}
              </td>
            </tr>)}
          </tbody></table></div>
          <p className="store-admin-note">只有获授权人员能核实真实交易并入账；付款截图与用户自报不能单独证明到账。</p>
        </>
      )}

      {!loading && kind === "refunds" && (
        <><div className="sc-tablewrap"><table className="sc-table"><thead><tr><th>售后单</th><th>用户</th><th>订单</th><th>申请 / 原金额</th><th>类型与原因</th><th>状态</th><th>操作</th></tr></thead><tbody>
          {((data?.items as Row[]) || []).map((row) => <tr key={String(row.id)}>
            <td>{String(row.refund_no)}<br/><small>{REFUND_TYPES[String(row.request_type)] || "退款"}</small></td><td>{String(row.user || "")}</td><td>{String((row.order as Row)?.orderNo || "")}</td><td>{num(row.amount_points)} / {num((row.order as Row)?.totalPoints)} 黑卡币{row.status === "completed" && <small>实付退 {num(row.paid_points)} · 赠币退 {num(row.gift_points)}</small>}</td><td>{String(row.reason || "")}{typeof row.review_note === "string" && <small>处理记录：{row.review_note}</small>}</td><td>{label(row.status)}</td>
            <td className="store-admin-actions">{row.status === "pending" && <><button type="button" className="sc-btn primary" onClick={() => void reviewRefund(row, true)}>同意并退款</button><button type="button" className="sc-btn" onClick={() => void reviewRefund(row, false)}>拒绝</button></>}</td>
          </tr>)}
        </tbody></table></div><p className="store-admin-note">按申请金额原路退回；涉及已冻结或已付款的创作者收益时，数据库事务会拒绝自动处理并要求先人工核对。</p></>
      )}

      {!loading && kind === "reviews" && (
        <>
          <div className="store-admin-filters"><ChoiceSelect label="评价状态" value={statusFilter} onChange={setStatusFilter} options={[{value:"all",label:"待审核"},{value:"visible",label:"已公开"},{value:"hidden",label:"已隐藏"},{value:"pending",label:"待审核"}]}/><button type="button" className="sc-btn" onClick={() => void load()}>刷新</button></div>
          <div className="sc-tablewrap"><table className="sc-table"><thead><tr><th>商品</th><th>评价人</th><th>评分</th><th>评价内容</th><th>状态</th><th>操作</th></tr></thead><tbody>
            {((data?.items as Row[]) || []).map((row) => <tr key={String(row.id)}>
              <td>{String((row.product as Row)?.title || "商品已删除")}</td><td>{String(row.user || "")}</td><td>{"★".repeat(Math.max(0, Math.min(5, num(row.rating))) )}</td><td>{String(row.body || "")}</td><td>{label(row.status)}</td>
              <td className="store-admin-actions">{row.status !== "visible" && <button type="button" className="sc-btn primary" onClick={() => void moderateReview(row, true)}>公开</button>}{row.status !== "hidden" && <button type="button" className="sc-btn" onClick={() => void moderateReview(row, false)}>隐藏</button>}</td>
            </tr>)}
          </tbody></table></div>
          {!((data?.items as Row[]) || []).length && <p className="moderation-empty">当前没有待处理评价。</p>}
        </>
      )}

      {!loading && kind === "reports" && (
        <>
          <div className="store-admin-filters"><ChoiceSelect label="举报状态" value={statusFilter} onChange={setStatusFilter} options={[{value:"all",label:"待处理"},{value:"pending",label:"待处理"},{value:"reviewing",label:"处理中"},{value:"resolved",label:"已处理"},{value:"dismissed",label:"已驳回"}]}/><button type="button" className="sc-btn" onClick={() => void load()}>刷新</button></div>
          <div className="sc-tablewrap"><table className="sc-table"><thead><tr><th>商品</th><th>举报人</th><th>原因</th><th>说明</th><th>状态</th><th>操作</th></tr></thead><tbody>
            {((data?.items as Row[]) || []).map((row) => <tr key={String(row.id)}>
              <td>{String((row.product as Row)?.title || "商品已删除")}</td><td>{String(row.user || "")}</td><td>{{ misleading: "描述不实", infringement: "疑似侵权", unsafe: "安全风险", scam: "疑似欺诈", other: "其他问题" }[String(row.reason)] || String(row.reason || "")}</td><td>{String(row.body || "")}<div className="store-report-evidence-links">{((row.evidence as Array<{ name: string; url: string }>) || []).map((item) => <a key={item.url} href={item.url} target="_blank" rel="noreferrer">查看凭证</a>)}</div></td><td>{label(row.status)}</td>
              <td className="store-admin-actions">{["pending", "reviewing"].includes(String(row.status)) && <><button type="button" className="sc-btn" onClick={() => void resolveReport(row, "reviewing")}>标记处理中</button><button type="button" className="sc-btn primary" onClick={() => void resolveReport(row, "resolved")}>处理完成</button><button type="button" className="sc-btn" onClick={() => void resolveReport(row, "dismissed")}>驳回</button></>}</td>
            </tr>)}
          </tbody></table></div>
          {!((data?.items as Row[]) || []).length && <p className="moderation-empty">当前没有商品举报。</p>}
        </>
      )}

      {!loading && kind === "creators" && (
        <div className="sc-tablewrap"><table className="sc-table"><thead><tr><th>创作者</th><th>状态</th><th>商品</th><th>在售</th><th>待结算</th><th>可结算</th><th>操作</th></tr></thead><tbody>
          {((data?.items as Row[]) || []).map((row) => <tr key={String(row.user_id)}>
            <td>{String(row.display_name || row.user || "")}<br/><small>{String(row.user_id).slice(0, 8)}</small></td>
            <td>{label(row.status)}</td><td>{num(row.productCount)}</td><td>{num(row.onSaleCount)}</td><td>{num(row.pending)}</td><td>{num(row.available)}</td>
            <td className="store-admin-actions">{row.status !== "approved" && <button type="button" className="sc-btn primary" onClick={async () => { const note = await promptInApp("通过原因", "", { title: "通过创作者", confirmLabel: "通过" }); if (note) await ensure("creator_review", { userId: row.user_id, decision: "approved", note }); }}>通过</button>}{row.status === "approved" && <button type="button" className="sc-btn" onClick={async () => { const note = await promptInApp("暂停原因", "", { title: "暂停创作者", confirmLabel: "暂停" }); if (note) await ensure("creator_review", { userId: row.user_id, decision: "suspended", note }); }}>暂停</button>}</td>
          </tr>)}
        </tbody></table></div>
      )}

      {!loading && kind === "withdrawals" && (
        <div className="sc-tablewrap"><table className="sc-table"><thead><tr><th>提现单</th><th>创作者</th><th>黑卡币</th><th>预计到账</th><th>收款账户</th><th>状态</th><th>操作</th></tr></thead><tbody>
          {((data?.items as Row[]) || []).map((row) => <tr key={String(row.id)}>
            <td>{String(row.withdrawal_no)}</td><td>{String(row.creator || "")}</td><td>{num(row.points)}</td><td>¥{(num(row.cny_cents) / 100).toFixed(2)}</td>
            <td>{String((row.account_snapshot as Row)?.masked || "")}</td><td>{label(row.status)}</td>
            <td className="store-admin-actions">
              {["pending", "unknown"].includes(String(row.status)) && <><button type="button" className="sc-btn" onClick={() => void reviewWithdrawal(row, "approved")}>审核通过</button><button type="button" className="sc-btn" onClick={() => void reviewWithdrawal(row, "rejected")}>拒绝并解冻</button></>}
              {["approved", "paying"].includes(String(row.status)) && <><button type="button" className="sc-btn primary" onClick={() => void reviewWithdrawal(row, "paid")}>确认已付款</button><button type="button" className="sc-btn" onClick={() => void reviewWithdrawal(row, "rejected")}>拒绝并解冻</button></>}
            </td>
          </tr>)}
        </tbody></table></div>
      )}

      {!loading && kind === "channels" && (
        <>
          <button type="button" className="sc-btn primary" onClick={() => void saveChannel()}>新增支付渠道</button>
          <div className="sc-tablewrap"><table className="sc-table"><thead><tr><th>名称</th><th>类型</th><th>限额</th><th>启用</th><th>版本</th><th>操作</th></tr></thead><tbody>
            {((data?.items as Row[]) || []).map((row) => <tr key={String(row.id)}>
              <td>{String(row.name)}</td><td>{String(row.kind)}</td><td>¥{(num(row.min_cents) / 100).toFixed(0)} - ¥{(num(row.max_cents) / 100).toFixed(0)}</td><td>{row.active ? "已启用" : "关闭"}</td><td>{num(row.version)}</td>
              <td><button type="button" className="sc-btn" onClick={() => void saveChannel(row)}>编辑</button></td>
            </tr>)}
          </tbody></table></div>
          <p className="store-admin-note">真实收款码只能由具备经营资质与渠道授权的管理员配置；个人赞赏码不得用于有对价的商业充值。</p>
        </>
      )}

      {!loading && kind === "settings" && (
        <div className="sc-tablewrap"><table className="sc-table"><thead><tr><th>配置项</th><th>当前值</th><th>说明</th><th>操作</th></tr></thead><tbody>
          {Object.entries((data?.settings as Row) || {}).filter(([key]) => key !== "exchangeVersion").map(([key, value]) => <tr key={key}>
            <td>{key}</td><td>{String(value)}</td>
            <td>{key === "mode" ? "test 仅模拟；self/creator 需服务端合规开关" : key === "realFundsEnabled" ? "真实资金总开关，默认关闭" : key === "pointsPerYuan" ? `当前规则 v${num(configuredSettings.exchangeVersion) || 1}：¥1 = ${num(value)} 黑卡币；升级币值规则前必须核对历史资产` : key === "platformFeeBps" ? "万分比服务费" : ""}</td>
            <td>{key === "pointsPerYuan" ? <span className="store-admin-note">固定</span> : <button type="button" className="sc-btn" onClick={() => void saveSetting(key, value, key === "realFundsEnabled" ? "boolean" : key === "mode" ? "text" : "number")}>修改</button>}</td>
          </tr>)}
        </tbody></table></div>
      )}

      {!loading && kind === "reconcile" && (
        <>
          <div className="store-admin-filters"><button type="button" onClick={() => void load()}><RefreshCw size={13}/>重新对账</button></div>
          <p className="store-admin-note">核对钱包投影与账本最后一笔余额；差异只告警，不自动修改用户余额。</p>
          <div className="sc-tablewrap"><table className="sc-table"><thead><tr><th>用户</th><th>钱包实付</th><th>账本实付</th><th>钱包赠送</th><th>账本赠送</th><th>差异</th></tr></thead><tbody>
            {((data?.issues as Row[]) || []).map((row) => <tr key={String(row.userId)}><td>{String(row.userId).slice(0, 8)}</td><td>{num(row.walletPaid)}</td><td>{num(row.ledgerPaid)}</td><td>{num(row.walletGift)}</td><td>{num(row.ledgerGift)}</td><td>{num(row.diff)}</td></tr>)}
          </tbody></table></div>
          {!((data?.issues as Row[]) || []).length && <p className="moderation-empty">已核对 {num(data?.checked)} 个钱包，没有差异。</p>}
        </>
      )}

      {!loading && kind === "audit" && (
        <div className="sc-tablewrap"><table className="sc-table"><thead><tr><th>时间</th><th>操作者</th><th>动作</th><th>对象</th><th>原因</th></tr></thead><tbody>
          {((data?.items as Row[]) || []).map((row) => <tr key={String(row.id)}><td>{date(row.created_at)}</td><td>{String(row.actor || "")}</td><td>{String(row.action)}</td><td>{String(row.target_type)}:{String(row.target_id || "").slice(0, 8)}</td><td>{String(row.reason || "")}</td></tr>)}
        </tbody></table></div>
      )}
    </div>
  );
}
