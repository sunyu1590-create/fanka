"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { ArrowDownRight, ArrowUpRight, Check, ChevronDown, CircleHelp, Clock3, HeartHandshake, Lock, ReceiptText, RefreshCw, ShieldCheck, TicketCheck, X } from "lucide-react";
import { cloudRequest } from "@/lib/cloud";
import {
  ALIPAY_CHECKOUT_ENABLED,
  MEMBERSHIP_PAUSE_MESSAGE,
  MEMBERSHIP_PAUSE_SHORT,
  MEMBERSHIP_PAUSE_TITLE,
  MEMBERSHIP_SERVICE_PAUSED,
  type MembershipTier,
} from "@/lib/membership-plans";
import { DM_FILE_LIMIT_MB, DM_RETENTION_DAYS } from "@/lib/dm-files";
import MemberBenefitsPanel from "./MemberBenefitsPanel";

type Plan = { tier: MembershipTier; name: string; daily_flip_allowance: number; daily_attachment_allowance: number; price_cents: number; list_price_cents?: number | null; discount_percent?: number | null; discount_note?: string | null; currency: string; duration_days: number | null; benefits: string[]; active: boolean };
type SponsorWallEntry = { id: string; sponsor_name: string; display_name?: string | null; channel: string; amount_cents?: number | null; message?: string | null; show_amount: boolean; created_at: string };
type MembershipState = { tier: MembershipTier; isUnlimited?: boolean; isSuperAdmin?: boolean; isPermanent?: boolean; startsAt: string | null; expiresAt: string | null; pendingTier: MembershipTier | null; pendingDays: number; source: string; dailyFlipAllowance: number | null; baseDailyFlipAllowance: number | null; dailyFlipsUsed: number; dailyLuckyBonus: number };
type Props = { tier: MembershipTier; dailyAllowance: number; usedFlips: number; accountId?: string | null; experienceTotal?: number };

const tierName = (tier: MembershipTier) => tier === "pro" ? "Pro" : tier === "plus" ? "Plus" : "Free";
const formatPrice = (plan: Plan) => plan.price_cents === 0 ? "免费" : `¥${(plan.price_cents / 100).toLocaleString("zh-CN", { minimumFractionDigits: 0, maximumFractionDigits: 2 })}`;
const formatListPrice = (plan: Plan) => plan.list_price_cents ? `¥${(plan.list_price_cents / 100).toLocaleString("zh-CN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}` : "";
const formatDate = (value: string | null) => value ? new Date(value).toLocaleDateString("zh-CN", { year: "numeric", month: "long", day: "numeric" }) : "—";

