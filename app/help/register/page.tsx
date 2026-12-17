import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft, Mail, Smartphone, ShieldCheck } from "lucide-react";
import "../help.css";

export const metadata: Metadata = {
  title: "邮箱注册教程 · 黑卡帮助中心",
  description: "第一次用邮箱？这里有 QQ 邮箱、网易 163 邮箱、Gmail 的注册教程，以及黑卡账号注册的完整步骤与常见问题。",
};

type Step = { title: string; detail: string };

const QUICK_STEPS: Step[] = [
  { title: "1. 填邮箱", detail: "输入你的邮箱地址，例如 name@qq.com" },
  { title: "2. 拖动验证", detail: "拖动滑块完成人机验证，系统才会发送验证码" },
  { title: "3. 填验证码", detail: "收到 6 位数字邮件验证码，5 分钟内有效" },
  { title: "4. 设密码", detail: "设置密码并完成注册，昵称可以稍后再设" },
];

const MAILBOX_GUIDES = [
  {
    id: "qq",
    name: "QQ 邮箱",
    badge: "最推荐",
    tone: "blue",
    url: "https://mail.qq.com",
    summary: "国内用户最常用，注册快、收信稳，手机号就能开通。",
    steps: [
      "打开 mail.qq.com，点右上角「注册」。",
      "填 QQ 号（没有就先去 QQ 官网申请一个）、昵称与手机号。",
      "按提示完成手机验证并设置安全密码。",
      "进入邮箱后，在「设置 → 账户」里能看到你的邮箱地址，通常是 QQ号@qq.com。",
      "把这个地址填到黑卡注册页即可。",
    ],
    tips: ["如果 QQ 号已被注册过，可以用「找回密码」把原邮箱密码重置后继续。"],
  },
  {
    id: "163",
    name: "网易 163 邮箱",
    badge: "备选",
    tone: "green",
    url: "https://mail.163.com",
    summary: "老牌邮箱，兼容性最好，适合用惯 163 的用户。",
    steps: [
      "打开 mail.163.com，点「注册」。",
      "先申请一个 163 邮箱账号（也可用手机号直接注册）。",
      "设置邮箱地址（默认是账号名@163.com，可自行修改）。",
      "设置客户端授权码：进入「设置 → POP3/SMTP/IMAP」，按提示开启并拿到授权码。",
      "把 163 邮箱地址填到黑卡注册页即可。",
    ],
    tips: ["授权码只用于第三方客户端登录，黑卡注册不需要它，别把它填到黑卡。"],
  },
  {
    id: "gmail",
    name: "Gmail / Outlook",
    badge: "海外",
    tone: "purple",
    url: "https://accounts.google.com",
    summary: "如果你常用 Google 或微软账号，直接用它们的邮箱地址注册即可。",
    steps: [
      "Gmail：打开 accounts.google.com 注册或使用已有 Google 账号。",
      "Outlook：打开 signup.live.com 用微软账号注册。",
      "确认邮箱地址后填到黑卡注册页。",
    ],
    tips: ["部分邮箱会把黑卡的验证码邮件归到「垃圾邮件」，记得检查一下。"],
  },
];

const FAQS = [
  {
    q: "一定要用邮箱吗？手机号可以吗？",
    a: "注册的第一步是邮箱，因为验证码要发到邮箱里确认这是你本人的地址。手机号可以在注册的最后一步选填绑定，用于换设备时快速登录。",
  },
  {
    q: "收不到验证码怎么办？",
    a: "先检查垃圾邮件箱；再确认邮箱地址没有多余空格；企业邮箱可能需要把发件域名加入白名单；也可以点「重新发送」，注意 60 秒冷却。",
  },
  {
    q: "验证码有效期多久？",
    a: "验证码 5 分钟内有效，验证通过后进入下一步的时间还有 10 分钟，超时需要重新获取。",
  },
  {
    q: "为什么发送验证码前还要拖滑块？",
    a: "这是人机验证，用来拦截批量注册和机器发信，保护你的邮箱不被轰炸。它只需要拖一次，通过后系统才会真的把验证码发出来。",
  },
  {
    q: "注册后可以换邮箱吗？",
    a: "当前不支持直接更换注册邮箱。如果确实需要，可以先用新邮箱注册新账号，再把重要资料迁移过去。",
  },
  {
    q: "不推荐用临时邮箱吗？",
    a: "临时邮箱几分钟后就会失效，之后无法找回密码、也无法接收重要通知，请用自己长期使用的邮箱。",
  },
];

