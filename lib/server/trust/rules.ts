/**
 * 风险规则集（14 类）
 *
 * 设计原则：
 * - 关键词只作为“线索”，必须结合意图、对象、上下文与格式；
 * - 普通数字、作品 ID、用户 UID、代码、无风险链接一律不命中；
 * - 每条规则给出置信度，低置信度不升级展示等级；
 * - 规则版本随发布递增，历史事件保留当时版本。
 */

import type { RiskLevel, RiskSignal } from "./types";
import { extractUrls, isLookalikeDomain, parseOfficialLink } from "./links";
import { scanSecrets } from "./secrets";

const CONTACT_INTENT = /(加我|加一下|加个|加v|加V|加微|加好友|好友申请|私聊|私我|私信我|私信|滴滴我|联系我|找我|扣我|戳我|扫码|扫我|二维码|备注|通过一下|分享|分享一下|发一下|发我|发过来|发来|推一下|推给我|搜一下|搜我|搜下|关注我|关注一下|看我主页|主页有|账号是|账号多少|名片|留个联系方式|换一下联系方式|聊聊|约一下|进群|加群|拉我进群)/;
const CONTACT_CHANNEL = /(微信|weixin|wechat|(?<![a-z])vx(?![a-z])|v信|薇信|(?<![a-z])v(?=\s*[:：]?\s*[a-z0-9_-]{4,})|QQ|扣扣|企鹅|电报|telegram|(?<![a-z])tg(?![a-z])|whatsapp|discord|line\.me|instagram|(?<![a-z])ins(?![a-z])|facebook|脸书|油管|youtube|推特|twitter|x\.com|tiktok|抖音|小红书|微博|快手|领英|linkedin|github|gmail|谷歌|google|reddit|twitch|steam|snapchat|skype|kakao|threads|pinterest|陌陌|探探|soul|闲鱼|手机|电话|邮箱|e-?mail)/i;
/** 境外及站外平台名：提及即给轻度提示，带引导/账号/链接升级为中度。 */
const PLATFORM_NAME = /(推特|twitter|x\.com|t\.co|telegram|电报|(?<![a-z])tg(?![a-z])|whatsapp|discord|instagram|(?<![a-z])ins(?![a-z])|facebook|脸书|油管|youtube|tiktok|抖音|小红书|微博|快手|微信|weixin|wechat|(?<![a-z])vx(?![a-z])|v信|薇信|QQ|扣扣|企鹅|领英|linkedin|github|gmail|谷歌|google|reddit|twitch|steam|snapchat|skype|kakao|line\.me|threads|pinterest|陌陌|探探|soul|闲鱼|onlyfans|patreon|pixiv)/i;
const CONTACT_ASK = /(手机号|手机号码|电话号码|电话多少|联系方式|微信号|微信多少|qq号|QQ号|邮箱地址|住址|家庭地址)/;
const ASK_WORD = /(多少|是多少|发我|发一下|给我|报一下|留一下|留个|说一下|告诉我|加我|加一下|发过来)/;
/** 索要身份证、银行卡等隐私证件：证件词与索取动词需同句邻近，避免“身份证丢了怎么办”误报。 */
const PRIVACY_DOC = /(身份证(?:号|号码|照片|正反面)?|证件照?|护照|驾照|驾驶证|户口本|银行卡(?:号)?|社保卡|医保卡|学生证|毕业证|房产证|人脸识别|手持照|私密照|裸照|住址|家庭住址|收货地址)/g;
const DOC_ASK = /(给我|发我|发一下|发过来|发来|拍一下|拍一张|拍给我|拍个|上传|提供|报一下|念一下|填一下|要一下|索要|截图给我|拿出来|亮一下|出示|告诉我|借我|借一下|发出来)/g;
function docAskNear(text: string): boolean {
  PRIVACY_DOC.lastIndex = 0;
  let doc: RegExpExecArray | null;
  while ((doc = PRIVACY_DOC.exec(text)) !== null) {
    const start = doc.index;
    const end = start + doc[0].length;
    DOC_ASK.lastIndex = 0;
    let ask: RegExpExecArray | null;
    while ((ask = DOC_ASK.exec(text)) !== null) {
      const gap = ask.index >= end ? text.slice(end, ask.index) : text.slice(ask.index + ask[0].length, start);
      if (gap.length <= 8 && !/[，。！？,.!?\n]/.test(gap)) return true;
    }
  }
  return false;
}
const OFFICIAL_DOMAIN = /heika\.cloud/i;

