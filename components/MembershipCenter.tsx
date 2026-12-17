"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { ArrowDownRight, ArrowUpRight, Check, ChevronDown, CircleHelp, Clock3, HeartHandshake, RefreshCw, TicketCheck } from "lucide-react";
import { cloudRequest } from "@/lib/cloud";
import type { MembershipTier } from "@/lib/membership-plans";
import { DM_FILE_LIMIT_MB, DM_RETENTION_DAYS, DM_RETENTION_NOTE } from "@/lib/dm-files";

type Plan = { tier: MembershipTier; name: string; daily_flip_allowance: number; daily_attachment_allowance: number; price_cents: number; list_price_cents?: number | null; discount_percent?: number | null; discount_note?: string | null; currency: string; duration_days: number | null; benefits: string[]; active: boolean };
type SponsorCode = { id: string; channel: "wechat" | "alipay"; title: string; description?: string | null; image_url: string; amount_hint?: string | null };
type SponsorWallEntry = { id: string; sponsor_name: string; display_name?: string | null; channel: string; amount_cents?: number | null; message?: string | null; show_amount: boolean; created_at: string };
type MemberNotice = { id: string; title: string; summary: string; content?: string | null; category: string; source_label?: string | null; source_url?: string | null; published_at: string; locked?: boolean };
type MembershipState = { tier: MembershipTier; isUnlimited?: boolean; isSuperAdmin?: boolean; isPermanent?: boolean; startsAt: string | null; expiresAt: string | null; pendingTier: MembershipTier | null; pendingDays: number; source: string; dailyFlipAllowance: number | null; baseDailyFlipAllowance: number | null; dailyFlipsUsed: number; dailyLuckyBonus: number };
type Props = { tier: MembershipTier; dailyAllowance: number; usedFlips: number; accountId?: string | null; experienceTotal?: number };

