/**
 * HEIKA 统一智能搜索纯算法核心（零服务端依赖，前后端与单元测试共享）。
 * 不在此模块引入 pinyin-pro，以保持浏览器端包体积最小化；拼音索引由服务端构建。
 */

export type SearchScope = "all" | "featured" | "videos" | "ai" | "series" | "apps" | "people" | "topics";

export type SearchIntent =
  | { type: "user_code"; value: string; label: string; hint: string }
  | { type: "topic"; value: string; label: string; hint: string }
  | { type: "setting"; value: string; section: string; label: string; hint: string }
  | { type: "url"; value: string; label: string; hint: string };

export const SEARCH_SYNONYM_GROUPS: string[][] = [
  ["代理", "梯子", "翻墙", "科学上网", "vpn", "proxy", "clash", "verge", "mihomo", "sing-box", "v2ray"],
  ["终端", "命令行", "shell", "terminal", "cli", "ghostty", "wezterm", "starship", "fzf", "eza", "zoxide", "bat", "ripgrep"],
  ["笔记", "知识库", "文档", "markdown", "note", "notes", "wiki", "affine", "joplin", "obsidian", "logseq", "notion"],
  ["ai", "人工智能", "智能体", "agent", "工作流", "workflow", "大模型", "llm", "langchain", "dify", "ragflow", "comfyui", "claude", "gemini", "gpt", "deepseek"],
  ["提示词", "prompt", "prompts", "咒语", "指令", "模板"],
  ["绘画", "画图", "绘图", "生图", "出图", "修图", "p图", "midjourney", "flux", "sd", "stable diffusion"],
  ["视频", "短视频", "剪辑", "录屏", "直播", "影视", "iptv", "video", "media"],
  ["音乐", "播放器", "听歌", "audio", "music", "player", "saltplayer", "splayer"],
  ["部署", "服务器", "自托管", "self-host", "server", "docker", "paas", "反向代理", "coolify", "caddy", "appwrite", "umami"],
  ["浏览器", "网页", "browser", "web"],
  ["代码", "编程", "写代码", "开发", "编辑器", "ide", "dev", "developer", "git", "github", "coding", "cursor", "vscode"],
  ["效率", "工具", "神器", "清单", "日历", "productivity", "todo"],
  ["设计", "ui", "ux", "排版", "字体", "图标", "figma", "aesthetic"],
  ["摄影", "照片", "滤镜", "修图", "相机", "photo", "camera"],
  ["教程", "入门", "指南", "实战", "攻略", "学习", "tutorial", "guide"],
  ["开源", "免费", "open source", "opensource", "free"],
];

const SETTING_SHORTCUTS: Array<{ section: string; label: string; hint: string; keywords: string[] }> = [
  { section: "appearance", label: "外观与深浅模式", hint: "设置", keywords: ["深色", "浅色", "暗黑", "夜间", "外观", "主题", "字体", "dark", "light", "theme"] },
  { section: "motion", label: "动效与液态玻璃", hint: "设置", keywords: ["液态玻璃", "玻璃", "模糊", "动效", "动画", "流畅", "性能", "glass", "blur", "motion"] },
  { section: "notifications", label: "通知与消息提醒", hint: "设置", keywords: ["通知", "提醒", "推送", "免打扰", "声音", "notification"] },
  { section: "privacy", label: "隐私与安全设置", hint: "设置", keywords: ["隐私", "安全", "拉黑", "屏蔽", "密码", "设备", "登录", "privacy", "security"] },
  { section: "storage", label: "缓存与存储空间", hint: "设置", keywords: ["缓存", "清理", "存储", "空间", "离线", "预加载", "cache", "storage"] },
  { section: "about", label: "关于黑卡与版本更新", hint: "设置", keywords: ["关于", "版本", "更新", "日志", "检查更新", "download", "version", "about"] },
  { section: "feedback", label: "意见反馈与客服", hint: "设置", keywords: ["反馈", "客服", "建议", "报错", "bug", "feedback", "support"] },
];

