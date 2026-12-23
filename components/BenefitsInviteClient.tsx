"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import {
  ArrowLeft,
  Check,
  Coins,
  Copy,
  Gift,
  Link2,
  Share2,
  UserPlus,
} from "lucide-react";
import { cloudRequest } from "@/lib/cloud";
import "@/app/benefits.css";

type InviteRecord = {
  id: string;
  inviteeNickname: string;
  inviteeAvatar: string | null;
  createdAt: string;
  rewardCoins: number;
  rewardProDays: number;
  status: string;
};

type BoundInviterInfo = {
  nickname: string;
  avatarUrl: string | null;
  referralCode: string;
  boundAt: string;
};

type InviteSnapshot = {
  signedIn: boolean;
  wallet: {
    paidPoints: number;
    giftPoints: number;
    totalPoints: number;
  };
  invite: {
    enabled: boolean;
    referralCode: string | null;
    invitedCount: number;
    maxCount: number;
    rewardCoins: number;
    rewardProDays: number;
    totalRewardCoins: number;
    totalRewardProDays: number;
    boundInviter: boolean;
    boundInviterInfo: BoundInviterInfo | null;
    records: InviteRecord[];
  };
};

type CelebrationModal = {
  title: string;
  items: Array<{ label: string; value: string }>;
  note: string;
};

function formatDateTime(iso: string | null | undefined): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  const hh = String(d.getHours()).padStart(2, "0");
  const mm = String(d.getMinutes()).padStart(2, "0");
  return `${y}-${m}-${day} ${hh}:${mm}`;
}

