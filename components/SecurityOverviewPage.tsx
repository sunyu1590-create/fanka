"use client";

import { ArrowLeft, CheckCircle2, FileCheck2, KeyRound, Lock, Server, ShieldCheck, Smartphone } from "lucide-react";

const SECURITY_PILLARS = [
  {
    icon: ShieldCheck,
    title: "账号与认证防护",
    points: [
      "人机滑块验证与短信/邮件验证码全部由服务端独立校验并签发一次性票据，杜绝前端绕过。",
      "登录、注册与验证码发送实施账号级与 IP 级双重频率限制，连续错误自动触发锁定防暴力破解。",
      "支持一次性账号恢复码与可选二级验证（Beta：认证器 / 邮箱验证码 / 2 道密保问题）。",
    ],
  },
  {
    icon: Lock,
    title: "数据与权限隔离（RLS）",
    points: [
      "数据库启用行级安全策略（RLS），用户仅可访问与修改属于自己的私密数据，杜绝越权读写。",
      "所有敏感业务接口在服务端强制执行登录态与资源归属校验，管理与内部调度接口采用独立鉴权密钥。",
      "密保答案与验证码均采用服务端加盐哈希存储，系统不保存明文。",
    ],
  },
  {
    icon: FileCheck2,
    title: "上传与内容安全校验",
    points: [
      "所有上传文件均经过扩展名白名单与真实文件头魔数（Magic Bytes）双重核验，拦截伪装脚本与异常文件。",
      "外部链接统一经安全协议校验，禁止服务端自动抓取第三方不明图片，所有展示素材由创作者主动上传。",
      "站外高危链接、诈骗特征、凭证泄露与未成年人保护由核心风控持续守护。",
    ],
  },
  {
    icon: Server,
    title: "传输与安全响应头加固",
    points: [
      "全站强制 HTTPS 加密传输，网关配置完整安全响应头（防点击劫持、防 MIME 嗅探与来源策略控制）。",
      "核心服务与邮件通道纳入实时健康探活，异常状态第一时间定位处置。",
    ],
  },
  {
    icon: Smartphone,
    title: "设备与会话访问控制",
    points: [
      "清晰记录每次登录的终端类型（应用端 / 浏览器）、IP 与活跃时间，支持随时远程下线异地设备。",
      "网页端默认采用「普通会话」（当日有效、次日自动清空销毁），公共或临时设备使用更安心；常用设备可按需选择「持久会话」。",
    ],
  },
] as const;

export default function SecurityOverviewPage({ onBack }: { onBack: () => void }) {
  return (
    <section className="page account-page security-guide-page" aria-label="黑卡安全保障">
      <button type="button" className="back settings-back" onClick={onBack}>
        <ArrowLeft size={18} /> 返回安全中心
      </button>

      <header className="security-guide-hero">
        <span className="security-guide-badge">
          <KeyRound size={15} /> 安全架构透明说明
        </span>
        <h1>黑卡安全保障</h1>
        <p>
          我们在认证链路、数据隔离、文件上传、传输网关与设备会话五个层面建立了纵深防护，所有能力均已在服务端真实运行，让你放心阅读、交流与创作。
        </p>
      </header>

      <div className="security-guide-grid">
        {SECURITY_PILLARS.map((item) => {
          const Icon = item.icon;
          return (
            <article key={item.title} className="security-guide-card">
              <div className="security-guide-card-head">
                <span className="security-guide-icon">
                  <Icon size={17} />
                </span>
                <h2>{item.title}</h2>
              </div>
              <ul>
                {item.points.map((pt) => (
                  <li key={pt}>
                    <CheckCircle2 size={14} className="security-guide-check" />
                    <span>{pt}</span>
                  </li>
                ))}
              </ul>
            </article>
          );
        })}
      </div>

      <footer className="security-guide-foot">
        <strong>持续加固与透明响应</strong>
        <p>
          核心安全机制会随版本持续演进。如你在日常使用中发现可疑链接或安全隐患，可随时通过「设置 → 意见反馈」向黑卡团队报告。
        </p>
      </footer>
    </section>
  );
}
