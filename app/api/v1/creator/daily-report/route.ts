import { NextRequest, NextResponse } from "next/server";
import { ApiError, context, respond, uuid } from "@/lib/server/api";
import { adminClient } from "@/lib/server/admin-client";
import { verifyHeaderSecret } from "@/lib/server/internal-auth";
import { getShanghaiYesterdayKey, maybeDeliverCreatorDailyReport } from "@/lib/server/creator-notifications";

export const dynamic = "force-dynamic";
export const revalidate = 0;

export async function GET(req: NextRequest) {
  return respond(async () => {
    const { user } = await context(req, true);
    const admin = adminClient();
    const result = await maybeDeliverCreatorDailyReport({
      admin,
      creatorId: user!.id,
      includeMeta: true,
    });
    return result;
  });
}

/**
 * Batch delivery for active creators.
 * Protected by x-cron-secret (CRON_SECRET / HEIKA_CRON_SECRET) or authenticated admin role.
 */
export async function POST(req: NextRequest) {
  const cronHeaderPresent = Boolean(req.headers.get("x-cron-secret"));
  const bearerPresent = Boolean(req.headers.get("authorization"));

  if (cronHeaderPresent) {
    const auth = verifyHeaderSecret(req, "x-cron-secret", ["CRON_SECRET", "HEIKA_CRON_SECRET"]);
    if (!auth.configured) {
      return NextResponse.json({ error: "cron secret not configured" }, { status: 503 });
    }
    if (!auth.valid) {
      return NextResponse.json({ error: "forbidden" }, { status: 403 });
    }
  } else if (bearerPresent) {
    try {
      const { user } = await context(req, true);
      const admin = adminClient();
      const { data: profile } = await admin
        .from("profiles")
        .select("role")
        .eq("id", user!.id)
        .maybeSingle();
      if (profile?.role !== "admin") {
        return NextResponse.json({ error: "forbidden" }, { status: 403 });
      }
    } catch (error) {
      if (error instanceof ApiError) {
        return NextResponse.json({ error: error.message }, { status: error.status });
      }
      return NextResponse.json({ error: "unauthorized" }, { status: 401 });
    }
  } else {
    const auth = verifyHeaderSecret(req, "x-cron-secret", ["CRON_SECRET", "HEIKA_CRON_SECRET"]);
    return NextResponse.json(
      { error: auth.configured ? "forbidden" : "cron secret not configured" },
      { status: auth.configured ? 403 : 503 },
    );
  }

  return respond(async () => {
    const admin = adminClient();
    let body: Record<string, unknown> = {};
    try {
      const text = await req.text();
      if (text.trim()) body = JSON.parse(text) as Record<string, unknown>;
    } catch {
      throw new ApiError(400, "请求内容不是有效 JSON");
    }

    const force = body.force === true;
    const limit = Math.max(1, Math.min(500, Math.floor(Number(body.limit) || 200)));
    const dateKey = getShanghaiYesterdayKey();

    let creatorIds: string[] = [];
    if (typeof body.creatorId === "string" && body.creatorId.trim()) {
      creatorIds = [uuid(body.creatorId.trim(), "创作者")];
    } else {
      const [statsCreatorsRes, postCreatorsRes] = await Promise.all([
        admin
          .from("creator_daily_stats")
          .select("creator_id")
          .eq("stat_date", dateKey)
          .limit(limit),
        admin
          .from("posts")
          .select("author_id")
          .eq("status", "published")
          .not("author_id", "is", null)
          .order("created_at", { ascending: false })
          .limit(Math.max(limit * 4, 1000)),
      ]);

      const uniqueIds = new Set<string>();
      if (!statsCreatorsRes.error && statsCreatorsRes.data) {
        for (const row of statsCreatorsRes.data) {
          if (row.creator_id) uniqueIds.add(String(row.creator_id));
        }
      }
      if (!postCreatorsRes.error && postCreatorsRes.data) {
        for (const row of postCreatorsRes.data) {
          if (row.author_id) uniqueIds.add(String(row.author_id));
          if (uniqueIds.size >= limit) break;
        }
      }
      creatorIds = [...uniqueIds].slice(0, limit);
    }

    let delivered = 0;
    let skipped = 0;
    const reasons: Record<string, number> = {};
    const CHUNK_SIZE = 10;

    for (let i = 0; i < creatorIds.length; i += CHUNK_SIZE) {
      const chunk = creatorIds.slice(i, i + CHUNK_SIZE);
      const results = await Promise.all(
        chunk.map((creatorId) => maybeDeliverCreatorDailyReport({ admin, creatorId, force })),
      );
      for (const r of results) {
        if (r.delivered) {
          delivered += 1;
        } else {
          skipped += 1;
          const key = r.reason || "unknown";
          reasons[key] = (reasons[key] || 0) + 1;
        }
      }
    }

    return {
      dateKey,
      scanned: creatorIds.length,
      delivered,
      skipped,
      reasons,
    };
  });
}
