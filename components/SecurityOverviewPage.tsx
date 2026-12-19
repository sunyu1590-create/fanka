"use client";

import { useState } from "react";
import Link from "next/link";
import { ArrowLeft, CheckCircle2, ChevronDown, FileCheck2, HelpCircle, KeyRound, Lock, Server, ShieldCheck, Smartphone } from "lucide-react";

const SECURITY_PILLARS = [
  {
    id: "auth",
    icon: ShieldCheck,
    short: "认证防护",
    title: "账号与认证防护",
    summary: "服务端票据 + 双重频控 + 可选二级验证",
    points: [
      "人机滑块验证与邮箱验证码全部由服务端独立校验并签发一次性票据，杜绝前端绕过。",
      "登录、注册与验证码发送实施账号级与 IP 级双重频率限制，连续错误自动触发锁定防暴力破解。",
      "支持一次性账号恢复码与可选二级验证（Beta：认证器 / 邮箱验证码 / 2 道密保问题）。",
    ],
  },
  {
    id: "rls",
    icon: Lock,
    short: "数据隔离",
    title: "数据与权限隔离（RLS）",
    summary: "行级安全策略 + 加盐哈希不存明文",
    points: [
      "数据库启用行级安全策略（RLS），用户仅可访问与修改属于自己的私密数据，杜绝越权读写。",
      "所有敏感业务接口在服务端强制执行登录态与资源归属校验，管理与内部调度接口采用独立鉴权密钥。",
      "密保答案与验证码均采用服务端加盐哈希存储，系统不保存明文。",
    ],
  },
  {
    id: "upload",
    icon: FileCheck2,
    short: "上传校验",
    title: "上传与内容安全校验",
    summary: "魔数核验 + 外链防护 + 核心风控",
    points: [
      "所有上传文件均经过扩展名白名单与真实文件头魔数（Magic Bytes）双重核验，拦截伪装脚本与异常文件。",
      "外部链接统一经安全协议校验，禁止服务端自动抓取第三方不明图片，所有展示素材由创作者主动上传。",
      "站外高危链接、诈骗特征、凭证泄露与未成年人保护由核心风控持续守护。",
    ],
  },
  {
    id: "transport",
    icon: Server,
    short: "传输加固",
    title: "传输与安全响应头加固",
    summary: "HTTPS 全站加密 + 网关安全头",
    points: [
      "全站强制 HTTPS 加密传输，网关配置完整安全响应头（防点击劫持、防 MIME 嗅探与来源策略控制）。",
      "核心服务与邮件通道纳入实时健康探活，异常状态第一时间定位处置。",
    ],
  },
  {
    id: "session",
    icon: Smartphone,
    short: "会话控制",
    title: "设备与会话访问控制",
    summary: "IP 记录 + 远程下线 + 普通/持久双模式",
    points: [
      "清晰记录每次登录的终端类型（应用端 / 浏览器）、IP 与活跃时间，支持随时远程下线异地设备。",
      "网页端默认采用「普通会话」（当日有效、次日自动清空销毁），公共或临时设备使用更安心；常用设备可按需选择「持久会话」。",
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
          <KeyRound size={14} /> 安全架构透明说明
        </span>
        <h1>黑卡安全保障</h1>
        <p>
          我们在认证链路、数据隔离、文件上传、传输网关与设备会话五个层面建立了纵深防护，所有能力均已在服务端真实运行。
        </p>
        <div className="security-guide-pills" role="list" aria-label="五层安全防护总览">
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
                  <h2>{item.title}</h2>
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
          想了解 RLS 行级隔离、Magic Bytes 或二级验证常见问题？可前往支持中心查看通俗版说明。
        </p>
        <Link href="/support?section=support-guide&category=privacy" className="sec-support-link">
          <HelpCircle size={14} /> 查看安全常见问答 →
        </Link>
      </footer>
    </section>
  );
}
