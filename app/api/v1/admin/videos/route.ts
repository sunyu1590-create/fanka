import { NextRequest } from "next/server";
import { ApiError, dbError, jsonBody, respond, textField, uuid } from "@/lib/server/api";
import { requirePermission } from "@/lib/server/require-permission";
import { adminClient } from "@/lib/server/admin-client";
import { recordModerationAudit } from "@/lib/server/moderation-audit";
import { dispatchUserInboxNotice } from "@/lib/server/inbox-notices";
import { isVideoMediaPath, mediaBucketForPath } from "@/lib/media-path";

export const dynamic = "force-dynamic";

const UUID_RE = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i;

function parseTargetInput(raw: string): { kind: "post_client_id" | "uuid" | "user_uuid" | "unknown"; value: string } {
  const s = raw.trim();
  if (!s) return { kind: "unknown", value: "" };

  // 站内用户链接 /u/<uuid>
  const userMatch = s.match(/\/u\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})/i);
  if (userMatch) return { kind: "user_uuid", value: userMatch[1] };

  // 站内作品/视频链接 /p/<id_or_clientId> 或 ?post=<id> 或 ?v=<id>
  const postUuidMatch = s.match(/(?:\/p\/|[?&](?:post|postId|v|id)=)([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})/i);
  if (postUuidMatch) return { kind: "uuid", value: postUuidMatch[1] };

  const postClientMatch = s.match(/(?:\/p\/|[?&](?:post|postId|v)=)(\d{1,12})(?:[/?#&]|$)/i);
  if (postClientMatch) return { kind: "post_client_id", value: postClientMatch[1] };

  // 纯数字 client_id
  if (/^\d{1,12}$/.test(s)) return { kind: "post_client_id", value: s };

  // 任意位置提取 UUID
  const anyUuid = s.match(UUID_RE);
  if (anyUuid) return { kind: "uuid", value: anyUuid[0] };

  return { kind: "unknown", value: s };
}

function publicMediaUrl(storagePath: string | null | undefined): string | null {
  if (!storagePath) return null;
  if (/^https?:\/\//i.test(storagePath)) return storagePath;
  return `/api/v1/media?path=${encodeURIComponent(storagePath)}`;
}

export async function GET(req: NextRequest) {
  return respond(async () => {
    await requirePermission(req, "content.read");
    const admin = adminClient();
    const params = req.nextUrl.searchParams;
    const status = params.get("status") || "all";
    if (!["all", "published", "hidden", "pending_review"].includes(status)) {
      throw new ApiError(400, "视频状态筛选无效");
    }
    const q = (params.get("q") || "").trim().replace(/[%_,]/g, "").slice(0, 80);
    const authorQ = (params.get("author") || "").trim().replace(/[%_,]/g, "").slice(0, 80);
    const page = Math.max(1, Math.min(500, Number(params.get("page")) || 1));
    const limit = Math.max(1, Math.min(50, Number(params.get("limit")) || 24));

    // 1. 拉取所有视频媒体记录（post_media 表无 media_type/created_at 列，按路径后缀与 hls_manifest_path 识别）
    const { data: mediaRows, error: mediaErr } = await admin
      .from("post_media")
      .select("id,post_id,storage_path,thumbnail_path,hls_manifest_path,sort_order")
      .or("storage_path.ilike.%.mp4,storage_path.ilike.%.webm,storage_path.ilike.%.mov,storage_path.ilike.%.m4v,storage_path.ilike.%.mkv,storage_path.ilike.%.m3u8,hls_manifest_path.not.is.null")
      .order("sort_order", { ascending: true })
      .limit(1200);
    dbError(mediaErr);

    const videoByPost = new Map<string, { storage_path: string; thumbnail_path: string | null }>();
    for (const m of mediaRows || []) {
      const pid = String(m.post_id || "");
      const sp = String(m.storage_path || "");
      const hasHls = Boolean(m.hls_manifest_path);
      if (!pid || (!isVideoMediaPath(sp) && !hasHls)) continue;
      if (!videoByPost.has(pid)) {
        videoByPost.set(pid, {
          storage_path: sp,
          thumbnail_path: m.thumbnail_path ? String(m.thumbnail_path) : null,
        });
      }
    }

    const allVideoPostIds = [...videoByPost.keys()];
    if (!allVideoPostIds.length) {
      return { items: [], total: 0, page, limit, stats: { total: 0, published: 0, hidden: 0, pending: 0 } };
    }

    // 2. 可选按作者筛选
    let authorIdFilter: string[] | null = null;
    if (authorQ) {
      if (UUID_RE.test(authorQ)) {
        authorIdFilter = [authorQ.match(UUID_RE)![0]];
      } else {
        const { data: matchedProfiles, error: profErr } = await admin
          .from("profiles")
          .select("id")
          .ilike("nickname", `%${authorQ}%`)
          .limit(50);
        dbError(profErr);
        authorIdFilter = (matchedProfiles || []).map((p) => String(p.id));
        if (!authorIdFilter.length) {
          return { items: [], total: 0, page, limit, stats: { total: 0, published: 0, hidden: 0, pending: 0 } };
        }
      }
    }

    // 3. 分块查询视频对应的 posts
    const postRows: Array<Record<string, unknown>> = [];
    for (let i = 0; i < allVideoPostIds.length; i += 100) {
      const chunk = allVideoPostIds.slice(i, i + 100);
      let pq = admin
        .from("posts")
        .select("id,client_id,title,body_excerpt,channel,status,author_id,created_at,updated_at,view_count,image_url")
        .in("id", chunk);
      if (authorIdFilter) pq = pq.in("author_id", authorIdFilter);
      const { data, error } = await pq;
      dbError(error);
      if (data?.length) postRows.push(...(data as Array<Record<string, unknown>>));
    }

    const stats = {
      total: postRows.length,
      published: postRows.filter((r) => r.status === "published").length,
      hidden: postRows.filter((r) => r.status === "hidden").length,
      pending: postRows.filter((r) => r.status === "pending_review").length,
    };

    let filtered = postRows;
    if (status !== "all") filtered = filtered.filter((r) => r.status === status);
    if (q) {
      const ql = q.toLowerCase();
      filtered = filtered.filter(
        (r) =>
          String(r.title || "").toLowerCase().includes(ql) ||
          String(r.body_excerpt || "").toLowerCase().includes(ql) ||
          String(r.client_id || "").includes(ql) ||
          String(r.id || "").toLowerCase().includes(ql),
      );
    }

    filtered.sort((a, b) => Date.parse(String(b.created_at || 0)) - Date.parse(String(a.created_at || 0)));
    const total = filtered.length;
    const paged = filtered.slice((page - 1) * limit, page * limit);

    const authorIds = [...new Set(paged.map((r) => String(r.author_id || "")).filter(Boolean))];
    const { data: profiles } = authorIds.length
      ? await admin.from("profiles").select("id,nickname,avatar_url,role").in("id", authorIds)
      : { data: [] };
    const profileMap = new Map((profiles || []).map((p) => [String(p.id), p]));

    const items = paged.map((r) => {
      const id = String(r.id);
      const authorId = String(r.author_id || "");
      const media = videoByPost.get(id);
      const prof = profileMap.get(authorId);
      return {
        id,
        client_id: r.client_id ? Number(r.client_id) : null,
        title: String(r.title || "未命名视频"),
        summary: String(r.body_excerpt || ""),
        channel: String(r.channel || ""),
        status: String(r.status || "published"),
        author_id: authorId,
        author_nickname: String(prof?.nickname || "探索者"),
        author_role: String(prof?.role || "member"),
        video_path: media?.storage_path || null,
        video_url: publicMediaUrl(media?.storage_path),
        cover_url: r.image_url ? String(r.image_url) : publicMediaUrl(media?.thumbnail_path),
        likes_count: 0,
        comments_count: 0,
        views_count: Number(r.view_count || 0),
        created_at: String(r.created_at || ""),
        link: `/p/${r.client_id ?? id}`,
      };
    });

    return { items, total, page, limit, stats };
  });
}

export async function POST(req: NextRequest) {
  return respond(async () => {
    const { user } = await requirePermission(req, "content.manage");
    const admin = adminClient();
    const body = await jsonBody(req);
    const action = String(body.action || "");

    if (action === "resolve_link") {
      const raw = textField(body.input, "链接或 ID", 1, 500);
      const parsed = parseTargetInput(raw);
      if (parsed.kind === "unknown") {
        throw new ApiError(400, "无法识别该链接或 ID，请粘贴黑卡作品/视频链接（如 /p/12345）、作品 UUID 或用户主页链接");
      }

      // 1) 优先查用户（如果明确是 /u/<uuid>）
      if (parsed.kind === "user_uuid") {
        const { data: prof } = await admin.from("profiles").select("id,nickname,role,created_at").eq("id", parsed.value).maybeSingle();
        if (!prof) throw new ApiError(404, "未找到该用户");
        const { count: postCount } = await admin.from("posts").select("id", { count: "exact", head: true }).eq("author_id", prof.id);
        return {
          resolvedType: "user",
          user: { id: prof.id, nickname: prof.nickname || "探索者", role: prof.role, postCount: postCount || 0 },
        };
      }

      // 2) 查作品/视频
      const postQuery = parsed.kind === "post_client_id"
        ? admin.from("posts").select("id,client_id,title,body_excerpt,channel,status,author_id,created_at,image_url").eq("client_id", Number(parsed.value)).maybeSingle()
        : admin.from("posts").select("id,client_id,title,body_excerpt,channel,status,author_id,created_at,image_url").eq("id", parsed.value).maybeSingle();
      const { data: post } = await postQuery;

      if (post) {
        const [{ data: media }, { data: prof }, { count: authorPostCount }] = await Promise.all([
          admin.from("post_media").select("id,storage_path,thumbnail_path,hls_manifest_path").eq("post_id", post.id),
          admin.from("profiles").select("id,nickname,role").eq("id", post.author_id).maybeSingle(),
          admin.from("posts").select("id", { count: "exact", head: true }).eq("author_id", post.author_id),
        ]);
        const videoRow = (media || []).find((m) => Boolean(m.hls_manifest_path) || isVideoMediaPath(String(m.storage_path || "")));
        return {
          resolvedType: "post",
          post: {
            id: post.id,
            client_id: post.client_id,
            title: post.title || "未命名作品",
            summary: post.body_excerpt || "",
            channel: post.channel || "",
            status: post.status,
            is_video: Boolean(videoRow),
            video_url: publicMediaUrl(videoRow?.storage_path),
            cover_url: post.image_url || publicMediaUrl(videoRow?.thumbnail_path),
            author_id: post.author_id,
            author_nickname: prof?.nickname || "探索者",
            author_role: prof?.role || "member",
            author_post_count: authorPostCount || 0,
            created_at: post.created_at,
            link: `/p/${post.client_id ?? post.id}`,
          },
        };
      }

      // 3) 如果是 UUID 但没查到 post，尝试查用户
      if (parsed.kind === "uuid") {
        const { data: prof } = await admin.from("profiles").select("id,nickname,role,created_at").eq("id", parsed.value).maybeSingle();
        if (prof) {
          const { count: postCount } = await admin.from("posts").select("id", { count: "exact", head: true }).eq("author_id", prof.id);
          return {
            resolvedType: "user",
            user: { id: prof.id, nickname: prof.nickname || "探索者", role: prof.role, postCount: postCount || 0 },
          };
        }
      }

      throw new ApiError(404, "未找到对应的视频、作品或用户，请确认链接是否正确");
    }

    if (action === "hide" || action === "restore" || action === "hard_delete") {
      const rawIds = Array.isArray(body.postIds) ? body.postIds : body.postId ? [body.postId] : [];
      const postIds = [...new Set(rawIds.map((x) => String(x || "").trim()).filter((x) => UUID_RE.test(x)))].slice(0, 100);
      if (!postIds.length) throw new ApiError(400, "请选择至少一条视频或作品");
      const reason = typeof body.reason === "string" && body.reason.trim().length >= 2
        ? body.reason.trim().slice(0, 300)
        : action === "restore" ? "管理员复核恢复显示" : "违反社区规范，管理员已处置";

      const { data: targetPosts, error: fetchErr } = await admin
        .from("posts")
        .select("id,title,author_id,client_id")
        .in("id", postIds);
      dbError(fetchErr);
      const posts = targetPosts || [];
      if (!posts.length) throw new ApiError(404, "未找到目标内容");

      if (action === "hide" || action === "restore") {
        const nextStatus = action === "hide" ? "hidden" : "published";
        const { error: updErr } = await admin.from("posts").update({ status: nextStatus, updated_at: new Date().toISOString() }).in("id", postIds);
        dbError(updErr);
      } else {
        // 永久删除：清理存储桶文件（容错）+ 删除 post_media + 删除 posts
        const { data: mediaList } = await admin.from("post_media").select("storage_path,thumbnail_path,retina_thumbnail_path,motion_video_path").in("post_id", postIds);
        const byBucket = new Map<string, string[]>();
        for (const m of mediaList || []) {
          for (const p of [m.storage_path, m.thumbnail_path, m.retina_thumbnail_path, m.motion_video_path]) {
            if (typeof p === "string" && p.trim() && !p.startsWith("http")) {
              const bucket = mediaBucketForPath(p);
              byBucket.set(bucket, [...(byBucket.get(bucket) || []), p]);
            }
          }
        }
        for (const [bucket, paths] of byBucket.entries()) {
          if (paths.length) {
            await admin.storage.from(bucket).remove(paths).catch(() => {});
          }
        }
        await admin.from("post_media").delete().in("post_id", postIds);
        const { error: delErr } = await admin.from("posts").delete().in("id", postIds);
        dbError(delErr);
      }

      const auditAction = action === "hard_delete" ? "video_hard_deleted" : action === "hide" ? "video_hidden" : "video_restored";
      await Promise.all(
        posts.map(async (p) => {
          await recordModerationAudit(admin, {
            actorId: user.id,
            action: auditAction,
            targetType: "post",
            targetId: String(p.id),
            reason,
            details: { title: p.title, batchSize: posts.length },
          });
          if (p.author_id) {
            await dispatchUserInboxNotice(admin, {
              userId: String(p.author_id),
              actorId: user.id,
              title: action === "restore"
                ? `视频恢复显示：《${String(p.title || "你的视频").slice(0, 36)}》`
                : `视频处置通知：《${String(p.title || "你的视频").slice(0, 36)}》`,
              body: action === "restore"
                ? `你的视频作品已恢复公开显示。\n\n说明：${reason}`
                : `你的视频作品已被管理员${action === "hard_delete" ? "永久删除" : "下架隐藏"}。\n\n处理原因：${reason}\n\n如有异议，可在「设置 · 帮助与反馈」中提交申诉。`,
              actionLabel: action === "restore" ? "查看作品" : "去申诉",
              actionUrl: action === "restore" ? `/p/${p.client_id ?? p.id}` : "/?settings=feedback",
            });
          }
        }),
      );

      return { affected: posts.length, action };
    }

    if (action === "purge_author_videos" || action === "purge_author_all_works") {
      const authorId = uuid(body.authorId, "作者 UID");
      const mode = body.mode === "hard_delete" ? "hard_delete" : "hide";
      const reason = textField(body.reason, "处置原因", 3, 300);

      const { data: authorProfile } = await admin.from("profiles").select("role,nickname").eq("id", authorId).maybeSingle();
      if (!authorProfile) throw new ApiError(404, "目标作者不存在");
      if (authorProfile.role === "admin") throw new ApiError(400, "不可批量清理超级管理员作品");

      let targetIds: string[] = [];
      if (action === "purge_author_all_works") {
        const { data: allPosts, error } = await admin.from("posts").select("id").eq("author_id", authorId);
        dbError(error);
        targetIds = (allPosts || []).map((r) => String(r.id));
      } else {
        const { data: allPosts, error } = await admin.from("posts").select("id").eq("author_id", authorId);
        dbError(error);
        const ids = (allPosts || []).map((r) => String(r.id));
        if (ids.length) {
          const { data: vMedia } = await admin
            .from("post_media")
            .select("post_id,storage_path,hls_manifest_path")
            .in("post_id", ids);
          targetIds = [...new Set((vMedia || []).filter((m) => Boolean(m.hls_manifest_path) || isVideoMediaPath(String(m.storage_path || ""))).map((m) => String(m.post_id)))];
        }
      }

      if (!targetIds.length) {
        return { affected: 0, authorId, mode, message: "该作者暂无符合条件的作品" };
      }

      if (mode === "hide") {
        const { error } = await admin.from("posts").update({ status: "hidden", updated_at: new Date().toISOString() }).in("id", targetIds);
        dbError(error);
      } else {
        const { data: mediaList } = await admin.from("post_media").select("storage_path,thumbnail_path,retina_thumbnail_path,motion_video_path").in("post_id", targetIds);
        const byBucket = new Map<string, string[]>();
        for (const m of mediaList || []) {
          for (const p of [m.storage_path, m.thumbnail_path, m.retina_thumbnail_path, m.motion_video_path]) {
            if (typeof p === "string" && p.trim() && !p.startsWith("http")) {
              const bucket = mediaBucketForPath(p);
              byBucket.set(bucket, [...(byBucket.get(bucket) || []), p]);
            }
          }
        }
        for (const [bucket, paths] of byBucket.entries()) {
          if (paths.length) await admin.storage.from(bucket).remove(paths).catch(() => {});
        }
        await admin.from("post_media").delete().in("post_id", targetIds);
        const { error } = await admin.from("posts").delete().in("id", targetIds);
        dbError(error);
      }

      await recordModerationAudit(admin, {
        actorId: user.id,
        action: `${action}_${mode}`,
        targetType: "user",
        targetId: authorId,
        reason,
        details: { affectedCount: targetIds.length, mode },
      });

      await dispatchUserInboxNotice(admin, {
        userId: authorId,
        actorId: user.id,
        title: action === "purge_author_all_works" ? "账号全部作品批量处置通知" : "账号全部视频批量处置通知",
        body: `管理员已对你的 ${targetIds.length} 条${action === "purge_author_all_works" ? "作品" : "视频"}执行「${mode === "hard_delete" ? "永久删除" : "全部下架封禁"}」处理。\n\n处理原因：${reason}\n\n如有异议，可在「设置 · 帮助与反馈」中提交申诉。`,
        actionLabel: "去申诉",
        actionUrl: "/?settings=feedback",
      });

      return { affected: targetIds.length, authorId, mode };
    }

    throw new ApiError(400, "不支持的视频管理操作");
  });
}
