import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import "../legal.css";

export const metadata: Metadata = {
  title: "隐私政策 · 黑卡 HEIKA",
  description: "黑卡 HEIKA 隐私政策：我们收集哪些信息、如何使用与保存、第三方服务、Cookie、你的权利与注销方式。",
};

const SECTIONS: { id: string; title: string; paragraphs: string[]; points?: string[] }[] = [
  {
    id: "collect",
    title: "一、我们收集的信息",
    paragraphs: ["我们只收集与提供服务直接相关的信息，并以最小必要为原则。"],
    points: [
      "账号信息：注册时填写的邮箱地址；如你主动绑定，还包括手机号、昵称、头像与个人简介。",
      "内容信息：你发布的帖子、评论、点赞、收藏、私信，以及你上传的图片、视频与文件。",
      "设备与使用信息：设备型号、操作系统版本、浏览器与 App 版本、IP 地址、页面访问与操作日志、崩溃日志。",
      "安全信息：为防止刷号与攻击而记录的登录失败次数、请求频率等风控指标。",
    ],
  },
  {
    id: "usage",
    title: "二、信息的使用目的",
    paragraphs: ["我们仅在下列目的范围内使用信息："],
    points: [
      "完成注册、登录、会话保持与账号安全校验（含人机验证与风控）。",
      "为你生成每日精选、话题推荐与搜索结果，并展示收藏、关注与消息。",
      "处理举报、申诉与违规内容审核，维护社区秩序。",
      "发送验证码、账号安全提醒与必要的服务通知；不将邮箱用于广告推送。",
      "在获得你的单独授权后进行统计分析与产品优化。",
    ],
  },
  {
    id: "storage",
    title: "三、存储位置与保留期限",
    paragraphs: [
      "数据存储于中华人民共和国境内的合规云服务环境。账号信息在账号存续期间保留；你注销账号后，我们将按法律法规要求保留必要记录，其余数据在合理期限内删除或匿名化。",
      "你通过私聊发送的图片与文件会按会员等级对应的保留期（免费 7 天、Plus 16 天、Pro 30 天）自动清理，到期后不可再访问。",
    ],
  },
  {
    id: "thirdparty",
    title: "四、第三方服务",
    paragraphs: ["为提供服务，我们使用了以下第三方服务，它们可能在你使用过程中处理必要信息："],
    points: [
      "邮件发送服务：用于发送验证码与安全通知，仅接收你的邮箱地址。",
      "云存储与内容分发服务：用于保存你上传的图片、视频与文件。",
      "统计与崩溃分析服务：用于了解功能使用情况与排查故障，统计数据为聚合结果。",
      "我们不会把你的邮箱或账号信息出售给第三方；如需新增第三方，我们会更新本政策并另行说明。",
    ],
  },
  {
    id: "cookies",
    title: "五、Cookie 与本地存储",
    paragraphs: [
      "我们使用 Cookie 与浏览器本地存储维持登录状态、记住你的偏好（如已读公告版本、翻卡记录、主题与字号设置），以及完成必要的安全校验。",
      "这些数据不会用于广告追踪。你可以在浏览器或系统设置中清除它们，清除后需要重新登录或重新设置偏好。",
    ],
  },
  {
    id: "rights",
    title: "六、你的权利",
    paragraphs: ["在法律允许的范围内，你可以随时行使以下权利："],
    points: [
      "查询与更正：在「我的 → 编辑资料」中查看并修改昵称、头像、简介与绑定手机号。",
      "导出与删除：删除单条内容，或通过邮箱联系我们申请导出与删除账号数据。",
      "撤回授权：撤回消息推送、个性化推荐等可选授权，撤回不影响此前基于授权已进行的处理。",
      "注销账号：发送邮件至 hello@moonclean.shop 申请注销，注销后账号将无法恢复。",
    ],
  },
  {
    id: "minors",
    title: "七、未成年人保护",
    paragraphs: [
      "本服务面向具备相应民事行为能力的用户。若你未满 14 周岁，请在监护人陪同下阅读本政策并在监护人同意后使用。",
      "我们不主动针对未成年人收集个人信息。若监护人发现未成年人未经同意注册，请与我们联系，我们会及时处理相关账号。",
    ],
  },
  {
    id: "security",
    title: "八、信息安全",
    paragraphs: [
      "我们采用传输加密、访问控制、登录风控与人机验证等措施保护你的信息。没有任何系统能够做到绝对安全，若发生安全事件我们会依法及时告知并采取措施。",
    ],
  },
  {
    id: "changes",
    title: "九、政策更新与联系方式",
    paragraphs: [
      "本政策如有更新，我们会通过站内公告或邮件提示，重大变更会提前告知。继续使用即表示接受更新后的政策。",
      "如有疑问或需行使权利，请联系 hello@moonclean.shop。",
    ],
  },
];

export default function LegalPrivacyPage() {
  return (
    <main className="page legal-page">
      <div className="legal-shell">
        <Link href="/" className="legal-back"><ArrowLeft size={16} />返回黑卡</Link>
        <header className="legal-head">
          <span className="legal-eyebrow">黑卡 HEIKA</span>
          <h1>隐私政策</h1>
          <p className="legal-meta">生效日期：2026 年 12 月 17 日 · 适用于黑卡网页端与 Android 客户端</p>
        </header>

        <nav className="legal-toc" aria-label="目录">
          {SECTIONS.map((section) => (
            <a key={section.id} href={`#${section.id}`}>{section.title}</a>
          ))}
        </nav>

        <article className="legal-body">
          {SECTIONS.map((section) => (
            <section key={section.id} id={section.id} className="legal-section">
              <h2>{section.title}</h2>
              {section.paragraphs.map((paragraph) => (
                <p key={paragraph.slice(0, 16)}>{paragraph}</p>
              ))}
              {section.points?.map((point) => (
                <p key={point.slice(0, 16)} className="legal-point">{point}</p>
              ))}
            </section>
          ))}
        </article>

        <footer className="legal-foot">
          <Link href="/legal/terms" className="legal-foot-link">查看《用户协议》</Link>
          <Link href="/help/register" className="legal-foot-link">邮箱注册教程</Link>
        </footer>
      </div>
    </main>
  );
}