export default function BenefitsInviteClient() {
  const searchParams = useSearchParams();
  const [data, setData] = useState<InviteSnapshot | null>(null);
  const [loading, setLoading] = useState(true);
  const [refInput, setRefInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const [celebration, setCelebration] = useState<CelebrationModal | null>(null);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
  }, []);

  useEffect(() => {
    if (!toast) return;
    const t = window.setTimeout(() => setToast(null), 2600);
    return () => window.clearTimeout(t);
  }, [toast]);

  // 自动识别 ?code=HKXXXXXX 参数并回填
  useEffect(() => {
    const code = searchParams?.get("code")?.trim().toUpperCase();
    if (code && /^HK[A-Z0-9]{4,10}$/.test(code)) {
      setRefInput(code);
    }
  }, [searchParams]);

  const loadSnapshot = useCallback(async () => {
    setLoading(true);
    try {
      const res = (await cloudRequest("/api/v1/welfare")) as InviteSnapshot;
      setData(res);
    } catch (e) {
      showToast(e instanceof Error ? e.message : "加载邀请信息失败");
    } finally {
      setLoading(false);
    }
  }, [showToast]);

  useEffect(() => {
    void loadSnapshot();
  }, [loadSnapshot]);

  const inv = data?.invite;
  const referralCode = inv?.referralCode || "";
  const inviteLink = useMemo(() => {
    if (!referralCode) return "";
    return `https://heika.cloud/benefits/invite?code=${referralCode}`;
  }, [referralCode]);

  const progressPct = useMemo(() => {
    const max = Math.max(1, inv?.maxCount ?? 20);
    const cnt = Math.min(max, inv?.invitedCount ?? 0);
    return Math.round((cnt / max) * 100);
  }, [inv?.invitedCount, inv?.maxCount]);

  async function copyText(text: string, okMsg: string) {
    if (!text) return;
    try {
      await navigator.clipboard.writeText(text);
      showToast(okMsg);
    } catch {
      showToast("复制失败，请长按手动复制");
    }
  }

  function handleCopyShareText() {
    if (!referralCode) return;
    const coins = inv?.rewardCoins ?? 50;
    const days = inv?.rewardProDays ?? 3;
    const text = `我在用黑卡 HEIKA 发现优质应用与内容，填我的邀请码 ${referralCode}，你我各得 ${coins} 应用黑卡币 + ${days} 天 Pro 会员：${inviteLink}`;
    void copyText(text, "已复制邀请文案，快去发给好友吧");
  }

  async function handleBindReferral() {
    const code = refInput.trim().toUpperCase();
    if (!code) {
      showToast("请输入好友的邀请码");
      return;
    }
    setBusy(true);
    try {
      const res = (await cloudRequest("/api/v1/welfare", {
        method: "POST",
        body: JSON.stringify({ action: "bind_referral", referralCode: code }),
      })) as {
        grantedCoins?: number;
        grantedProDays?: number;
        inviterNickname?: string;
        snapshot?: InviteSnapshot;
      };
      if (res.snapshot) setData(res.snapshot);
      setRefInput("");
      const items: Array<{ label: string; value: string }> = [];
      if (res.grantedCoins && res.grantedCoins > 0) {
        items.push({ label: "应用黑卡币", value: `+${res.grantedCoins}` });
      }
      if (res.grantedProDays && res.grantedProDays > 0) {
        items.push({ label: "Pro 会员时长", value: `+${res.grantedProDays} 天` });
      }
      setCelebration({
        title: "恭喜获得邀请礼遇",
        items: items.length > 0 ? items : [{ label: "邀请绑定", value: "已生效" }],
        note: `已成功绑定「${res.inviterNickname || "黑卡好友"}」的邀请码，应用黑卡币仅限应用中心购买使用，Pro 权益已即时顺延。`,
      });
    } catch (e) {
      showToast(e instanceof Error ? e.message : "邀请码兑换失败");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="wf-page">
      <div className="wf-shell">
        <header className="wf-topbar">
          <div className="wf-topbar-left">
            <Link href="/benefits" className="wf-icon-btn" aria-label="返回福利中心">
              <ArrowLeft size={16} />
            </Link>
            <h1 className="wf-title">邀请中心</h1>
          </div>
          <div className="wf-topbar-right">
            <Link href="/benefits" className="wf-wallet-btn">
              <Coins size={14} />
              <span>{data?.wallet?.giftPoints ?? 0}</span>
              <small>应用币</small>
            </Link>
          </div>
        </header>

        {loading && !data ? (
          <div className="wf-skeleton" />
        ) : !data?.signedIn ? (
          <section className="wf-inv-section">
            <div className="wf-inv-section-head">
              <h3>登录后开启专属邀请</h3>
            </div>
            <p className="wf-body-desc">
              登录后即可生成专属邀请码与邀请链接，每成功邀请 1 位好友双方各得{" "}
              {inv?.rewardCoins ?? 50} 应用黑卡币与 {inv?.rewardProDays ?? 3} 天 Pro 会员。
            </p>
            <Link href="/login" className="wf-btn-primary">
              立即登录
            </Link>
          </section>
        ) : (
          <>
            {/* 顶部邀请概览与累计收益 */}
            <section className="wf-inv-hero" aria-label="邀请战绩">
              <div className="wf-inv-hero-head">
                <div>
                  <h2>邀请好友，双方各享双倍礼遇</h2>
                  <p>
                    好友绑定你的专属邀请码后，双方即时到账{" "}
                    <strong>{inv?.rewardCoins ?? 50} 应用黑卡币</strong> +{" "}
                    <strong>{inv?.rewardProDays ?? 3} 天 Pro</strong>
                  </p>
                </div>
                <span className="wf-ico">
                  <UserPlus size={18} />
                </span>
              </div>

              <div className="wf-inv-stats">
                <div className="wf-inv-stat">
                  <b>
                    {inv?.invitedCount ?? 0}/{inv?.maxCount ?? 20}
                  </b>
                  <span>已成功邀请</span>
                </div>
                <div className="wf-inv-stat">
                  <b>+{inv?.totalRewardCoins ?? 0}</b>
                  <span>累计应用币</span>
                </div>
                <div className="wf-inv-stat">
                  <b>+{inv?.totalRewardProDays ?? 0} 天</b>
                  <span>累计 Pro</span>
                </div>
              </div>

              <div className="wf-inv-progress-wrap">
                <div className="wf-inv-progress-meta">
                  <span>邀请名额进度</span>
                  <strong>{progressPct}%</strong>
                </div>
                <div className="wf-inv-progress-track">
                  <div
                    className="wf-inv-progress-fill"
                    style={{ width: `${progressPct}%` }}
                  />
                </div>
              </div>
            </section>

            {/* 我的专属邀请码与邀请链接 */}
            <section className="wf-inv-section" aria-label="我的专属邀请方式">
              <div className="wf-inv-section-head">
                <h3>我的专属邀请方式</h3>
                <span>最多可享 {inv?.maxCount ?? 20} 次奖励</span>
              </div>

              <div className="wf-code-bar">
                <div className="wf-code-bar-left">
                  <small>专属邀请码</small>
                  <code>{referralCode || "生成中"}</code>
                </div>
                <button
                  type="button"
                  className="wf-btn-gold-outline wf-btn-sm"
                  onClick={() => void copyText(referralCode, `已复制邀请码 ${referralCode}`)}
                >
                  <Copy size={13} />
                  复制码
                </button>
              </div>

              {inviteLink ? (
                <div className="wf-inv-link-box">
                  <span className="wf-inv-link-url">{inviteLink}</span>
                  <button
                    type="button"
                    className="wf-btn-ghost wf-btn-sm"
                    onClick={() => void copyText(inviteLink, "已复制专属邀请链接")}
                  >
                    <Link2 size={13} />
                    复制链接
                  </button>
                </div>
              ) : null}

              <div className="wf-inv-actions-row">
                <button
                  type="button"
                  className="wf-btn-primary"
                  onClick={handleCopyShareText}
                >
                  <Share2 size={14} />
                  一键复制邀请文案
                </button>
                <button
                  type="button"
                  className="wf-btn-ghost"
                  onClick={() => void copyText(inviteLink, "已复制邀请链接")}
                >
                  <Link2 size={14} />
                  分享专属链接
                </button>
              </div>
            </section>

            {/* 填写好友邀请码 */}
            <section className="wf-inv-section" aria-label="兑换好友邀请码">
              <div className="wf-inv-section-head">
                <h3>填写好友邀请码</h3>
                <span>每账号限绑定 1 次</span>
              </div>

              {inv?.boundInviter ? (
                <div className="wf-inv-bound-card">
                  <div className="wf-inv-record-left">
                    <span className="wf-inv-avatar">
                      {inv.boundInviterInfo?.avatarUrl ? (
                        <img
                          src={inv.boundInviterInfo.avatarUrl}
                          alt={inv.boundInviterInfo.nickname}
                        />
                      ) : (
                        (inv.boundInviterInfo?.nickname || "友").slice(0, 1)
                      )}
                    </span>
                    <div className="wf-inv-record-meta">
                      <strong>
                        已绑定「{inv.boundInviterInfo?.nickname || "黑卡好友"}」
                      </strong>
                      <small>
                        邀请码 {inv.boundInviterInfo?.referralCode || "已兑换"}
                        {inv.boundInviterInfo?.boundAt
                          ? ` · ${formatDateTime(inv.boundInviterInfo.boundAt)}`
                          : ""}
                      </small>
                    </div>
                  </div>
                  <span className="wf-status">
                    <Check size={12} />
                    已领取
                  </span>
                </div>
              ) : (
                <>
                  <div className="wf-ref-form">
                    <input
                      type="text"
                      className="wf-input"
                      placeholder="输入好友邀请码（如 HKXXXXXX）"
                      value={refInput}
                      maxLength={12}
                      onChange={(e) => setRefInput(e.target.value)}
                    />
                    <button
                      type="button"
                      className="wf-btn-primary"
                      style={{ width: "auto", paddingInline: 18 }}
                      disabled={busy}
                      onClick={() => void handleBindReferral()}
                    >
                      {busy ? "兑换中" : "立即兑换"}
                    </button>
                  </div>
                  <p className="wf-body-desc">
                    通过好友分享链接打开会自动回填邀请码，提交后双方实时到账。
                  </p>
                </>
              )}
            </section>

            {/* 三步邀请流程 */}
            <section className="wf-inv-section" aria-label="邀请流程">
              <div className="wf-inv-section-head">
                <h3>三步完成邀请</h3>
              </div>
              <div className="wf-inv-steps">
                <div className="wf-inv-step">
                  <span className="wf-inv-step-num">1</span>
                  <strong>分享邀请码</strong>
                  <p>复制专属码或邀请链接发送给好友</p>
                </div>
                <div className="wf-inv-step">
                  <span className="wf-inv-step-num">2</span>
                  <strong>好友登录绑定</strong>
                  <p>好友登录黑卡并在邀请中心兑换</p>
                </div>
                <div className="wf-inv-step">
                  <span className="wf-inv-step-num">3</span>
                  <strong>双倍奖励到账</strong>
                  <p>双方即时获得应用币与 Pro 顺延</p>
                </div>
              </div>
            </section>

            {/* 邀请记录明细 */}
            <section className="wf-inv-section" aria-label="邀请记录">
              <div className="wf-inv-section-head">
                <h3>邀请记录</h3>
                <span>共 {inv?.records?.length ?? 0} 条</span>
              </div>

              {inv?.records && inv.records.length > 0 ? (
                <div className="wf-inv-record-list">
                  {inv.records.map((rec) => (
                    <div key={rec.id} className="wf-inv-record-item">
                      <div className="wf-inv-record-left">
                        <span className="wf-inv-avatar">
                          {rec.inviteeAvatar ? (
                            <img src={rec.inviteeAvatar} alt={rec.inviteeNickname} />
                          ) : (
                            rec.inviteeNickname.slice(0, 1)
                          )}
                        </span>
                        <div className="wf-inv-record-meta">
                          <strong>{rec.inviteeNickname}</strong>
                          <small>{formatDateTime(rec.createdAt)}</small>
                        </div>
                      </div>
                      <div className="wf-inv-record-right">
                        <span className="wf-inv-record-reward">
                          +{rec.rewardCoins} 应用币 · +{rec.rewardProDays}天 Pro
                        </span>
                        <span className="wf-inv-record-status">{rec.status}</span>
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="wf-inv-empty">
                  还没有成功邀请记录，点击上方「一键复制邀请文案」分享给朋友吧。
                </div>
              )}
            </section>

            {/* 邀请规则与说明 */}
            <section className="wf-inv-section" aria-label="活动规则">
              <div className="wf-inv-section-head">
                <h3>邀请规则说明</h3>
              </div>
              <div className="wf-rules-list">
                <div className="wf-rule-item">
                  <strong>奖励发放标准</strong>
                  <p>
                    每位好友绑定你的邀请码后，双方各获 {inv?.rewardCoins ?? 50} 应用黑卡币与{" "}
                    {inv?.rewardProDays ?? 3} 天 Pro 会员；单账号最多可累计获得{" "}
                    {inv?.maxCount ?? 20} 次邀请奖励。
                  </p>
                </div>
                <div className="wf-rule-item">
                  <strong>应用黑卡币使用范围</strong>
                  <p>
                    邀请赠送的为「应用黑卡币」，仅限在应用中心购买应用与权益使用，不支持在商城购买软件资源；Pro 会员天数会在现有有效期基础上自动顺延。
                  </p>
                </div>
                <div className="wf-rule-item">
                  <strong>防刷说明</strong>
                  <p>
                    禁止使用本人小号、脚本或批量注册刷取奖励，每个账号仅限绑定 1 位邀请人且不可填写本人邀请码。
                  </p>
                </div>
              </div>
            </section>
          </>
        )}
      </div>

      {/* 恭喜获得弹窗 */}
      {celebration ? (
        <div
          className="wf-modal-mask"
          role="dialog"
          aria-modal="true"
          aria-label={celebration.title}
          onClick={(e) => {
            if (e.target === e.currentTarget) setCelebration(null);
          }}
        >
          <div className="wf-celebrate">
            <span className="wf-celebrate-badge" aria-hidden="true">
              <Gift size={24} />
            </span>
            <h3 className="wf-celebrate-title">{celebration.title}</h3>
            <div className="wf-celebrate-items">
              {celebration.items.map((item, idx) => (
                <div key={idx} className="wf-celebrate-item">
                  <span>{item.label}</span>
                  <strong>{item.value}</strong>
                </div>
              ))}
            </div>
            <p className="wf-celebrate-note">{celebration.note}</p>
            <div className="wf-celebrate-actions">
              <button
                type="button"
                className="wf-btn-primary"
                onClick={() => setCelebration(null)}
              >
                收下
              </button>
              <Link
                href="/apps"
                className="wf-btn-ghost"
                onClick={() => setCelebration(null)}
              >
                去应用中心逛逛
              </Link>
            </div>
          </div>
        </div>
      ) : null}

      {toast ? (
        <div className="wf-toast" role="status">
          {toast}
        </div>
      ) : null}
    </div>
  );
}
