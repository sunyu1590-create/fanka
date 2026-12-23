/**
 * AI 客服的匹配内核：以数据库 FAQ 为唯一基准，不调用任何外部模型接口。
 *
 * 做法是「关键词覆盖 + 字符重合度」的轻量打分，中文按 2-gram 切分，
 * 对短问句（如「怎么退会员」）也能稳定命中。
 */

export const FAQ_CATEGORIES = ["about", "how", "feature", "explore", "dm", "level", "ai", "apps", "membership", "account", "privacy", "content", "student"] as const;
export type FaqCategory = (typeof FAQ_CATEGORIES)[number];

export const FAQ_CATEGORY_LABELS: Record<FaqCategory, string> = {
  about: "关于黑卡",
  how: "怎么用",
  feature: "功能介绍",
  explore: "探索与发现",
  dm: "私聊与文件",
  level: "等级与经验",
  ai: "AI 与创作",
  apps: "应用中心",
  membership: "会员与权益",
  account: "账号与登录",
  privacy: "隐私与数据",
  content: "内容与审核",
  student: "学生计划",
};

/** 帮助中心的分区：把 13 个分类按用户心智归到 4 个大区，导航与正文都按分区渲染。 */
export const FAQ_GROUPS: { key: string; label: string; hint: string; categories: FaqCategory[] }[] = [
  { key: "start", label: "入门", hint: "第一次来黑卡，先看这几块", categories: ["about", "how", "feature"] },
  { key: "explore", label: "探索与创作", hint: "翻卡、合集、话题与 AI 创作", categories: ["explore", "ai", "level", "apps"] },
  { key: "member", label: "会员与支持", hint: "价格、权益、赞赏与学生计划", categories: ["membership", "student"] },
  { key: "account", label: "账号与安全", hint: "登录、隐私、内容与私聊问题", categories: ["account", "privacy", "content", "dm"] },
];

export type FaqRow = {
  id: string;
  category: FaqCategory;
  question: string;
  answer: string;
  keywords?: string[] | null;
  hits?: number | null;
};

/** 中文按 2-gram 切分，英文与数字按单词切分。 */
export function tokenize(text: string): string[] {
  const normalized = (text || "").toLowerCase().replace(/[\s，。？！、；：""''（）()【】\[\]·…—\-_/\\]+/g, " ");
  const tokens: string[] = [];
  for (const chunk of normalized.split(/\s+/)) {
    if (!chunk) continue;
    if (/^[a-z0-9]+$/i.test(chunk)) {
      tokens.push(chunk);
      continue;
    }
    if (chunk.length === 1) {
      tokens.push(chunk);
      continue;
    }
    for (let index = 0; index < chunk.length - 1; index += 1) {
      tokens.push(chunk.slice(index, index + 2));
    }
  }
  return tokens;
}

/** 相关度打分：关键词命中权重最高，其次是问题字符重合，最后是答案字符重合。 */
export function scoreFaq(query: string, row: FaqRow): number {
  const queryTokens = new Set(tokenize(query));
  if (!queryTokens.size) return 0;
  let score = 0;

  const keywords = (row.keywords || []).map((item) => item.toLowerCase());
  for (const keyword of keywords) {
    if (!keyword) continue;
    if (query.toLowerCase().includes(keyword)) score += 6;
    else {
      const keywordTokens = tokenize(keyword);
      const hit = keywordTokens.filter((token) => queryTokens.has(token)).length;
      if (keywordTokens.length && hit / keywordTokens.length >= 0.6) score += 3;
    }
  }

  const questionTokens = new Set(tokenize(row.question));
  const questionHit = [...queryTokens].filter((token) => questionTokens.has(token)).length;
  score += (questionHit / Math.max(queryTokens.size, 1)) * 5;

  const answerTokens = new Set(tokenize(row.answer));
  const answerHit = [...queryTokens].filter((token) => answerTokens.has(token)).length;
  score += (answerHit / Math.max(queryTokens.size, 1)) * 1.5;

  return score;
}

