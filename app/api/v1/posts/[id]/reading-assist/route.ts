import { NextRequest } from "next/server";
import { context, respond, uuid } from "@/lib/server/api";

export const dynamic = "force-dynamic";

type Row = {
  id: string;
  title: string;
  content_type: string;
  tag_id: number;
  author_id: string | null;
  series_id: string | null;
  word_count: number | null;
  profiles?: { nickname: string }[] | null;
  interest_tags?: { name: string }[] | null;
  series?: { title: string }[] | null;
};

const one = <T>(value: T | T[] | null | undefined): T | null =>
  Array.isArray(value) ? (value[0] || null) : (value || null);

export async function GET(
  _req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  return respond(async () => {
    const { id } = await params;
    const { db } = await context(_req, false);
    const postId = uuid(id, "作品编号");

    // Fetch post metadata
    const { data: post } = await db
      .from("posts")
      .select(
        "id,title,content_type,tag_id,author_id,series_id,word_count,profiles!posts_author_id_fkey(nickname),interest_tags!posts_tag_id_fkey(name),series!posts_series_id_fkey(title)"
      )
      .eq("id", postId)
      .eq("status", "published")
      .maybeSingle();

    if (!post) return { terms: [], insights: [] };

    const row = post as unknown as Row;
    const tagName = one(row.interest_tags)?.name || "";
    const authorName = one(row.profiles)?.nickname || "";
    const seriesTitle = one(row.series)?.title || "";
    const wordCount = row.word_count ?? null;

    // Estimated reading time (200 chars/min for Chinese)
    const readingTimeMinutes = wordCount
      ? Math.max(1, Math.ceil(wordCount / 200))
      : null;

    // Build terminology from tag context
    const terms: { term: string; explanation: string }[] = [];
    if (tagName) {
      terms.push({
        term: tagName,
        explanation: `本文属于「${tagName}」主题分类下的内容。`,
      });
    }
    if (seriesTitle) {
      terms.push({
        term: seriesTitle,
        explanation: `本文是系列「${seriesTitle}」中的一篇。建议按顺序阅读以获得最佳体验。`,
      });
    }
    if (row.content_type === "editorial") {
      terms.push({
        term: "编辑精选",
        explanation: "本文由黑卡编辑团队精选推荐，内容经过审核。",
      });
    }

    // Fetch related insights: same-tag posts by other authors
    let insights: {
      id: string;
      title: string;
      snippet: string;
      post_client_id?: number;
    }[] = [];

    if (tagName || authorName) {
      if (tagName) {
        const { data: tagPosts } = await db
          .from("posts")
          .select("id,client_id,title,excerpt")
          .eq("status", "published")
          .neq("id", postId)
          .eq("tag_id", row.tag_id)
          .order("hot_score", { ascending: false })
          .limit(3);
        if (tagPosts) {
          insights = tagPosts.map((p: Record<string, unknown>) => ({
            id: String(p.id),
            title: String(p.title ?? ""),
            snippet:
              typeof p.excerpt === "string"
                ? p.excerpt.slice(0, 80) + (p.excerpt.length > 80 ? "…" : "")
                : "",
            post_client_id: Number(p.client_id),
          }));
        }
      }

      if (insights.length < 3 && authorName) {
        const { data: authorPosts } = await db
          .from("posts")
          .select("id,client_id,title,excerpt")
          .eq("status", "published")
          .neq("id", postId)
          .eq("author_id", row.author_id)
          .order("created_at", { ascending: false })
          .limit(2);
        if (authorPosts) {
          const existingIds = new Set(insights.map((i) => i.id));
          const more = authorPosts
            .filter((p: Record<string, unknown>) => !existingIds.has(String(p.id)))
            .map((p: Record<string, unknown>) => ({
              id: String(p.id),
              title: String(p.title ?? ""),
              snippet:
                typeof p.excerpt === "string"
                  ? p.excerpt.slice(0, 80) +
                    (p.excerpt.length > 80 ? "…" : "")
                  : "",
              post_client_id: Number(p.client_id),
            }));
          insights = insights.concat(more).slice(0, 4);
        }
      }
    }

    return {
      terms,
      insights,
      reading_time_minutes: readingTimeMinutes,
      word_count: wordCount,
    };
  });
}