export default function HelpRegisterPage() {
  return (
    <main className="page help-page">
      <div className="help-shell">
        <Link href="/" className="help-back"><ArrowLeft size={16} />返回黑卡</Link>

        <header className="help-hero">
          <span className="help-eyebrow">黑卡帮助中心</span>
          <h1>邮箱注册教程</h1>
          <p>第一次注册黑卡账号？跟着下面的步骤，三分钟就能完成。</p>
        </header>

        <section className="help-card" aria-labelledby="help-why">
          <h2 id="help-why" className="help-h2"><Mail size={18} />为什么要用邮箱？</h2>
          <p className="help-p">
            邮箱是黑卡账号的「身份证」：注册时用来接收 6 位验证码确认这是你本人的地址，
            以后忘记密码、账号异常时也靠它找回。请使用你长期持有的邮箱。
          </p>
          <div className="help-note">
            <ShieldCheck size={16} />
            <span>我们只会用这个邮箱发送验证码与账号安全通知，不会用于广告推送。</span>
          </div>
        </section>

        <section className="help-card" aria-labelledby="help-flow">
          <h2 id="help-flow" className="help-h2">黑卡注册流程（4 步）</h2>
          <ol className="help-steps">
            {QUICK_STEPS.map((step) => (
              <li key={step.title} className="help-step">
                <strong>{step.title}</strong>
                <span>{step.detail}</span>
              </li>
            ))}
          </ol>
          <p className="help-p help-p-sm">
            提示：第 3 步的验证码 5 分钟内有效；验证通过后会跳到「设置密码」这一步，
            在那里可以顺手填入驻邀请码（没有就留空），昵称可以之后在「我的 → 编辑资料」里再设置。
          </p>
        </section>

        <section className="help-card" aria-labelledby="help-mailbox">
          <h2 id="help-mailbox" className="help-h2">三款邮箱的注册教程</h2>
          <div className="help-guides">
            {MAILBOX_GUIDES.map((guide) => (
              <article key={guide.id} className={`help-guide tone-${guide.tone}`}>
                <header className="help-guide-head">
                  <h3>{guide.name}</h3>
                  <span className="help-badge">{guide.badge}</span>
                </header>
                <p className="help-p">{guide.summary}</p>
                <ol className="help-guide-steps">
                  {guide.steps.map((step) => (
                    <li key={step}>{step}</li>
                  ))}
                </ol>
                {guide.tips.map((tip) => (
                  <p key={tip} className="help-tip">{tip}</p>
                ))}
                <a className="help-link" href={guide.url} target="_blank" rel="noreferrer noopener">
                  打开{guide.name}官网 ↗
                </a>
              </article>
            ))}
          </div>
        </section>

        <section className="help-card" aria-labelledby="help-faq">
          <h2 id="help-faq" className="help-h2"><Smartphone size={18} />常见问题</h2>
          <div className="help-faq">
            {FAQS.map((item) => (
              <details key={item.q} className="help-faq-item">
                <summary>{item.q}</summary>
                <p>{item.a}</p>
              </details>
            ))}
          </div>
        </section>

        <footer className="help-foot">
          还没解决？回到注册页点「获取验证码」时，把错误提示截图发给我们就好。
        </footer>
      </div>
    </main>
  );
}
