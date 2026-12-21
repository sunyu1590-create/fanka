import { NextRequest } from "next/server";
import { context, jsonBody, respond } from "@/lib/server/api";
import { tags as OFFICIAL_TAGS } from "@/lib/content";

export const dynamic = "force-dynamic";

const KEYWORD_RULES: ReadonlyArray<{ category: string; keywords: string[]; topics: string[] }> = [
  { category: "科技", keywords: ["ai", "gpt", "llm", "agent", "代码", "开发", "编程", "软件", "应用", "app", "windows", "android", "ios", "github", "开源", "工具", "模型", "芯片", "数码", "教程", "效率", "插件", "网页", "rust", "kotlin", "next"], topics: ["效率工具", "开源", "AI"] },
  { category: "设计", keywords: ["ui", "ux", "海报", "字体", "排版", "图标", "配色", "玻璃", "动效", "figma", "审美", "平面", "设计", "视觉", "插画", "极简"], topics: ["设计", "动效"] },
  { category: "摄影", keywords: ["摄影", "拍照", "镜头", "相机", "胶片", "光影", "调色", "风景", "人像", "构图", "航拍", "vlog", "剪辑"], topics: ["摄影", "视觉"] },
  { category: "生活", keywords: ["日常", "生活", "开箱", "好物", "旅行", "美食", "咖啡", "读书", "笔记", "桌面", "改造", "极简", "整理", "周末", "随手拍"], topics: ["日常", "好物"] },
  { category: "游戏", keywords: ["游戏", "steam", "switch", "ps5", "攻略", "通关", "像素", "独立游戏", "mod", "实况"], topics: ["游戏"] },
  { category: "音乐", keywords: ["音乐", "歌单", "编曲", "吉他", "钢琴", "耳机", "hi-fi", "live", "翻唱", "配乐"], topics: ["音乐"] },
  { category: "影视", keywords: ["电影", "剧集", "动画", "短片", "纪录片", "影评", "片单", "预告"], topics: ["影视"] },
];

export async function POST(req: NextRequest) {
  return respond(async () => {
    await context(req);
    const body = await jsonBody(req);
    const title = typeof body.title === "string" ? body.title.trim() : "";
    const text = typeof body.body === "string" ? body.body.trim() : "";
    const fileName = typeof body.fileName === "string" ? body.fileName.replace(/\.[^.]+$/, "").replace(/[_-]+/g, " ").trim() : "";
    const combined = `${title} ${text} ${fileName}`.trim().toLowerCase();

    if (combined.length < 2) {
      return { category: null, topics: [] as string[], confidence: 0, source: "none" as const };
    }

    const available = Array.isArray(body.availableCategories) && body.availableCategories.length > 0
      ? body.availableCategories.map((x: unknown) => String(x))
      : [...OFFICIAL_TAGS];

    let best: { category: string; score: number; topics: string[] } | null = null;
    for (const rule of KEYWORD_RULES) {
      if (!available.includes(rule.category)) continue;
      let score = 0;
      for (const kw of rule.keywords) {
        if (combined.includes(kw)) {
          score += title.toLowerCase().includes(kw) ? 2 : 1;
        }
      }
      if (score > 0 && (!best || score > best.score)) {
        best = { category: rule.category, score, topics: rule.topics };
      }
    }

    if (!best) {
      return { category: null, topics: [] as string[], confidence: 0, source: "none" as const };
    }

    const confidence = Math.min(0.96, 0.52 + best.score * 0.14);
    return {
      category: best.category,
      topics: best.topics.slice(0, 3),
      confidence: Number(confidence.toFixed(2)),
      source: "ai" as const,
    };
  });
}