export function matchFaq(query: string, rows: FaqRow[], limit = 3) {
  return rows
    .map((row) => ({ row, score: scoreFaq(query, row) }))
    .filter((item) => item.score >= 2)
    .sort((a, b) => b.score - a.score || (b.row.hits || 0) - (a.row.hits || 0))
    .slice(0, limit);
}

/**
 * 多轮匹配：把历史问题与当前问题一起参与打分，但当前问题的权重更高。
 * 目的是让「那 Pro 呢」这类追问能命中上一轮主题，而不是丢失上下文。
 */
export function matchFaqMultiTurn(query: string, history: string[], rows: FaqRow[], limit = 4) {
  const current = matchFaq(query, rows, limit);
  if (!history.length) return current;
  const seen = new Set(current.map((item) => item.row.id));
  const contextQuery = history.slice(-3).join(" ");
  const contextHits = matchFaq(contextQuery, rows, limit * 2).filter((item) => !seen.has(item.row.id));
  const merged = [
    ...current.map((item) => ({ ...item, score: item.score })),
    ...contextHits.map((item) => ({ ...item, score: item.score * 0.45 })),
  ];
  return merged.sort((a, b) => b.score - a.score).slice(0, limit);
}

/** 内置账号与安全高频 FAQ：在数据库未执行补充迁移前也保证支持中心与 AI 客服可稳定解答。 */
export const BUILTIN_SECURITY_FAQS: FaqRow[] = [
  {
    id: "builtin-sec-mfa-beta",
    category: "account",
    question: "二级验证（Beta）怎么使用？丢失认证器或忘记密保怎么办？",
    answer: "在「设置 → 隐私与安全 → 二级验证（Beta）」中可按需启用，支持身份认证器（TOTP 6 位动态码）、邮箱验证码和 2 道密保问题三种方式。因该功能处于 Beta 阶段，普通用户默认建议保持关闭；如追求极致安全，请务必先在「账号恢复与申诉」中生成并离线保存一次性恢复码。若丢失认证器，可使用恢复码、邮箱验证码或 2 道密保登录；所有方式均无法使用时，请提交人工工单或申诉并提供近期常用设备信息。",
    keywords: ["二级验证", "2FA", "Beta", "认证器", "TOTP", "密保", "恢复码"],
  },
  {
    id: "builtin-sec-session-mode",
    category: "account",
    question: "网页端「普通会话」和「持久会话」有什么区别？",
    answer: "登录网页端时默认选择「普通会话」：仅在当天（东八区 23:59:59 前）保持登录状态，次日自动过期销毁，在网吧、办公室或借用设备上更安全。如果你使用的是个人常用设备，可切换为「持久会话」，最长保持登录状态直到你主动退出或在「登录与设备」中移除该设备。",
    keywords: ["普通会话", "持久会话", "登录过期", "自动退出", "浏览器会话"],
  },
  {
    id: "builtin-sec-unknown-device",
    category: "account",
    question: "发现陌生设备或异地 IP 登录账号怎么办？",
    answer: "请立即按四步处理：① 进入「设置 → 隐私与安全 → 登录与设备」，在列表中找到异常设备点击「移除」或直接点击「下线其他全部设备」；② 检查「近期安全动态」确认是否有异常操作；③ 立即修改登录密码，并给常用设备添加备注方便日后辨认；④ 在「账号恢复与申诉」中重新生成账号恢复码（旧码会立即失效）。如怀疑账号受损，请同步提交客服工单。",
    keywords: ["陌生设备", "异地登录", "IP", "盗号", "下线设备", "移除设备"],
  },
  {
    id: "builtin-sec-architecture",
    category: "privacy",
    question: "黑卡安全保障里的 RLS 隔离、Magic Bytes 与加盐哈希是什么意思？",
    answer: "① 行级安全隔离（RLS）：数据库层面的门禁规则，确保每个账号只能读写属于自己的私密数据，他人无法越权查看。② 文件头魔数（Magic Bytes）校验：上传图片或视频时不仅检查文件名后缀，还会校验文件真实头部特征，拦截伪装成图片的脚本文件。③ 加盐哈希存储：你的密保答案与验证码在服务端会被随机“加盐”并单向加密存储，系统本身不保存明文。",
    keywords: ["RLS", "Magic Bytes", "魔数", "加盐哈希", "黑卡安全保障", "数据安全", "隐私保护"],
  },
  {
    id: "builtin-sec-appeal-recovery",
    category: "account",
    question: "无法登录、收不到验证码或需要账号申诉怎么办？",
    answer: "首先请检查垃圾邮件箱是否拦截了验证码邮件，并确认网络未触发频控（连续错误过多会自动短暂锁定）。若仍无法登录，可在「支持中心 → 人工客服 / 我的工单」提交「账号与登录」工单，或登录可用账号后在「设置 → 隐私与安全 → 账号恢复与申诉」查看处置记录与发起申诉。",
    keywords: ["无法登录", "收不到验证码", "申诉", "账号找回", "锁定"],
  },
];

