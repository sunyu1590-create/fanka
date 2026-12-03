"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { Check, Loader2, RefreshCw, X } from "lucide-react";
import { cloudRequest } from "@/lib/cloud";
import { ensureReauth } from "@/lib/reauth-client";
import { confirmInApp, promptInApp } from "@/lib/in-app-dialog";

type Row = Record<string, unknown>;
type Payload = Record<string, unknown>;

const TABS: Array<{ key: string; label: string }> = [
  { key: "store-overview", label: "经营总览" },
  { key: "store-products", label: "商品审核" },
  { key: "store-orders", label: "订单" },
  { key: "store-recharges", label: "充值审核" },
  { key: "store-refunds", label: "退款" },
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
  const [busy, setBusy] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [query, setQuery] = useState("");

  const kind = useMemo(() => view.replace(/^store-/, ""), [view]);

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const params = new URLSearchParams({ view: kind === "overview" ? "overview" : kind });
      if (["products", "orders", "recharges"].includes(kind) && statusFilter !== "all") params.set("status", statusFilter);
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
      const ok = await confirmInApp(`确认已通过真实渠道账单核实：${row.user} 到账 ¥${(num(row.amount_cents) / 100).toFixed(2)}，将入账 ${row.points} 积分。`, { title: "确认入账", confirmLabel: "确认入账" });
      if (!ok) return;
    }
    await ensure("recharge_review", { id: row.id, decision, note: note.trim() }, true);
  };

  const reviewRefund = async (row: Row, approve: boolean) => {
    const note = await promptInApp("填写退款处理说明", "", { title: approve ? "通过退款" : "拒绝退款", confirmLabel: "提交" });
    if (!note || note.trim().length < 2) return;
    await ensure("refund_review", { id: row.id, decision: approve ? "approve" : "reject", note: note.trim() }, true);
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
    const channel = await promptInApp("输入收款渠道（如 微信经营账户）", "", { title: "人工充值", confirmLabel: "下一步" });
    if (!channel) return;
    const txn = await promptInApp("输入外部交易号（必须唯一）", "", { title: "人工充值", confirmLabel: "下一步" });
    if (!txn) return;
    const reason = await promptInApp("填写补录原因（将写入审计）", "", { title: "人工充值", confirmLabel: "确认入账" });
    if (!reason) return;
    await ensure("manual_recharge", { userId: uid.trim(), amountCents: Math.round(Number(amount) * 100), channel: channel.trim(), externalTxnId: txn.trim(), reason: reason.trim() }, true);
  };

  const saveSetting = async (key: string, current: unknown, type: "number" | "boolean" | "text") => {
    let next: unknown;
    if (type === "boolean") next = !Boolean(current);
    else {
      const raw = await promptInApp(`修改 ${key}`, String(current ?? ""), { title: "商城配置", confirmLabel: "保存" });
      if (raw === null) return;
      next = type === "number" ? Number(raw) : raw;
    }
    await ensure("settings_update", { key, value: next }, true);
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

      {!loading && kind === "overview" && overview?.metrics && (
        <>
          <div className="store-admin-metrics">
            {[
              ["7 日订单", num(overview.metrics.orders7d)],
              ["7 日消费积分", num(overview.metrics.revenuePoints).toLocaleString("zh-CN")],
              ["已确认充值", `¥${(num(overview.metrics.cashCents) / 100).toFixed(2)}`],
              ["充值积分", num(overview.metrics.rechargePoints).toLocaleString("zh-CN")],
              ["购物积分余额", num(overview.metrics.totalLiability).toLocaleString("zh-CN")],
              ["赠送积分", num(overview.metrics.walletGift).toLocaleString("zh-CN")],
              ["待结算收益", num((overview.metrics.earnings as Row)?.pending).toLocaleString("zh-CN")],
              ["可结算收益", num((overview.metrics.earnings as Row)?.available).toLocaleString("zh-CN")],
              ["待审核充值", num(overview.metrics.pendingRecharges)],
              ["待处理退款", num(overview.metrics.pendingRefunds)],
              ["待处理提现", num(overview.metrics.pendingWithdrawals)],
              ["待付款积分", num(overview.metrics.pendingWithdrawalPoints).toLocaleString("zh-CN")],
            ].map(([title, value]) => <div key={String(title)}><span>{title}</span><strong>{value}</strong></div>)}
          </div>
          <div className="store-admin-note">{String(overview.notice || "")}</div>
          <h3 className="store-admin-h3">最近 7 天</h3>
          <div className="store-admin-days">
            {(overview.days || []).map((day) => <div key={day.date}><span>{day.date.slice(5)}</span><i style={{ height: `${Math.min(100, (day.points / Math.max(1, ...(overview.days || []).map((item) => item.points))) * 100)}%` }}/><strong>{day.points}</strong><small>{day.orders} 单</small></div>)}
          </div>
          <h3 className="store-admin-h3">最近订单</h3>
          <table className="sc-table"><thead><tr><th>订单</th><th>买家</th><th>状态</th><th>积分</th><th>时间</th></tr></thead><tbody>
            {(overview.recentOrders || []).map((row) => <tr key={String(row.id)}><td>{String(row.id).slice(0, 8)}</td><td>{String(row.buyer || "")}</td><td>{label(row.status)}</td><td>{num(row.points)}</td><td>{date(row.createdAt)}</td></tr>)}
          </tbody></table>
          {!(overview.recentOrders || []).length && <p className="moderation-empty">还没有订单。</p>}
        </>
      )}

      {!loading && kind === "products" && (
        <>
          <div className="store-admin-filters">
            <select value={statusFilter} onChange={(event) => setStatusFilter(event.target.value)}><option value="all">全部状态</option><option value="pending">待审核</option><option value="on_sale">在售</option><option value="off_sale">已下架</option><option value="rejected">已驳回</option><option value="draft">草稿</option></select>
            <input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="搜索商品标题"/><button type="button" onClick={() => void load()}>刷新</button>
          </div>
          <table className="sc-table"><thead><tr><th>商品</th><th>创作者</th><th>积分</th><th>状态</th><th>精选</th><th>操作</th></tr></thead><tbody>
            {((data?.items as Row[]) || []).map((row) => <tr key={String(row.id)}>
              <td>{String(row.title)}<br/><small>{String(row.id).slice(0, 8)}</small></td>
              <td>{String(row.creator || "")}</td><td>{num(row.price_points)}</td><td>{label(row.status)}</td>
              <td><button type="button" className="sc-btn" onClick={() => void ensure("product_feature", { id: row.id, value: !row.featured })}>{row.featured ? "取消精选" : "设为精选"}</button></td>
              <td className="store-admin-actions">
                {row.status === "pending" && <><button type="button" className="sc-btn primary" onClick={() => void reviewProduct(row, true)}><Check size={12}/>通过</button><button type="button" className="sc-btn" onClick={() => void reviewProduct(row, false)}><X size={12}/>驳回</button></>}
              </td>
            </tr>)}
          </tbody></table>
          {!((data?.items as Row[]) || []).length && <p className="moderation-empty">没有符合条件的商品。</p>}
        </>
      )}

      {!loading && kind === "orders" && (
        <>
          <div className="store-admin-filters"><select value={statusFilter} onChange={(event) => setStatusFilter(event.target.value)}><option value="all">全部状态</option><option value="paid">已支付</option><option value="delivered">已交付</option><option value="refunding">退款中</option><option value="refunded">已退款</option></select><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="搜索订单号"/><button type="button" onClick={() => void load()}>刷新</button></div>
          <table className="sc-table"><thead><tr><th>订单号</th><th>买家</th><th>商品</th><th>积分</th><th>状态</th><th>时间</th></tr></thead><tbody>
            {((data?.items as Row[]) || []).map((row) => <tr key={String(row.id)}>
              <td>{String(row.order_no)}</td><td>{String(row.buyer || "")}</td>
              <td>{((row.items as Row[]) || []).map((item) => String(item.title)).join("、")}</td>
              <td>{num(row.total_points)}</td><td>{label(row.status)}</td><td>{date(row.created_at)}</td>
            </tr>)}
          </tbody></table>
          {!((data?.items as Row[]) || []).length && <p className="moderation-empty">没有订单。</p>}
        </>
      )}

      {!loading && kind === "recharges" && (
        <>
          <div className="store-admin-filters"><select value={statusFilter} onChange={(event) => setStatusFilter(event.target.value)}><option value="all">全部状态</option><option value="submitted">待核实</option><option value="approved">已入账</option><option value="need_more">需补充</option><option value="rejected">已拒绝</option></select>
            <button type="button" className="sc-btn" onClick={() => void manualRecharge()}>人工补录充值</button></div>
          <table className="sc-table"><thead><tr><th>充值单</th><th>用户</th><th>金额</th><th>积分</th><th>交易号</th><th>状态</th><th>凭证</th><th>操作</th></tr></thead><tbody>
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
          </tbody></table>
          <p className="store-admin-note">只有获授权人员能核实真实交易并入账；付款截图与用户自报不能单独证明到账。</p>
        </>
      )}

      {!loading && kind === "refunds" && (
        <table className="sc-table"><thead><tr><th>退款单</th><th>用户</th><th>订单</th><th>积分</th><th>原因</th><th>状态</th><th>操作</th></tr></thead><tbody>
          {((data?.items as Row[]) || []).map((row) => <tr key={String(row.id)}>
            <td>{String(row.refund_no)}</td><td>{String(row.user || "")}</td><td>{String((row.order as Row)?.orderNo || "")}</td><td>{num(row.amount_points)}</td><td>{String(row.reason || "")}</td><td>{label(row.status)}</td>
            <td className="store-admin-actions">{row.status === "pending" && <><button type="button" className="sc-btn primary" onClick={() => void reviewRefund(row, true)}>同意并退款</button><button type="button" className="sc-btn" onClick={() => void reviewRefund(row, false)}>拒绝</button></>}</td>
          </tr>)}
        </tbody></table>
      )}

      {!loading && kind === "creators" && (
        <table className="sc-table"><thead><tr><th>创作者</th><th>状态</th><th>商品</th><th>在售</th><th>待结算</th><th>可结算</th><th>操作</th></tr></thead><tbody>
          {((data?.items as Row[]) || []).map((row) => <tr key={String(row.user_id)}>
            <td>{String(row.display_name || row.user || "")}<br/><small>{String(row.user_id).slice(0, 8)}</small></td>
            <td>{label(row.status)}</td><td>{num(row.productCount)}</td><td>{num(row.onSaleCount)}</td><td>{num(row.pending)}</td><td>{num(row.available)}</td>
            <td className="store-admin-actions">{row.status !== "approved" && <button type="button" className="sc-btn primary" onClick={async () => { const note = await promptInApp("通过原因", "", { title: "通过创作者", confirmLabel: "通过" }); if (note) await ensure("creator_review", { userId: row.user_id, decision: "approved", note }); }}>通过</button>}{row.status === "approved" && <button type="button" className="sc-btn" onClick={async () => { const note = await promptInApp("暂停原因", "", { title: "暂停创作者", confirmLabel: "暂停" }); if (note) await ensure("creator_review", { userId: row.user_id, decision: "suspended", note }); }}>暂停</button>}</td>
          </tr>)}
        </tbody></table>
      )}

      {!loading && kind === "withdrawals" && (
        <table className="sc-table"><thead><tr><th>提现单</th><th>创作者</th><th>积分</th><th>预计到账</th><th>收款账户</th><th>状态</th><th>操作</th></tr></thead><tbody>
          {((data?.items as Row[]) || []).map((row) => <tr key={String(row.id)}>
            <td>{String(row.withdrawal_no)}</td><td>{String(row.creator || "")}</td><td>{num(row.points)}</td><td>¥{(num(row.cny_cents) / 100).toFixed(2)}</td>
            <td>{String((row.account_snapshot as Row)?.masked || "")}</td><td>{label(row.status)}</td>
            <td className="store-admin-actions">
              {["pending", "unknown"].includes(String(row.status)) && <><button type="button" className="sc-btn" onClick={() => void reviewWithdrawal(row, "approved")}>审核通过</button><button type="button" className="sc-btn" onClick={() => void reviewWithdrawal(row, "rejected")}>拒绝并解冻</button></>}
              {["approved", "paying"].includes(String(row.status)) && <><button type="button" className="sc-btn primary" onClick={() => void reviewWithdrawal(row, "paid")}>确认已付款</button><button type="button" className="sc-btn" onClick={() => void reviewWithdrawal(row, "rejected")}>拒绝并解冻</button></>}
            </td>
          </tr>)}
        </tbody></table>
      )}

      {!loading && kind === "channels" && (
        <>
          <button type="button" className="sc-btn primary" onClick={() => void saveChannel()}>新增支付渠道</button>
          <table className="sc-table"><thead><tr><th>名称</th><th>类型</th><th>限额</th><th>启用</th><th>版本</th><th>操作</th></tr></thead><tbody>
            {((data?.items as Row[]) || []).map((row) => <tr key={String(row.id)}>
              <td>{String(row.name)}</td><td>{String(row.kind)}</td><td>¥{(num(row.min_cents) / 100).toFixed(0)} - ¥{(num(row.max_cents) / 100).toFixed(0)}</td><td>{row.active ? "已启用" : "关闭"}</td><td>{num(row.version)}</td>
              <td><button type="button" className="sc-btn" onClick={() => void saveChannel(row)}>编辑</button></td>
            </tr>)}
          </tbody></table>
          <p className="store-admin-note">真实收款码只能由具备经营资质与渠道授权的管理员配置；个人赞赏码不得用于有对价的商业充值。</p>
        </>
      )}

      {!loading && kind === "settings" && (
        <table className="sc-table"><thead><tr><th>配置项</th><th>当前值</th><th>说明</th><th>操作</th></tr></thead><tbody>
          {Object.entries((data?.settings as Row) || {}).map(([key, value]) => <tr key={key}>
            <td>{key}</td><td>{String(value)}</td>
            <td>{key === "mode" ? "test 仅模拟；self/creator 需服务端合规开关" : key === "real_funds_enabled" ? "真实资金总开关，默认关闭" : key === "points_per_yuan" ? "100 积分 = 1 元（版本化）" : key === "platform_fee_bps" ? "万分比服务费" : ""}</td>
            <td>{["mode", "real_funds_enabled"].includes(key) ? <button type="button" className="sc-btn" onClick={() => void saveSetting(key, value, key === "real_funds_enabled" ? "boolean" : "text")}>修改</button> : <button type="button" className="sc-btn" onClick={() => void saveSetting(key, value, "number")}>修改</button>}</td>
          </tr>)}
        </tbody></table>
      )}

      {!loading && kind === "reconcile" && (
        <>
          <div className="store-admin-filters"><button type="button" onClick={() => void load()}><RefreshCw size={13}/>重新对账</button></div>
          <p className="store-admin-note">核对钱包投影与账本最后一笔余额；差异只告警，不自动修改用户余额。</p>
          <table className="sc-table"><thead><tr><th>用户</th><th>钱包实付</th><th>账本实付</th><th>钱包赠送</th><th>账本赠送</th><th>差异</th></tr></thead><tbody>
            {((data?.issues as Row[]) || []).map((row) => <tr key={String(row.userId)}><td>{String(row.userId).slice(0, 8)}</td><td>{num(row.walletPaid)}</td><td>{num(row.ledgerPaid)}</td><td>{num(row.walletGift)}</td><td>{num(row.ledgerGift)}</td><td>{num(row.diff)}</td></tr>)}
          </tbody></table>
          {!((data?.issues as Row[]) || []).length && <p className="moderation-empty">已核对 {num(data?.checked)} 个钱包，没有差异。</p>}
        </>
      )}

      {!loading && kind === "audit" && (
        <table className="sc-table"><thead><tr><th>时间</th><th>操作者</th><th>动作</th><th>对象</th><th>原因</th></tr></thead><tbody>
          {((data?.items as Row[]) || []).map((row) => <tr key={String(row.id)}><td>{date(row.created_at)}</td><td>{String(row.actor || "")}</td><td>{String(row.action)}</td><td>{String(row.target_type)}:{String(row.target_id || "").slice(0, 8)}</td><td>{String(row.reason || "")}</td></tr>)}
        </tbody></table>
      )}
    </div>
  );
}
