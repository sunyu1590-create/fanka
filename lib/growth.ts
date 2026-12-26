export type AchievementTone = "gold" | "coral" | "cream" | "jade";

export type AchievementDef = {
  key: string;
  title: string;
  subtitle: string;
  hint: string;
  group: "flip" | "streak" | "rare" | "creator";
  tone: AchievementTone;
  target: number;
  sticker: string;
  icon:
    | "sparkles"
    | "layers"
    | "compass"
    | "flame"
    | "trophy"
    | "bookmark"
    | "star"
    | "grid"
    | "moon"
    | "heart";
};

export type AchievementView = AchievementDef & {
  progress: number;
  unlocked: boolean;
  percent: number;
};

export const ACHIEVEMENT_CATALOG: AchievementDef[] = [
  {
    key: "first_flip",
    title: "初遇黑卡",
    subtitle: "第一张卡已被你揭开",
    hint: "翻开 1 张内容卡片",
    group: "flip",
    tone: "cream",
    target: 1,
    sticker: "FIRST FLIP",
    icon: "sparkles",
  },
  {
    key: "flip_10",
    title: "渐入佳境",
    subtitle: "灵感开始排起队来找你",
    hint: "累计翻开 10 张卡片",
    group: "flip",
    tone: "gold",
    target: 10,
    sticker: "NO.10",
    icon: "layers",
  },
  {
    key: "flip_50",
    title: "夜航读者",
    subtitle: "已经拥有自己的品味地图",
    hint: "累计翻开 50 张卡片",
    group: "flip",
    tone: "coral",
    target: 50,
    sticker: "PILOT",
    icon: "compass",
  },
  {
    key: "streak_3",
    title: "三日小火苗",
    subtitle: "好习惯刚刚点亮",
    hint: "连续 3 天翻开内容",
    group: "streak",
    tone: "coral",
    target: 3,
    sticker: "3 DAYS",
    icon: "flame",
  },
  {
    key: "streak_7",
    title: "七日连刷",
    subtitle: "这一周，黑卡一直在陪你",
    hint: "连续 7 天翻开内容",
    group: "streak",
    tone: "gold",
    target: 7,
    sticker: "7 DAYS",
    icon: "trophy",
  },
  {
    key: "collector_5",
    title: "灵感收纳师",
    subtitle: "好内容已经被你妥善收好",
    hint: "累计收藏 5 篇内容",
    group: "rare",
    tone: "jade",
    target: 5,
    sticker: "SAVED",
    icon: "bookmark",
  },
  {
    key: "rare_hunter",
    title: "稀有猎人",
    subtitle: "撞见了一张发光的好卡",
    hint: "翻开过 S / SS / SSS 稀有卡",
    group: "rare",
    tone: "gold",
    target: 1,
    sticker: "RARE",
    icon: "star",
  },
  {
    key: "topic_explorer",
    title: "跨界漫游者",
    subtitle: "好奇心不肯只待在一个角落",
    hint: "探索过 4 个不同分类",
    group: "flip",
    tone: "cream",
    target: 4,
    sticker: "ROAMER",
    icon: "grid",
  },
  {
    key: "night_owl",
    title: "深夜探秘者",
    subtitle: "越安静的夜，越容易读进去",
    hint: "在 22:00–05:00 翻开内容",
    group: "rare",
    tone: "coral",
    target: 1,
    sticker: "LATE",
    icon: "moon",
  },
  {
    key: "creator_spark",
    title: "初露锋芒",
    subtitle: "你的作品开始被别人记住",
    hint: "发布 1 篇公开作品并获得回应",
    group: "creator",
    tone: "gold",
    target: 1,
    sticker: "CREATOR",
    icon: "heart",
  },
];

export type AchievementMetrics = {
  totalOpened: number;
  bestStreak: number;
  savedCount: number;
  rareCount: number;
  distinctTags: number;
  nightFlips: number;
  publishedWithEngagement: number;
};