/** 近期福利中心、应用中心、AI 中心、登录与访客规则等高频更新 FAQ */
export const BUILTIN_RECENT_FAQS: FaqRow[] = [
  {
    id: "builtin-welfare-newuser-pro",
    category: "membership",
    question: "新人注册 7 天 Pro 会员怎么领取？为什么不是自动到账？",
    answer: "为方便新用户自主选择开始体验的时机，新用户注册完成后可随时前往「探索中心 → 福利中心（/benefits）」手动一键领取 7 天 Pro 会员。领取后立即激活 Pro 全部权益（含月度 AI 创作基础额度、翻卡加速与高阶功能），每个新账号限领一次。",
    keywords: ["新人礼", "7天Pro", "福利中心", "注册礼", "新用户会员", "领取"],
  },
  {
    id: "builtin-welfare-checkin-milestone",
    category: "membership",
    question: "福利中心的每周签到和连续 4 周里程碑怎么领？",
    answer: "在「福利中心（/benefits）」每周签到一次即可领取 200 应用黑卡币（幂等入库，避免重复扣发）；连续签到满 4 周会自动解锁「连续周签里程碑」，额外赠送黑卡币与 Pro 会员天数奖励。签到与里程碑记录均实时写入钱包流水，可在顶栏明细查看。",
    keywords: ["每周签到", "200黑卡币", "连续签到", "里程碑", "福利中心", "豁免黑卡币"],
  },
  {
    id: "builtin-welfare-coin-types",
    category: "membership",
    question: "「应用黑卡币」和「通用黑卡币」有什么区别？",
    answer: "黑卡目前清晰区分两种币种：①「应用黑卡币」（来自每周签到、应用中心激励与部分福利赠送）：仅限在「应用中心」购买或解锁应用使用；②「通用黑卡币」（来自充值、通用奖励或商城收益）：可在黑卡商城与应用中心全站通用。服务端在扣款时会严格校验适用边界。",
    keywords: ["应用黑卡币", "黑卡币", "双币种", "区别", "豁免黑卡币", "商城"],
  },
  {
    id: "builtin-welfare-invite",
    category: "membership",
    question: "邀请中心怎么邀请好友？奖励和防刷规则是什么？",
    answer: "在「福利中心 → 邀请好友（/benefits/invite）」可一键复制你的专属邀请码、邀请链接或推广文案。好友通过链接打开注册页时会自动回填邀请码，注册完成后双方即可获得黑卡币奖励，并可在邀请中心查看累计收益与真实邀请记录。同一设备/异常高频刷号将触发服务端防刷拦截。",
    keywords: ["邀请好友", "邀请码", "邀请中心", "双向奖励", "防刷", "拉新"],
  },
  {
    id: "builtin-apps-guest-limit",
    category: "apps",
    question: "未登录访客在应用中心每天能获取几次应用？登录后有什么变化？",
    answer: "未登录访客在应用中心每日限免费获取 2 次应用（网页端与安卓端共用服务端配额），应用列表最多预览 8 款、详情页评论最多展示 3 条。登录账号后立即解除每日 2 次限制，可无限浏览、获取、收藏应用并使用应用黑卡币兑换付费应用。",
    keywords: ["应用中心", "访客限制", "每日2次", "未登录", "免费获取", "登录解锁"],
  },
  {
    id: "builtin-apps-developer",
    category: "apps",
    question: "开发者如何在应用中心发布应用？支持演示视频和草稿吗？",
    answer: "登录账号后进入「应用中心 → 开发者中心（/apps/developer）」即可提交上架申请。支持直接上传应用图标、截图与本地演示视频，编辑过程自动保存云端草稿；图片上传会自动转为 WebP 压缩优化（拒绝原始 SVG）。提交后进入审核队列，通过即全端上架。",
    keywords: ["开发者", "发布应用", "上架", "演示视频", "云端草稿", "应用中心"],
  },
  {
    id: "builtin-ai-quota-sync",
    category: "ai",
    question: "AI 中心的创作额度怎么计算？调用失败会扣次数吗？",
    answer: "AI 创作额度采用全站单源真相：开通 Plus 或 Pro 会员后，系统会自动同步当月基础 AI 额度，并叠加你单独获得的加油包余量（可在会员中心与福利中心实时查看）。在 AI 工作台或阅读助手调用时采用服务端原子扣减，若因网络或模型异常导致调用失败，系统会自动退回本次额度，绝不白扣。",
    keywords: ["AI额度", "AI中心", "AI工作台", "加油包", "失败退回", "月度额度"],
  },
  {
    id: "builtin-feature-recent-updates",
    category: "feature",
    question: "最近更新了哪些实用的创作与浏览功能？",
    answer: "近期已陆续上线：① 个人主页「管理固定」支持自由选择并置顶展示代表作品；② 创作页支持 Markdown 智能优化、定时发布、3 个附件上传及正文光标处插图；③ 网页端视频流（/videos）全面适配桌面剧场模式，支持方向键/J/K 切换、空格暂停、M 静音、F 全屏、C 开关评论；④ 个人主页「合集」升级为竖排全宽卡片，阅读更顺畅。",
    keywords: ["置顶作品", "管理固定", "定时发布", "Markdown", "视频流", "快捷键", "最近更新"],
  },
  {
    id: "builtin-account-otp-login",
    category: "account",
    question: "怎么用邮箱验证码登录？输错密码怎么办？",
    answer: "登录页顶部已提供醒目的「密码登录 ｜ 邮箱验证码登录」双模式切换胶囊，无需记住密码也能直接收验证码登录。若在密码模式下输错密码，页面会自动弹出暖金色智能提示卡，点击「立即改用验证码」即可保留已填邮箱一键切换；连续输错 2 次还会额外展示「找回密码」快捷入口。",
    keywords: ["验证码登录", "邮箱验证码", "密码输错", "忘记密码", "登录页", "切换登录"],
  },
  {
    id: "builtin-explore-guest-rules",
    category: "explore",
    question: "未登录状态下浏览黑卡有哪些访客限制？",
    answer: "为防止恶意爬虫并保障社区稳定，未登录访客享有轻量试看额度：应用中心每日限免费获取 2 次（列表限 8 个）、视频流试看 5 条、公开个人主页预览 6 篇作品（不展示收藏与点赞列表）、帖子评论区展示 3 条、站内与统一搜索结果展示 5 条，同时适用小时级频控。注册登录后全部解除并解锁完整功能。",
    keywords: ["访客限制", "未登录", "试看", "视频5条", "评论3条", "搜索5条", "频控"],
  },
];

export const BUILTIN_SUPPORT_FAQS: FaqRow[] = [
  ...BUILTIN_SECURITY_FAQS,
  ...BUILTIN_RECENT_FAQS,
];