const PHRASE_TEMPLATES_BY_DOMAIN: Array<{ triggers: string[]; suffixes: string[] }> = [
  { triggers: ["ai", "人工智能", "大模型", "llm", "gpt", "gemini", "claude", "deepseek"], suffixes: ["教程", "工具推荐", "提示词", "智能体", "实战", "编程"] },
  { triggers: ["prompt", "提示词"], suffixes: ["模板", "技巧", "写作", "绘画", "合集"] },
  { triggers: ["agent", "智能体"], suffixes: ["搭建教程", "工作流", "实战", "推荐"] },
  { triggers: ["绘画", "生图", "设计", "ui", "ux"], suffixes: ["教程", "技巧", "灵感", "工具"] },
  { triggers: ["github", "开源", "编程", "代码"], suffixes: ["项目推荐", "神器", "入门", "实战"] },
  { triggers: ["视频", "剪辑"], suffixes: ["教程", "工具", "案例"] },
  { triggers: ["效率", "笔记", "工具"], suffixes: ["推荐", "清单", "使用技巧"] },
];

const GENERIC_SUFFIXES = ["教程", "推荐", "实战", "技巧", "合集"];

export function sanitizeSearchQuery(raw: string): string {
  return String(raw || "")
    .replace(/[%,_()."\\*,;:]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 60);
}

/** 提取中文单字与二元词（bigram）用于内存倒排索引。 */
export function extractCjkBigrams(text: string): string {
  const cjk = String(text || "").match(/[\u4e00-\u9fff]+/g);
  if (!cjk) return "";
  const tokens = new Set<string>();
  for (const seg of cjk) {
    tokens.add(seg);
    for (let i = 0; i < seg.length; i += 1) {
      tokens.add(seg[i]);
      if (i + 1 < seg.length) tokens.add(seg.slice(i, i + 2));
      if (i + 2 < seg.length && seg.length <= 16) tokens.add(seg.slice(i, i + 3));
    }
  }
  return Array.from(tokens).join(" ");
}

/** 扩展同义词，返回去重后的查询变体列表（首项为原始标准化查询）。 */
export function expandSearchSynonyms(rawQuery: string): string[] {
  const q = rawQuery.trim().toLowerCase();
  if (!q) return [];
  const expanded = new Set<string>([q]);
  for (const group of SEARCH_SYNONYM_GROUPS) {
    if (group.some((term) => term === q || (q.length >= 2 && (q.includes(term) || term.includes(q))))) {
      for (const term of group) {
        if (expanded.size >= 8) break;
        expanded.add(term);
      }
    }
  }
  return Array.from(expanded);
}

/** 编辑距离计算（用于轻量拼写纠错）。 */
export function levenshteinDistance(a: string, b: string): number {
  const m = a.length;
  const n = b.length;
  if (m === 0) return n;
  if (n === 0) return m;
  if (Math.abs(m - n) > 4) return 99;
  const prev = new Array<number>(n + 1);
  const curr = new Array<number>(n + 1);
  for (let j = 0; j <= n; j += 1) prev[j] = j;
  for (let i = 1; i <= m; i += 1) {
    curr[0] = i;
    const ca = a.charCodeAt(i - 1);
    for (let j = 1; j <= n; j += 1) {
      const cost = ca === b.charCodeAt(j - 1) ? 0 : 1;
      curr[j] = Math.min(prev[j] + 1, curr[j - 1] + 1, prev[j - 1] + cost);
    }
    for (let j = 0; j <= n; j += 1) prev[j] = curr[j];
  }
  return prev[n];
}

/** 智能意图识别：8 位用户编号、#话题、设置功能直达、URL。 */
export function detectSearchIntent(rawQuery: string): SearchIntent[] {
  const trimmed = String(rawQuery || "").trim();
  if (!trimmed) return [];
  const intents: SearchIntent[] = [];

  const upper = trimmed.toUpperCase();
  if (/^[0-9A-Z]{8}$/.test(upper)) {
    intents.push({
      type: "user_code",
      value: upper,
      label: `直达用户编号 · ${upper}`,
      hint: "用户主页",
    });
  }

  if (/^#[^\s#]{1,24}$/.test(trimmed)) {
    const topicName = trimmed.slice(1).trim();
    if (topicName) {
      intents.push({
        type: "topic",
        value: topicName,
        label: `打开话题 #${topicName}`,
        hint: "话题",
      });
    }
  }

  if (/^https?:\/\/\S+$/i.test(trimmed)) {
    intents.push({
      type: "url",
      value: trimmed,
      label: "打开链接",
      hint: "直达",
    });
  }

  const lower = trimmed.toLowerCase();
  if (lower.length >= 2) {
    for (const entry of SETTING_SHORTCUTS) {
      if (entry.keywords.some((kw) => lower === kw || (lower.length >= 2 && (kw.includes(lower) || lower.includes(kw))))) {
        intents.push({
          type: "setting",
          value: entry.label,
          section: entry.section,
          label: entry.label,
          hint: entry.hint,
        });
        if (intents.length >= 3) break;
      }
    }
  }

  return intents.slice(0, 3);
}

/**
 * 智能联想下一句 / 查询补全：
 * 优先使用真实命中的标题/话题/历史热搜词截取自然短语，不足时再补充语义模板后缀。
 */
export function buildNextPhraseCompletions(options: {
  query: string;
  candidateTitles: string[];
  hotTerms?: string[];
  topicNames?: string[];
  limit?: number;
}): string[] {
  const q = sanitizeSearchQuery(options.query);
  const ql = q.toLowerCase();
  const limit = options.limit ?? 6;
  if (!q) return [];

  const results: string[] = [];
  const seen = new Set<string>([ql]);

  const push = (raw: string) => {
    const cleaned = raw.replace(/[，。！？：；、“”‘’"'()（）\[\]【】]/g, " ").replace(/\s+/g, " ").trim();
    const key = cleaned.toLowerCase();
    if (!cleaned || cleaned.length < 2 || cleaned.length > 22) return;
    if (seen.has(key)) return;
    seen.add(key);
    results.push(cleaned);
  };

  for (const term of [...(options.hotTerms || []), ...(options.topicNames || [])]) {
    if (results.length >= limit) break;
    const tl = term.toLowerCase();
    if (tl.includes(ql) && tl !== ql) push(term);
  }

  for (const title of options.candidateTitles) {
    if (results.length >= limit) break;
    const clean = title.replace(/^\d+[-.\s]+/, "").trim();
    const idx = clean.toLowerCase().indexOf(ql);
    if (idx >= 0) {
      const tail = clean.slice(idx);
      const cut = tail.split(/[，。！？：；|·——\n]/)[0]?.trim() || tail;
      const phrase = cut.length > 16 ? cut.slice(0, 16).trim() : cut;
      if (phrase.toLowerCase() !== ql && phrase.length > q.length) {
        push(phrase);
      }
    }
  }

  const matchedDomain = PHRASE_TEMPLATES_BY_DOMAIN.find((group) =>
    group.triggers.some((t) => ql === t || ql.includes(t) || (ql.length >= 2 && t.startsWith(ql))),
  );
  const suffixes = matchedDomain ? matchedDomain.suffixes : (q.length <= 6 ? GENERIC_SUFFIXES : []);
  for (const suffix of suffixes) {
    if (results.length >= limit) break;
    if (!ql.endsWith(suffix.toLowerCase())) {
      const separator = /^[a-z0-9]+$/i.test(q.slice(-1)) && /^[\u4e00-\u9fff]/.test(suffix) ? " " : "";
      push(`${q}${separator}${suffix}`);
    }
  }

  return results.slice(0, limit);
}

/** 从候选词表中寻找最接近的轻量拼写纠错。 */
export function findDidYouMean(query: string, candidates: string[]): string | null {
  const ql = query.trim().toLowerCase();
  if (ql.length < 2) return null;
  let best: string | null = null;
  let bestDist = ql.length <= 3 ? 1 : 2;
  for (const raw of candidates) {
    const candidate = raw.trim();
    const cl = candidate.toLowerCase();
    if (!candidate || cl === ql || cl.includes(ql)) continue;
    const d = levenshteinDistance(ql, cl);
    if (d > 0 && d <= bestDist) {
      bestDist = d;
      best = candidate;
    }
    if (d === 1) break;
  }
  return best;
}

/** 根据匹配词拆分高亮片段，供 Web 与测试安全渲染。 */
export function splitHighlightSegments(text: string, query: string): Array<{ text: string; hit: boolean }> {
  const source = String(text || "");
  const q = sanitizeSearchQuery(query);
  if (!source || !q) return [{ text: source, hit: false }];
  const lower = source.toLowerCase();
  const ql = q.toLowerCase();
  const idx = lower.indexOf(ql);
  if (idx < 0) return [{ text: source, hit: false }];
  const parts: Array<{ text: string; hit: boolean }> = [];
  if (idx > 0) parts.push({ text: source.slice(0, idx), hit: false });
  parts.push({ text: source.slice(idx, idx + ql.length), hit: true });
  if (idx + ql.length < source.length) parts.push({ text: source.slice(idx + ql.length), hit: false });
  return parts;
}
