import { NextRequest } from "next/server";
import { ApiError, context, dbError, jsonBody, respond } from "@/lib/server/api";
import { adminClient } from "@/lib/server/admin-client";

export const dynamic = "force-dynamic";
export const revalidate = 0;

const ALLOWED_SOURCES = new Set([
  "home",
  "discover",
  "video_feed",
  "search",
  "profile",
  "detail",
  "topic",
  "series",
  "share",
  "other",
]);

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function clampInt(raw: unknown, min: number, max: number): number | null {
  if (raw === undefined || raw === null || raw === "") return null;
  const n = Number(raw);
  if (!Number.isFinite(n)) return null;
  return Math.max(min, Math.min(max, Math.round(n)));
}

function normalizeSource(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const s = raw.trim().toLowerCase();
  return ALLOWED_SOURCES.has(s) ? s : null;
}

export async function POST(req: NextRequest) {
  return respond(async () => {
    const { user } = await context(req, true);
    const body = await jsonBody(req);
    const rawPostId = body.postId;

    let resolvedPostId: string | null = null;
    const admin = adminClient();

    if (typeof rawPostId === "string" && UUID_RE.test(rawPostId.trim())) {
      const { data, error } = await admin
        .from("posts")
        .select("id")
        .eq("id", rawPostId.trim())
        .eq("status", "published")
        .maybeSingle();
      dbError(error);
      resolvedPostId = data?.id ? String(data.id) : null;
    } else {
      const numId = Number(rawPostId);
      if (!Number.isSafeInteger(numId) || numId <= 0) {
        throw new ApiError(400, "postId 无效");
      }
      const { data, error } = await admin
        .from("posts")
        .select("id")
        .eq("client_id", numId)
        .eq("status", "published")
        .maybeSingle();
      dbError(error);
      resolvedPostId = data?.id ? String(data.id) : null;
    }

    if (!resolvedPostId) {
      throw new ApiError(404, "未找到对应的已发布内容");
    }

    const source = normalizeSource(body.source);
    const imageDepth = clampInt(body.imageDepth, 0, 200);
    const watchSeconds = clampInt(body.watchSeconds, 0, 86400);
    const videoDuration = clampInt(body.videoDuration, 0, 86400);
    const completed = body.completed === true;

    const nowIso = new Date().toISOString();

    const existingRes = await admin
      .from("user_interactions")
      .select("source,image_depth,watch_seconds,video_duration,opened_at,completed_at")
      .eq("user_id", user!.id)
      .eq("post_id", resolvedPostId)
      .maybeSingle();

    // If migration columns are not present yet, fall back gracefully without crashing.
    if (existingRes.error) {
      if (completed) {
        await admin
          .from("user_interactions")
          .upsert(
            {
              user_id: user!.id,
              post_id: resolvedPostId,
              opened_at: nowIso,
              completed_at: nowIso,
            },
            { onConflict: "user_id,post_id" },
          );
      }
      return { ok: true };
    }

    const existing = existingRes.data as {
      source: string | null;
      image_depth: number | null;
      watch_seconds: number | null;
      video_duration: number | null;
      opened_at: string | null;
      completed_at: string | null;
    } | null;

    const nextSource = source ?? existing?.source ?? null;
    const nextImageDepth =
      imageDepth === null
        ? (existing?.image_depth ?? null)
        : Math.max(existing?.image_depth ?? 0, imageDepth);
    const nextWatchSeconds =
      watchSeconds === null
        ? (existing?.watch_seconds ?? null)
        : Math.max(existing?.watch_seconds ?? 0, watchSeconds);
    const nextVideoDuration =
      videoDuration === null
        ? (existing?.video_duration ?? null)
        : Math.max(existing?.video_duration ?? 0, videoDuration);
    const nextOpenedAt = existing?.opened_at || nowIso;
    const nextCompletedAt = completed ? (existing?.completed_at || nowIso) : (existing?.completed_at ?? null);

    const payload: Record<string, unknown> = {
      user_id: user!.id,
      post_id: resolvedPostId,
      opened_at: nextOpenedAt,
      source: nextSource,
      image_depth: nextImageDepth,
      watch_seconds: nextWatchSeconds,
      video_duration: nextVideoDuration,
      completed_at: nextCompletedAt,
    };

    const { error: upsertErr } = await admin
      .from("user_interactions")
      .upsert(payload, { onConflict: "user_id,post_id" });
    if (upsertErr) {
      // Do not surface hard errors on telemetry writes if a constraint/column is unavailable.
      console.error("[telemetry upsert]", upsertErr.message);
      return { ok: true };
    }

    return { ok: true };
  });
}