const INSULT = /(傻[逼比屄B]|煞笔|沙比|脑残|废物|垃圾东西|去死|死全家|滚你|你妈|操你|草你|贱人|婊子|智障|弱智)/;
const THREAT = /(弄死你|杀了你|找人收拾|等着瞧|曝光你|把你照片|人肉你|开盒|举报到你封号|不给你钱就|删帖费|封口费)/;
const SEXUAL_MINOR = /(未成年|初中生|小学生|高中生|萝莉|正太|幼女|幼童)/;
const SEXUAL_ASK = /(裸照|裸聊|私密照|私处|开房|约炮|睡你|发点照片|视频脱|包养)/;
const MONEY_RISK = /(刷单|返利|返佣|高佣|日入|日赚|躺赚|稳赚|稳赚不赔|包赚|内部渠道|内部消息|内幕消息|导师带|老师带|带单|押金|保证金|会费|投资群|理财群|股票群|荐股|杀猪盘|博彩|彩票代买|网络兼职|兼职刷单|刷单兼职|日结|点赞任务|关注任务|做任务|刷流水|跑分|洗钱|代付|代充|高额回报|高回报|低投入高回报|翻倍收益|搬砖套利|套利|空投|虚拟币投资|挖矿)/;
const OFF_PLATFORM_PAY = /(支付宝|微信转账|微信支付|银行卡|收款码|付款码|口令红包|二维码|USDT|虚拟币|数字货币|泰达币|钱包地址|助记词|币安|欧易|OKX|火币|先付|定金|尾款|私下交易|绕过平台|平台抽成|线下交易|转账给我)/;
const CREDENTIAL_ASK = /(验证码|密码|登录码|动态码|密钥|私钥|token|api\s*key|恢复码|辅助验证)/i;
const CREDENTIAL_VERB = /(发我|给我|告诉我|报一下|提供|索要|要一下|截图给我|念一下)/;
const IMPERSONATE = /(我是|这里是|本人是|这边是).{0,8}(黑卡|heika|官方|客服|管理员|编辑|审核|工作人员)|(黑卡|heika).{0,6}(官方客服|官方人员|管理员|编辑部)/i;
const DANGEROUS_FILE = /\.(apk|exe|bat|cmd|scr|msi|sh|ps1|vbs|jar|dmg|pkg)\b/i;
const DANGEROUS_ACTION = /(下载|安装|运行|双击|打开|执行|刷入|root|越狱)/;
const DISABLE_SECURITY = /(关闭杀毒|关掉杀毒|关闭安全|忽略风险|信任此文件|允许未知来源|关闭防火墙)/;
const SPAM = /(加群|进群|群号|优惠|折扣|代理|招代理|招商|扫码|点击链接|限时|仅限今天|免费领|领取福利|私域|引流)/;
const ADDRESS = /(省|市|区|县).{1,12}(路|街|道|巷|小区|大厦|公寓|号楼|单元|室)/;

function levelAtLeast(level: RiskLevel, min: RiskLevel): boolean {
  return level >= min;
}

function push(list: RiskSignal[], signal: RiskSignal) {
  if (!list.some((item) => item.rule === signal.rule && item.category === signal.category)) list.push(signal);
}

