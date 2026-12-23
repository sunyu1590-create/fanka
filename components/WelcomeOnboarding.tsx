"use client";

import { useState } from "react";
import {
  ArrowLeft,
  ArrowRight,
  Calendar,
  Check,
  Compass,
  Crown,
  Flame,
  Gift,
  Grid2x2,
  Layers,
  LayoutGrid,
  PlayCircle,
  Sparkles,
  Users,
  Wand2,
} from "lucide-react";

export type OnboardingTopicOption = {
  tag: string;
  title: string;
  description: string;
  image: string;
};

export type WelcomeDestination = "home" | "benefits" | "explore" | "ai" | "apps";

type Props = {
  homeMode: "waterfall" | "blackcard";
  interests: string[];
  topicOptions: readonly OnboardingTopicOption[];
  onSelectHomeMode: (mode: "waterfall" | "blackcard") => void;
  onToggleInterest: (tag: string) => void;
  onComplete: (destination?: WelcomeDestination) => void;
};

const STEPS = [
  { id: "flip", label: "翻刊系统" },
  { id: "feed", label: "信息流与探索" },
  { id: "ai-apps", label: "AI 与应用" },
  { id: "topics", label: "定制方向" },
  { id: "benefits", label: "新人见面礼" },
] as const;

export default function WelcomeOnboarding({
  homeMode,
  interests,
  topicOptions,
  onSelectHomeMode,
  onToggleInterest,
  onComplete,
}: Props) {
  const [step, setStep] = useState(0);
  const [cardFlipped, setCardFlipped] = useState(false);

  const canGoNext = step !== 3 || interests.length >= 3;

  const handleNext = () => {
    if (step < STEPS.length - 1) {
      setStep((s) => s + 1);
    } else {
      onComplete("home");
    }
  };

  return (
    <main className="heika-welcome" aria-label="黑卡新人欢迎导览">
      <header className="hw-top">
        <span className="heika-brand">
          黑卡 <i>HEIKA</i>
        </span>
        <nav className="hw-progress" aria-label="引导步骤">
          {STEPS.map((item, idx) => (
            <button
              key={item.id}
              type="button"
              className={`hw-prog-seg${idx === step ? " is-current" : ""}${idx < step ? " is-done" : ""}`}
              aria-label={`第 ${idx + 1} 步：${item.label}`}
              aria-current={idx === step ? "step" : undefined}
              onClick={() => {
                if (idx <= step || idx !== 4 || interests.length >= 3) {
                  setStep(idx);
                }
              }}
            />
          ))}
        </nav>
        <button type="button" className="hw-skip" onClick={() => onComplete("home")}>
          跳过
        </button>
      </header>

      <div className="hw-body">
        <div className="hw-stage">
          {step === 0 && (
            <section className="hw-step" aria-label="翻刊系统与首页样式">
              <div className="hw-head">
                <span className="hw-kicker">
                  <Layers size={13} /> STEP 01 · 黑卡翻刊系统
                </span>
                <h1>每天 5 张黑卡，把好内容翻给你</h1>
                <p>
                  区别于无休止刷屏，黑卡每天为你精选 5 张主题黑卡作为优先入口；翻完后仍可自由探索无限信息流。点击下方卡片体验翻面，并选择你喜欢的首页样式：
                </p>
              </div>

              <div className="hw-preview-box">
                {homeMode === "blackcard" ? (
                  <button
                    type="button"
                    className={`hw-flip-demo${cardFlipped ? " is-flipped" : ""}`}
                    onClick={() => setCardFlipped((v) => !v)}
                  >
                    {!cardFlipped ? (
                      <div className="hw-flip-face hw-flip-front">
                        <div className="hw-flip-top">
                          <span className="hw-flip-pill">今日精选 · 01 / 05</span>
                          <span className="hw-flip-hint">轻点翻卡</span>
                        </div>
                        <div className="hw-flip-diamond" aria-hidden="true">
                          <span />
                        </div>
                        <div className="hw-flip-foot">
                          <strong>黑卡沉浸翻刊</strong>
                          <small>单张菱形切面黑卡，一次专注一张好内容</small>
                        </div>
                      </div>
                    ) : (
                      <div className="hw-flip-face hw-flip-back">
                        <div className="hw-flip-top">
                          <span className="hw-flip-pill is-gold">已翻开 · 设计与效率</span>
                          <span className="hw-flip-hint">再点翻回</span>
                        </div>
                        <div className="hw-flip-article">
                          <strong>把每天的信息噪音减半的 3 个方法</strong>
                          <p>
                            用「今日 5 张」代替无限下拉：先读完高密度精选，再按话题、合集或 AI 总结深入延伸。
                          </p>
                        </div>
                        <div className="hw-flip-tags">
                          <span>#效率</span>
                          <span>#深度阅读</span>
                          <span>支持 AI 一键总结</span>
                        </div>
                      </div>
                    )}
                  </button>
                ) : (
                  <div className="hw-waterfall-demo" aria-label="瀑布流信息流预览">
                    <div className="hw-wf-card is-tall">
                      <span className="hw-wf-tag">精选图文</span>
                      <strong>高密度双列瀑布流</strong>
                      <small>封面与标题一目了然，高效刷读感兴趣内容</small>
                    </div>
                    <div className="hw-wf-col">
                      <div className="hw-wf-card">
                        <span className="hw-wf-tag is-gold">视频流</span>
                        <strong>沉浸竖屏 / 桌面剧场</strong>
                      </div>
                      <div className="hw-wf-card">
                        <span className="hw-wf-tag">连载合集</span>
                        <strong>按章节系统追更</strong>
                      </div>
                    </div>
                  </div>
                )}
              </div>

              <div className="hw-mode-grid" role="group" aria-label="选择首页阅读样式">
                {([
                  { id: "blackcard", title: "黑卡翻刊模式", desc: "菱形切面单卡沉浸翻阅，仪式感更强" },
                  { id: "waterfall", title: "瀑布流信息流", desc: "多张黑卡并列浏览，高效一览全局" },
                ] as const).map((item) => {
                  const active = homeMode === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      className={`hw-mode-card${active ? " is-active" : ""}`}
                      aria-pressed={active}
                      onClick={() => onSelectHomeMode(item.id)}
                    >
                      <span className="hw-mode-radio" aria-hidden="true">
                        {active && <Check size={13} strokeWidth={2.6} />}
                      </span>
                      <span className="hw-mode-copy">
                        <strong>{item.title}</strong>
                        <small>{item.desc}</small>
                      </span>
                    </button>
                  );
                })}
              </div>
            </section>
          )}

          {step === 1 && (
            <section className="hw-step" aria-label="信息流与探索中心">
              <div className="hw-head">
                <span className="hw-kicker">
                  <Compass size={13} /> STEP 02 · 信息流与探索中心
                </span>
                <h1>刷得顺手，更探索得有沉淀</h1>
                <p>
                  除了每日翻刊，黑卡用「多维信息流」和「探索中心」帮你把碎片浏览变成有节奏的发现与收藏。
                </p>
              </div>

              <div className="hw-bento-2">
                <article className="hw-bento-card">
                  <div className="hw-bento-head">
                    <span className="hw-bento-icon"><PlayCircle size={18} /></span>
                    <div>
                      <h2>多维信息流</h2>
                      <small>图文 · 视频 · 连载合集</small>
                    </div>
                  </div>
                  <p className="hw-bento-desc">
                    支持瀑布流图文、全屏视频流（桌面端自带剧场模式与键盘快捷键）、连载合集追更与个人主页作品置顶。
                  </p>
                  <div className="hw-chip-list">
                    <span>图文瀑布流</span>
                    <span>短视频流</span>
                    <span>连载合集</span>
                    <span>主页作品置顶</span>
                  </div>
                </article>

                <article className="hw-bento-card">
                  <div className="hw-bento-head">
                    <span className="hw-bento-icon is-gold"><Calendar size={18} /></span>
                    <div>
                      <h2>探索中心</h2>
                      <small>足迹 · 任务 · 月报 · 要闻</small>
                    </div>
                  </div>
                  <p className="hw-bento-desc">
                    聚合探索日历、每日探索任务、月度探索报告、会员要闻与热门话题榜单，记录你的每一次阅读成长。
                  </p>
                  <div className="hw-chip-list">
                    <span>探索日历</span>
                    <span>每日任务</span>
                    <span>探索月报</span>
                    <span>会员要闻</span>
                  </div>
                </article>
              </div>
            </section>
          )}

          {step === 2 && (
            <section className="hw-step" aria-label="AI 中心与应用中心">
              <div className="hw-head">
                <span className="hw-kicker">
                  <Sparkles size={13} /> STEP 03 · AI 中心与应用中心
                </span>
                <h1>AI 助力创作，应用中心拓展玩法</h1>
                <p>
                  登录后立即解锁完整的 AI 阅读/创作工作台，以及不受访客限额约束的精选应用中心生态。
                </p>
              </div>

              <div className="hw-bento-2">
                <article className="hw-bento-card">
                  <div className="hw-bento-head">
                    <span className="hw-bento-icon is-gold"><Wand2 size={18} /></span>
                    <div>
                      <h2>AI 中心</h2>
                      <small>AI 空间 · 智能工作台</small>
                    </div>
                  </div>
                  <p className="hw-bento-desc">
                    覆盖文章一键 AI 总结与阅读辅助、创作页 Markdown 智能润色、自动分类，以及 AI 专区灵感作品共创。
                  </p>
                  <div className="hw-chip-list">
                    <span>一键阅读总结</span>
                    <span>Markdown 润色</span>
                    <span>AI 专区</span>
                  </div>
                  <div className="hw-bento-note">
                    会员自动同步月度额度 · 调用失败自动退回不扣次
                  </div>
                </article>

                <article className="hw-bento-card">
                  <div className="hw-bento-head">
                    <span className="hw-bento-icon"><Grid2x2 size={18} /></span>
                    <div>
                      <h2>应用中心</h2>
                      <small>精选工具 · 开发者生态</small>
                    </div>
                  </div>
                  <p className="hw-bento-desc">
                    发现并获取精选效率工具与创意应用，支持应用黑卡币兑换、编辑合集推荐，也支持开发者入驻发布与演示视频上传。
                  </p>
                  <div className="hw-chip-list">
                    <span>免费与币兑获取</span>
                    <span>精选合集</span>
                    <span>开发者发布</span>
                  </div>
                  <div className="hw-bento-note is-gold">
                    已登录账号解除访客每日 2 次限制，无限探索与收藏
                  </div>
                </article>
              </div>
            </section>
          )}

          {step === 3 && (
            <section className="hw-step" aria-label="定制探索方向">
              <div className="hw-head">
                <span className="hw-kicker">
                  <Flame size={13} /> STEP 04 · 定制你的探索方向
                </span>
                <h1>选至少 3 个你感兴趣的方向</h1>
                <p>
                  今天的 5 张黑卡精选和首页信息流会立刻按你的选择匹配，之后随时可以在探索中心调整。
                </p>
              </div>

              <div className="hw-topic-grid">
                {topicOptions.map((topic, index) => {
                  const selected = interests.includes(topic.tag);
                  return (
                    <button
                      key={topic.tag}
                      type="button"
                      className={`hw-topic-card${selected ? " is-selected" : ""}`}
                      aria-pressed={selected}
                      onClick={() => onToggleInterest(topic.tag)}
                      style={{
                        backgroundImage: `linear-gradient(180deg,rgba(9,10,11,.12) 10%,rgba(9,10,11,.32) 45%,rgba(9,10,11,.9) 100%),url("${topic.image}")`,
                      }}
                    >
                      <span className="hw-topic-idx">0{index + 1}</span>
                      <span className="hw-topic-check" aria-hidden="true">
                        {selected && <Check size={14} strokeWidth={2.6} />}
                      </span>
                      <span className="hw-topic-copy">
                        <strong>{topic.title}</strong>
                        <small>{topic.description}</small>
                      </span>
                    </button>
                  );
                })}
              </div>
            </section>
          )}

          {step === 4 && (
            <section className="hw-step" aria-label="福利中心新人见面礼">
              <div className="hw-head">
                <span className="hw-kicker is-gold">
                  <Gift size={13} /> STEP 05 · 福利中心新人见面礼
                </span>
                <h1>一切就绪，别忘了领取你的新人礼</h1>
                <p>
                  进入「福利中心」即可手动激活新人 7 天 Pro 会员，每周签到与邀请好友还能持续赚取黑卡币。
                </p>
              </div>

              <div className="hw-gift-hero">
                <div className="hw-gift-hero-badge">
                  <Crown size={14} /> 新用户专享 · 手动随时激活
                </div>
                <strong>免费领取 7 天 Pro 会员</strong>
                <p>
                  立即解锁月度 AI 创作基础额度、翻卡加速、高阶装扮与全站 Pro 权益，每个新账号限领一次。
                </p>
              </div>

              <div className="hw-gift-grid">
                <div className="hw-gift-mini">
                  <strong>每周签到 200 币</strong>
                  <small>每周签 1 次领 200 应用黑卡币，连签 4 周解锁里程碑</small>
                </div>
                <div className="hw-gift-mini">
                  <strong>邀请双向奖励</strong>
                  <small>分享专属邀请码，好友注册后双方同得黑卡币</small>
                </div>
                <div className="hw-gift-mini">
                  <strong>学生认证计划</strong>
                  <small>完成学生身份认证，额外尊享 90 天 Pro 会员</small>
                </div>
              </div>

              <div className="hw-final-actions">
                <button type="button" className="hw-cta-primary" onClick={() => onComplete("benefits")}>
                  <Gift size={16} /> 去福利中心领 7 天 Pro
                </button>
                <button type="button" className="hw-cta-secondary" onClick={() => onComplete("home")}>
                  直接开始翻卡 <ArrowRight size={15} />
                </button>
              </div>

              <div className="hw-quick-links" aria-label="快速直达其他中心">
                <button type="button" onClick={() => onComplete("explore")}>
                  <Compass size={13} /> 逛探索中心
                </button>
                <button type="button" onClick={() => onComplete("ai")}>
                  <Sparkles size={13} /> 打开 AI 中心
                </button>
                <button type="button" onClick={() => onComplete("apps")}>
                  <LayoutGrid size={13} /> 进应用中心
                </button>
              </div>
            </section>
          )}
        </div>
      </div>

      {step < 4 && (
        <footer className="hw-footer">
          <div className="hw-footer-inner">
            <div className="hw-footer-left">
              {step > 0 ? (
                <button type="button" className="hw-btn-ghost" onClick={() => setStep((s) => Math.max(0, s - 1))}>
                  <ArrowLeft size={15} /> 上一步
                </button>
              ) : (
                <span className="hw-step-counter">1 / {STEPS.length}</span>
              )}
              {step === 3 && (
                <span className="hw-topic-counter">
                  已选 <b>{interests.length}</b> / 3+
                </span>
              )}
            </div>
            <button
              type="button"
              className="hw-btn-next"
              disabled={!canGoNext}
              onClick={handleNext}
            >
              {step === 3 ? "查看新人见面礼" : "下一步"} <ArrowRight size={15} />
            </button>
          </div>
        </footer>
      )}
    </main>
  );
}