export function evaluateAchievements(m: AchievementMetrics): AchievementView[] {
  const valueMap: Record<string, number> = {
    first_flip: m.totalOpened,
    flip_10: m.totalOpened,
    flip_50: m.totalOpened,
    streak_3: m.bestStreak,
    streak_7: m.bestStreak,
    collector_5: m.savedCount,
    rare_hunter: m.rareCount,
    topic_explorer: m.distinctTags,
    night_owl: m.nightFlips,
    creator_spark: m.publishedWithEngagement,
  };
  return ACHIEVEMENT_CATALOG.map((def) => {
    const raw = Math.max(0, Math.floor(valueMap[def.key] || 0));
    const progress = Math.min(def.target, raw);
    return {
      ...def,
      progress,
      unlocked: raw >= def.target,
      percent: Math.min(100, Math.round((progress / def.target) * 100)),
    };
  });
}

export function bjDateString(date: Date | number | string = new Date()): string {
  const d = date instanceof Date ? date : new Date(date);
  return new Date(d.getTime() + 8 * 3600 * 1000).toISOString().slice(0, 10);
}

export function bjHour(date: Date | number | string): number {
  const d = date instanceof Date ? date : new Date(date);
  return new Date(d.getTime() + 8 * 3600 * 1000).getUTCHours();
}

export function computeStreaks(dateStrings: Iterable<string>, todayStr = bjDateString()): {
  currentStreak: number;
  bestStreak: number;
} {
  const set = new Set([...dateStrings].filter((s) => /^\d{4}-\d{2}-\d{2}$/.test(s)));
  if (!set.size) return { currentStreak: 0, bestStreak: 0 };

  const toDayMs = (s: string) => Date.parse(`${s}T00:00:00Z`);
  const sorted = [...set].sort();

  let bestStreak = 1;
  let run = 1;
  for (let i = 1; i < sorted.length; i += 1) {
    const diffDays = Math.round((toDayMs(sorted[i]) - toDayMs(sorted[i - 1])) / 86400000);
    if (diffDays === 1) {
      run += 1;
      if (run > bestStreak) bestStreak = run;
    } else if (diffDays > 1) {
      run = 1;
    }
  }

  let currentStreak = 0;
  let cursorMs = toDayMs(todayStr);
  const yesterdayStr = new Date(cursorMs - 86400000).toISOString().slice(0, 10);
  if (!set.has(todayStr) && set.has(yesterdayStr)) {
    cursorMs -= 86400000;
  }
  while (set.has(new Date(cursorMs).toISOString().slice(0, 10))) {
    currentStreak += 1;
    cursorMs -= 86400000;
  }

  return { currentStreak, bestStreak };
}

export function computePeakSlot(hours: number[]): { label: string; note: string } {
  if (!hours.length) return { label: "待开启", note: "翻几张卡就知道你的灵感钟点" };
  const buckets = {
    清晨: 0,
    午后: 0,
    傍晚: 0,
    深夜: 0,
  };
  for (const h of hours) {
    if (h >= 5 && h < 12) buckets["清晨"] += 1;
    else if (h >= 12 && h < 18) buckets["午后"] += 1;
    else if (h >= 18 && h < 22) buckets["傍晚"] += 1;
    else buckets["深夜"] += 1;
  }
  const best = (Object.entries(buckets) as Array<[keyof typeof buckets, number]>).sort((a, b) => b[1] - a[1])[0][0];
  const noteMap: Record<typeof best, string> = {
    清晨: "早起的脑子最清醒",
    午后: "午后小歇最爱挑好卡",
    傍晚: "晚风里刚好读两篇",
    深夜: "夜色一暗，灵感就亮了",
  };
  return { label: best, note: noteMap[best] };
}