const afdianUrl = "https://afdian.com/a/heikaka";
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
  const [storyOpen, setStoryOpen] = useState(false);
  const [costsOpen, setCostsOpen] = useState(false);
  const [supportPlanConfirm, setSupportPlanConfirm] = useState(false);
  const [sponsorCodes, setSponsorCodes] = useState<SponsorCode[]>([]);
  const [sponsorWall, setSponsorWall] = useState<SponsorWallEntry[]>([]);
  const [notices, setNotices] = useState<MemberNotice[]>([]);
  const storyRef = useRef<HTMLDivElement>(null);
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
  // 会员中心公开数据：套餐、赞赏码、支持者名录、站内要闻。
  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        const response = await fetch("/api/v1/membership/center", { cache: "no-store" });
        const payload = await response.json();
        if (!response.ok) return;
        const data = (payload?.data ?? payload) as { sponsorCodes?: SponsorCode[]; sponsorWall?: SponsorWallEntry[]; notices?: MemberNotice[] };
        if (cancelled) return;
        setSponsorCodes(Array.isArray(data.sponsorCodes) ? data.sponsorCodes : []);
        setSponsorWall(Array.isArray(data.sponsorWall) ? data.sponsorWall : []);
        setNotices(Array.isArray(data.notices) ? data.notices : []);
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

  const percent = currentAllowance ? Math.min(100, currentUsed / currentAllowance * 100) : 0;
  const identityStatus = !accountId ? "登录后查询账号权益" : loading ? "正在同步会员状态" : loadError ? "同步失败" : membership?.expiresAt ? `有效期至 ${formatDate(membership.expiresAt)}` : currentTier === "free" ? "基础探索权益" : "长期有效权益";

  return <div className="heika-membership membership-enhanced" data-tier={currentTier}>
    <header className="heika-membership-heading">
      <div><h2>会员与支持</h2><p>探索未知，发现更多。</p></div>
      <Link href="/membership/redeem" className="heika-membership-redeem-link"><TicketCheck size={16}/>兑换会员</Link>
    </header>

    <section className={`heika-membership-status tier-${currentTier}`} aria-label="当前会员状态">
      <div className="heika-membership-status-top"><span>当前会员状态</span><button type="button" onClick={() => void refresh()} disabled={accountId === undefined || loading} aria-label="刷新会员状态"><RefreshCw size={15} className={loading ? "is-spinning" : ""}/></button></div>
      {loading ? <div className="heika-membership-skeleton" aria-label="正在加载会员状态"><i/><i/><i/></div> : <>
        <div className="heika-membership-status-main"><div><span className="heika-membership-caption">当前会员身份</span><strong>{tierName(currentTier)}</strong><small><Clock3 size={13}/>{identityStatus}</small></div><div className="heika-membership-quota"><strong>{currentAllowance}</strong><span>次 / 日</span></div></div>
        <div className="heika-membership-progress" role="progressbar" aria-label="今日翻卡进度" aria-valuemin={0} aria-valuemax={currentAllowance} aria-valuenow={currentUsed}><i style={{ width: `${percent}%` }}/></div>
        <div className="heika-membership-status-meta"><span>今日已用 {currentUsed} 次</span><span>剩余 {remaining} 次</span><span>EXP {currentExperience === null ? "—" : currentExperience.toLocaleString("zh-CN")}</span></div>
        {membership?.pendingTier && <p className="heika-membership-pending">当前 Pro 权益结束后，将启用 {tierName(membership.pendingTier)} {membership.pendingDays} 天。</p>}
      </>}
      {loadError && <div className="heika-membership-error" role="alert"><span>{loadError}</span><button type="button" onClick={() => void refresh()}>重试</button></div>}
      {accountId === null && <p className="heika-membership-login-note">登录后可查询有效期、EXP 与账号每日剩余额度。</p>}
      <button type="button" className="heika-membership-inline-link" onClick={() => document.getElementById("heika-membership-plans")?.scrollIntoView({ behavior: "smooth", block: "start" })}>查看会员权益 <ArrowDownRight size={15}/></button>
    </section>

    <section className="heika-membership-plans" id="heika-membership-plans">
      <div className="heika-membership-section-title"><div><h3>选择探索方案</h3></div><small>会员权益与每日额度由账号服务端核验</small></div>
      <div className="heika-membership-plan-grid" role="group" aria-label="会员方案">
        {plans.map((plan) => <button type="button" key={plan.tier} className={`heika-membership-plan tier-${plan.tier}${selected === plan.tier ? " selected" : ""}${currentTier === plan.tier ? " current" : ""}`} aria-pressed={selected === plan.tier} onClick={() => { setSelected(plan.tier); setSupportPlanConfirm(false); }}>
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
      {loading && !plans.length ? <div className="heika-membership-skeleton membership-plans-skeleton" aria-label="正在加载会员方案"><i/><i/><i/></div> : loadError && !plans.length ? <p className="heika-membership-error" role="alert">会员方案暂时无法加载，请使用上方重试按钮。</p> : selectedPlan && <div className="heika-membership-benefits" aria-live="polite"><div><strong>{selectedPlan.name} 权益</strong><span>{selectedPlan.duration_days ? `有效 ${selectedPlan.duration_days} 天 · 兑换后生效` : "长期可用"}</span></div><ul>{selectedPlan.benefits.map((benefit) => <li key={benefit}><Check size={14}/>{benefit}</li>)}</ul></div>}
      {selected === "free" ? <p className="heika-membership-plan-note">Free 可持续免费使用。方案切换仅展示权益，不会改变账号会员状态。</p> : <div className="heika-membership-external-cta"><button type="button" aria-expanded={supportPlanConfirm} onClick={() => setSupportPlanConfirm((open) => !open)} disabled={!selectedPlan}>前往爱发电支持 <ArrowUpRight size={16}/></button><span>外部支持完成后，请使用获得的会员激活码兑换。此处不会发起站内支付或虚构订单。</span>{supportPlanConfirm && selectedPlan && <div className="heika-membership-support-confirm" role="group" aria-label="确认前往爱发电"><strong>{selectedPlan.name} · {formatPrice(selectedPlan)}{selectedPlan.duration_days ? ` / ${selectedPlan.duration_days} 天` : ""}</strong><p>即将打开爱发电官方页面。赞助支付由爱发电处理；完成后请使用平台提供的激活码回到黑卡兑换。</p><div><a href={afdianUrl} target="_blank" rel="noopener noreferrer">继续前往 <ArrowUpRight size={15}/></a><button type="button" onClick={() => setSupportPlanConfirm(false)}>取消</button></div></div>}</div>}
    </section>

    <section className="heika-membership-upgrade" aria-label="会员权益升级">
      <div className="heika-membership-section-title"><div><h3>会员权益总览</h3><em className="heika-membership-new-badge">权益升级</em></div><small>{DM_RETENTION_NOTE}；作品内容永久保留</small></div>
      <div className="heika-membership-upgrade-grid">
        {(["free", "plus", "pro"] as const).map((key) => (
          <article key={key} className={`heika-membership-upgrade-card tier-${key}${currentTier === key ? " is-current" : ""}`}>
            <header><strong>{tierName(key)}</strong>{currentTier === key && <em>当前</em>}</header>
            <ul>
              <li>每日翻卡 <b>{key === "free" ? 5 : key === "plus" ? 9 : 13}</b> 次</li>
              <li>私聊图片与文件保留 <b>{DM_RETENTION_DAYS[key]}</b> 天</li>
              <li>私聊单文件上限 <b>{DM_FILE_LIMIT_MB[key]} MB</b></li>
              <li>账户存储空间 <b>{key === "free" ? "512 MB" : key === "plus" ? "2 GB" : "5 GB"}</b></li>
              <li>广告曝光 <b>{key === "free" ? "正常投放" : key === "plus" ? "减少 80%" : "全免"}</b></li>
            </ul>
          </article>
        ))}
      </div>
      <div className="heika-membership-table-wrap">
        <table className="heika-membership-table">
          <thead><tr><th>权益</th><th>Free</th><th>Plus</th><th>Pro</th></tr></thead>
          <tbody>
            <tr><td>每日翻卡次数</td><td>5 次</td><td>9 次</td><td>13 次</td></tr>
            <tr><td>每日附件上传</td><td>{plans.find((p) => p.tier === "free")?.daily_attachment_allowance ?? "—"} 个</td><td>{plans.find((p) => p.tier === "plus")?.daily_attachment_allowance ?? "—"} 个</td><td>{plans.find((p) => p.tier === "pro")?.daily_attachment_allowance ?? "—"} 个</td></tr>
            <tr><td>私聊图片与文件保留</td><td>{DM_RETENTION_DAYS.free} 天</td><td>{DM_RETENTION_DAYS.plus} 天</td><td>{DM_RETENTION_DAYS.pro} 天</td></tr>
            <tr><td>私聊单文件上限（图片 / PDF / Word）</td><td>{DM_FILE_LIMIT_MB.free} MB</td><td>{DM_FILE_LIMIT_MB.plus} MB</td><td>{DM_FILE_LIMIT_MB.pro} MB</td></tr>
            <tr><td>账户存储空间</td><td>512 MB</td><td>2 GB</td><td>5 GB</td></tr>
            <tr><td>私聊内容本地自动保留</td><td>默认 1 GB 可调</td><td>默认 1 GB 可调</td><td>默认 1 GB 可调</td></tr>
            <tr><td>广告曝光</td><td>正常投放</td><td>减少 80%</td><td>减少 100%（全免）</td></tr>
            <tr><td>站内要闻</td><td>—</td><td>抢先阅读（两天一更）</td><td>抢先阅读（两天一更）</td></tr>
            <tr><td>会员价优惠券</td><td>—</td><td>可叠加 · 30 天有效</td><td>可叠加 · 30 天有效</td></tr>
            <tr><td>客服响应</td><td>标准</td><td>优先响应</td><td>优先响应</td></tr>
            <tr><td>社区 / AI 专区发布</td><td>10 篇 / 小时</td><td>10 篇 / 小时</td><td>10 篇 / 小时</td></tr>
            <tr><td>作品图片与封面</td><td>永久保留</td><td>永久保留</td><td>永久保留</td></tr>
          </tbody>
        </table>
      </div>
      <div className="heika-membership-upgrade-notes">
        <p><b>私聊到期规则</b>：按发送时发送者等级锁定保留天数，到期自动清理服务端文件并在聊天中保留「已过期」占位；升级或续费会自动延长未过期的私聊内容，降级不缩短已发出的保留期。</p>
        <p><b>本地保留</b>：手机端可在「设置 → 存储与缓存」开启私聊图片与文件自动保留，默认上限 1 GB（可调 100 MB – 2 GB），线上过期后仍可查看本机副本。</p>
        <p><b>作品内容</b>：作品图片、封面、头像永久保留，只有作者主动删除时才会清理。</p>
      </div>
    </section>

    <section className="heika-membership-sponsor" aria-label="赞赏与支持">
      <div className="heika-membership-section-title">
        <div><h3>赞赏码支持</h3><em className="heika-membership-new-badge">新增</em></div>
        <small>扫码即可自愿支持；赞赏不会改变账号权益，权益通过激活码兑换</small>
      </div>
      {sponsorCodes.length ? (
        <div className="heika-membership-sponsor-grid">
          {sponsorCodes.map((code) => (
            <figure key={code.id} className={`heika-membership-sponsor-card channel-${code.channel}`}>
              <div className="heika-membership-sponsor-qr"><img src={code.image_url} alt={`${code.title}赞赏码`} loading="lazy" /></div>
              <figcaption>
                <strong>{code.title}</strong>
                {code.description ? <small>{code.description}</small> : null}
                {code.amount_hint ? <em>{code.amount_hint}</em> : null}
              </figcaption>
            </figure>
          ))}
        </div>
      ) : (
        <p className="heika-membership-plan-note">赞赏码即将上架，可先通过爱发电支持。</p>
      )}
      <p className="heika-membership-sponsor-note">赞赏后请把付款记录发给客服，我们会人工核对并把你加入下方的支持者名录。</p>
    </section>

    <section className="heika-membership-wall" aria-label="支持者名录">
      <div className="heika-membership-section-title">
        <div><h3>支持者名录</h3></div>
        <small>感谢每一位让黑卡继续生长的人</small>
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
        <p className="heika-membership-plan-note">第一位支持者就是你。</p>
      )}
    </section>

    <section className="heika-membership-student" aria-label="学生见面活动">
      <div className="heika-membership-section-title">
        <div><h3>AI 见面活动 · 学生专享</h3><em className="heika-membership-new-badge">赠 3 个月 Pro</em></div>
        <small>在读大学生专属：答对题就能拿到会员</small>
      </div>
      <ol className="heika-membership-student-flow">
        <li><b>答题</b><span>21 道 AI 与黑卡相关题目，正确率 80% 即通过（每账号共 3 次机会）</span></li>
        <li><b>提交信息</b><span>填写学校、学号与姓名，无需等待人工审核</span></li>
        <li><b>自动发放</b><span>通过后立刻赠送 3 个月 Pro，可与现有会员叠加</span></li>
      </ol>
      <Link className="heika-membership-student-entry" href="/membership/student">开始答题 <ArrowUpRight size={16}/></Link>
    </section>

    <section className="heika-membership-notices" aria-label="站内要闻">
      <div className="heika-membership-section-title">
        <div><h3>会员要闻</h3><em className="heika-membership-new-badge">两天一更</em></div>
        <small>最新 AI 模型动态与黑卡更新，会员抢先阅读</small>
      </div>
      {notices.length ? (
        <ul className="heika-membership-notice-list">
          {notices.map((notice) => (
            <li key={notice.id}>
              <span className="heika-membership-notice-meta">
                {notice.source_label || "要闻"} · {new Date(notice.published_at).toLocaleDateString("zh-CN", { month: "numeric", day: "numeric" })}
              </span>
              <strong>{notice.title}</strong>
              <p>{notice.summary}</p>
              {notice.locked ? <Link href="/membership" className="heika-membership-notice-lock">登录后阅读全文</Link> : null}
            </li>
          ))}
        </ul>
      ) : (
        <p className="heika-membership-plan-note">暂无要闻。</p>
      )}
    </section>

    <section className="heika-membership-story" ref={storyRef}>
      <h3>一个想法，逐渐成为一个产品。</h3>
      <p>黑卡是一个由独立开发者构建和维护的内容探索应用。从最初的翻卡探索，到逐渐完善内容生态，我们希望让每一次探索都值得期待。</p>
      <div className={`heika-membership-story-full${storyOpen ? " is-open" : ""}`} aria-hidden={!storyOpen} inert={!storyOpen}><div><p>黑卡 HEIKA 由个人独立开发和维护。目前网页部署在腾讯云新加坡地区的 Ubuntu 服务器，Supabase 负责账号、数据库与内容服务。不同地区和网络线路的连接速度会有差异。</p><p>随着内容和功能增长，存储、带宽与服务资源也需要持续投入。作为仍在读高三的独立开发者，我会继续利用课余时间完善功能、优化体验并维护社区。</p><p>支持完全自愿。你可以继续免费使用黑卡，也可以通过爱发电支持项目，并在平台按说明获取会员激活码。</p></div></div>
      <button type="button" className="heika-membership-text-button" aria-expanded={storyOpen} onClick={() => setStoryOpen((open) => !open)}>{storyOpen ? "收起" : "阅读全文"}<ChevronDown size={15}/></button>
    </section>

    <section className="heika-membership-support" id="heika-membership-support">
      <h3>一个人的开发，也需要大家的支持</h3>
      <p>黑卡 HEIKA 是一个由个人独立开发与维护的探索社区。应用运行与日常维护需要服务器、数据库、存储、网络带宽和持续开发投入。</p>
      <p>作为一名还在读高三的独立开发者，有限的时间和资源让每一次支持都很有意义。你可以继续免费使用黑卡，也可以通过爱发电自愿支持项目，按平台说明获得 Plus 或 Pro 激活码。</p>
      <a className="heika-membership-support-button" href={afdianUrl} target="_blank" rel="noopener noreferrer">前往爱发电支持 <ArrowUpRight size={17}/></a>
      <button type="button" className="heika-membership-costs-toggle" aria-expanded={costsOpen} onClick={() => setCostsOpen((open) => !open)}>支持款项将用于哪里？<ChevronDown size={15}/></button>
      <div className={`heika-membership-costs${costsOpen ? " is-open" : ""}`} aria-hidden={!costsOpen} inert={!costsOpen}><ul><li>服务器维护与应用部署</li><li>数据库、存储与网络带宽</li><li>内容与图片资源</li><li>功能开发与日常维护</li><li>国内访问体验优化</li></ul><small>以上为计划用途说明，不代表已完成的支出或建设成果。</small></div>
      <small className="heika-membership-voluntary">自愿支持不会影响 Free 用户使用现有免费功能。支付将在爱发电完成；本项目当前通过平台卡密发放会员权益。</small>
    </section>

    <section className="heika-membership-activation"><div><h3>已经获得会员激活码？</h3><p>兑换后由服务端更新账号会员状态与有效期。</p></div><Link href="/membership/redeem">立即兑换 <ArrowUpRight size={16}/></Link></section>
    <footer className="heika-membership-footer"><HeartHandshake size={17}/><span>感谢每一份支持，让黑卡继续生长。</span><Link href="/support"><CircleHelp size={14}/>客服中心</Link><Link href="/membership/redeem"><CircleHelp size={14}/>兑换说明</Link></footer>
  </div>;
}
