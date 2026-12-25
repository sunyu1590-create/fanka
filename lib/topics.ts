export const topicDescriptions: Record<string, string> = {
  生活: "从日常经验、空间与习惯中，发现值得留下的细节。",
  摄影: "用影像记录光线、人物与城市里的不同视角。",
  设计: "关注形式、材料与体验背后的设计思考。",
  科技: "了解正在发生的技术变化，以及它如何进入生活。",
  游戏: "记录游戏体验、设计机制与玩家之间的协作。",
  情感: "分享关系、沟通与个人感受中的真实观察。",
  知识: "把有用、有趣的知识整理成容易理解的内容。",
  艺术: "从作品、展览与创作过程里展开更多观看方式。",
};

export type TopicIconKey =
  | "brand"
  | "life"
  | "camera"
  | "design"
  | "tech"
  | "game"
  | "emotion"
  | "knowledge"
  | "art"
  | "ai"
  | "music"
  | "film"
  | "book"
  | "travel"
  | "food"
  | "code";

const TOPIC_ICON_MAP: Record<string, TopicIconKey> = {
  生活: "life",
  日常: "life",
  摄影: "camera",
  影像: "camera",
  设计: "design",
  ui: "design",
  科技: "tech",
  数码: "tech",
  硬件: "tech",
  游戏: "game",
  情感: "emotion",
  关系: "emotion",
  知识: "knowledge",
  学习: "knowledge",
  科普: "knowledge",
  艺术: "art",
  展览: "art",
  ai: "ai",
  人工智能: "ai",
  大模型: "ai",
  agent: "ai",
  编程: "code",
  开发: "code",
  开源: "code",
  代码: "code",
  音乐: "music",
  电影: "film",
  影视: "film",
  阅读: "book",
  读书: "book",
  书单: "book",
  旅行: "travel",
  出行: "travel",
  美食: "food",
  咖啡: "food",
};

export function getTopicIconKey(name: string | null | undefined): TopicIconKey {
  const normalized = (name || "").trim().replace(/^#+/, "").toLocaleLowerCase("zh-CN");
  if (!normalized) return "brand";
  if (TOPIC_ICON_MAP[normalized]) return TOPIC_ICON_MAP[normalized];
  if (normalized.includes("ai") || normalized.includes("提示词") || normalized.includes("智能体")) return "ai";
  if (normalized.includes("摄") || normalized.includes("拍") || normalized.includes("镜头")) return "camera";
  if (normalized.includes("设") || normalized.includes("排版") || normalized.includes("图标")) return "design";
  if (normalized.includes("码") || normalized.includes("前端") || normalized.includes("rust") || normalized.includes("安卓")) return "code";
  return "brand";
}

export const TOPICS_HUB_HREF = "/topics";

export function topicHref(name: string) {
  const clean = name.trim().replace(/^#+/, "");
  return `/topic/${encodeURIComponent(clean)}`;
}

export function normalizeTopicParam(raw: string) {
  const spaced = (raw || "").replace(/\+/g, " ");
  try {
    return decodeURIComponent(spaced).trim().replace(/^#+/, "").replace(/\s+/g, " ").slice(0, 64);
  } catch {
    return spaced.trim().replace(/^#+/, "").replace(/\s+/g, " ").slice(0, 64);
  }
}

export function formatTopicCount(value: number) {
  if (!Number.isFinite(value) || value <= 0) return "0";
  if (value >= 10000) return `${(value / 10000).toFixed(value >= 100000 ? 0 : 1)}w`;
  if (value >= 1000) return `${(value / 1000).toFixed(1)}k`;
  return String(Math.floor(value));
}

export type TopicSort = "latest" | "hot" | "featured";
export type TopicListSort = "default" | "hot" | "followers" | "latest";
export type TopicChannelFilter = "all" | "community" | "ai";

export const TOPIC_COVER_PRESETS = [
  { id: "obsidian", label: "曜黑冷银", accent: "#8E96A4", gradient: "linear-gradient(135deg, #16181D 0%, #262A34 55%, #111216 100%)" },
  { id: "glacier", label: "冰川冷蓝", accent: "#4A7FB5", gradient: "linear-gradient(135deg, #101926 0%, #1B3350 55%, #0D1118 100%)" },
  { id: "slate-teal", label: "深海青灰", accent: "#3F8E8B", gradient: "linear-gradient(135deg, #0E1A1B 0%, #193A3A 55%, #0D1113 100%)" },
  { id: "mist-violet", label: "暮烟紫灰", accent: "#7E6BA8", gradient: "linear-gradient(135deg, #171422 0%, #2F2647 55%, #100F16 100%)" },
  { id: "graphite", label: "石墨雾白", accent: "#9CA3AF", gradient: "linear-gradient(135deg, #1C1E23 0%, #343841 55%, #141519 100%)" },
] as const;

export function getTopicAmbientAccent(iconKey: TopicIconKey | string | undefined, customAccent?: string | null): string {
  if (customAccent && /^#[0-9a-f]{6}$/i.test(customAccent.trim())) return customAccent.trim();
  switch (iconKey) {
    case "camera": return "#6F88A8";
    case "design": return "#8A7CA8";
    case "tech":
    case "code": return "#4A7FB5";
    case "ai": return "#5E7CE2";
    case "life":
    case "travel": return "#3F8E8B";
    case "art":
    case "music": return "#9A6B8A";
    case "game": return "#5B80B8";
    case "emotion": return "#A86C7E";
    case "knowledge":
    case "book": return "#6B8B7E";
    case "film": return "#7A7E99";
    case "food": return "#9A7D65";
    default: return "#8E96A4";
  }
}

export type TopicSummary = {
  id: number;
  name: string;
  description: string;
  postCount: number;
  participantCount: number;
  followerCount?: number;
  following?: boolean;
  isCustom?: boolean;
  channel?: string;
  iconKey?: TopicIconKey;
  coverUrl?: string | null;
  coverAccent?: string | null;
  coverTemplateId?: string | null;
};

export type TopicEventSummary = {
  id: string;
  title: string;
  description: string;
  startsAt: string;
  endsAt: string;
  postCount: number;
  participantCount: number;
  joined: boolean;
};

export type TopicCreatorSummary = {
  id: string;
  nickname: string;
  avatar: string | null;
  postCount: number;
};

export type RelatedTopicSummary = {
  id: number;
  name: string;
  postCount: number;
  iconKey: TopicIconKey;
};

export type TopicDetailPost = {
  id: number;
  cloudId: string;
  title: string;
  body: string;
  cover?: string;
  image?: string;
  imageRetina?: string;
  thumbnailImages?: string[];
  video?: string;
  tag: string;
  topics: string[];
  channel: string;
  contentType: string;
  author: string;
  authorId: string | null;
  authorAvatar?: string | null;
  date: string;
  createdAt?: string;
  viewCount?: number;
  likeCount?: number;
  featuredAt?: string | null;
  seriesId?: string | null;
  seriesTitle?: string | null;
};

export type TopicDetailPayload = {
  topic: Required<Pick<TopicSummary, "id" | "name" | "description" | "postCount" | "participantCount" | "followerCount" | "following" | "isCustom" | "iconKey">> & {
    coverUrl?: string | null;
    coverAccent?: string | null;
    coverTemplateId?: string | null;
    canEditCover?: boolean;
  };
  items: TopicDetailPost[];
  total: number;
  page: number;
  limit: number;
  sort: TopicSort;
  channel: TopicChannelFilter;
  activeEvents: TopicEventSummary[];
  topCreators: TopicCreatorSummary[];
  relatedTopics: RelatedTopicSummary[];
};