export function computeRecapComment(input: {
  period: "week" | "month";
  openedCount: number;
  activeDays: number;
  topTag?: string | null;
  peakLabel: string;
  rareTotal: number;
}): string {
  const scope = input.period === "week" ? "这周" : "这个月";
  if (input.openedCount === 0) {
    return `${scope}还没翻开卡片呢，挑一张顺眼的开始你的黑卡记录吧。`;
  }
  const parts: string[] = [];
  parts.push(`${scope}你揭开了 ${input.openedCount} 张卡，点亮 ${input.activeDays} 天`);
  if (input.topTag) parts.push(`最偏爱「${input.topTag}」`);
  if (input.rareTotal > 0) parts.push(`还撞见了 ${input.rareTotal} 张稀有卡`);
  const tail = input.peakLabel === "深夜" ? "，夜深时分你的好奇心最在线。" : `，${input.peakLabel}读得最舒服。`;
  return `${parts.join("，")}${tail}`;
}

export type CreatorMilestone = {
  badge: string;
  caption: string;
  tone: "gold" | "coral" | "jade";
};

export function computeCreatorMilestone(input: {
  publishedCount: number;
  periodViews: number;
  totalViews: number;
  periodFollowers: number;
  totalUrges: number;
}): CreatorMilestone | null {
  if (input.totalViews >= 500) {
    return { badge: "500+ 浏览纪念", caption: "已经有越来越多人停下来看你了", tone: "gold" };
  }
  if (input.totalViews >= 100) {
    return { badge: "破百纪念章", caption: "恭喜！你的内容已被翻开超过 100 次", tone: "gold" };
  }
  if (input.totalUrges >= 5) {
    return { badge: "催更人气王", caption: `已有 ${input.totalUrges} 位读者在等你更新`, tone: "coral" };
  }
  if (input.periodFollowers >= 3) {
    return { badge: "新粉来啦", caption: `最近新吸引了 ${input.periodFollowers} 位同频读者`, tone: "jade" };
  }
  if (input.totalUrges >= 1) {
    return { badge: "有人在等更", caption: "读者已经轻轻敲了敲你的合集", tone: "coral" };
  }
  if (input.publishedCount >= 1 && input.periodViews >= 10) {
    return { badge: "渐入佳境", caption: "作品正在稳稳走进大家的卡堆", tone: "jade" };
  }
  return null;
}

export function formatCreatorSentence(input: {
  days: number;
  publishedCount: number;
  periodViews: number;
  periodLikes: number;
  periodSaves: number;
  periodFollowers: number;
  periodUrges: number;
}): string {
  const windowLabel = input.days === 30 ? "近 30 天" : "近 7 天";
  if (input.publishedCount === 0) {
    return "发布第一篇作品后，这里会用大白话告诉你谁被你打动了。";
  }
  if (input.periodViews === 0 && input.periodLikes === 0 && input.periodSaves === 0 && input.periodUrges === 0) {
    return `${windowLabel}作品还在安静发酵，转发给懂你的朋友会让更多人先看到。`;
  }
  const bits = [`${windowLabel}你的作品被翻开 ${input.periodViews.toLocaleString("zh-CN")} 次`];
  if (input.periodLikes > 0 || input.periodSaves > 0) {
    bits.push(`收获 ${input.periodLikes} 赞、${input.periodSaves} 收藏`);
  }
  if (input.periodFollowers > 0) {
    bits.push(`带动了 ${input.periodFollowers} 个新关注`);
  }
  if (input.periodUrges > 0) {
    bits.push(`收到 ${input.periodUrges} 次催更`);
  }
  return `${bits.join("，")}。`;
}

/** Avoids duplicate prefixes like "LV.2 · LV2 探索徽章". */
export function formatLevelHeadline(level: number, reward: string): string {
  const cleaned = String(reward || "")
    .replace(new RegExp(`^LV\\.?\\s*${level}\\s*`, "i"), "")
    .trim();
  return cleaned ? `LV.${level} · ${cleaned}` : `LV.${level}`;
}