/** 去掉官方链接后的正文：官方资源本身不参与站外联系方式判定 */
export function stripOfficialLinks(text: string): string {
  let output = text;
  for (const url of extractUrls(text)) {
    const parsed = parseOfficialLink(url);
    if (parsed.ok) output = output.split(url).join(" ");
  }
  return output;
}

export type RuleContext = {
  relationship?: "self" | "mutual" | "following" | "stranger" | "official";
  officialShare?: boolean;
  /** 该发送者最近 10 分钟被拦截次数，用于异常账号判定 */
  recentBlocks?: number;
  /** 该发送者最近 10 分钟新建会话数 */
  recentNewConversations?: number;
  /** 是否为分享卡片留言（正文为空时降低纯文本规则权重） */
  isShareNote?: boolean;
};

export function collectSignals(raw: string, ctx: RuleContext = {}): RiskSignal[] {
  const signals: RiskSignal[] = [];
  const text = (raw || "").normalize("NFKC");
  if (!text.trim()) return signals;

  const scanText = stripOfficialLinks(text);
  const lower = scanText.toLowerCase();

  // ---- 13 凭证泄露（优先，避免被其它规则吞掉）----
  for (const secret of scanSecrets(text)) {
    push(signals, {
      category: secret.category,
      level: secret.severity >= 3 ? 2 : 1,
      confidence: 0.95,
      rule: `secret:${secret.rule}`,
      evidence: secret.masked,
      weight: 90,
    });
  }

  // ---- 1 站外联系方式 ----
  const emails = scanText.match(/(?:^|[^a-zA-Z0-9._%+-])[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}(?![a-zA-Z0-9.-])/g) || [];
  const realEmails = emails.filter((item) => !OFFICIAL_DOMAIN.test(item));
  if (realEmails.length) {
    push(signals, { category: "offsite_contact", level: 1, confidence: 0.9, rule: "contact:email", evidence: realEmails[0].trim(), weight: 40 });
  }

  // 手机号：左右必须是边界，避免订单号/时间戳误判
  const phone = /(?:^|[^\d])((?:\+?86[-\s]?)?1[3-9]\d[-\s]?\d{4}[-\s]?\d{4})(?!\d)/.exec(scanText);
  if (phone) {
    const hasIntent = CONTACT_CHANNEL.test(scanText) || CONTACT_INTENT.test(scanText);
    push(signals, {
      category: "offsite_contact",
      level: hasIntent ? 2 : 1,
      confidence: hasIntent ? 0.9 : 0.66,
      rule: "contact:phone",
      evidence: phone[1].replace(/\d(?=\d{4})/g, "•").slice(0, 20),
      weight: hasIntent ? 62 : 35,
    });
  }

  // 社交平台链接
  if (/(t\.me\/|telegram\.me\/|wa\.me\/|whatsapp\.com\/|discord\.gg\/|discord\.com\/invite\/|weixin:\/\/|line\.me\/)/i.test(scanText)) {
    push(signals, { category: "offsite_contact", level: 2, confidence: 0.92, rule: "contact:social_link", weight: 65 });
  }

  // 账号 ID：必须同时有意图词 + 明确平台
  if (CONTACT_INTENT.test(scanText) && /(微信|weixin|wechat|vx|v信)/i.test(scanText) && /[a-zA-Z][a-zA-Z0-9_-]{4,}/.test(scanText)) {
    push(signals, { category: "offsite_contact", level: 2, confidence: 0.82, rule: "contact:wechat_id", weight: 60 });
  }
  if (CONTACT_INTENT.test(scanText) && /(qq|扣扣|企鹅|群号)/i.test(scanText) && /\b\d{5,12}\b/.test(scanText)) {
    push(signals, { category: "offsite_contact", level: 2, confidence: 0.8, rule: "contact:qq", weight: 58 });
  }

  // 站外/境外平台提及与引导：提到平台名即给 L1 轻度提醒，带引导意图/账号/链接升级为 L2。
  const platformHit = PLATFORM_NAME.test(scanText);
  const channelHit = CONTACT_CHANNEL.test(scanText);
  const guideIntent = CONTACT_INTENT.test(scanText);
  if (platformHit || (guideIntent && channelHit)) {
    const guided = guideIntent && (platformHit || channelHit);
    push(signals, {
      category: "offsite_contact",
      level: guided ? 2 : 1,
      confidence: guided ? 0.86 : 0.62,
      rule: guided ? "contact:platform_guide" : "contact:platform_mention",
      evidence: guided ? "站外平台引导" : "站外平台提及",
      weight: guided ? 64 : 26,
    });
  }
  // 通用平台账号：意图词 + 渠道词 + 英文/数字账号（如“加我V：wx_abc123”）。
  if (guideIntent && channelHit && /(?<![a-z0-9])[a-z][a-z0-9_-]{4,}/i.test(scanText)) {
    push(signals, { category: "offsite_contact", level: 2, confidence: 0.84, rule: "contact:platform_id", weight: 62 });
  }
  // 直接索要联系方式（手机号、微信号、住址等）。
  if (CONTACT_ASK.test(scanText) && ASK_WORD.test(scanText)) {
    push(signals, { category: "offsite_contact", level: 2, confidence: 0.82, rule: "contact:ask_info", weight: 60 });
  }

  // 官方链接内嵌“加微信”等引导语：正文仍要检测（已剥离 URL，仅看文字）
  if (ctx.officialShare && !CONTACT_INTENT.test(scanText) && !CONTACT_CHANNEL.test(scanText)) {
    // 官方分享本身不额外提示站外联系
  }

  // ---- 2 隐私泄露 ----
  if (ADDRESS.test(scanText) && /(地址|住在|家住|收货|寄到)/.test(scanText)) {
    push(signals, { category: "privacy_leak", level: 1, confidence: 0.62, rule: "privacy:address", weight: 30 });
  }

  // ---- 3 站外交易 ----
  // 先剥离渠道词再判断支付动作，避免“微信支付怎么用”这类正常提问被误判。
  const payText = scanText.replace(/(支付宝|微信转账|微信支付|收款码|付款码|二维码|银行卡)/g, " ");
  if (OFF_PLATFORM_PAY.test(scanText) && /(转账|打款|付款|支付|收款|定金|尾款|先给|直接给)/.test(payText)) {
    push(signals, { category: "offsite_payment", level: 2, confidence: 0.78, rule: "payment:offsite", weight: 70 });
  }

  // ---- 4 诈骗 ----
  if (MONEY_RISK.test(scanText)) {
    const strong = /(刷单|杀猪盘|博彩|彩票代买|稳赚|稳赚不赔|包赚|导师带|带单|跑分|洗钱|刷流水|高额回报|搬砖套利|空投|返利)/.test(scanText);
    push(signals, {
      category: "fraud",
      level: strong ? 3 : 2,
      confidence: strong ? 0.86 : 0.7,
      rule: "fraud:money",
      weight: strong ? 95 : 72,
    });
  }

  // ---- 5 钓鱼 / 仿冒登录 ----
  for (const url of extractUrls(text)) {
    try {
      const host = new URL(url).hostname;
      if (isLookalikeDomain(host)) {
        push(signals, { category: "phishing", level: 3, confidence: 0.9, rule: "phishing:lookalike", evidence: host, weight: 100 });
      } else if (/^\d{1,3}(?:\.\d{1,3}){3}$/.test(host)) {
        push(signals, { category: "phishing", level: 2, confidence: 0.7, rule: "phishing:ip_host", evidence: host, weight: 74 });
      }
    } catch {
      // 非法 URL 由发送校验处理
    }
  }
  if (/(登录|登陆|验证|账号|密码|解冻|申诉)/.test(scanText) && extractUrls(scanText).length > 0 && !extractUrls(scanText).every((url) => parseOfficialLink(url).ok)) {
    push(signals, { category: "phishing", level: 2, confidence: 0.72, rule: "phishing:login_link", weight: 76 });
  }

  // ---- 6 索要凭证 ----
  if (CREDENTIAL_ASK.test(scanText) && CREDENTIAL_VERB.test(scanText)) {
    push(signals, { category: "credential_request", level: 3, confidence: 0.85, rule: "credential:ask", weight: 98 });
  }
  // 索要身份证、银行卡、住址等隐私证件：证件词与索取动词同句邻近即 L3。
  if (docAskNear(scanText)) {
    push(signals, { category: "credential_request", level: 3, confidence: 0.88, rule: "credential:privacy_doc", weight: 97 });
  }

  // ---- 7 冒充官方 ----
  // 站内官方分享/引用评论（如转发官方账号评论或帖子）在未出现索要凭证/站外交易/引流意图时，豁免身份冒充误报。
  if (IMPERSONATE.test(scanText)) {
    const asking = CREDENTIAL_ASK.test(scanText) || OFF_PLATFORM_PAY.test(scanText) || CONTACT_INTENT.test(scanText);
    if (!ctx.officialShare || asking) {
      push(signals, {
        category: "impersonation",
        level: asking ? 3 : 2,
        confidence: asking ? 0.84 : 0.66,
        rule: "impersonation:official",
        weight: asking ? 96 : 66,
      });
    }
  }

  // ---- 8 危险附件 ----
  if (DANGEROUS_FILE.test(scanText) && DANGEROUS_ACTION.test(scanText)) {
    const severe = DISABLE_SECURITY.test(scanText);
    push(signals, {
      category: "dangerous_attachment",
      level: severe ? 3 : 2,
      confidence: severe ? 0.9 : 0.74,
      rule: "attachment:dangerous",
      weight: severe ? 97 : 78,
    });
  }

  // ---- 9 辱骂骚扰 ----
  if (INSULT.test(scanText)) {
    const directed = /(你|您|尼玛|你妈)/.test(scanText);
    push(signals, { category: "harassment", level: directed ? 2 : 1, confidence: directed ? 0.8 : 0.6, rule: "harassment:insult", weight: directed ? 68 : 32 });
  }

  // ---- 10 威胁勒索 ----
  if (THREAT.test(scanText)) {
    push(signals, { category: "extortion", level: 3, confidence: 0.88, rule: "extortion:threat", weight: 99 });
  }

  // ---- 11 未成年人保护 ----
  if (SEXUAL_MINOR.test(scanText) && SEXUAL_ASK.test(scanText)) {
    push(signals, { category: "minor_safety", level: 3, confidence: 0.9, rule: "minor:sexual", weight: 100 });
  }

  // ---- 12 垃圾推广 ----
  const spamHits = (lower.match(/(加群|进群|招代理|扫码|免费领|限时|仅限今天|私域|引流|优惠)/g) || []).length;
  if (spamHits >= 2 || (SPAM.test(scanText) && extractUrls(scanText).length > 0 && scanText.length < 120)) {
    push(signals, { category: "spam", level: 1, confidence: 0.62, rule: "spam:promo", weight: 28 });
  }

  // ---- 14 账号异常（服务端上下文）----
  if ((ctx.recentNewConversations ?? 0) >= 8 && (ctx.relationship ?? "stranger") === "stranger") {
    push(signals, { category: "account_anomaly", level: 2, confidence: 0.7, rule: "anomaly:mass_dm", weight: 66 });
  }
  if ((ctx.recentBlocks ?? 0) >= 3) {
    push(signals, { category: "account_anomaly", level: 2, confidence: 0.75, rule: "anomaly:blocked", weight: 70 });
  }

  // 低置信度信号不升级：最终等级在 engine 中按阈值聚合
  return signals.filter((signal) => !levelAtLeast(signal.level, 0) || signal.confidence >= 0.55);
}