export default function MembershipCenter({ tier, dailyAllowance, usedFlips, accountId, experienceTotal }: Props) {
  const [selected, setSelected] = useState<MembershipTier>(tier);
  const [plans, setPlans] = useState<Plan[]>([]);
  const [membership, setMembership] = useState<MembershipState | null>(null);
  const [accountExperience, setAccountExperience] = useState<number | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [detailsOpen, setDetailsOpen] = useState(false);
  const [alipayLoading, setAlipayLoading] = useState(false);
  const [alipayError, setAlipayError] = useState("");
  const [redirectOutTradeNo, setRedirectOutTradeNo] = useState("");
  const [sponsorWall, setSponsorWall] = useState<SponsorWallEntry[]>([]);
  const [pauseModalOpen, setPauseModalOpen] = useState(MEMBERSHIP_SERVICE_PAUSED && !ALIPAY_CHECKOUT_ENABLED);
  const pauseAckRef = useRef<HTMLButtonElement | null>(null);
  const alipayFormHostRef = useRef<HTMLDivElement | null>(null);

  const clearAlipayRedirect = useCallback(() => {
    setAlipayLoading(false);
    setRedirectOutTradeNo("");
    if (alipayFormHostRef.current) alipayFormHostRef.current.innerHTML = "";
  }, []);

  useEffect(() => {
    const onPageShow = (event: PageTransitionEvent) => {
      if (event.persisted || redirectOutTradeNo) clearAlipayRedirect();
    };
    window.addEventListener("pageshow", onPageShow);
    return () => window.removeEventListener("pageshow", onPageShow);
  }, [clearAlipayRedirect, redirectOutTradeNo]);

  useEffect(() => {
    if (!pauseModalOpen) return;
    pauseAckRef.current?.focus();
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setPauseModalOpen(false);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [pauseModalOpen]);
  const currentTier = membership?.tier || tier;
  const isUnlimited = Boolean(membership?.isUnlimited || membership?.isSuperAdmin);
  const currentAllowance = isUnlimited ? Infinity : (membership?.dailyFlipAllowance ?? dailyAllowance);
  const currentUsed = isUnlimited ? (membership?.dailyFlipsUsed ?? usedFlips) : Math.min(currentAllowance, membership?.dailyFlipsUsed ?? usedFlips);
  const remaining = isUnlimited ? Infinity : Math.max(0, currentAllowance - currentUsed);
  const currentExperience = experienceTotal ?? accountExperience;
  const selectedPlan = useMemo(() => plans.find((plan) => plan.tier === selected) || plans[0] || null, [plans, selected]);
  const refresh = useCallback(async () => {
    setLoading(true); setLoadError("");
    try {
      let response: { membership?: MembershipState | null; plans?: Plan[] } | null;
      if (accountId) {
        response = await cloudRequest("/api/v1/membership") as { membership?: MembershipState | null; plans?: Plan[] } | null;
      } else {
        const result = await fetch("/api/v1/membership", { cache: "no-store" });
        const payload = await result.json();
        if (!result.ok) throw new Error(payload.error || "会员信息暂时不可用，请重试");
        response = payload.data as { membership?: MembershipState | null; plans?: Plan[] };
      }
      if (!response || !Array.isArray(response.plans) || (accountId && !response.membership)) throw new Error("会员信息暂时不可用，请重试");
      setMembership(response.membership || null);
      setPlans(response.plans);
      setSelected(response.membership?.tier || tier);
    } catch (error) {
      setLoadError(error instanceof Error ? error.message : "会员信息加载失败");
    } finally { setLoading(false); }
  }, [accountId, tier]);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        const response = await fetch("/api/v1/membership/center", { cache: "no-store" });
        const payload = await response.json();
        if (!response.ok) return;
        const data = (payload?.data ?? payload) as { sponsorWall?: SponsorWallEntry[] };
        if (cancelled) return;
        setSponsorWall(Array.isArray(data.sponsorWall) ? data.sponsorWall : []);
      } catch { /* 公开信息加载失败不影响会员主体 */ }
    })();
    return () => { cancelled = true; };
  }, []);

  useEffect(() => {
    if (experienceTotal !== undefined) return;
    if (accountId === undefined) return;
    if (!accountId) {
      setAccountExperience(0);
      return;
    }
    let active = true;
    setAccountExperience(null);
    void cloudRequest("/api/v1/progression").then((summary) => {
      if (active) setAccountExperience(Number((summary as { total?: number } | null)?.total) || 0);
    }).catch(() => {});
    return () => { active = false; };
  }, [accountId, experienceTotal]);

  useEffect(() => {
    setMembership(null);
    setSelected(tier);
    setLoadError("");
    setLoading(true);
    if (accountId !== undefined) void refresh();
  }, [accountId, refresh, tier]);

  const startAlipayCheckout = useCallback(async () => {
    if (!ALIPAY_CHECKOUT_ENABLED) return;
    if (!selectedPlan || selectedPlan.tier === "free" || alipayLoading) return;
    if (!accountId) {
      setAlipayError("请先登录账号后再发起支付宝付款");
      return;
    }
    setAlipayLoading(true);
    setAlipayError("");
    setRedirectOutTradeNo("");
    try {
      const data = await cloudRequest("/api/v1/membership/alipay/create", {
        tier: selectedPlan.tier,
      }) as { paymentHtml?: string; outTradeNo?: string };
      if (!data?.paymentHtml) {
        throw new Error("未收到支付宝付款表单，请稍后重试");
      }
      const host = alipayFormHostRef.current;
      if (!host) {
        throw new Error("页面付款容器未就绪，请刷新后重试");
      }
      // 网页支付返回的是 HTML 自动提交表单，必须在页面挂载后 submit，禁止赋给 location.href。
      host.innerHTML = data.paymentHtml;
      const form = host.querySelector("form");
      if (!form) {
        host.innerHTML = "";
        throw new Error("支付宝付款表单格式异常，请稍后重试");
      }
      setRedirectOutTradeNo(data.outTradeNo || "");
      window.setTimeout(() => {
        try {
          form.submit();
        } catch {
          setAlipayError("未能自动跳转至支付宝，请点击弹窗中的“继续前往支付宝”。");
        }
      }, 90);
    } catch (err) {
      clearAlipayRedirect();
      setAlipayError(err instanceof Error ? err.message : "发起支付宝付款失败，请重试");
    }
  }, [accountId, alipayLoading, clearAlipayRedirect, selectedPlan]);

  const percent = currentAllowance ? Math.min(100, currentUsed / currentAllowance * 100) : 0;
  const identityStatus = !accountId ? "登录后查询账号权益" : loading ? "正在同步会员状态" : loadError ? "同步失败" : membership?.expiresAt ? `有效期至 ${formatDate(membership.expiresAt)}` : currentTier === "free" ? "基础探索权益" : "长期有效权益";

  return <div className="heika-membership membership-enhanced" data-tier={currentTier}>
    {pauseModalOpen && (
      <div
        className="heika-membership-pause-backdrop"
        role="presentation"
        onClick={(event) => {
          if (event.target === event.currentTarget) setPauseModalOpen(false);
        }}
      >
        <div
          className="heika-membership-pause-modal"
          role="dialog"
          aria-modal="true"
          aria-labelledby="heika-membership-pause-title"
          aria-describedby="heika-membership-pause-desc"
        >
          <button
            type="button"
            className="heika-membership-pause-close"
            aria-label="关闭提示"
            onClick={() => setPauseModalOpen(false)}
          >
            <X size={16} />
          </button>
          <div className="heika-membership-pause-icon" aria-hidden="true">
            <Lock size={22} />
          </div>
          <h3 id="heika-membership-pause-title">{MEMBERSHIP_PAUSE_TITLE}</h3>
          <p id="heika-membership-pause-desc">{MEMBERSHIP_PAUSE_MESSAGE}</p>
          <button
            ref={pauseAckRef}
            type="button"
            className="heika-membership-pause-ack"
            onClick={() => setPauseModalOpen(false)}
          >
            我知道了
          </button>
        </div>
      </div>
    )}

    <div ref={alipayFormHostRef} className="heika-alipay-form-host" aria-hidden="true" />
    {redirectOutTradeNo && (
      <div className="heika-alipay-redirect-backdrop" role="dialog" aria-modal="true" aria-labelledby="heika-alipay-redirect-title">
        <div className="heika-alipay-redirect-card">
          <div className="heika-alipay-redirect-spinner" aria-hidden="true"><RefreshCw size={22} className="is-spinning" /></div>
          <h3 id="heika-alipay-redirect-title">正在前往支付宝收银台</h3>
          <p>请勿关闭页面，支付完成后将自动返回黑卡并激活会员权益。</p>
          <code className="heika-alipay-order-code">订单号 {redirectOutTradeNo}</code>
          <div className="heika-alipay-redirect-actions">
            <button type="button" className="heika-alipay-primary-btn" onClick={() => alipayFormHostRef.current?.querySelector("form")?.submit()}>
              继续前往支付宝 <ArrowUpRight size={15} />
            </button>
            <button type="button" className="heika-alipay-ghost-btn" onClick={clearAlipayRedirect}>
              取消返回
            </button>
          </div>
        </div>
      </div>
    )}

    <header className="heika-membership-heading">
      <div><h2>会员与支持</h2></div>
      <div className="heika-membership-heading-actions">
        <Link href="/membership/orders" className="heika-membership-orders-link"><ReceiptText size={15}/>订单记录</Link>
        {MEMBERSHIP_SERVICE_PAUSED ? (
          <button type="button" className="heika-membership-redeem-link is-paused-locked" disabled aria-disabled="true"><Lock size={15}/>暂停兑换</button>
        ) : (
          <Link href="/membership/redeem" className="heika-membership-redeem-link"><TicketCheck size={16}/>兑换会员</Link>
        )}
      </div>
    </header>

    {MEMBERSHIP_SERVICE_PAUSED && (
      <div className="heika-membership-pause-banner" role="status">
        <Lock size={15} aria-hidden="true" />
        <span>{MEMBERSHIP_PAUSE_SHORT}</span>
        <button type="button" onClick={() => setPauseModalOpen(true)}>查看说明</button>
      </div>
    )}

    <section className={`heika-membership-status hm-panel tier-${currentTier}`} aria-label="当前会员状态">
      <div className="heika-membership-status-top"><span>当前会员状态</span><button type="button" onClick={() => void refresh()} disabled={accountId === undefined || loading} aria-label="刷新会员状态"><RefreshCw size={15} className={loading ? "is-spinning" : ""}/></button></div>
      {loading ? <div className="heika-membership-skeleton" aria-label="正在加载会员状态"><i/><i/><i/></div> : <>
        <div className="heika-membership-status-main"><div><span className="heika-membership-caption">当前会员身份</span><strong>{tierName(currentTier)}</strong><small><Clock3 size={13}/>{identityStatus}</small></div><div className="heika-membership-quota"><strong>{currentAllowance}</strong><span>次 / 日</span></div></div>
        <div className="heika-membership-progress" role="progressbar" aria-label="今日翻卡进度" aria-valuemin={0} aria-valuemax={currentAllowance} aria-valuenow={currentUsed}><i style={{ width: `${percent}%` }}/></div>
        <div className="heika-membership-status-meta"><span>今日已用 {currentUsed} 次</span><span>剩余 {remaining} 次</span><span>EXP {currentExperience === null ? "—" : currentExperience.toLocaleString("zh-CN")}</span></div>
        {membership?.pendingTier && <p className="heika-membership-pending">当前 Pro 权益结束后，将启用 {tierName(membership.pendingTier)} {membership.pendingDays} 天。</p>}
      </>}
      {loadError && <div className="heika-membership-error" role="alert"><span>{loadError}</span><button type="button" onClick={() => void refresh()}>重试</button></div>}
      <button type="button" className="heika-membership-inline-link" onClick={() => document.getElementById("heika-membership-plans")?.scrollIntoView({ behavior: "smooth", block: "start" })}>查看会员方案 <ArrowDownRight size={15}/></button>
    </section>

    <section className="heika-membership-plans hm-panel" id="heika-membership-plans">
      <div className="heika-membership-section-title"><div><h3>选择探索方案</h3></div></div>
      <div className="heika-membership-plan-grid" role="group" aria-label="会员方案">
        {plans.map((plan) => <button type="button" key={plan.tier} className={`heika-membership-plan tier-${plan.tier}${selected === plan.tier ? " selected" : ""}${currentTier === plan.tier ? " current" : ""}`} aria-pressed={selected === plan.tier} onClick={() => setSelected(plan.tier)}>
          <span className="heika-membership-plan-top"><strong>{plan.name}</strong>{currentTier === plan.tier && <em>当前方案</em>}</span>
          <span className="heika-membership-plan-quota"><b>{plan.daily_flip_allowance}</b> 次翻卡 / 日</span>
          <span className="heika-membership-plan-attachments">附件 <b>{plan.daily_attachment_allowance}</b> 个 / 日</span>
          <span className="heika-membership-plan-attachments">私聊文件保留 <b>{DM_RETENTION_DAYS[plan.tier === "plus" || plan.tier === "pro" ? plan.tier : "free"]}</b> 天 · 单文件 <b>{DM_FILE_LIMIT_MB[plan.tier === "plus" || plan.tier === "pro" ? plan.tier : "free"]} MB</b></span>
          <span className="heika-membership-plan-price">
            {plan.list_price_cents && plan.discount_percent ? <del className="heika-membership-plan-list-price">{formatListPrice(plan)}</del> : null}
            <b>{formatPrice(plan)}</b>
            {plan.duration_days ? <small> / {plan.duration_days} 天</small> : null}
            {plan.list_price_cents && plan.discount_percent ? <em className="heika-membership-plan-discount">{plan.discount_note || "限时减免"} {plan.discount_percent}%</em> : null}
          </span>
        </button>)}
      </div>
      {loading && !plans.length ? <div className="heika-membership-skeleton membership-plans-skeleton" aria-label="正在加载会员方案"><i/><i/><i/></div> : loadError && !plans.length ? <p className="heika-membership-error" role="alert">会员方案暂时无法加载，请使用上方重试按钮。</p> : selectedPlan && <div className="heika-membership-benefits" aria-live="polite"><div><strong>{selectedPlan.name} 权益</strong><span>{selectedPlan.duration_days ? `有效 ${selectedPlan.duration_days} 天` : "长期可用"}</span></div><ul>{selectedPlan.benefits.map((benefit) => <li key={benefit}><Check size={14}/>{benefit}</li>)}</ul></div>}
      {selected !== "free" ? (
        <div className="heika-membership-external-cta heika-alipay-checkout-box">
          {selectedPlan && ALIPAY_CHECKOUT_ENABLED && (
            <div className="heika-alipay-summary" aria-label="本次开通方案摘要">
              <div className="heika-alipay-summary-left">
                <strong>黑卡 {selectedPlan.name} 会员 · {selectedPlan.duration_days || 30} 天</strong>
                <span><ShieldCheck size={13} aria-hidden="true" /> 支付宝官方收银台 · 支付后自动开通 · 权益可叠加</span>
              </div>
              <div className="heika-alipay-summary-price">
                {selectedPlan.list_price_cents && selectedPlan.discount_percent ? <del>{formatListPrice(selectedPlan)}</del> : null}
                <b>{formatPrice(selectedPlan)}</b>
              </div>
            </div>
          )}
          <div className="heika-membership-cta-row">
            {ALIPAY_CHECKOUT_ENABLED ? (
              accountId ? (
                <button
                  type="button"
                  className="heika-alipay-primary-btn"
                  onClick={() => void startAlipayCheckout()}
                  disabled={!selectedPlan || alipayLoading}
                >
                  {alipayLoading ? <><RefreshCw size={15} className="is-spinning" />正在安全拉起支付宝…</> : <>支付宝付款{selectedPlan ? ` · ${formatPrice(selectedPlan)}` : ""} <ArrowUpRight size={16}/></>}
                </button>
              ) : (
                <Link href="/" className="heika-alipay-primary-btn">
                  登录后使用支付宝付款 <ArrowUpRight size={16}/>
                </Link>
              )
            ) : (
              <button type="button" className="heika-membership-locked-btn" disabled aria-disabled="true">
                <Lock size={15}/>支付宝付款（暂未开放）
              </button>
            )}
            <Link href="/membership/orders" className="heika-alipay-ghost-btn">
              <ReceiptText size={15}/>订单记录
            </Link>
          </div>
          {alipayError && (
            <div className="heika-membership-error" role="alert" style={{ marginTop: 10 }}>
              <span>{alipayError}</span>
              <Link href="/membership/orders">查看订单记录</Link>
            </div>
          )}
        </div>
      ) : null}
    </section>

    <section className="heika-membership-upgrade hm-panel" aria-label="会员权益升级">
      <div className="heika-membership-section-title"><div><h3>会员权益总览</h3><em className="heika-membership-new-badge">权益升级</em></div></div>
      <div className="heika-membership-table-wrap">
        <table className="heika-membership-table">
          <thead><tr><th>权益</th><th className={currentTier === "free" ? "is-current" : ""}>Free</th><th className={currentTier === "plus" ? "is-current" : ""}>Plus</th><th className={currentTier === "pro" ? "is-current" : ""}>Pro</th></tr></thead>
          <tbody>
            <tr><td>每日翻卡次数</td><td>5 次</td><td>9 次</td><td>13 次</td></tr>
            <tr><td>每日附件上传</td><td>{plans.find((p) => p.tier === "free")?.daily_attachment_allowance ?? "—"} 个</td><td>{plans.find((p) => p.tier === "plus")?.daily_attachment_allowance ?? "—"} 个</td><td>{plans.find((p) => p.tier === "pro")?.daily_attachment_allowance ?? "—"} 个</td></tr>
            <tr><td>私聊图片与文件保留</td><td>{DM_RETENTION_DAYS.free} 天</td><td>{DM_RETENTION_DAYS.plus} 天</td><td>{DM_RETENTION_DAYS.pro} 天</td></tr>
            <tr><td>私聊单文件上限（图片 / PDF / Word）</td><td>{DM_FILE_LIMIT_MB.free} MB</td><td>{DM_FILE_LIMIT_MB.plus} MB</td><td>{DM_FILE_LIMIT_MB.pro} MB</td></tr>
            <tr><td>账户存储空间</td><td>512 MB</td><td>2 GB</td><td>5 GB</td></tr>
            <tr><td>广告曝光</td><td>正常投放</td><td>减少 80%</td><td>减少 100%（全免）</td></tr>
            <tr><td>站内要闻</td><td>—</td><td>—</td><td>抢先阅读（两天一更）</td></tr>
            <tr><td>会员价优惠券</td><td>—</td><td>可叠加 · 30 天有效</td><td>可叠加 · 30 天有效</td></tr>
            <tr><td>客服响应</td><td>标准</td><td>优先</td><td>优先</td></tr>
            <tr><td>社区 / AI 发布</td><td>10 篇 / 小时</td><td>10 篇 / 小时</td><td>10 篇 / 小时</td></tr>
            <tr><td>作品图片与封面</td><td>永久保留</td><td>永久保留</td><td>永久保留</td></tr>
          </tbody>
        </table>
      </div>
      <MemberBenefitsPanel onOpenMembership={() => document.getElementById("heika-membership-plans")?.scrollIntoView({ behavior: "smooth", block: "start" })} />
    </section>

    <section className="heika-membership-module heika-membership-wall hm-panel" aria-label="支持者名录">
      <div className="heika-membership-section-title">
        <div><h3>支持者名录</h3></div>
      </div>
      {sponsorWall.length ? (
        <ul className="heika-membership-wall-list">
          {sponsorWall.map((entry) => (
            <li key={entry.id}>
              <span className="heika-membership-wall-name">{entry.display_name || entry.sponsor_name}</span>
              {entry.show_amount && entry.amount_cents ? <span className="heika-membership-wall-amount">¥{(entry.amount_cents / 100).toFixed(0)}</span> : null}
              {entry.message ? <span className="heika-membership-wall-message">{entry.message}</span> : null}
              <time dateTime={entry.created_at}>{new Date(entry.created_at).toLocaleDateString("zh-CN", { year: "numeric", month: "numeric" })}</time>
            </li>
          ))}
        </ul>
      ) : (
        <p className="heika-membership-empty-row">暂无支持者</p>
      )}
    </section>

    <section className="heika-membership-module heika-membership-student hm-panel" aria-label="学生见面活动">
      <div className="heika-membership-section-title">
        <div><h3>AI 见面活动 · 学生专享</h3><em className="heika-membership-new-badge">赠 3 个月 Pro</em></div>
      </div>
      <ol className="heika-membership-student-flow">
        <li><span className="heika-membership-student-step">1</span><div><b>答题</b><span>21 道 AI 与黑卡相关题目，正确率 80% 即通过（每账号共 3 次机会）</span></div></li>
        <li><span className="heika-membership-student-step">2</span><div><b>提交信息</b><span>填写学校、学号与姓名，无需等待人工审核</span></div></li>
        <li><span className="heika-membership-student-step">3</span><div><b>自动发放</b><span>通过后立刻赠送 3 个月 Pro，可与现有会员叠加</span></div></li>
      </ol>
      {MEMBERSHIP_SERVICE_PAUSED ? (
        <button type="button" className="heika-membership-student-entry is-paused-locked" disabled aria-disabled="true"><Lock size={15}/>暂停参加</button>
      ) : (
        <Link className="heika-membership-student-entry" href="/membership/student">开始答题 <ArrowUpRight size={16}/></Link>
      )}
    </section>

    <section className="heika-membership-activation hm-panel">
      <div><h3>已获得会员激活码？</h3></div>
      {MEMBERSHIP_SERVICE_PAUSED ? (
        <button type="button" className="heika-membership-locked-btn" disabled aria-disabled="true"><Lock size={15}/>暂停兑换</button>
      ) : (
        <Link href="/membership/redeem">立即兑换 <ArrowUpRight size={16}/></Link>
      )}
    </section>

    <section className="hm-panel hm-disclosure" aria-label="详细说明">
      <button type="button" className="hm-disclosure-toggle" aria-expanded={detailsOpen} onClick={() => setDetailsOpen((open) => !open)}>
        <span>详细说明</span>
        <em>{detailsOpen ? "收起" : "查看"}<ChevronDown size={15} className={detailsOpen ? "is-open" : ""}/></em>
      </button>
      {detailsOpen && (
        <div className="hm-disclosure-body">
          <div className="hm-disclosure-item">
            <h4>方案与付款</h4>
            <p>Free 可持续免费使用。Plus 与 Pro 方案统一通过支付宝官方收银台直付开通，支付完成后由服务端核验并自动激活会员权益（支持叠加续期）。如已获发官方激活码，也可前往「兑换会员」页面直接兑换。</p>
          </div>
          <div className="hm-disclosure-item">
            <h4>私聊到期规则</h4>
            <p>按发送时发送者等级锁定保留天数，到期自动清理服务端文件并在聊天中保留「已过期」占位；升级或续费会自动延长未过期的私聊内容，降级不缩短已发出的保留期。</p>
          </div>
          <div className="hm-disclosure-item">
            <h4>本地保留</h4>
            <p>手机端可在「设置 → 存储与缓存」开启私聊图片与文件自动保留，默认上限 1 GB（可调 100 MB – 2 GB），线上过期后仍可查看本机副本。</p>
          </div>
          <div className="hm-disclosure-item">
            <h4>作品内容</h4>
            <p>作品图片、封面、头像永久保留，只有作者主动删除时才会清理。</p>
          </div>
          <div className="hm-disclosure-item">
            <h4>关于黑卡</h4>
            <p>黑卡是一个由独立开发者构建和维护的内容探索应用。从最初的翻卡探索，到逐渐完善内容生态，我们希望让每一次探索都值得期待。</p>
            <p>黑卡 HEIKA 由个人独立开发和维护。目前网页部署在腾讯云新加坡地区的 Ubuntu 服务器，Supabase 负责账号、数据库与内容服务。不同地区和网络线路的连接速度会有差异。</p>
            <p>随着内容和功能增长，存储、带宽与服务资源也需要持续投入。作为仍在读高三的独立开发者，我会继续利用课余时间完善功能、优化体验并维护社区。你可以继续免费使用黑卡，也可以通过支付宝官方收银台自愿开通会员以支持项目持续维护。</p>
          </div>
          <div className="hm-disclosure-item">
            <h4>支持款项用途</h4>
            <ul>
              <li>服务器维护与应用部署</li>
              <li>数据库、存储与网络带宽</li>
              <li>内容与图片资源</li>
              <li>功能开发与日常维护</li>
              <li>国内访问体验优化</li>
            </ul>
            <small>以上为计划用途说明，不代表已完成的支出或建设成果。</small>
          </div>
          <div className="hm-disclosure-item">
            <h4>权益兑换</h4>
            <p>兑换后由服务端更新账号会员状态与有效期。</p>
          </div>
        </div>
      )}
    </section>

    <footer className="heika-membership-footer"><HeartHandshake size={17}/><span>感谢每一份支持，让黑卡继续生长。</span><Link href="/support"><CircleHelp size={14}/>客服中心</Link>{MEMBERSHIP_SERVICE_PAUSED ? <button type="button" className="heika-membership-footer-locked" disabled aria-disabled="true"><Lock size={13}/>兑换暂未开放</button> : <Link href="/membership/redeem"><CircleHelp size={14}/>兑换说明</Link>}</footer>
  </div>;
}