export type HourBucket = {
  label: "清晨" | "午后" | "傍晚" | "深夜";
  range: string;
  count: number;
  percent: number;
};

export function computeHourBuckets(hours: number[]): HourBucket[] {
  const counts = {
    清晨: 0,
    午后: 0,
    傍晚: 0,
    深夜: 0,
  };
  for (const h of hours) {
    if (h >= 5 && h < 12) counts["清晨"] += 1;
    else if (h >= 12 && h < 18) counts["午后"] += 1;
    else if (h >= 18 && h < 22) counts["傍晚"] += 1;
    else counts["深夜"] += 1;
  }
  const total = Math.max(1, hours.length);
  return [
    { label: "清晨", range: "05–12", count: counts["清晨"], percent: Math.round((counts["清晨"] / total) * 100) },
    { label: "午后", range: "12–18", count: counts["午后"], percent: Math.round((counts["午后"] / total) * 100) },
    { label: "傍晚", range: "18–22", count: counts["傍晚"], percent: Math.round((counts["傍晚"] / total) * 100) },
    { label: "深夜", range: "22–05", count: counts["深夜"], percent: Math.round((counts["深夜"] / total) * 100) },
  ];
}

export function computeExplorerPersona(input: {
  totalOpened: number;
  bestStreak: number;
  distinctTags: number;
  rareCount: number;
  peakSlot: string;
}): { title: string; desc: string; tag: string } {
  if (input.totalOpened === 0) {
    return {
      title: "待启程的探索者",
      desc: "翻开第一张卡，你的黑卡性格标签就会亮起来。",
      tag: "NEW",
    };
  }
  if (input.rareCount >= 3) {
    return {
      title: "稀有卡猎手",
      desc: "眼光毒辣，总能从卡堆里捞出发光的高分好内容。",
      tag: "RARE",
    };
  }
  if (input.bestStreak >= 7) {
    return {
      title: "七日连刷狂人",
      desc: "好习惯已经长进日常里，灵感每天准时来敲门。",
      tag: "STREAK",
    };
  }
  if (input.peakSlot === "深夜" && input.totalOpened >= 5) {
    return {
      title: "深夜灵感捕手",
      desc: "越安静的夜晚，越能读进真正有意思的观点。",
      tag: "NIGHT",
    };
  }
  if (input.distinctTags >= 5) {
    return {
      title: "跨界漫游家",
      desc: "不挑食、不设限，哪里的好点子都想去看看。",
      tag: "ROAMER",
    };
  }
  if (input.peakSlot === "清晨") {
    return {
      title: "晨读挑卡手",
      desc: "趁脑子最清醒的时候，先挑一份精神早餐。",
      tag: "DAWN",
    };
  }
  return {
    title: "稳定发现派",
    desc: "不急不躁，按自己的节奏把好内容慢慢收进口袋。",
    tag: "STEADY",
  };
}

export type MilestoneTimelineItem = {
  id: string;
  date: string;
  title: string;
  subtitle: string;
  sticker: string;
  tone: AchievementTone;
  icon: AchievementDef["icon"];
};

