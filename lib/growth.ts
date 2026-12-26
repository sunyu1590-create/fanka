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
