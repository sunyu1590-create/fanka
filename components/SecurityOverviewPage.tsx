"use client";

import { useState } from "react";
import Link from "next/link";
import { ArrowLeft, CheckCircle2, ChevronDown, FileCheck2, HelpCircle, KeyRound, Lock, Server, ShieldAlert, ShieldCheck, Smartphone } from "lucide-react";

const SECURITY_PILLARS = [
  {
    id: "auth",
    icon: ShieldCheck,
    short: "认证防护",
    title: "账号与认证防护",
    summary: "密码/验证码双通道 + 服务端票据 + 可选二级验证",
    points: [
      "支持「密码登录」与「邮箱验证码无密码登录」双通道，密码输错时智能引导一键切换验证码，降低重复撞库风险。",
      "人机滑块验证与邮箱验证码全部由服务端独立校验并签发一次性票据，杜绝前端绕过。",
      "登录、注册与验证码发送实施账号级与 IP 级双重频率限制，连续错误自动触发锁定防暴力破解。",
      "支持一次性账号恢复码与可选二级验证（Beta：认证器 TOTP / 邮箱验证码 / 2 道密保问题）。",
    ],
  },
  {
    id: "rls",
    icon: Lock,
    short: "数据隔离",
    title: "数据与权限隔离（RLS）",
    summary: "行级安全策略 + 全量单向加盐哈希 + 审计留痕",
    points: [
      "数据库全面启用行级安全策略（RLS），用户仅可访问与修改属于自己的私密数据，杜绝越权读写。",
      "用户密码、密保答案与邮箱验证码均采用服务端单向加盐哈希存储，系统与管理员均无法还原明文。",
      "所有敏感业务接口在服务端强制执行登录态与资源归属校验，管理与内部调度接口采用独立鉴权密钥并全程写入审计日志。",
    ],
  },
  {
    id: "upload",
    icon: FileCheck2,
    short: "上传校验",
    title: "上传与内容安全校验",
    summary: "魔数核验 + 自动转 WebP + 拒收原始 SVG",
    points: [
      "所有上传文件均经过扩展名白名单与真实文件头魔数（Magic Bytes）双重核验，拦截伪装脚本与异常文件。",
      "社区与开发者上传图片支持全格式兼容并自动压缩转为安全 WebP，严拒原始 SVG 杜绝脚本注入（XSS）。",
      "外部链接统一经安全协议校验，禁止服务端自动抓取第三方不明图片；站外高危链接、诈骗特征、凭证泄露与未成年人保护由核心风控持续守护。",
    ],
  },
  {
    id: "antiabuse",
    icon: ShieldAlert,
    short: "访客与防刷",
    title: "全端访客限流与反刷风控",
    summary: "跨端访客配额 + 福利幂等防刷 + 资产原子扣款",
    points: [
      "未登录访客全站统一限流：应用中心每日限免费获取 2 次（网页端与安卓端共用服务端记账），视频流、搜索、公开主页与评论区同步实施试看截断与小时级频控。",
      "福利中心新人礼、每周签到、连续里程碑与邀请好友奖励均采用服务端幂等入账与防刷校验，防止重复领取与恶意刷号。",
      "「应用黑卡币」与「通用黑卡币」在服务端扣款函数中严格隔离适用范围并执行原子事务，失败自动回滚不丢币；AI 额度调用异常自动退回。",
    ],
  },
  {
    id: "transport",
    icon: Server,
    short: "传输加固",
    title: "传输与安全响应头加固",
    summary: "HTTPS 全站加密 + 网关安全头 + 实时探活",
    points: [
      "全站强制 HTTPS 加密传输，网关配置完整安全响应头（防点击劫持、防 MIME 嗅探与来源策略控制）。",
      "核心服务、AI 网关与邮件通道纳入实时健康探活与全端模型用量监控，异常状态第一时间定位处置。",
    ],
  },
  {
    id: "session",
    icon: Smartphone,
    short: "会话控制",
    title: "设备与会话访问控制",
    summary: "终端/IP 透明记录 + 远程下线 + 普通/持久双模式",
    points: [
      "清晰记录每次登录的终端类型（应用端 / 浏览器）、IP 与活跃时间，支持自定义设备备注与新设备登录邮件提醒。",
      "发现异常终端可随时单台移除或一键下线其他全部设备，即时吊销异地会话。",
      "网页端默认采用「普通会话」（当日有效、次日自动清空销毁），公共或临时设备使用更安心；个人常用设备可按需切换「持久会话」。",
    ],
  },
] as const;

export default function SecurityOverviewPage({ onBack }: { onBack: () => void }) {
  const [openId, setOpenId] = useState<string>("auth");

  return (
    <section className="page account-page security-guide-page" aria-label="黑卡安全保障">
      <button type="button" className="back settings-back" onClick={onBack}>
        <ArrowLeft size={18} /> 返回隐私与安全
      </button>

      <header className="security-guide-hero">
        <span className="security-guide-badge">
          <KeyRound size={14} /> 六层纵深安全架构 · 持续加固中
        </span>
        <h1>黑卡安全保障</h1>
        <p>
          我们在认证链路、数据隔离、文件上传、访客与反刷风控、传输网关及设备会话六个层面建立了纵深防护，所有能力均已在服务端真实运行。
        </p>
        <div className="security-guide-pills security-guide-pills-grid6" role="list" aria-label="六层安全防护总览">
          {SECURITY_PILLARS.map((item) => {
            const Icon = item.icon;
            const active = openId === item.id;
            return (
              <button
                key={item.id}
                type="button"
                role="listitem"
                className={`security-guide-pill${active ? " is-active" : ""}`}
                onClick={() => setOpenId(item.id)}
              >
                <Icon size={14} />
                <span>{item.short}</span>
              </button>
            );
          })}
        </div>
      </header>

      <div className="security-guide-grid">
        {SECURITY_PILLARS.map((item) => {
          const Icon = item.icon;
          const expanded = openId === item.id;
          return (
            <article key={item.id} className={`security-guide-card${expanded ? " is-open" : ""}`}>
              <button
                type="button"
                className="security-guide-card-toggle"
                aria-expanded={expanded}
                onClick={() => setOpenId((cur) => (cur === item.id ? "" : item.id))}
              >
                <span className="security-guide-icon">
                  <Icon size={17} />
                </span>
                <span className="security-guide-card-title">
                  <h2>
                    {item.title}
                    <span className="security-guide-live-dot" title="服务端运行中" />
                  </h2>
                  <small>{item.summary}</small>
                </span>
                <ChevronDown size={16} className={`security-guide-chevron${expanded ? " is-open" : ""}`} />
              </button>
              {expanded && (
                <ul className="security-guide-points">
                  {item.points.map((pt) => (
                    <li key={pt}>
                      <CheckCircle2 size={14} className="security-guide-check" />
                      <span>{pt}</span>
                    </li>
                  ))}
                </ul>
              )}
            </article>
          );
        })}
      </div>

      <footer className="security-guide-foot">
        <strong>持续加固与透明响应</strong>
        <p>
          想了解 RLS 行级隔离、Magic Bytes、访客限流或二级验证常见问题？可前往支持中心查看通俗版说明。
        </p>
        <Link href="/support?section=support-guide&category=privacy" className="sec-support-link">
          <HelpCircle size={14} /> 查看安全常见问答 →
        </Link>
      </footer>
    </section>
  );
}