export function buildMilestoneTimeline(input: {
  openedDatesAsc: Array<{ date: string; tag: string; isRare: boolean }>;
  bestStreak: number;
  bestStreakEndDate: string | null;
  savedCount: number;
  firstSaveDate: string | null;
  peakDay: { date: string; count: number } | null;
  publishedCount: number;
  firstPublishedDate: string | null;
}): MilestoneTimelineItem[] {
  const events: MilestoneTimelineItem[] = [];
  const rows = input.openedDatesAsc;
  if (rows.length >= 1) {
    events.push({
      id: "flip-1",
      date: rows[0].date,
      title: "翻开第一张黑卡",
      subtitle: `在 #${rows[0].tag} 开启了你的探索档案`,
      sticker: "START",
      tone: "cream",
      icon: "sparkles",
    });
  }
  if (rows.length >= 10) {
    events.push({
      id: "flip-10",
      date: rows[9].date,
      title: "解锁第 10 张卡片",
      subtitle: "好奇心已经开始排起队来找你",
      sticker: "NO.10",
      tone: "gold",
      icon: "layers",
    });
  }
  if (rows.length >= 50) {
    events.push({
      id: "flip-50",
      date: rows[49].date,
      title: "累计翻开 50 张",
      subtitle: "你已经拥有一张扎实的品味地图",
      sticker: "PILOT",
      tone: "coral",
      icon: "compass",
    });
  }
  if (rows.length >= 100) {
    events.push({
      id: "flip-100",
      date: rows[99].date,
      title: "百卡里程碑",
      subtitle: "真正的高级探索者，值得盖一枚金章",
      sticker: "NO.100",
      tone: "gold",
      icon: "trophy",
    });
  }
  const firstRare = rows.find((r) => r.isRare);
  if (firstRare) {
    events.push({
      id: "first-rare",
      date: firstRare.date,
      title: "第一次撞见稀有卡",
      subtitle: `在 #${firstRare.tag} 发现高分精品内容`,
      sticker: "RARE",
      tone: "gold",
      icon: "star",
    });
  }
  if (input.bestStreak >= 3 && input.bestStreakEndDate) {
    events.push({
      id: "best-streak",
      date: input.bestStreakEndDate,
      title: `创下连续 ${input.bestStreak} 天纪录`,
      subtitle: input.bestStreak >= 7 ? "整整一周都没落下，太稳了" : "好节奏已经慢慢养成了",
      sticker: `${input.bestStreak} DAYS`,
      tone: "coral",
      icon: "flame",
    });
  }
  if (input.peakDay && input.peakDay.count >= 4) {
    events.push({
      id: "peak-day",
      date: input.peakDay.date,
      title: `单日翻开 ${input.peakDay.count} 张`,
      subtitle: "迄今为止探索最投入的一天",
      sticker: "PEAK",
      tone: "jade",
      icon: "grid",
    });
  }
  if (input.savedCount >= 1 && input.firstSaveDate) {
    events.push({
      id: "first-save",
      date: input.firstSaveDate,
      title: input.savedCount >= 5 ? `已收藏 ${input.savedCount} 篇灵感` : "收藏第一篇好内容",
      subtitle: "值得反复翻看的东西都妥善收好了",
      sticker: "SAVED",
      tone: "jade",
      icon: "bookmark",
    });
  }
  if (input.publishedCount >= 1 && input.firstPublishedDate) {
    events.push({
      id: "first-publish",
      date: input.firstPublishedDate,
      title: "成为黑卡创作者",
      subtitle: `已公开发布 ${input.publishedCount} 篇内容，开始留下回响`,
      sticker: "CREATOR",
      tone: "gold",
      icon: "heart",
    });
  }
  return events.sort((a, b) => b.date.localeCompare(a.date)).slice(0, 8);
}

export type DailyOracle = {
  date: string;
  dateLabel: string;
  signNumber: string;
  keyword: string;
  quote: string;
  action: string;
  recommendedTag: string;
  suggestedTheme: "prism" | "risograph" | "collage" | "cream" | "emerald" | "amber";
};

