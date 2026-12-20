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
  try {
    return decodeURIComponent(raw || "").trim().replace(/^#+/, "").slice(0, 64);
  } catch {
    return (raw || "").trim().replace(/^#+/, "").slice(0, 64);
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
  topic: Required<Pick<TopicSummary, "id" | "name" | "description" | "postCount" | "participantCount" | "followerCount" | "following" | "isCustom" | "iconKey">>;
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
