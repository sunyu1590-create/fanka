import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import "../legal.css";

export const metadata: Metadata = {
  title: "用户协议 · 黑卡 HEIKA",
  description: "黑卡 HEIKA 用户协议：服务说明、账号规则、内容规范、会员与付费、知识产权与争议解决。",
};

const SECTIONS: { id: string; title: string; paragraphs: string[]; points?: string[] }[] = [
  {
    id: "service",
    title: "一、服务说明",
    paragraphs: [
      "黑卡（HEIKA）是一个面向兴趣探索的内容社区。我们提供内容发现、每日精选、话题共创、私信交流与个人主页等服务，并持续优化产品体验。",
      "本协议是您与黑卡之间就使用本服务所订立的约定。注册、登录或以任何方式使用本服务，即表示您已阅读并同意本协议及《隐私政策》。",
    ],
  },
  {
    id: "account",
    title: "二、账号规则",
    paragraphs: ["您需通过真实可用的邮箱完成注册，并妥善保管账号与密码。账号所有权归您所有，但账号项下的使用行为由您负责。"],
    points: [
      "不得使用他人身份信息注册，不得批量注册、恶意刷号或以任何自动化手段绕过平台的频率限制。",
      "不得转让、出租、出借账号，或在账号异常时协助他人规避风控措施。",
      "发现账号被盗用或存在异常时，请及时通过邮箱联系我们处理。",
    ],
  },
  {
    id: "content",
    title: "三、内容规范与违规处理",
    paragraphs: [
      "您发布的文字、图片、视频、音频、评论、私信等内容（以下统称「用户内容」）须符合法律法规与社区规范，不得侵犯他人合法权益。",
      "我们有权对违规内容进行限流、折叠、隐藏、下架或删除，并视情节严重程度对账号采取警示、限制功能、暂停或封禁等措施。涉嫌违法犯罪的，我们将依法向有关机关报告。",
    ],
    points: [
      "禁止发布违法违规、色情低俗、暴力恐怖、赌博诈骗、虚假信息与侵犯他人隐私的内容。",
      "禁止未经授权搬运、抄袭他人作品，或以任何方式侵犯著作权、商标权、肖像权等权利。",
      "禁止在站内发布与本服务无关的商业推广、垃圾信息与恶意引流内容。",
    ],
  },
  {
    id: "membership",
    title: "四、会员与付费",
    paragraphs: [
      "黑卡提供免费与付费会员服务。会员权益、有效期与价格以购买页面公示为准。会员到期后，已获取的权益不再续期，已发布内容不会因此被删除。",
      "虚拟会员一经购买不支持退款，法律另有规定或因平台原因无法交付的除外。",
    ],
  },
  {
    id: "ip",
    title: "五、知识产权",
    paragraphs: [
      "黑卡的界面设计、程序代码、标识、字体与站内生成的精选内容等，其知识产权归黑卡或相应权利人所有。未经许可，任何人不得复制、改编、传播或用于商业目的。",
      "您对自己创作的用户内容保留全部权利，并授予我们为提供服务、进行推广与合规审查所需的非独占、全球范围、可转授权的使用许可。",
    ],
  },
  {
    id: "liability",
    title: "六、免责声明",
    paragraphs: [
      "本服务按「现状」提供。我们会尽力保障服务稳定与内容合规，但不保证服务永不出错、绝对安全或完全适合您的特定目的。",
      "因不可抗力、网络故障、第三方服务异常等超出我们合理控制范围的原因导致的服务中断或数据损失，我们在法律允许的范围内不承担责任。",
    ],
  },
  {
    id: "terminate",
    title: "七、协议变更与终止",
    paragraphs: [
      "我们可能不时修订本协议，修订内容将自公布之日起生效。重大变更会通过站内公告或邮件提示。",
      "您可随时注销账号，注销后账号数据将按《隐私政策》处理。您违反本协议时，我们有权限制或终止向您提供服务。",
    ],
  },
  {
    id: "contact",
    title: "八、联系我们",
    paragraphs: [
      "如对本协议有任何疑问，或需要行使协议项下的权利，可通过邮箱 hello@moonclean.shop 与我们联系，我们将在收到后尽快回复。",
    ],
  },
];

export default function LegalTermsPage() {
  return (
    <main className="page legal-page">
      <div className="legal-shell">
        <Link href="/" className="legal-back"><ArrowLeft size={16} />返回黑卡</Link>
        <header className="legal-head">
          <span className="legal-eyebrow">黑卡 HEIKA</span>
          <h1>用户协议</h1>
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
          <Link href="/legal/privacy" className="legal-foot-link">查看《隐私政策》</Link>
          <Link href="/help/register" className="legal-foot-link">邮箱注册教程</Link>
        </footer>
      </div>
    </main>
  );
}