const ORACLE_DECK: Array<{
  keyword: string;
  quote: string;
  action: string;
  theme: DailyOracle["suggestedTheme"];
}> = [
  {
    keyword: "破框",
    quote: "今天适合跳出熟门熟路，翻一张平时不会点开的方向。",
    action: "去翻一张陌生的卡",
    theme: "collage",
  },
  {
    keyword: "留白",
    quote: "不用把每分钟都塞满，读完一篇真正喜欢的就够本了。",
    action: "挑一篇收藏慢慢看",
    theme: "risograph",
  },
  {
    keyword: "折射",
    quote: "同一个问题换个角度看，往往会亮起完全不同的光谱。",
    action: "翻卡遇见新视角",
    theme: "prism",
  },
  {
    keyword: "叠印",
    quote: "两个看似无关的灵感撞在一起，最容易长出好主意。",
    action: "试试卡片接龙续写",
    theme: "cream",
  },
  {
    keyword: "夜航",
    quote: "安静的时刻适合收藏长一点、深一点的思考。",
    action: "去发现今日好卡",
    theme: "emerald",
  },
  {
    keyword: "回响",
    quote: "觉得不错就留一句短评或点个赞，创作者真的会看到。",
    action: "给喜欢的合集催更",
    theme: "amber",
  },
  {
    keyword: "好奇",
    quote: "先别急着找答案，今天把好问题收进口袋更重要。",
    action: "开启今天的探索",
    theme: "cream",
  },
  {
    keyword: "显影",
    quote: "灵感像胶片，需要一点时间慢慢显出清晰的轮廓。",
    action: "整理你的灵感收藏",
    theme: "amber",
  },
];

function hashDateSeed(input: string): number {
  let h = 2166136261;
  for (let i = 0; i < input.length; i += 1) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return Math.abs(h >>> 0);
}

export function computeDailyOracle(
  dateStr: string,
  preferredTags: string[],
  fallbackTags: string[],
): DailyOracle {
  const seed = hashDateSeed(`heika-oracle:${dateStr}`);
  const pick = ORACLE_DECK[seed % ORACLE_DECK.length];
  const pool = preferredTags.length ? preferredTags : fallbackTags.length ? fallbackTags : ["AI 知识"];
  const recommendedTag = pool[seed % pool.length];
  const [, month, day] = dateStr.split("-");
  return {
    date: dateStr,
    dateLabel: `${Number(month)} 月 ${Number(day)} 日`,
    signNumber: String((seed % 99) + 1).padStart(2, "0"),
    keyword: pick.keyword,
    quote: pick.quote,
    action: pick.action,
    recommendedTag,
    suggestedTheme: pick.theme,
  };
}

export function bjWeekStart(dateStr = bjDateString()): string {
  const ms = Date.parse(`${dateStr}T00:00:00Z`);
  const day = new Date(ms).getUTCDay(); // 0=Sun..6=Sat
  const offset = day === 0 ? 6 : day - 1;
  return new Date(ms - offset * 86400 * 1000).toISOString().slice(0, 10);
}

export type WeeklyChallengeItem = {
  key: string;
  title: string;
  hint: string;
  progress: number;
  target: number;
  completed: boolean;
  percent: number;
  sticker: string;
};

export function computeWeeklyChallenges(input: {
  weekFlips: number;
  weekDistinctTags: number;
  weekInteractions: number;
}): { items: WeeklyChallengeItem[]; doneCount: number; totalCount: number } {
  const raw = [
    {
      key: "week_flips",
      title: "本周翻满 7 张",
      hint: "保持轻量节奏，每天一张就稳",
      val: input.weekFlips,
      target: 7,
      sticker: "7 CARDS",
    },
    {
      key: "week_tags",
      title: "探索 2 个不同方向",
      hint: "顺手点开一个平时少看的分类",
      val: input.weekDistinctTags,
      target: 2,
      sticker: "MIX",
    },
    {
      key: "week_interact",
      title: "留下 1 次轻互动",
      hint: "收藏、催更或参与一次卡片接龙",
      val: input.weekInteractions,
      target: 1,
      sticker: "ECHO",
    },
  ];
  const items = raw.map((r) => {
    const progress = Math.min(r.target, Math.max(0, Math.floor(r.val)));
    return {
      key: r.key,
      title: r.title,
      hint: r.hint,
      progress,
      target: r.target,
      completed: progress >= r.target,
      percent: Math.min(100, Math.round((progress / r.target) * 100)),
      sticker: r.sticker,
    };
  });
  return {
    items,
    doneCount: items.filter((i) => i.completed).length,
    totalCount: items.length,
  };
}
